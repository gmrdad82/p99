use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::card::{CardReply, CommentReply, NewCard, NewComment, StatusChange};
use crate::config::Config;
use crate::local::{Local, Standing};
use crate::sign::{Actor, encode_actor, sign};
use crate::stream::{Opening, Stream, Trouble, websocket_base};
use crate::wire::{
    Attachment, Build, Change, Code, Comment, Download, Grant, ImportFinish, ImportReport, Issue,
    IssueList, LabelEntry, ListQuery, MAX_MOVE_KEYS, Member, Minted, MoveTo, MovedCard, MovedMany,
    MovedOne, NewCode, SpaceView, Thread,
};

const KEY_ID: &str = "p99";
const TIMEOUT: Duration = Duration::from_secs(10);
const TRANSFER: Duration = Duration::from_secs(60);
const ANSWER_LIMIT: u64 = 32 << 20;

const PROGRESS_GAP: Duration = Duration::from_millis(250);
pub const NO_PUSH: &str = "this Worker has no push yet; run p99 deploy";
pub const NO_PINS: &str =
    "this space's Worker has no pins yet; it needs its Worker updated: run p99 deploy";
pub const NO_SEEN_BACK: &str =
    "this space's Worker can't take back a seen yet; it needs its Worker updated: run p99 deploy";
pub const NO_GRANT: &str = "this space's Worker can't be added to the P99 connector yet; it needs its Worker updated: run p99 deploy";
pub const NO_CONNECTIONS: &str = "this space's Worker can't connect Claude or ChatGPT yet; it needs its Worker updated: run p99 deploy";

pub const NO_TURNS: &str = "this space can't pass a card between agents yet; the space must be updated first: run p99 deploy";

pub const NO_LAST_WORD: &str = "this space can't do this yet, so nothing was changed; the space must be updated first: run p99 deploy";
pub const NO_TURN_FILES: &str = "this space can't take files with a comment to another agent yet, so nothing was written; the space must be updated first: run p99 deploy";
const HEAD_BYTES: usize = 1024;
pub const NO_GO_WITH: &str = "this space can't give the go to one agent yet, so nothing was said; the space must be updated first: run p99 deploy";
const GO_ONLY: &str = "go must be true or false, and note";

fn newer(why: String, said: &str) -> String {
    let bare = why.rsplit_once(" (").map_or(why.as_str(), |(head, _)| head);
    if bare == "no such route" && status_of(&why) == Some(404) {
        said.to_owned()
    } else {
        why
    }
}

#[derive(Clone)]
pub struct Client {
    account: String,
    bases: Arc<[String]>,
    target: Option<usize>,
    answered: Arc<AtomicUsize>,
    key: Vec<u8>,
    session: Option<String>,
    pub actor: Actor,
    copies: Option<Local>,
    access: Option<(String, String)>,
    quick: ureq::Agent,
    slow: ureq::Agent,
    progress: Option<Progress>,
}

pub type Progress = Arc<dyn Fn(u64) + Send + Sync>;

struct Reply {
    status: u16,
    content_type: String,
    disposition: String,
    bytes: Vec<u8>,
}

#[derive(Debug, PartialEq, Eq)]
enum Outcome {
    Answer,
    Access,
    Moved(String),
    Foreign,
}

impl Client {
    pub fn for_account(
        config: &Config,
        account: &str,
        agent: &Option<Option<String>>,
    ) -> Result<Client, String> {
        let holder = crate::config::key_holder(config)?;
        Client::among(config, account, holder.as_deref(), agent)
    }

    pub fn through(
        config: &Config,
        account: &str,
        agent: &Option<Option<String>>,
        host: &str,
    ) -> Result<Client, String> {
        let holder = crate::config::key_holder(config)?;
        let bases = config.bases_through(account, host)?;
        Ok(Client::built(config, account, holder.as_deref(), agent, bases)?.aimed(Some(host)))
    }

    pub fn among(
        config: &Config,
        account: &str,
        holder: Option<&str>,
        agent: &Option<Option<String>>,
    ) -> Result<Client, String> {
        Client::built(config, account, holder, agent, Vec::new())
    }

    fn built(
        config: &Config,
        account: &str,
        holder: Option<&str>,
        agent: &Option<Option<String>>,
        bases: Vec<String>,
    ) -> Result<Client, String> {
        let entry = config
            .accounts
            .get(account)
            .ok_or_else(|| format!("no space is called {account}"))?;
        let session = match &entry.session {
            Some(held) if entry.key.is_empty() && holder != Some(account) => {
                Some(crate::config::secret(held)?)
            }
            _ => None,
        };
        let key = match session {
            Some(_) => Vec::new(),
            None => crate::config::key(entry, holder == Some(account))?.into_bytes(),
        };
        let access = match (&entry.access_client_id, &entry.access_client_secret) {
            (None, None) => None,
            (Some(id), Some(secret)) => Some((id.clone(), crate::config::secret(secret)?)),
            _ => {
                return Err(format!(
                    "the space {account} needs both access_client_id and access_client_secret, or neither"
                ));
            }
        };
        let me = config.me_for(account);
        let (agent, via) = crate::config::agent(agent, &me);
        let actor = Actor {
            agent,
            via,
            email: me.email,
            name: me.name,
        };
        Ok(Client {
            account: account.to_owned(),
            bases: if bases.is_empty() {
                config.bases(account, None)?
            } else {
                bases
            }
            .into(),
            target: None,
            answered: Arc::new(AtomicUsize::new(0)),
            key,
            session,
            actor,
            copies: None,
            access,
            quick: http(crate::pace::limit(TIMEOUT)),
            slow: http(TRANSFER),
            progress: None,
        })
    }

    pub fn at(config: &Config, account: &str, base: String) -> Result<Client, String> {
        Client::built(config, account, None, &None, vec![base])
    }

    pub fn keeping(mut self, local: Local) -> Client {
        self.copies = Some(local);
        self
    }

    pub fn watching(mut self, progress: Progress) -> Client {
        self.progress = Some(progress);
        self
    }

    pub(crate) fn copies(&self) -> Option<&Local> {
        self.copies.as_ref()
    }

    pub(crate) fn stands(&self, key: &str, standing: Standing<'_>) {
        if let Some(local) = &self.copies {
            let _ = local.stand(&self.account, key, standing);
        }
    }

    pub fn waiting_from(&self, key: &str) -> Option<String> {
        self.copies.as_ref()?.waiting_from(&self.account, key)
    }

    pub fn slug(&self) -> &str {
        &self.account
    }

    pub fn acts(&self) -> Option<Option<String>> {
        self.actor.agent.then(|| self.actor.via.clone())
    }

    pub fn aimed(mut self, host: Option<&str>) -> Client {
        if let Some(host) = host {
            let base = format!("https://{host}/_p99");
            if let Some(at) = self.bases.iter().position(|b| *b == base) {
                self.target = Some(at);
            }
        }
        self
    }

    fn order(&self) -> Vec<usize> {
        let mut order: Vec<usize> = Vec::with_capacity(self.bases.len());
        let answered = self.answered.load(Ordering::Relaxed);
        for first in [answered.checked_sub(1), self.target].into_iter().flatten() {
            if first < self.bases.len() && !order.contains(&first) {
                order.push(first);
            }
        }
        order.extend(
            (0..self.bases.len())
                .filter(|at| !order.contains(at))
                .collect::<Vec<_>>(),
        );
        order
    }

    pub fn list(&self, q: &ListQuery) -> Result<IssueList, String> {
        self.json("GET", &Client::list_path(q), None)
    }

    pub fn list_path(q: &ListQuery) -> String {
        let mut pairs = vec![
            ("scope", Some(q.scope.clone())),
            ("path", q.path.clone()),
            ("status", q.status.clone()),
            ("kind", q.kind.clone()),
            ("q", q.q.clone()),
            ("cursor", q.cursor.clone()),
            ("source", q.source.clone()),
            ("limit", Some(q.limit.clamp(1, 100).to_string())),
            ("due", q.due.then(|| "1".to_owned())),
        ];
        pairs.extend(q.label.iter().map(|l| ("label", Some(l.clone()))));
        pairs.extend(q.project.iter().map(|p| ("project", Some(p.clone()))));
        format!("/v1/issues{}", query(&pairs))
    }

    pub fn label_list(&self) -> Result<Vec<LabelEntry>, String> {
        let list: Value = self.json("GET", "/v1/labels", None)?;
        field(list, "labels")
    }

