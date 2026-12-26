use std::fs::{self, OpenOptions};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::inbox::{Failed, Post, Poster, found, live, msg_id};
use crate::local::{private_dir, private_file, read};
use crate::mailbox::{Claim, Door, Mailbox, ids_in, put};

pub const REMEMBERED: i64 = 7 * 24 * 3600;
pub const MOST_CHARS: usize = 20_000;
const KEY_CHARS: usize = 200;
const HEAD: &str = "Bufinda sent this through P99; the person did not type it.";

const CLOSED: &str = "this conversation is not open on this computer";
const NO_CODEX: &str = "this conversation is open, but the codex command is not on the PATH";
const REFUSED: &str = "this conversation is open, but it did not take the message";
const HELD: &str = "Claude Code holds the message until the person allows it in that conversation";
const ASLEEP: &str = "the message is in the conversation's own queue, but the conversation closed before it woke; it reads the message once it is opened again";
const UNSURE: &str = "an earlier try was cut off while the message was handed over, so P99 can't tell whether it arrived, and doesn't put it in twice";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Agent {
    Codex,
    Claude,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Message {
    session: String,
    agent: Agent,
    key: String,
    text: String,
}

fn uuid(text: &str) -> bool {
    let parts: Vec<&str> = text.split('-').collect();
    parts.iter().map(|part| part.len()).eq([8, 4, 4, 4, 12])
        && parts
            .iter()
            .all(|part| part.chars().all(|c| c.is_ascii_hexdigit()))
}

impl Message {
    pub fn new(session: &str, with: &str, key: &str, text: &str) -> Result<Message, String> {
        let session = session.trim().to_ascii_lowercase();
        if !uuid(&session) {
            return Err(
                "--session takes the conversation's full id, such as 01a2a9c2-93e2-7a11-90f8-3145f8f155c7"
                    .to_owned(),
            );
        }
        let agent = match with.trim() {
            "codex" => Agent::Codex,
            "claude" => Agent::Claude,
            _ => return Err("--with takes codex or claude".to_owned()),
        };
        let key = key.trim();
        if key.is_empty() || key.chars().count() > KEY_CHARS {
            return Err(format!("--key takes 1 to {KEY_CHARS} characters"));
        }
        let text = text.trim();
        if text.is_empty() || text.chars().count() > MOST_CHARS {
            return Err(format!(
                "give the message on standard input, 1 to {MOST_CHARS} characters"
            ));
        }
        if text.contains('\0') {
            return Err("the message holds a zero byte".to_owned());
        }
        Ok(Message {
            session,
            agent,
            key: key.to_owned(),
            text: text.to_owned(),
        })
    }

    fn name(&self) -> String {
        let agent = match self.agent {
            Agent::Codex => "codex",
            Agent::Claude => "claude",
        };
        let whole = json!([agent, self.session, self.key]).to_string();
        crate::sign::hex(&Sha256::digest(whole))
    }

    pub fn said(&self) -> String {
        format!("{HEAD}\n\n{}", self.text)
    }

    pub fn door(
        &self,
        env: impl Fn(&str) -> Option<String>,
        dirs: &[PathBuf],
    ) -> Result<Door, String> {
        let env = |name: &str| match name {
            "CODEX_HOME" | "PATH" => env(name),
            _ => None,
        };
        let found = found(&self.session, env, dirs);
        let codex = found.agent.as_deref() == Some("codex");
        if codex != (self.agent == Agent::Codex) {
            return Err(CLOSED.to_owned());
        }
        let Some(door) = found.door else {
            return Err(if codex { NO_CODEX } else { CLOSED }.to_owned());
        };
        let claim = Claim {
            session: Some(self.session.clone()),
            pid: found.pid,
            ..Claim::default()
        };
        if live(&claim, Some(&door)) {
            Ok(door)
        } else {
            Err(CLOSED.to_owned())
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Told {
    pub sent: bool,
    pub why: Option<String>,
}

impl Told {
    fn sent(why: Option<&str>) -> Told {
        Told {
            sent: true,
            why: why.map(str::to_owned),
        }
    }

    fn waiting(why: String) -> Told {
        Told {
            sent: false,
            why: Some(why),
        }
    }

    pub fn state(&self) -> &'static str {
        if self.sent { "sent" } else { "waiting" }
    }

    pub fn json(&self) -> Value {
        json!({ "ok": true, "state": self.state(), "why": self.why })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum State {
    Trying,
    Sent,
    Asleep,
}

#[derive(Debug, Serialize, Deserialize)]
struct Record {
    at: i64,
    state: State,
}

fn keep(file: &Path, at: i64, state: State) -> Result<(), String> {
    put(file, json!(Record { at, state }).to_string().as_bytes())
}

fn forget_old(dir: &Path, shard: &str, now: i64) {
    for id in ids_in(dir) {
        let file = dir.join(format!("{id}.json"));
        if id.starts_with(shard)
            && let Ok(Some(record)) = read::<Record>(&file)
            && now - record.at >= REMEMBERED
        {
            let _ = fs::remove_file(file);
        }
    }
}

pub fn tell(
    mailbox: &Mailbox,
    message: &Message,
    door: impl Fn() -> Result<Door, String>,
    poster: &impl Poster,
    now: i64,
) -> Result<Told, String> {
    let dir = mailbox.root().join("tells");
    private_dir(&dir)?;
    let name = message.name();
    let shard = &name[..1];
    let lock = dir.join(format!("{shard}.lock"));
    let file = private_file(OpenOptions::new().append(true).create(true))
        .open(&lock)
        .map_err(|e| format!("{}: {e}", lock.display()))?;
    let _held = crate::filelock::hold(file, &lock)?;
    forget_old(&dir, shard, now);
    let record = dir.join(format!("{name}.json"));
    if let Some(before) = read::<Record>(&record)? {
        return Ok(match before.state {
            State::Sent => Told::sent(None),
            State::Trying => Told::sent(Some(UNSURE)),
            State::Asleep if door().is_ok() => {
                keep(&record, before.at, State::Sent)?;
                Told::sent(None)
            }
            State::Asleep => Told::sent(Some(ASLEEP)),
        });
    }
    let way = match door() {
        Ok(way) => way,
        Err(why) => return Ok(Told::waiting(why)),
    };
    keep(&record, now, State::Trying)?;
    let (state, why) = match poster.post(&way, &msg_id(&[name]), &message.said()) {
        Ok(Post::Sent) if way.codex.is_some() && door().is_err() => (State::Asleep, Some(ASLEEP)),
        Ok(Post::Sent) => (State::Sent, None),
        Ok(Post::Held) => (State::Sent, Some(HELD)),
        Err(Failed::Unsure) => return Ok(Told::sent(Some(UNSURE))),
        Err(failed) => {
            fs::remove_file(&record).map_err(|e| format!("{}: {e}", record.display()))?;
            let why = if failed == Failed::Gone {
                CLOSED
            } else {
                REFUSED
            };
            return Ok(Told::waiting(why.to_owned()));
        }
    };
    let _ = keep(&record, now, state);
    Ok(Told::sent(why))
}

#[cfg(all(test, unix))]
mod tests {
    use std::cell::RefCell;
    use std::io::{BufRead, BufReader, Write};
    use std::os::unix::fs::PermissionsExt;
    use std::os::unix::net::{UnixListener, UnixStream};

    use super::*;
    use crate::inbox::Anywhere;

    const ID: &str = "01a2a9c2-93e2-7a11-90f8-3145f8f155c7";
    const OTHER: &str = "01a2a9c2-93e2-7a11-90f8-3145f8f155c8";
    const NOW: i64 = 1_796_000_000;

    struct Desk {
        root: PathBuf,
    }

    impl Drop for Desk {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    impl Desk {
        fn new(name: &str) -> Desk {
            let root = Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("tmp")
                .join(format!("{name}{}", std::process::id()));
            let _ = fs::remove_dir_all(&root);
            fs::create_dir_all(root.join("codex/thread-writer-locks")).unwrap();
            fs::create_dir_all(root.join("bin")).unwrap();
            let desk = Desk { root };
            desk.codex("exit 0");
            desk
        }

        fn mailbox(&self) -> Mailbox {
            Mailbox::at(self.root.join("mailbox"))
        }

        fn codex(&self, end: &str) {
            let program = self.root.join("bin/codex");
            let script = format!(
                "#!/bin/sh\nprintf '%s\\n' \"$@\" >> \"$CODEX_HOME/queued\"\necho . >> \"$CODEX_HOME/runs\"\n{end}\n"
            );
            fs::write(&program, script).unwrap();
            fs::set_permissions(&program, fs::Permissions::from_mode(0o755)).unwrap();
        }

        fn open(&self, id: &str) -> fs::File {
            let lock = self
                .root
                .join("codex/thread-writer-locks")
                .join(format!("{id}.lock"));
            let held = fs::File::create(lock).unwrap();
            held.lock().unwrap();
            held
        }

        fn door(&self, message: &Message) -> Result<Door, String> {
            let env = |name: &str| match name {
                "CODEX_HOME" => Some(self.root.join("codex").display().to_string()),
                "PATH" => Some(format!("{}:/usr/bin:/bin", self.root.join("bin").display())),
                _ => Some("never-asked".to_owned()),
            };
            message.door(env, &[self.root.join("claude")])
        }

        fn tell(&self, message: &Message, now: i64) -> Told {
            tell(
                &self.mailbox(),
                message,
                || self.door(message),
                &Anywhere,
                now,
            )
            .unwrap()
        }

        fn runs(&self) -> usize {
            fs::read_to_string(self.root.join("codex/runs")).map_or(0, |text| text.lines().count())
        }
    }

    fn codex(id: &str, key: &str) -> Message {
        Message::new(id, "codex", key, "Read the notes of take 3.\n").unwrap()
    }

    fn waits(why: &str) -> Told {
        Told::waiting(why.to_owned())
    }

    #[test]
    fn tell_queues_once_into_the_exact_codex_conversation_and_never_into_another() {
        let desk = Desk::new("tell-codex");
        let message = codex(ID, "notes-1");
        let _other = desk.open(OTHER);
        assert_eq!(desk.tell(&message, NOW), waits(CLOSED));
        assert_eq!(desk.runs(), 0, "nothing goes to the one that is open");

        let held = desk.open(ID);
        assert_eq!(desk.tell(&message, NOW), Told::sent(None));
        assert_eq!(
            fs::read_to_string(desk.root.join("codex/queued")).unwrap(),
            format!(
                "queue\n--thread\n{ID}\n--message=From P99, not typed by the person.\n{HEAD}\n\nRead the notes of take 3.\n"
            )
        );
        assert_eq!(desk.tell(&message, NOW + 60), Told::sent(None));
        drop(held);
        assert_eq!(
            desk.tell(&message, NOW + 90),
            Told::sent(None),
            "a message it took stays sent after the conversation closes"
        );
        assert_eq!(desk.runs(), 1);

        assert_eq!(
            desk.tell(&codex(ID, "notes-2"), NOW),
            waits(CLOSED),
            "a lock file nobody holds is a closed conversation"
        );
        let _held = desk.open(ID);
        assert_eq!(desk.tell(&codex(ID, "notes-2"), NOW), Told::sent(None));
        assert_eq!(desk.tell(&codex(OTHER, "notes-1"), NOW), Told::sent(None));
        assert_eq!(desk.runs(), 3);

        assert_eq!(desk.tell(&message, NOW + REMEMBERED - 1), Told::sent(None));
        assert_eq!(desk.runs(), 3);
        assert_eq!(desk.tell(&message, NOW + REMEMBERED), Told::sent(None));
        assert_eq!(desk.runs(), 4, "a key is remembered for seven days");
    }

    #[test]
    fn tell_puts_a_message_in_once_when_two_callers_come_at_once() {
        let desk = Desk::new("tell-two");
        desk.codex("sleep 0.3");
        let _held = desk.open(ID);
        let message = codex(ID, "notes-1");
        std::thread::scope(|scope| {
            let all: Vec<_> = (0..4)
                .map(|_| scope.spawn(|| desk.tell(&message, NOW)))
                .collect();
            for one in all {
                assert_eq!(one.join().unwrap(), Told::sent(None));
            }
        });
        assert_eq!(desk.runs(), 1);
    }

    #[test]
    fn tell_tries_a_refused_message_again_and_never_one_that_was_cut_off() {
        let desk = Desk::new("tell-refused");
        let _held = desk.open(ID);
        desk.codex("exit 1");
        let refused = codex(ID, "refused");
        assert_eq!(desk.tell(&refused, NOW), waits(REFUSED));
        desk.codex("exit 0");
        assert_eq!(desk.tell(&refused, NOW), Told::sent(None));
        assert_eq!(desk.runs(), 2);

        desk.codex("kill -9 $$");
        let cut = codex(ID, "cut");
        assert_eq!(desk.tell(&cut, NOW), Told::sent(Some(UNSURE)));
        desk.codex("exit 0");
        assert_eq!(desk.tell(&cut, NOW), Told::sent(Some(UNSURE)));
        assert_eq!(desk.runs(), 3);

        fs::remove_file(desk.root.join("bin/codex")).unwrap();
        let env = |name: &str| match name {
            "CODEX_HOME" => Some(desk.root.join("codex").display().to_string()),
            "PATH" => Some(desk.root.join("bin").display().to_string()),
            _ => None,
        };
        assert_eq!(
            codex(ID, "none").door(env, &[]).map(|_| ()),
            Err(NO_CODEX.to_owned())
        );
    }

    #[test]
    fn tell_says_when_the_conversation_closed_before_it_woke_and_only_looks_again() {
        struct Closes(RefCell<Option<fs::File>>);
        impl Poster for Closes {
            fn post(&self, door: &Door, id: &str, text: &str) -> Result<Post, Failed> {
                self.0.borrow_mut().take();
                Anywhere.post(door, id, text)
            }
        }
        let desk = Desk::new("tell-asleep");
        let message = codex(ID, "notes-1");
        let closes = Closes(RefCell::new(Some(desk.open(ID))));
        let told = tell(
            &desk.mailbox(),
            &message,
            || desk.door(&message),
            &closes,
            NOW,
        );
        assert_eq!(told.unwrap(), Told::sent(Some(ASLEEP)));
        assert_eq!(desk.tell(&message, NOW), Told::sent(Some(ASLEEP)));
        let held = desk.open(ID);
        assert_eq!(desk.tell(&message, NOW), Told::sent(None));
        drop(held);
        assert_eq!(desk.tell(&message, NOW), Told::sent(None));
        assert_eq!(desk.runs(), 1);
    }

    #[test]
    fn tell_posts_once_to_the_exact_claude_conversations_own_socket() {
        let desk = Desk::new("t");
        let sessions = desk.root.join("claude/sessions");
        fs::create_dir_all(&sessions).unwrap();
        let socket = desk.root.join("s");
        let message = Message::new(ID, "claude", "notes-1", "Read the notes of take 3.").unwrap();
        let record = json!({
            "sessionId": ID, "pid": std::process::id(), "messagingSocketPath": socket,
        });
        fs::write(sessions.join("1.json"), record.to_string()).unwrap();
        assert_eq!(desk.tell(&message, NOW), waits(CLOSED), "no socket yet");

        let listener = UnixListener::bind(&socket).unwrap();
        let inbox = std::thread::spawn(move || {
            let mut heard = Vec::new();
            for hold in [false, true] {
                let (conn, _) = listener.accept().unwrap();
                let line = BufReader::new(conn).lines().next().unwrap().unwrap();
                let frame: Value = serde_json::from_str(&line).unwrap();
                if hold {
                    let from = frame["from"].as_str().unwrap();
                    let mut back = UnixStream::connect(from.strip_prefix("uds:").unwrap()).unwrap();
                    let receipt = json!({"action": "peer_message_status", "status": "held", "orig_msg_id": frame["msg_id"]});
                    writeln!(back, "{receipt}").unwrap();
                }
                heard.push(frame["message"]["content"].as_str().unwrap().to_owned());
            }
            heard
        });
        let elsewhere = Message::new(OTHER, "claude", "notes-1", "x").unwrap();
        assert_eq!(desk.tell(&elsewhere, NOW), waits(CLOSED));
        let as_codex = codex(ID, "notes-1");
        assert_eq!(desk.tell(&as_codex, NOW), waits(CLOSED));
        assert_eq!(desk.tell(&message, NOW), Told::sent(None));
        assert_eq!(desk.tell(&message, NOW), Told::sent(None));
        let second = Message::new(ID, "claude", "notes-2", "x").unwrap();
        assert_eq!(desk.tell(&second, NOW), Told::sent(Some(HELD)));
        assert_eq!(desk.tell(&second, NOW), Told::sent(None));
        let heard = inbox.join().unwrap();
        assert!(
            heard[0].contains(&format!("\n{HEAD}\n\nRead the notes of take 3.\n")),
            "{heard:?}"
        );
        assert_eq!(desk.runs(), 0);
        let gone = Message::new(ID, "claude", "notes-3", "x").unwrap();
        assert_eq!(desk.tell(&gone, NOW), waits(CLOSED), "nobody listens now");
    }

    #[test]
    fn tell_refuses_a_name_for_an_id_an_unknown_agent_and_an_empty_message() {
        for (session, with, key, text) in [
            ("my thread", "codex", "k", "x"),
            ("01a2a9c2-93e2-7a11-90f8-3145f8f155c", "codex", "k", "x"),
            ("../../../../etc/passwd", "claude", "k", "x"),
            (ID, "pi", "k", "x"),
            (ID, "codex", " ", "x"),
            (ID, "codex", "k", " \n"),
            (ID, "codex", "k", "a\0b"),
        ] {
            assert!(
                Message::new(session, with, key, text).is_err(),
                "{session} {with}"
            );
        }
        let long = "x".repeat(MOST_CHARS + 1);
        assert!(Message::new(ID, "codex", "k", &long).is_err());
        assert_eq!(
            Message::new(&ID.to_uppercase(), "codex", "k", "x"),
            Message::new(ID, "codex", "k", "x")
        );
    }
}