    pub fn rename_label(&self, id: i64, name: &str) -> Result<LabelEntry, String> {
        self.json(
            "PATCH",
            &format!("/v1/labels/{id}"),
            Some(json!({ "name": name })),
        )
    }

    pub fn one_board<T: DeserializeOwned>(
        &self,
        q: &crate::one_board::BoardQuery,
    ) -> Result<T, String> {
        let pq = format!("/v1/board{}", crate::one_board::query(q));
        parse(&self.send("GET", &pq, true, false, &[], TRANSFER)?)
    }

    pub fn waiting(&self) -> Result<crate::one_board::Waiting, String> {
        self.json("GET", "/v1/cards/waiting", None)
    }

    pub fn move_to(&self, request: &MoveTo) -> Result<MovedCard, String> {
        let body = serde_json::to_value(request).map_err(|e| e.to_string())?;
        let moved: MovedCard = self.json("POST", "/v1/move", Some(body))?;
        self.stands(&moved.card.key, Standing::In(&moved.card.label));
        Ok(moved)
    }

    pub fn move_many(&self, keys: &[String], lane: &str) -> Result<Vec<MovedOne>, String> {
        let mut parts = Vec::new();
        for chunk in keys.chunks(MAX_MOVE_KEYS).rev() {
            let body = json!({ "keys": chunk, "lane": lane });
            let reply: MovedMany = self.json("POST", "/v1/move", Some(body))?;
            for one in &reply.cards {
                if let (None, Some(label)) = (&one.error, &one.label) {
                    self.stands(&one.key, Standing::In(label));
                }
            }
            parts.push(reply.cards);
        }
        Ok(parts.into_iter().rev().flatten().collect())
    }

    pub fn card_status(&self, key: &str, change: &StatusChange) -> Result<CardReply, String> {
        let body = serde_json::to_value(change).map_err(|e| e.to_string())?;
        let pq = format!("/v1/cards/{}/status", segment(key)?);
        let reply: CardReply = self.json("POST", &pq, Some(body))?;
        self.stands(&reply.card.key, Standing::In(&reply.card.label));
        Ok(reply)
    }

    pub fn thread(&self, key: &str) -> Result<Thread, String> {
        self.json("GET", &self.item(key, "")?, None)
    }

    pub fn new_card(&self, card: &NewCard) -> Result<CardReply, String> {
        let body = serde_json::to_value(card).map_err(|e| e.to_string())?;
        self.json("POST", "/v1/cards", Some(body))
    }

    pub fn card_comment(&self, key: &str, comment: &NewComment) -> Result<CommentReply, String> {
        if let Some(voice) = &comment.voice {
            let place = ("for", Some("voice".to_owned()));
            let (name, content_type, bytes) = &voice.sound;
            self.put_file(key, &voice.file, name, content_type, bytes, place)?;
        }
        let body = serde_json::to_value(comment).map_err(|e| e.to_string())?;
        let pq = format!("/v1/cards/{}/comments", segment(key)?);
        self.json("POST", &pq, Some(body))
    }

    pub fn change(&self, key: &str, change: &Change) -> Result<Issue, String> {
        let body = serde_json::to_value(change).map_err(|e| e.to_string())?;
        let issue: Issue = self.json("PATCH", &self.item(key, "")?, Some(body))?;
        let moves = change.status.is_some() || change.resolution.is_some();
        if let Some(label) = issue.label.as_deref().filter(|_| moves) {
            self.stands(&issue.key, Standing::In(label));
        }
        Ok(issue)
    }

    pub fn link(
        &self,
        key: &str,
        link: &crate::card::NewLink,
    ) -> Result<crate::card::LinkReply, String> {
        let body = serde_json::to_value(link).map_err(|e| e.to_string())?;
        self.json(
            "POST",
            &format!("/v1/cards/{}/links", segment(key)?),
            Some(body),
        )
    }

    pub fn comment(&self, key: &str, body: &str) -> Result<Comment, String> {
        self.comment_as(key, &uid(), body)
    }

    pub fn comment_as(&self, key: &str, client_uid: &str, body: &str) -> Result<Comment, String> {
        let body = json!({"client_uid": client_uid, "body": body});
        self.json("POST", &self.item(key, "/comments")?, Some(body))
    }

    pub fn attach(
        &self,
        key: &str,
        name: &str,
        content_type: &str,
        bytes: &[u8],
        comment: Option<i64>,
    ) -> Result<Attachment, String> {
        self.attach_as(key, &uid(), name, content_type, bytes, comment)
    }

    pub fn attach_as(
        &self,
        key: &str,
        client_uid: &str,
        name: &str,
        content_type: &str,
        bytes: &[u8],
        comment: Option<i64>,
    ) -> Result<Attachment, String> {
        let place = ("comment", comment.map(|c| c.to_string()));
        self.put_file(key, client_uid, name, content_type, bytes, place)
    }

    pub fn hold_for_turn(
        &self,
        key: &str,
        client_uid: &str,
        (name, content_type, bytes): &crate::local::Upload,
    ) -> Result<Attachment, String> {
        let place = ("for", Some("turn".to_owned()));
        self.put_file(key, client_uid, name, content_type, bytes, place)
    }

    fn put_file(
        &self,
        key: &str,
        client_uid: &str,
        name: &str,
        content_type: &str,
        bytes: &[u8],
        place: (&'static str, Option<String>),
    ) -> Result<Attachment, String> {
        let pairs = vec![
            ("name", Some(name.to_owned())),
            ("role", Some("file".to_owned())),
            place,
        ];
        let pq = format!(
            "/v1/issues/{}/attachments/{}{}",
            segment(key)?,
            segment(client_uid)?,
            query(&pairs)
        );
        let making = crate::frame::begin(content_type, bytes);
        let reply = self.send_as("PUT", &pq, Some(content_type), bytes, TRANSFER)?;
        let mut attached: Attachment = parse(&reply)?;
        if let Some(local) = &self.copies {
            local.keep_file(&self.account, attached.id, name, content_type, bytes);
        }
        if attached.frame == Some(false)
            && let Some(still) = making.and_then(crate::frame::Making::wait)
            && let Ok(framed) = self.put_frame(attached.id, name, &still)
        {
            attached.frame = framed.frame;
            attached.seconds = framed.seconds;
        }
        Ok(attached)
    }

    fn put_frame(
        &self,
        id: i64,
        name: &str,
        still: &crate::frame::Still,
    ) -> Result<Attachment, String> {
        let long = still.seconds.map(|s| s.to_string());
        let pq = format!("/v1/files/{id}/frame{}", query(&[("seconds", long)]));
        let reply = self.send_as("PUT", &pq, Some("image/jpeg"), &still.jpeg, TIMEOUT)?;
        if let Some(local) = &self.copies {
            let name = format!("{name}.jpg");
            local.keep_file(&self.account, -id, &name, "image/jpeg", &still.jpeg);
        }
        parse(&reply)
    }

    pub fn give_frame(&self, id: i64) -> Result<bool, String> {
        let film = self.download(id)?;
        let Some(still) = crate::frame::begin(&film.content_type, &film.bytes)
            .and_then(crate::frame::Making::wait)
        else {
            return Ok(false);
        };
        self.put_frame(id, &film.name, &still)?;
        Ok(true)
    }

    pub fn view(&self, id: i64) -> Result<crate::wire::ViewLink, String> {
        self.json("GET", &format!("/v1/files/{id}/view"), None)
    }

    pub fn download(&self, id: i64) -> Result<Download, String> {
        if let Some(kept) = self
            .copies
            .as_ref()
            .and_then(|l| l.kept_file(&self.account, id))
        {
            return Ok(kept);
        }
        let pq = match id < 0 {
            true => format!("/v1/files/{}/frame", -id),
            false => format!("/v1/files/{id}"),
        };
        let reply = self.send("GET", &pq, true, false, &[], TRANSFER)?;
        let name = filename(&reply.disposition).unwrap_or_else(|| format!("file-{id}"));
        let content_type = if reply.content_type.is_empty() {
            "application/octet-stream".to_owned()
        } else {
            reply.content_type
        };
        if let Some(local) = &self.copies {
            local.keep_file(&self.account, id, &name, &content_type, &reply.bytes);
        }
        Ok(Download {
            name,
            content_type,
            bytes: reply.bytes,
        })
    }

    pub fn bytes(&self, pq: &str) -> Result<Vec<u8>, String> {
        Ok(self.send("GET", pq, true, false, &[], TRANSFER)?.bytes)
    }

    pub fn merge(&self, items: &[String], into: &str) -> Result<crate::wire::Merge, String> {
        let body = json!({"items": items, "into": into});
        let done: crate::wire::Merge = self.json("POST", "/v1/merge", Some(body))?;
        for key in &done.merged {
            self.stands(key, Standing::Closed);
        }
        Ok(done)
    }

    pub fn unmerge(&self, key: &str) -> Result<Issue, String> {
        let body = json!({"duplicate_of": null});
        self.json("PATCH", &self.item(key, "")?, Some(body))
    }

    pub fn react(
        &self,
        key: &str,
        comment: i64,
        emoji: &str,
        on: bool,
    ) -> Result<crate::wire::Reacted, String> {
        let tail = format!("/comments/{comment}/reactions/{}", encode(emoji));
        let method = if on { "PUT" } else { "DELETE" };
        self.json(method, &self.item(key, &tail)?, None)
    }

    pub fn dismiss(&self, key: &str) -> Result<crate::wire::Dismissed, String> {
        let pq = format!("/v1/cards/{}/dismiss", segment(key)?);
        self.json("POST", &pq, None)
    }

    pub fn undismiss(&self, key: &str) -> Result<crate::wire::Dismissed, String> {
        let pq = format!("/v1/cards/{}/dismiss", segment(key)?);
        self.json("DELETE", &pq, None)
            .map_err(|why| newer(why, NO_SEEN_BACK))
    }

    pub fn pin(&self, key: &str, on: bool) -> Result<crate::wire::Pinned, String> {
        let pq = format!("/v1/cards/{}/pin", segment(key)?);
        let method = if on { "PUT" } else { "DELETE" };
        self.json(method, &pq, None)
            .map_err(|why| newer(why, NO_PINS))
    }

    pub fn ask(&self, key: &str, text: &str) -> Result<Value, String> {
        let pq = format!("/v1/cards/{}/ask", segment(key)?);
        self.json("POST", &pq, Some(serde_json::json!({ "text": text })))
    }

    pub fn ask_done(
        &self,
        key: &str,
        asked: &str,
        done: &str,
    ) -> Result<crate::turns::Withdrawn, String> {
        let pq = format!("/v1/cards/{}/ask/done", segment(key)?);
        let body = json!({ "asked": asked, "done": done });
        self.json("POST", &pq, Some(body))
            .map_err(|why| newer(why, NO_LAST_WORD))
    }

    pub fn answer(
        &self,
        key: &str,
        go: bool,
        note: Option<&str>,
        talk_at: Option<&str>,
        with: Option<&str>,
    ) -> Result<Value, String> {
        let pq = format!("/v1/cards/{}/answer", segment(key)?);
        let mut body = match with {
            Some(agent) => json!({ "with": agent, "note": note }),
            None => json!({ "go": go, "note": note }),
        };
        if let Some(at) = talk_at {
            body["talk_at"] = json!(at);
        }
        self.json("POST", &pq, Some(body)).map_err(|why| {
            if with.is_some() && why.starts_with(GO_ONLY) {
                NO_GO_WITH.to_owned()
            } else {
                why
            }
        })
    }

    pub fn turns(&self) -> Result<Vec<crate::turns::Turn>, String> {
        let said: crate::turns::Turns = self
            .json("GET", "/v1/turns", None)
            .map_err(|why| newer(why, NO_TURNS))?;
        Ok(said.turns)
    }

    fn turned<T: DeserializeOwned>(&self, pq: &str, body: Value) -> Result<T, String> {
        self.json("POST", pq, Some(body))
            .map_err(|why| newer(why, NO_TURNS))
    }

    pub fn turn_to(
        &self,
        key: &str,
        uid: &str,
        text: &str,
        (to, last): (&str, bool),
        session: Option<&str>,
        files: Option<(&[String], Option<&str>)>,
    ) -> Result<crate::turns::Directed, String> {
        let mut body = json!({ "client_uid": uid, "body": text, "to": to });
        if let Some(session) = session {
            body["session"] = json!(session);
        }
        if let Some((files, seen)) = files {
            body["files"] = json!(files);
            body["seen"] = json!(seen);
        }
        let pq = format!("/v1/cards/{}/turns", segment(key)?);
        if !last {
            return self.turned(&pq, body);
        }
        self.json("POST", &format!("{pq}/last"), Some(body))
            .map_err(|why| newer(why, NO_LAST_WORD))
    }

    pub fn check_turn(
        &self,
        key: &str,
        uid: &str,
        text: &str,
        (to, last): (&str, bool),
        session: Option<&str>,
        files: &[crate::local::Upload],
    ) -> Result<crate::turns::FilesReady, String> {
        use base64::Engine;
        let files: Vec<Value> = files
            .iter()
            .map(|(name, content_type, bytes)| {
                let head = &bytes[..bytes.len().min(HEAD_BYTES)];
                json!({
                    "name": name,
                    "type": content_type,
                    "bytes": bytes.len(),
                    "sha256": crate::sign::hex(&sha2::Sha256::digest(bytes)),
                    "head": base64::engine::general_purpose::STANDARD.encode(head),
                })
            })
            .collect();
        let mut body = json!({ "client_uid": uid, "body": text, "to": to, "files": files });
        if let Some(session) = session {
            body["session"] = json!(session);
        }
        let (path, old) = if last {
            ("turns/last/check", NO_LAST_WORD)
        } else {
            ("turns/check", NO_TURN_FILES)
        };
        let pq = format!("/v1/cards/{}/{path}", segment(key)?);
        self.json("POST", &pq, Some(body))
            .map_err(|why| newer(why, old))
    }

    pub fn settle(&self, key: &str, with: Option<&str>) -> Result<crate::turns::Settled, String> {
        let body = with.map_or_else(|| json!({}), |with| json!({ "with": with }));
        self.turned(&format!("/v1/cards/{}/settle", segment(key)?), body)
    }

    pub fn agree(
        &self,
        key: &str,
        comment: i64,
        revision: i64,
    ) -> Result<crate::turns::Agreed, String> {
        let body = json!({ "comment": comment, "revision": revision });
        self.turned(&format!("/v1/cards/{}/agree", segment(key)?), body)
    }

    pub fn agree_done(
        &self,
        key: &str,
        comment: i64,
        revision: i64,
        done: &str,
    ) -> Result<crate::turns::Agreed, String> {
        let body = json!({ "comment": comment, "revision": revision, "done": done });
        let pq = format!("/v1/cards/{}/agree/done", segment(key)?);
        self.json("POST", &pq, Some(body))
            .map_err(|why| newer(why, NO_LAST_WORD))
    }

    pub fn turn_sent(
        &self,
        id: i64,
        revision: Option<i64>,
        session: &str,
    ) -> Result<crate::turns::Handed, String> {
        let body = json!({ "revision": revision, "session": session });
        self.turned(&format!("/v1/turns/{id}/sent"), body)
    }

    pub fn take_turn(
        &self,
        id: i64,
        revision: Option<i64>,
        session: &str,
        agent: &str,
    ) -> Result<crate::turns::Handed, String> {
        let body = json!({ "revision": revision, "session": session, "agent": agent });
        self.turned(&format!("/v1/turns/{id}/take"), body)
    }

    pub fn turn_back(&self, id: i64, session: &str) -> Result<crate::turns::Handed, String> {
        self.turned(
            &format!("/v1/turns/{id}/back"),
            json!({ "session": session }),
        )
    }

    pub fn working(&self, key: &str) -> Result<Value, String> {
        let pq = format!("/v1/cards/{}/handling", segment(key)?);
        self.json("POST", &pq, Some(serde_json::json!({ "state": "working" })))
    }

    pub fn delete_item(&self, key: &str) -> Result<crate::wire::Deleted, String> {
        self.json("DELETE", &self.item(key, "")?, None)
    }

    pub fn version(&self) -> Option<String> {
        let reply = self
            .send("GET", "/health", false, true, &[], TIMEOUT)
            .ok()?;
        let value: Value = serde_json::from_slice(&reply.bytes).ok()?;
        value["version"].as_str().map(str::to_owned)
    }

    pub fn space(&self) -> Result<SpaceView, String> {
        self.json("GET", "/v1/space", None)
    }

    pub fn connections(&self) -> Result<crate::connections::Connected, String> {
        self.json("GET", "/v1/connections", None)
            .map_err(|why| newer(why, NO_CONNECTIONS))
    }

    pub fn end_connection(&self, id: i64) -> Result<Value, String> {
        self.json("POST", &format!("/v1/connections/{id}/end"), None)
            .map_err(|why| newer(why, NO_CONNECTIONS))
    }

    pub fn connection_grant(&self, kind: &str) -> Result<crate::connections::Granted, String> {
        let body = serde_json::json!({ "client": kind });
        self.json("POST", "/v1/connections/grant", Some(body))
            .map_err(|why| newer(why, NO_GRANT))
    }

    pub fn devices(&self) -> Result<Value, String> {
        self.json("GET", "/v1/devices", None)
    }

    pub fn register_device(&self, device: &crate::push::Device) -> Result<Value, String> {
        self.json(
            "PUT",
            "/v1/devices",
            Some(serde_json::to_value(device).map_err(|e| e.to_string())?),
        )
    }

    pub fn remove_device(&self, id: u64) -> Result<Value, String> {
        self.json("DELETE", &format!("/v1/devices/{id}"), None)
    }

    pub fn forget_device(&self, token: &str) -> Result<Value, String> {
        self.json(
            "POST",
            "/v1/devices/forget",
            Some(json!({ "token": token })),
        )
    }

    pub fn sign_out(&self) -> Result<Value, String> {
        if self.session.is_none() {
            return Err(format!("{} holds no session to end", self.account));
        }
        self.json("POST", "/app/signout", Some(json!({})))
    }

    pub fn add_project(&self, name: &str) -> Result<Value, String> {
        self.json("POST", "/v1/projects", Some(json!({"name": name})))
    }

    pub fn rename_project(&self, from: &str, to: &str) -> Result<Value, String> {
        let pq = format!("/v1/projects/{}", encode(from));
        self.json("PATCH", &pq, Some(json!({"name": to})))
    }

    pub fn archive_project(&self, name: &str, archived: bool) -> Result<Value, String> {
        let pq = format!("/v1/projects/{}", encode(name));
        self.json("PATCH", &pq, Some(json!({"archived": archived})))
    }

    pub fn set_icon(
        &self,
        project: Option<&str>,
        kind: &str,
        bytes: &[u8],
    ) -> Result<Value, String> {
        self.put_bytes(&icon_path(project), kind, bytes)
    }

    pub fn clear_icon(&self, project: Option<&str>) -> Result<Value, String> {
        self.json("DELETE", &icon_path(project), None)
    }

    pub fn project_order(&self, names: &[String]) -> Result<Value, String> {
        self.json("PUT", "/v1/project-order", Some(json!({"projects": names})))
    }

    pub fn remove_project(&self, name: &str) -> Result<Value, String> {
        let pq = format!("/v1/projects/{}", encode(name));
        self.json("DELETE", &pq, None)
    }

    pub fn delete(&self, pq: &str) -> Result<(), String> {
        self.send("DELETE", pq, true, false, &[], TIMEOUT)
            .map(|_| ())
    }

    pub fn backups(&self, store: bool) -> Result<crate::wire::Backups, String> {
        self.json(
            "GET",
            if store {
                "/v1/backups/store"
            } else {
                "/v1/backups"
            },
            None,
        )
    }

    pub fn restore_step(
        &self,
        date: &str,
        store: bool,
    ) -> Result<crate::wire::RestoreStep, String> {
        let pq = if store {
            "/v1/backups/store/restore"
        } else {
            "/v1/backups/restore"
        };
        let mut answer: Value = self.json("POST", pq, Some(json!({"date": date})))?;
        serde_json::from_value(answer["restore"].take())
            .map_err(|e| format!("unexpected answer: {e}"))
    }

    pub fn shared(
        &self,
        shut: Option<bool>,
        email: Option<&str>,
    ) -> Result<crate::wire::Shared, String> {
        let mut body = json!({});
        if let Some(shut) = shut {
            body["shut"] = json!(shut);
        }
        if let Some(email) = email {
            body["email"] = json!(email);
        }
        self.json("POST", "/v1/shared", Some(body))
    }

    pub fn codes(&self) -> Result<Vec<Code>, String> {
        let list: Value = self.json("GET", "/v1/codes", None)?;
        field(list, "codes")
    }

    pub fn mint(&self, code: &NewCode) -> Result<Minted, String> {
        let body = serde_json::to_value(code).map_err(|e| e.to_string())?;
        self.json("POST", "/v1/codes", Some(body))
    }

    pub fn set_code(
        &self,
        id: i64,
        grant: Option<&Grant>,
        role: Option<crate::one_board::Role>,
    ) -> Result<Code, String> {
        let mut body = serde_json::Map::new();
        if let Some(grant) = grant {
            body.insert("grant".into(), json!(grant));
        }
        if let Some(role) = role {
            body.insert("role".into(), json!(role));
        }
        let reply: Value = self.json(
            "PATCH",
            &format!("/v1/codes/{id}"),
            Some(Value::Object(body)),
        )?;
        one(reply, "code")
    }

    pub fn relink(&self, id: i64, relink: &crate::wire::Relink) -> Result<Minted, String> {
        let body = serde_json::to_value(relink).map_err(|e| e.to_string())?;
        self.json("POST", &format!("/v1/codes/{id}/relink"), Some(body))
    }

    pub fn resend(&self, id: i64) -> Result<Value, String> {
        self.json("POST", &format!("/v1/codes/{id}/resend"), None)
    }

    pub fn revoke(&self, id: i64) -> Result<Code, String> {
        self.json("POST", &format!("/v1/codes/{id}/revoke"), None)
    }

    pub fn people(&self) -> Result<Vec<Member>, String> {
        let list: Value = self.json("GET", "/v1/people", None)?;
        field(list, "people")
    }

    pub fn rename(&self, from: &str, to: &str) -> Result<serde_json::Value, String> {
        self.json(
            "POST",
            "/v1/people/rename",
            Some(serde_json::json!({ "from": from, "to": to })),
        )
    }

    pub fn totp(&self, id: i64, mail: bool) -> Result<crate::wire::TotpKey, String> {
        let ask = if mail { "?mail=1" } else { "" };
        self.json("POST", &format!("/v1/codes/{id}/totp{ask}"), None)
    }

    pub fn announce(&self, build: &Build) -> Result<(), String> {
        let body = serde_json::to_vec(build).map_err(|e| e.to_string())?;
        self.send("POST", "/v1/builds", false, false, &body, TIMEOUT)
            .map(|_| ())
    }

    pub fn import(
        &self,
        scope: &(&str, String),
        dry_run: bool,
        records: &[Value],
    ) -> Result<ImportReport, String> {
        let pq = format!(
            "/v1/import{}",
            query(&[
                (scope.0, Some(scope.1.clone())),
                ("dry_run", Some(if dry_run { "1" } else { "0" }.to_owned())),
            ])
        );
        let body = serde_json::to_vec(records).map_err(|e| e.to_string())?;
        let reply = self.send_as("POST", &pq, None, &body, TRANSFER)?;
        parse(&reply)
    }

    pub fn import_file(
        &self,
        scope: &(&str, String),
        uid: &str,
        params: &[(&str, Option<String>)],
        content_type: &str,
        bytes: &[u8],
    ) -> Result<Attachment, String> {
        let mut pairs = vec![(scope.0, Some(scope.1.clone()))];
        pairs.extend(params.iter().cloned());
        let pq = format!("/v1/import/attachments/{}{}", segment(uid)?, query(&pairs));
        let reply = self.send_as("PUT", &pq, Some(content_type), bytes, TRANSFER)?;
        parse(&reply)
    }

    pub fn import_finish(
        &self,
        scope: &(&str, String),
        items: &[String],
        duplicates: &[Value],
    ) -> Result<ImportFinish, String> {
        let pq = format!(
            "/v1/import/finish{}",
            query(&[(scope.0, Some(scope.1.clone()))])
        );
        let body = serde_json::to_vec(&json!({"items": items, "duplicates": duplicates}))
            .map_err(|e| e.to_string())?;
        let reply = self.send_as("POST", &pq, None, &body, TRANSFER)?;
        parse(&reply)
    }

    pub fn item(&self, key: &str, tail: &str) -> Result<String, String> {
        Ok(format!("/v1/issues/{}{tail}", segment(key)?))
    }

    pub fn json<T: DeserializeOwned>(
        &self,
        method: &str,
        pq: &str,
        body: Option<Value>,
    ) -> Result<T, String> {
        let bytes = match body {
            Some(value) => serde_json::to_vec(&value).map_err(|e| e.to_string())?,
            None => Vec::new(),
        };
        let reply = self.send(method, pq, true, false, &bytes, TIMEOUT)?;
        parse(&reply)
    }

    pub fn put_bytes<T: DeserializeOwned>(
        &self,
        pq: &str,
        content_type: &str,
        bytes: &[u8],
    ) -> Result<T, String> {
        parse(&self.send_as("PUT", pq, Some(content_type), bytes, TRANSFER)?)
    }

    fn headers(
        &self,
        base: &str,
        ts: i64,
        method: &str,
        pq: &str,
        actor: bool,
        body: &[u8],
    ) -> Vec<(&'static str, String)> {
        if let Some(token) = &self.session {
            let mut headers = vec![
                ("Authorization", format!("Bearer {token}")),
                ("X-P99-App", "1".to_owned()),
                ("X-P99-Version", WIRE.to_owned()),
                ("X-P99-Client", crate::platform::CLIENT.to_owned()),
            ];
            if self.actor.agent {
                let via = self.actor.via.as_deref().filter(|via| !via.is_empty());
                headers.push(("X-P99-Agent", via.map_or_else(|| "1".to_owned(), encode)));
            }
            return headers;
        }
        let actor_header = if actor {
            encode_actor(&self.actor)
        } else {
            String::new()
        };
        let signed = sign(
            &self.key,
            ts,
            method,
            &signed_path(base, pq),
            &actor_header,
            body,
        );
        let mut headers = vec![
            ("X-P99-Version", WIRE.to_owned()),
            ("X-P99-Key-Id", KEY_ID.to_owned()),
        ];
        if actor {
            headers.push(("X-P99-Actor", actor_header));
        }
        headers.push(("X-Content-SHA256", signed.content_sha256));
        headers.push(("X-P99-Auth", signed.auth));
        headers
    }

    pub fn in_session(&self) -> bool {
        self.session.is_some()
    }

    fn routed(&self, pq: &str) -> String {
        match (&self.session, pq.strip_prefix("/v1/")) {
            (Some(_), Some(rest)) => format!("/api/{rest}"),
            _ => pq.to_owned(),
        }
    }

    fn ticketed(&self) -> Result<Stream, Trouble> {
        let answer: serde_json::Value = self
            .json("POST", "/v1/stream-ticket", Some(serde_json::json!({})))
            .map_err(Trouble::Passing)?;
        let ticket = answer["ticket"]
            .as_str()
            .ok_or_else(|| Trouble::Fatal(NO_PUSH.to_owned()))?;
        let at = self
            .answered
            .load(Ordering::Relaxed)
            .saturating_sub(1)
            .min(self.bases.len() - 1);
        let url = format!(
            "{}/api/stream{}",
            websocket_base(&self.bases[at]),
            query(&[("t", Some(ticket.to_owned()))])
        );
        crate::stream::open(&url, &[]).map_err(|opening| match opening {
            Opening::Failed(why) => Trouble::Passing(why),
            Opening::Refused(refused) => {
                Trouble::Passing(format!("the live stream was refused ({})", refused.status))
            }
        })
    }

    fn send(
        &self,
        method: &str,
        pq: &str,
        actor: bool,
        unsigned: bool,
        body: &[u8],
        timeout: Duration,
    ) -> Result<Reply, String> {
        self.send_with(method, pq, actor, unsigned, None, body, timeout)
    }

    fn send_as(
        &self,
        method: &str,
        pq: &str,
        content_type: Option<&str>,
        body: &[u8],
        timeout: Duration,
    ) -> Result<Reply, String> {
        self.send_with(method, pq, true, false, content_type, body, timeout)
    }

    #[allow(clippy::too_many_arguments)]
    fn send_with(
        &self,
        method: &str,
        pq: &str,
        actor: bool,
        unsigned: bool,
        content_type: Option<&str>,
        body: &[u8],
        timeout: Duration,
    ) -> Result<Reply, String> {
        let agent = if timeout > TIMEOUT {
            &self.slow
        } else {
            &self.quick
        };
        let routed = self.routed(pq);
        let pq = routed.as_str();
        let kept = match &self.copies {
            Some(local) if method == "GET" && body.is_empty() && !unsigned => {
                local.answer(&self.account, pq)
            }
            _ => None,
        };
        let mut moved: Option<(String, String)> = None;
        for at in self.order() {
            let base = &self.bases[at];
            let url = format!("{base}{pq}");
            let mut request = ureq::http::Request::builder().method(method).uri(&url);
            if let Some(answer) = &kept {
                request = request.header("If-None-Match", answer.etag.as_str());
            }
            if !unsigned {
                for (name, value) in self.headers(base, now(), method, pq, actor, body) {
                    request = request.header(name, value);
                }
            }
            if let Some((id, secret)) = &self.access {
                request = request
                    .header("CF-Access-Client-Id", id)
                    .header("CF-Access-Client-Secret", secret);
            }
            if !body.is_empty() {
                let kind = match content_type {
                    Some(kind) => kind,
                    None if method == "PUT" => "application/octet-stream",
                    None => "application/json",
                };
                request = request.header("Content-Type", kind);
            }
            let sent = if body.is_empty() {
                agent.run(request.body(()).map_err(|e| e.to_string())?)
            } else {
                agent.run(request.body(body.to_vec()).map_err(|e| e.to_string())?)
            };
            let mut response = sent.map_err(|e| format!("cannot reach {base}: {e}"))?;
            let status = response.status().as_u16();
            let header = |name: &str| {
                response
                    .headers()
                    .get(name)
                    .and_then(|v| v.to_str().ok())
                    .unwrap_or("")
                    .to_owned()
            };
            let content_type = header("content-type");
            let disposition = header("content-disposition");
            let location = header("location");
            let file = disposition.starts_with("attachment");
            if !self.step(
                at,
                classify(status, &content_type, &location, file),
                &mut moved,
            ) {
                continue;
            }
            if status == 304
                && let Some(answer) = kept
            {
                return Ok(Reply {
                    status: 200,
                    content_type: answer.content_type,
                    disposition: String::new(),
                    bytes: answer.body.into_bytes(),
                });
            }
            let etag = header("etag");
            let bytes = if matches!(status, 204 | 205 | 304) {
                Vec::new()
            } else {
                let reader = response
                    .body_mut()
                    .with_config()
                    .limit(ANSWER_LIMIT)
                    .reader();
                read_all(reader, self.progress.as_ref())
                    .map_err(|e| format!("cannot read the answer of {base}: {e}"))?
            };
            if status == 200
                && method == "GET"
                && !etag.is_empty()
                && let Some(local) = &self.copies
            {
                local.remember(&self.account, pq, &etag, &content_type, &bytes);
            }
            let reply = Reply {
                status,
                content_type,
                disposition,
                bytes,
            };
            if !(200..300).contains(&status) {
                return Err(problem(&reply));
            }
            if method != "GET"
                && let Some(local) = &self.copies
            {
                local.mark_stale(&self.account);
            }
            return Ok(reply);
        }
        Err(self.lost(moved))
    }

    fn step(&self, at: usize, outcome: Outcome, moved: &mut Option<(String, String)>) -> bool {
        let host = || host_of(&self.bases[at]).to_owned();
        match outcome {
            Outcome::Answer => {
                self.answered.store(at + 1, Ordering::Relaxed);
                return true;
            }
            Outcome::Access => {}
            Outcome::Moved(to) => {
                moved.get_or_insert_with(|| (host(), to));
            }
            Outcome::Foreign => {
                moved.get_or_insert_with(|| (host(), String::new()));
            }
        }
        false
    }

    fn lost(&self, moved: Option<(String, String)>) -> String {
        match moved {
            Some((host, to)) if to.is_empty() => {
                format!("{host} answered with a web page instead of answering as P99")
            }
            Some((host, to)) => format!(
                "{host} redirected to {} instead of answering as P99",
                crate::wire::clean(&to)
            ),
            None => format!(
                "every host of the space {} is behind Cloudflare Access, which answered with its login; set `url` for the space to a host that isn't, or set access_client_id and access_client_secret (docs/config.md)",
                self.account
            ),
        }
    }

    pub fn stream(&self) -> Result<Stream, Trouble> {
        if self.session.is_some() {
            return self.ticketed();
        }
        let pq = "/v1/stream".to_owned();
        let mut moved: Option<(String, String)> = None;
        for at in self.order() {
            let base = &self.bases[at];
            let mut headers = self.headers(base, now(), "GET", &pq, true, &[]);
            if let Some((id, secret)) = &self.access {
                headers.push(("CF-Access-Client-Id", id.clone()));
                headers.push(("CF-Access-Client-Secret", secret.clone()));
            }
            let url = format!("{}{pq}", websocket_base(base));
            let refused = match crate::stream::open(&url, &headers) {
                Ok(stream) => {
                    self.answered.store(at + 1, Ordering::Relaxed);
                    return Ok(stream);
                }
                Err(Opening::Failed(why)) => {
                    return Err(Trouble::Passing(format!("cannot reach {base}: {why}")));
                }
                Err(Opening::Refused(refused)) => refused,
            };
            let outcome = classify(
                refused.status,
                &refused.content_type,
                &refused.location,
                false,
            );
            if !self.step(at, outcome, &mut moved) {
                continue;
            }
            let reply = Reply {
                status: refused.status,
                content_type: refused.content_type,
                disposition: String::new(),
                bytes: refused.body,
            };
            let said = problem(&reply);
            return Err(match reply.status {
                404 => Trouble::Fatal(NO_PUSH.to_owned()),
                400..=428 => Trouble::Fatal(said),
                _ => Trouble::Passing(said),
            });
        }
        Err(Trouble::Fatal(self.lost(moved)))
    }
}

fn signed_path(base: &str, pq: &str) -> String {
    let rest = base.split_once("://").map_or(base, |(_, rest)| rest);
    let prefix = rest.find('/').map_or("", |at| &rest[at..]);
    format!("{}{pq}", prefix.trim_end_matches('/'))
}

fn host_of(url: &str) -> &str {
    let rest = url.split_once("://").map_or(url, |(_, rest)| rest);
    rest.split(['/', '?', '#']).next().unwrap_or(rest)
}

pub fn is_access(location: &str) -> bool {
    host_of(location).ends_with(".cloudflareaccess.com") || location.contains("/cdn-cgi/access/")
}

fn classify(status: u16, content_type: &str, location: &str, file: bool) -> Outcome {
    if status == 304 {
        return Outcome::Answer;
    }
    if (300..400).contains(&status) {
        if is_access(location) {
            return Outcome::Access;
        }
        return Outcome::Moved(host_of(location).to_owned());
    }
    let page = content_type
        .trim_start()
        .to_ascii_lowercase()
        .starts_with("text/html");
    if page && !file && ((200..300).contains(&status) || matches!(status, 401 | 403 | 404)) {
        return Outcome::Foreign;
    }
    Outcome::Answer
}

pub const WIRE: &str = crate::lane::WIRE;

pub fn ring() -> std::sync::Arc<rustls::crypto::CryptoProvider> {
    static RING: std::sync::LazyLock<std::sync::Arc<rustls::crypto::CryptoProvider>> =
        std::sync::LazyLock::new(|| {
            let ring = std::sync::Arc::new(rustls::crypto::ring::default_provider());
            let _ = rustls::crypto::CryptoProvider::install_default((*ring).clone());
            ring
        });
    std::sync::Arc::clone(&RING)
}

fn tls() -> ureq::tls::TlsConfig {
    ureq::tls::TlsConfig::builder()
        .unversioned_rustls_crypto_provider(ring())
        .build()
}

fn read_all(
    mut reader: impl std::io::Read,
    progress: Option<&Progress>,
) -> std::io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    let mut chunk = vec![0u8; 64 << 10];
    let mut told: Option<std::time::Instant> = None;
    loop {
        let n = reader.read(&mut chunk)?;
        if n == 0 {
            return Ok(bytes);
        }
        bytes.extend_from_slice(&chunk[..n]);
        if let Some(progress) = progress
            && told.is_none_or(|told| told.elapsed() >= PROGRESS_GAP)
        {
            told = Some(std::time::Instant::now());
            progress(bytes.len() as u64);
        }
    }
}

pub fn http(timeout: Duration) -> ureq::Agent {
    ureq::Agent::config_builder()
        .tls_config(tls())
        .http_status_as_error(false)
        .max_redirects(0)
        .timeout_global(Some(timeout))
        .build()
        .into()
}

pub fn agent(timeout: Duration) -> ureq::Agent {
    ureq::Agent::config_builder()
        .tls_config(tls())
        .http_status_as_error(false)
        .timeout_global(Some(timeout))
        .build()
        .into()
}

pub fn api_base(var: &str, default: &str) -> String {
    std::env::var(var)
        .ok()
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| default.to_owned())
        .trim_end_matches('/')
        .to_owned()
}

fn problem(reply: &Reply) -> String {
    let parsed: Value = serde_json::from_slice(&reply.bytes).unwrap_or(Value::Null);
    match parsed.get("message").and_then(Value::as_str) {
        Some(message) => format!("{} ({})", crate::wire::clean(message), reply.status),
        None => format!("the Worker answered {}", reply.status),
    }
}

pub fn status_of(why: &str) -> Option<u16> {
    let why = why.trim_end();
    let code = match why.strip_prefix("the Worker answered ") {
        Some(rest) => {
            &rest[..rest
                .find(|c: char| !c.is_ascii_digit())
                .unwrap_or(rest.len())]
        }
        None => why.strip_suffix(')')?.rsplit_once(" (")?.1,
    };
    (code.len() == 3 && code.bytes().all(|b| b.is_ascii_digit()))
        .then(|| code.parse().ok())
        .flatten()
}

pub fn server_trouble(why: &str) -> bool {
    matches!(status_of(why), Some(500..=599))
}

fn parse<T: DeserializeOwned>(reply: &Reply) -> Result<T, String> {
    serde_json::from_slice(&reply.bytes).map_err(|e| format!("unexpected answer: {e}"))
}

fn one<T: DeserializeOwned>(mut value: Value, name: &str) -> Result<T, String> {
    let held = value.get_mut(name).map(Value::take).unwrap_or(Value::Null);
    if held.is_null() {
        return Err(format!("unexpected answer: no {name} in the reply"));
    }
    serde_json::from_value(held).map_err(|e| format!("unexpected answer: {e}"))
}

fn field<T: DeserializeOwned>(mut value: Value, name: &str) -> Result<Vec<T>, String> {
    let list = value.get_mut(name).map(Value::take).unwrap_or(Value::Null);
    if list.is_null() {
        return Ok(Vec::new());
    }
    serde_json::from_value(list).map_err(|e| format!("unexpected answer: {e}"))
}

pub fn encode(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for b in value.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

pub fn query(pairs: &[(&str, Option<String>)]) -> String {
    self::pairs(
        pairs
            .iter()
            .filter_map(|(k, v)| v.clone().map(|v| (*k, v)))
            .collect(),
    )
}

pub fn pairs(pairs: Vec<(&str, String)>) -> String {
    let parts: Vec<String> = pairs
        .iter()
        .filter(|(_, v)| !v.is_empty())
        .map(|(k, v)| format!("{k}={}", encode(v)))
        .collect();
    if parts.is_empty() {
        String::new()
    } else {
        format!("?{}", parts.join("&"))
    }
}

fn one_name(value: &[u8]) -> bool {
    !value.is_empty()
        && value.len() <= 255
        && value.iter().any(u8::is_ascii_alphanumeric)
        && value
            .iter()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
}

fn icon_path(project: Option<&str>) -> String {
    match project {
        Some(name) => format!("/v1/projects/{}/icon", encode(name)),
        None => "/v1/space/icon".to_owned(),
    }
}

pub fn segment(value: &str) -> Result<&str, String> {
    if one_name(value.as_bytes()) {
        Ok(value)
    } else {
        Err(format!("not a key, host or id: {value}"))
    }
}

pub fn now() -> i64 {
    if let Some(fixed) = std::env::var("P99_NOW")
        .ok()
        .and_then(|v| v.trim().parse().ok())
    {
        return fixed;
    }
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn uid() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNT: AtomicU64 = AtomicU64::new(0);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seed = format!(
        "{nanos}:{}:{}",
        std::process::id(),
        COUNT.fetch_add(1, Ordering::Relaxed)
    );
    let mut bytes: Vec<u8> = Sha256::digest(seed.as_bytes())[..16].to_vec();
    let mut fresh = [0u8; 16];
    if crate::random::random(&mut fresh).is_ok() {
        bytes = fresh.to_vec();
    }
    bytes[6] = bytes[6] & 0x0f | 0x40;
    bytes[8] = bytes[8] & 0x3f | 0x80;
    let h = crate::sign::hex(&bytes);
    format!(
        "{}-{}-{}-{}-{}",
        &h[0..8],
        &h[8..12],
        &h[12..16],
        &h[16..20],
        &h[20..32]
    )
}

fn filename(disposition: &str) -> Option<String> {
    if let Some(rest) = disposition.split("filename*=").nth(1) {
        let value = rest.split(';').next()?.trim();
        let value = value.rsplit("''").next()?;
        return Some(decode(value)).filter(|n| !n.is_empty());
    }
    let rest = disposition.split("filename=").nth(1)?;
    let value = rest.split(';').next()?.trim().trim_matches('"');
    Some(value.to_owned()).filter(|n| !n.is_empty())
}

fn decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%'
            && i + 2 < bytes.len()
            && let Some(b) = std::str::from_utf8(&bytes[i + 1..i + 3])
                .ok()
                .and_then(|h| u8::from_str_radix(h, 16).ok())
        {
            out.push(b);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tls_is_rustls_on_ring_with_the_webpki_roots() {
        let ring = ring();
        assert!(!ring.cipher_suites.is_empty());
        let roots = rustls::RootCertStore {
            roots: webpki_roots::TLS_SERVER_ROOTS.to_vec(),
        };
        let config = rustls::ClientConfig::builder_with_provider(ring)
            .with_safe_default_protocol_versions()
            .unwrap()
            .with_root_certificates(roots)
            .with_no_client_auth();
        assert!(!config.alpn_protocols.contains(&b"h3".to_vec()));
        let _ = http(Duration::from_secs(1));
    }

    #[test]
    fn a_name_that_names_a_space_file_never_leaves_its_folder() {
        let folder = std::path::Path::new("spaces").join("main");
        let check = |name: &[u8]| {
            if !one_name(name) {
                return;
            }
            assert!(
                name.iter().all(|&b| b != b'/' && b != b'\\' && b != 0),
                "{name:?}"
            );
            assert!(name != b"." && name != b"..", "{name:?}");
            let path = folder.join(std::str::from_utf8(name).unwrap());
            assert_eq!(path.parent(), Some(folder.as_path()), "{name:?}");
        };
        check(b"");
        for a in 0..=255u8 {
            check(&[a]);
            for b in 0..=255u8 {
                check(&[a, b]);
            }
        }
        let tricky = [
            b'.', b'/', b'\\', 0, b'a', b'Z', b'0', b'-', b'_', b':', b' ', 0x80, 0xff,
        ];
        for a in tricky {
            for b in tricky {
                for c in tricky {
                    check(&[a, b, c]);
                    for d in tricky {
                        check(&[a, b, c, d]);
                    }
                }
            }
        }
        assert!(one_name(&[b'a'; 255]) && !one_name(&[b'a'; 256]));
    }

    #[test]
    fn the_signing_vector_of_the_api_docs() {
        let client = Client {
            account: "main".to_owned(),
            bases: vec!["https://example.com/_p99".to_owned()].into(),
            target: None,
            answered: Arc::new(AtomicUsize::new(0)),
            key: b"test-secret".to_vec(),
            session: None,
            actor: Actor {
                email: "ada@example.com".to_owned(),
                name: "Ada Lovelace".to_owned(),
                agent: false,
                via: None,
            },
            copies: None,
            access: None,
            quick: http(TIMEOUT),
            slow: http(TRANSFER),
            progress: None,
        };
        let body = r#"{"client_uid":"0b9c2f4e-1a2b-4c3d-8e9f-001122334455","kind":"bug","title":"The total does not update","body":"","page":{"url":"https://example.com/orders","path":"/orders","title":"Orders"},"context":{},"marks":[]}"#;
        let headers = client.headers(
            "https://example.com/_p99",
            1_760_400_000,
            "POST",
            "/v1/issues?host=example.com",
            true,
            body.as_bytes(),
        );
        let get = |name: &str| {
            headers
                .iter()
                .find(|(n, _)| *n == name)
                .map(|(_, v)| v.as_str())
                .unwrap()
        };
        assert_eq!(
            get("X-P99-Actor"),
            "eyJlbWFpbCI6ImFkYUBleGFtcGxlLmNvbSIsIm5hbWUiOiJBZGEgTG92ZWxhY2UifQ"
        );
        assert_eq!(
            get("X-Content-SHA256"),
            "ecf774eccd7e95d4a00046092fe70059b83b5d650c1a1da9e9cc6c22e5ce22bf"
        );
        assert_eq!(
            get("X-P99-Auth"),
            "v1 ts=1760400000,sig=89b1d507574a2e8bb9c58d3ba92a29eab0f03baad0e422c4882f17c8ba33505a"
        );
    }

    #[test]
    fn an_access_login_falls_through_and_other_redirects_are_named() {
        assert_eq!(
            classify(
                302,
                "",
                "https://team.cloudflareaccess.com/cdn-cgi/access/login/dev.example.com?kid=1",
                false
            ),
            Outcome::Access
        );
        assert_eq!(
            classify(
                302,
                "",
                "https://dev.example.com/cdn-cgi/access/login?redirect_url=%2F_p99",
                false
            ),
            Outcome::Access
        );
        assert_eq!(
            classify(301, "", "https://www.example.com/_p99/v1/labels", false),
            Outcome::Moved("www.example.com".into())
        );
        assert_eq!(
            classify(200, "text/html; charset=utf-8", "", false),
            Outcome::Foreign
        );
        assert_eq!(classify(200, "text/html", "", true), Outcome::Answer);
        assert_eq!(classify(304, "", "", false), Outcome::Answer);
        assert_eq!(
            classify(403, "application/json", "", false),
            Outcome::Answer
        );
    }

    fn client_on(bases: &[&str]) -> Client {
        Client {
            account: "main".to_owned(),
            bases: bases
                .iter()
                .map(|b| (*b).to_owned())
                .collect::<Vec<_>>()
                .into(),
            target: None,
            answered: Arc::new(AtomicUsize::new(0)),
            key: b"test-secret".to_vec(),
            session: None,
            actor: Actor {
                email: "ada@example.com".to_owned(),
                name: "Ada Lovelace".to_owned(),
                agent: false,
                via: None,
            },
            copies: None,
            access: None,
            quick: http(TIMEOUT),
            slow: http(TRANSFER),
            progress: None,
        }
    }

    const SHOP: &str = "https://shop.example.com/_p99";
    const DEV: &str = "https://dev.example.com/_p99";

    #[test]
    fn a_host_is_asked_first_at_its_own_address() {
        let both = client_on(&[SHOP, DEV]);
        assert_eq!(both.order(), [0, 1]);
        let aimed = both.clone().aimed(Some("dev.example.com"));
        assert_eq!(aimed.order(), [1, 0]);
        let unknown = both.clone().aimed(Some("other.example.com"));
        assert_eq!(unknown.order(), [0, 1]);
        let none = both.aimed(None);
        assert_eq!(none.order(), [0, 1]);
    }

    #[test]
    fn the_host_that_answered_last_is_asked_before_the_aimed_one() {
        let aimed =
            client_on(&[SHOP, DEV, "https://www.example.com/_p99"]).aimed(Some("www.example.com"));
        assert_eq!(aimed.order(), [2, 0, 1]);
        aimed.answered.store(2, Ordering::Relaxed);
        assert_eq!(aimed.order(), [1, 2, 0]);
        aimed.answered.store(3, Ordering::Relaxed);
        assert_eq!(aimed.order(), [2, 0, 1]);
        aimed.answered.store(9, Ordering::Relaxed);
        assert_eq!(aimed.order(), [2, 0, 1]);
    }

    type Asked = Arc<std::sync::Mutex<Vec<String>>>;

    fn answering(replies: Vec<(u16, &'static str, &'static str, &'static str)>) -> (String, Asked) {
        use std::io::{BufRead, BufReader, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}/_p99", listener.local_addr().unwrap());
        let asked: Asked = Arc::default();
        let log = asked.clone();
        std::thread::spawn(move || {
            for (n, stream) in listener.incoming().enumerate() {
                let Ok(mut stream) = stream else { return };
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut first = String::new();
                let _ = reader.read_line(&mut first);
                let mut line = String::new();
                while reader.read_line(&mut line).is_ok_and(|read| read > 0) && line != "\r\n" {
                    line.clear();
                }
                log.lock().unwrap().push(first.trim().to_owned());
                let (status, kind, location, body) = replies[n.min(replies.len() - 1)];
                let mut head = format!(
                    "HTTP/1.1 {status} X\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\n",
                    body.len()
                );
                if !location.is_empty() {
                    head.push_str(&format!("Location: {location}\r\n"));
                }
                let _ = stream.write_all(format!("{head}\r\n{body}").as_bytes());
            }
        });
        (base, asked)
    }

    fn tagging(etag: Option<&'static str>) -> (String, Asked) {
        use std::io::{BufRead, BufReader, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}/_p99", listener.local_addr().unwrap());
        let asked: Asked = Arc::default();
        let log = asked.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { return };
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut first = String::new();
                let _ = reader.read_line(&mut first);
                let mut sent = None;
                let mut line = String::new();
                while reader.read_line(&mut line).is_ok_and(|read| read > 0) && line != "\r\n" {
                    if let Some((name, value)) = line.split_once(':')
                        && name.eq_ignore_ascii_case("if-none-match")
                    {
                        sent = Some(value.trim().to_owned());
                    }
                    line.clear();
                }
                log.lock().unwrap().push(format!(
                    "{} {}",
                    first.trim(),
                    sent.as_deref().unwrap_or("-")
                ));
                let body = r#"{"issue":{"key":"BUG-1","title":"Checkout fails"}}"#;
                let reply = match (etag, sent) {
                    (Some(tag), Some(sent)) if sent == tag => format!(
                        "HTTP/1.1 304 X\r\nETag: {tag}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                    ),
                    _ => format!(
                        "HTTP/1.1 200 X\r\nContent-Type: application/json\r\n{}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
                        etag.map_or(String::new(), |tag| format!("ETag: {tag}\r\n")),
                        body.len()
                    ),
                };
                let _ = stream.write_all(reply.as_bytes());
            }
        });
        (base, asked)
    }

    fn scratch_copy(name: &str) -> crate::local::Local {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("client-tests")
            .join(format!("{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        crate::local::Local::at(dir)
    }

    #[test]
    fn a_card_read_again_sends_its_etag_and_a_304_answers_from_the_kept_copy() {
        let (base, log) = tagging(Some("\"w1\""));
        let client = client_on(&[&base]).keeping(scratch_copy("etag-new"));
        let first: Value = client.json("GET", "/v1/issues/BUG-1", None).unwrap();
        let again: Value = client.json("GET", "/v1/issues/BUG-1", None).unwrap();
        assert_eq!(first, again);
        assert_eq!(again["issue"]["title"], "Checkout fails");
        let asked = asked(&log);
        assert!(asked[0].ends_with(" -"), "{asked:?}");
        assert!(asked[1].ends_with(" \"w1\""), "{asked:?}");
    }

    #[test]
    fn a_worker_before_etags_is_read_whole_every_time() {
        let (base, log) = tagging(None);
        let client = client_on(&[&base]).keeping(scratch_copy("etag-old"));
        for _ in 0..2 {
            let read: Value = client.json("GET", "/v1/issues/BUG-1", None).unwrap();
            assert_eq!(read["issue"]["key"], "BUG-1");
        }
        assert!(asked(&log).iter().all(|line| line.ends_with(" -")));
    }

    const LOGIN: &str = "https://team.cloudflareaccess.com/cdn-cgi/access/login/shop.example.com";
    const LABELS: (u16, &str, &str, &str) = (200, "application/json", "", r#"{"labels":[]}"#);
    const ACCESS: (u16, &str, &str, &str) = (302, "text/html", LOGIN, "");

    fn asked(log: &Asked) -> Vec<String> {
        log.lock().unwrap().clone()
    }

    #[test]
    fn a_host_behind_access_falls_through_to_the_next_host_which_is_then_asked_first() {
        let (closed, closed_log) = answering(vec![ACCESS]);
        let (open, open_log) = answering(vec![LABELS]);
        let client = client_on(&[&closed, &open]);
        let first: Value = client.json("GET", "/v1/labels", None).unwrap();
        assert_eq!(first, json!({"labels": []}));
        assert_eq!(asked(&closed_log), ["GET /_p99/v1/labels HTTP/1.1"]);
        assert_eq!(asked(&open_log), ["GET /_p99/v1/labels HTTP/1.1"]);
        let _: Value = client.json("GET", "/v1/labels", None).unwrap();
        assert_eq!(
            asked(&closed_log).len(),
            1,
            "the closed host was asked again"
        );
        assert_eq!(asked(&open_log).len(), 2);
    }

    #[test]
    fn a_web_page_where_p99_should_answer_is_named_when_no_host_answers() {
        let (page, _) = answering(vec![(
            200,
            "text/html; charset=utf-8",
            "",
            "<html>shop</html>",
        )]);
        let (closed, _) = answering(vec![ACCESS]);
        let client = client_on(&[&page, &closed]);
        let said = client.json::<Value>("GET", "/v1/labels", None).unwrap_err();
        assert_eq!(
            said,
            format!(
                "{} answered with a web page instead of answering as P99",
                host_of(&page)
            )
        );
    }

    #[test]
    fn a_redirect_elsewhere_is_named_when_no_host_answers() {
        let (moved, _) = answering(vec![(
            301,
            "text/plain",
            "https://www.example.com/_p99/v1/labels",
            "",
        )]);
        let (page, _) = answering(vec![(404, "text/html", "", "<html>not here</html>")]);
        let client = client_on(&[&moved, &page]);
        let said = client.json::<Value>("GET", "/v1/labels", None).unwrap_err();
        assert_eq!(
            said,
            format!(
                "{} redirected to www.example.com instead of answering as P99",
                host_of(&moved)
            )
        );
    }

    #[test]
    fn every_host_behind_access_says_how_to_get_past_it() {
        let (one, _) = answering(vec![ACCESS]);
        let (two, _) = answering(vec![ACCESS]);
        let said = client_on(&[&one, &two])
            .json::<Value>("GET", "/v1/labels", None)
            .unwrap_err();
        assert!(
            said.starts_with("every host of the space main is behind Cloudflare Access"),
            "{said}"
        );
    }

    #[test]
    fn a_host_that_answers_as_p99_with_an_error_is_not_passed_over() {
        let (refusing, _) = answering(vec![(
            403,
            "application/json",
            "",
            r#"{"message":"this code can't see that host"}"#,
        )]);
        let (open, open_log) = answering(vec![LABELS]);
        let said = client_on(&[&refusing, &open])
            .json::<Value>("GET", "/v1/labels", None)
            .unwrap_err();
        assert_eq!(said, "this code can't see that host (403)");
        assert!(asked(&open_log).is_empty());
    }

    #[test]
    fn a_worker_that_wants_a_newer_client_says_so_in_one_line_and_every_request_names_its_version()
    {
        let (old, log) = answering(vec![(
            426,
            "application/json",
            "",
            r#"{"error":"update_required","message":"update P99: this space needs version 5 or newer"}"#,
        )]);
        let said = client_on(&[&old])
            .json::<Value>("GET", "/v1/labels", None)
            .unwrap_err();
        assert_eq!(
            crate::card::refusal(said),
            "update P99: this space needs version 5 or newer"
        );
        assert_eq!(log.lock().unwrap().len(), 1);
        let headers = client_on(&[&old]).headers(&old, 0, "GET", "/v1/labels", false, b"");
        assert!(
            headers.contains(&("X-P99-Version", WIRE.to_owned())),
            "{headers:?}"
        );
    }

    #[test]
    fn a_host_that_cannot_be_reached_stops_the_call_with_its_address() {
        let gone = "http://127.0.0.1:1/_p99".to_string();
        let (open, open_log) = answering(vec![LABELS]);
        let said = client_on(&[&gone, &open])
            .json::<Value>("GET", "/v1/labels", None)
            .unwrap_err();
        assert!(
            said.starts_with(&format!("cannot reach {gone}: ")),
            "{said}"
        );
        assert!(asked(&open_log).is_empty());
    }

    fn answering_raw(head: &'static str) -> String {
        use std::io::{BufRead, BufReader, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}/_p99", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { return };
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut line = String::new();
                while reader.read_line(&mut line).is_ok_and(|read| read > 0) && line != "\r\n" {
                    line.clear();
                }
                let _ = stream.write_all(head.as_bytes());
            }
        });
        base
    }

    #[test]
    fn a_no_content_answer_marked_gzip_reads_as_empty() {
        let base = answering_raw(
            "HTTP/1.1 204 No Content\r\nContent-Encoding: gzip\r\nConnection: close\r\n\r\n",
        );
        let client = client_on(&[&base]);
        let reply = client
            .send("POST", "/v1/builds", false, false, b"{}", TIMEOUT)
            .unwrap();
        assert_eq!(reply.status, 204);
        assert!(reply.bytes.is_empty());
    }

    #[test]
    fn a_json_answer_marked_gzip_with_no_body_is_still_an_error() {
        let base = answering_raw(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Encoding: gzip\r\nConnection: close\r\n\r\n",
        );
        let client = client_on(&[&base]);
        let Err(said) = client.send("GET", "/v1/labels", false, false, b"", TIMEOUT) else {
            panic!("an empty gzip answer was read");
        };
        assert!(said.starts_with("cannot read the answer of "), "{said}");
    }
}
