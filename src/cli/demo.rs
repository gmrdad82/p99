use serde_json::{Value, json};

use p99::api::{
    BlockView, BoardQuery, CardEdit, CardRef, CardSummary, Core, MoveTo, NewCard, NewComment,
    NewReport,
};
use p99::demo::Card;

use crate::cli::{Command, Global, PeopleArgs, ProjectsAction, ProjectsArgs, SpacesArgs, named};
use crate::wire::{
    self, Assignee, Attachment, Author, Code, Comment, Event, Giver, Grant, Issue, Landing, Member,
    PageRef, Person, Reached, Reaction, Summary, Thread, print_json,
};

use super::card::{CardAction, CardArgs, CardsArgs};

pub const SAVED: &str = "sample data: nothing is saved";

pub struct Demo {
    core: Core,
}

impl Default for Demo {
    fn default() -> Demo {
        Demo::new()
    }
}

fn status_of(lane: &str) -> String {
    lane.to_owned()
}

impl Demo {
    pub fn new() -> Demo {
        Demo {
            core: Core::sample(p99::demo::Demo::bare()),
        }
    }

    pub fn core(&self) -> &Core {
        &self.core
    }

    fn sample(&self) -> &p99::demo::Demo {
        self.core.demo().expect("a core opened on the sample data")
    }

    pub fn email(&self) -> String {
        self.core.signed_in().unwrap_or_default()
    }

    pub fn space(&self, global: &Global) -> Result<String, String> {
        let spaces = self.core.spaces();
        match named(global) {
            Some(wanted) if spaces.iter().any(|s| s.slug == wanted) => Ok(wanted.to_owned()),
            Some(wanted) => Err(format!(
                "the sample data has no space {wanted}; it holds {}",
                spaces
                    .iter()
                    .map(|s| s.slug.as_str())
                    .collect::<Vec<_>>()
                    .join(", ")
            )),
            None => Ok(spaces.first().map(|s| s.slug.clone()).unwrap_or_default()),
        }
    }

    fn email_of(&self, username: &str) -> String {
        if Some(username) == self.core.me().first().and_then(|m| m.username.as_deref()) {
            return self.email();
        }
        self.core
            .codes(&self.core.spaces()[0].slug)
            .unwrap_or_default()
            .into_iter()
            .find(|c| c.username.as_deref() == Some(username))
            .map_or_else(|| format!("{username}@example.com"), |c| c.email)
    }

    fn name_of(&self, space: &str, username: &str) -> String {
        self.core
            .people(space)
            .unwrap_or_default()
            .into_iter()
            .find(|p| p.username == username)
            .map_or_else(|| username.to_owned(), |p| p.name)
    }

    fn label(&self, lane: &str) -> String {
        p99::card::Lane::parse(lane).map_or_else(|| lane.to_owned(), |l| l.name().to_owned())
    }

    fn issue(&self, id: i64, card: &Card) -> Issue {
        let url = card.page.clone().unwrap_or_default();
        let path = url
            .split_once("://")
            .and_then(|(_, rest)| rest.find('/').map(|at| rest[at..].to_owned()))
            .unwrap_or_default();
        let updated = card
            .last
            .as_ref()
            .map_or_else(|| card.created_at.clone(), |l| l.1.clone());
        Issue {
            id,
            key: card.key.clone(),
            kind: card.kind.clone(),
            status: status_of(&card.lane),
            label: Some(self.label(&card.lane)),
            resolution: (card.lane == "done").then(|| "fixed".to_owned()),
            project: Some(card.project.clone()),
            title: card.title.clone(),
            page: PageRef {
                url,
                path,
                title: String::new(),
            },
            reporter: json!({
                "email": self.email_of(&card.reporter),
                "name": self.name_of(&card.space, &card.reporter),
                "agent": card.agent,
                "via": card.via,
            }),
            assignee: card.assignee.as_deref().map(Assignee::new),
            mark: card.mark.clone(),
            due: card.due.clone(),
            overdue: card
                .due
                .as_deref()
                .is_some_and(|d| d < self.sample().clock().today().as_str() && card.lane != "done"),
            created_at: card.created_at.clone(),
            closed_at: card.done_at.clone().filter(|_| card.lane == "done"),
            updated_at: updated,
            body: card.body.clone(),
            comments: card.comments.len() as i64,
            attachments: card.files.len() as i64,
            landing: Landing {
                branch: false,
                hosts: card
                    .landed
                    .iter()
                    .map(|l| Reached {
                        host: l.host.clone(),
                        at: l.at.clone(),
                        sha: l.sha.clone(),
                        version: l.version.clone(),
                    })
                    .collect(),
            },
            ..Issue::default()
        }
    }

    fn cards_of(&self, space: Option<&str>) -> Vec<(i64, Card)> {
        self.sample()
            .state()
            .cards
            .iter()
            .enumerate()
            .filter(|(_, c)| space.is_none_or(|s| c.space == s))
            .map(|(at, c)| (at as i64 + 1, c.clone()))
            .collect()
    }

    pub fn list(&self, space: Option<&str>) -> Vec<Summary> {
        self.cards_of(space)
            .iter()
            .map(|(id, card)| {
                let mut summary = summary_of(&self.issue(*id, card));
                summary.space = space.is_none().then(|| card.space.clone());
                summary
            })
            .collect()
    }

    fn find(&self, space: &str, key: &str) -> Result<(i64, Card), String> {
        let key = key.trim();
        let number = key
            .trim_start_matches('#')
            .parse::<i64>()
            .ok()
            .or_else(|| wire::item_number(key))
            .ok_or_else(|| format!("{key} is not a card key; try BUG-12 or 12"))?;
        self.cards_of(Some(space))
            .into_iter()
            .find(|(_, c)| wire::item_number(&c.key) == Some(number))
            .ok_or_else(|| format!("the sample space {space} has no card {key}"))
    }

    pub fn thread(&self, space: &str, key: &str) -> Result<Thread, String> {
        let (id, card) = self.find(space, key)?;
        let people = self.core.people(space).unwrap_or_default();
        let author = |username: &str, agent: bool| Author {
            email: self.email_of(username),
            name: self.name_of(space, username),
            manager: people
                .iter()
                .any(|p| p.username == username && p.role == "owner"),
            agent,
            via: agent.then(|| "runner".to_owned()),
            username: Some(username.to_owned()),
        };
        let mut events = vec![Event {
            actor: Some(self.email_of(&card.reporter)),
            actor_name: Some(self.name_of(space, &card.reporter)),
            agent: card.agent,
            via: card.via.clone(),
            kind: "created".into(),
            detail: Value::Null,
            at: card.created_at.clone(),
            by: None,
        }];
        events.extend(card.events.iter().map(|e| Event {
            actor: Some(self.email_of(&e.who)),
            actor_name: Some(self.name_of(space, &e.who)),
            agent: e.agent,
            via: e.agent.then(|| "runner".to_owned()),
            kind: e.kind.clone(),
            detail: e.detail.clone(),
            at: e.at.clone(),
            by: None,
        }));
        events.sort_by(|a, b| a.at.cmp(&b.at));
        Ok(Thread {
            issue: self.issue(id, &card),
            comments: card
                .comments
                .iter()
                .map(|c| Comment {
                    id: c.id,
                    client_uid: format!("sample-{}", c.id),
                    author: author(&c.who, c.agent),
                    body: c.body.clone(),
                    internal: c.internal,
                    created_at: c.at.clone(),
                    attachments: c.files.clone(),
                    parent_id: c.parent,
                    mentions: Vec::new(),
                    reactions: c
                        .reactions
                        .iter()
                        .map(|r| Reaction {
                            emoji: r.emoji.clone(),
                            count: r.count,
                            mine: r.mine,
                            by: r
                                .by
                                .iter()
                                .map(|name| Giver {
                                    name: Some(name.clone()),
                                    ..Giver::default()
                                })
                                .collect(),
                        })
                        .collect(),
                })
                .collect(),
            attachments: card
                .files
                .iter()
                .map(|f| Attachment {
                    id: f.id,
                    client_uid: format!("sample-file-{}", f.id),
                    role: f.role.clone(),
                    name: f.name.clone(),
                    content_type: f.content_type.clone(),
                    bytes: f.bytes,
                    comment_id: f.comment,
                    created_at: f.at.clone(),
                    ..Attachment::default()
                })
                .collect(),
            events,
            people: people
                .iter()
                .map(|p| Member {
                    username: p.username.clone(),
                    name: p.name.clone(),
                    manager: p.role == "owner",
                    role: None,
                    projects: None,
                    avatar: None,
                })
                .collect(),
            url: Some(format!("https://p99.{space}.example.com/{}", card.key)),
        })
    }

    pub fn codes(&self, space: &str) -> Vec<Code> {
        let me = self.email();
        self.core
            .codes(space)
            .unwrap_or_default()
            .into_iter()
            .map(|c| Code {
                id: c.id,
                name: c.name,
                email: c.email,
                grant: Some(Grant {
                    space: c.projects.is_none(),
                    projects: c.projects.unwrap_or_default(),
                }),
                manager: c.role == p99::one_board::Role::Owner,
                role: Some(c.role),
                hint: format!("{:04x}", 0x3a9f + c.id * 0x1d3),
                created_at: c.created_at,
                created_by: me.clone(),
                revoked_at: (c.state == "revoked")
                    .then(|| c.last_used_at.clone().unwrap_or_default()),
                last_used_at: c.last_used_at,
                ..Code::default()
            })
            .collect()
    }

    fn card_of(&self, summary: &CardSummary, extra: Value) -> Option<p99::card::Card> {
        let detail = self
            .core
            .card(&card_ref(&summary.space, &summary.key))
            .ok()?;
        let mut value = json!({
            "key": summary.key,
            "kind": summary.kind,
            "project": summary.project,
            "status": summary.lane,
            "label": self.label(&summary.lane),
            "lane": null,
            "title": summary.title,
            "mark": summary.mark,
            "reporter": {"name": detail.filed_by.as_ref().map(|p| p.name.clone()), "username": detail.filed_by.as_ref().and_then(|p| p.username.clone()), "agent": detail.filed_by.as_ref().is_some_and(|p| p.agent)},
            "created_at": detail.created_at,
            "changed_at": detail.updated_at,
            "changed_by": summary.last.as_ref().map_or_else(|| json!({"name": detail.filed_by.as_ref().map(|p| p.name.clone()), "username": detail.filed_by.as_ref().and_then(|p| p.username.clone())}), |l| json!({"name": l.name, "username": l.username, "agent": l.agent})),
            "comments": detail.comments.len(),
            "due": summary.due,
            "overdue": summary.overdue,
            "handling": summary.handling,
        });
        if let (Some(into), Some(more)) = (value.as_object_mut(), extra.as_object()) {
            into.extend(more.clone());
        }
        serde_json::from_value(value).ok()
    }

    pub fn waiting(&self) -> p99::one_board::Waiting {
        let cards: Vec<p99::card::Card> = self
            .core
            .waiting()
            .unwrap_or_default()
            .iter()
            .filter_map(|w| {
                self.card_of(
                    &w.card,
                    json!({"reason": w.reason, "ask": w.ask, "pinned": w.pinned, "pinned_at": w.pinned_at}),
                )
            })
            .collect();
        p99::one_board::Waiting {
            count: cards.len() as u64,
            cards,
        }
    }
}

fn card_ref(space: &str, key: &str) -> CardRef {
    CardRef {
        space: space.to_owned(),
        key: key.trim().to_owned(),
    }
}

fn line(card: &CardSummary) -> String {
    let mut line = format!(
        "{:<8} {:<11} {:<12} {}{}",
        card.key,
        card.lane,
        card.project.as_deref().unwrap_or_default(),
        match card.mark.as_deref() {
            Some("check") => "✓ ",
            Some("cross") => "✗ ",
            _ => "",
        },
        card.title
    );
    if let Some(who) = &card.assignee {
        line.push_str(&format!("  @{who}"));
    }
    if let Some(day) = &card.due {
        line.push_str(&format!("  {}", super::due_text(day, card.overdue)));
    }
    line
}

impl Demo {
    fn summary(&self, space: &str, key: &str) -> Result<CardSummary, String> {
        self.core
            .card(&card_ref(space, key))
            .map(|d| d.summary)
            .map_err(|e| e.message)
    }

    fn said(&self, global: &Global, space: &str, key: &str, what: &str) -> Result<(), String> {
        let card = self.summary(space, key)?;
        if global.json {
            return print_json(&json!({"sample": true, "said": what, "card": card}));
        }
        println!("{what} ({SAVED})");
        println!("{}", line(&card));
        Ok(())
    }

    fn said_each(
        &self,
        global: &Global,
        space: &str,
        done: &[(String, String)],
    ) -> Result<(), String> {
        if let [(key, what)] = done {
            return self.said(global, space, key, what);
        }
        if global.json {
            let all = done
                .iter()
                .map(|(key, what)| {
                    Ok(json!({"sample": true, "said": what, "card": self.summary(space, key)?}))
                })
                .collect::<Result<Vec<_>, String>>()?;
            return print_json(&all);
        }
        for (key, what) in done {
            println!("{what} ({SAVED})");
            println!("{}", line(&self.summary(space, key)?));
        }
        Ok(())
    }

    fn real(&self, space: &str, key: &str) -> Result<String, String> {
        let (_, card) = self.find(space, key)?;
        Ok(card.key)
    }
}

fn text_of(
    text: &Option<String>,
    file: &Option<std::path::PathBuf>,
) -> Result<Option<String>, String> {
    match (text, file) {
        (Some(text), _) => super::text_arg(text).map(Some),
        (None, Some(file)) => std::fs::read_to_string(file)
            .map(Some)
            .map_err(|e| format!("cannot read {}: {e}", file.display())),
        (None, None) => Ok(None),
    }
}

pub fn run(command: Command, global: &Global) -> Result<(), String> {
    let demo = Demo::new();
    let space = demo.space(global)?;
    let core = demo.core();
    let err = |e: p99::api::CoreError| e.message;
    let config = crate::config::Config::default();
    match command {
        Command::Spaces(SpacesArgs { action: None }) => spaces(&demo, global),
        Command::List(a) => super::list(&config, global, &a),
        Command::Show(a) => super::show(&config, global, &a),
        Command::Card(CardArgs {
            action: CardAction::Show(a),
        }) => super::show(
            &config,
            global,
            &super::ShowArgs {
                key: a.key,
                order: a.order,
            },
        ),
        Command::Invites(a) if a.action.is_none() => super::invites(&config, global, &a),
        Command::Cards(a) => cards(&demo, global, &space, &a),
        Command::Board(a) => board(&demo, global, &space, &a),
        Command::People(PeopleArgs { action: None }) => {
            let people = core.people(&space).map_err(err)?;
            if global.json {
                return print_json(&json!({"space": space, "people": people}));
            }
            for p in people {
                println!("@{:<10} {:<16} {}", p.username, p.name, p.role);
            }
            Ok(())
        }
        Command::Projects(ProjectsArgs { action: None }) => {
            let projects = core.projects(&space).map_err(err)?;
            if global.json {
                return print_json(&json!({"space": space, "projects": projects}));
            }
            for p in projects {
                let archived = if p.archived { "  archived" } else { "" };
                println!("{:<20} {:>3} open{archived}", p.name, p.cards);
            }
            Ok(())
        }
        Command::Projects(ProjectsArgs {
            action: Some(ProjectsAction::Archive { name } | ProjectsAction::Unarchive { name }),
        }) => {
            let archived = !core
                .projects(&space)
                .map_err(err)?
                .iter()
                .any(|p| p.name == name && p.archived);
            core.archive_project(&space, &name, archived).map_err(err)?;
            let what = if archived { "archived" } else { "brought back" };
            if global.json {
                return print_json(
                    &json!({"sample": true, "said": format!("{what} {name}"), "projects": core.projects(&space).map_err(err)?}),
                );
            }
            println!("{what} {name} ({SAVED})");
            Ok(())
        }
        Command::Projects(ProjectsArgs {
            action: Some(ProjectsAction::Order { names, reset }),
        }) => {
            let names = if reset { Vec::new() } else { names };
            core.set_project_order(&space, &names).map_err(err)?;
            let projects = core.projects(&space).map_err(err)?;
            if global.json {
                return print_json(&json!({"sample": true, "projects": projects}));
            }
            println!(
                "{} ({SAVED})",
                projects
                    .iter()
                    .map(|p| p.name.as_str())
                    .collect::<Vec<_>>()
                    .join(", ")
            );
            Ok(())
        }
        Command::Queue(_) => {
            if global.json {
                return print_json(&json!({"writes": []}));
            }
            println!("nothing waits: the sample data sends nothing");
            Ok(())
        }
        Command::Card(CardArgs {
            action: CardAction::New(a),
        }) => {
            let body = super::card::optional_text(&a.body)?.unwrap_or_default();
            let uid = core
                .new_card(&NewCard {
                    space: space.clone(),
                    project: a.project.clone(),
                    kind: a.kind.clone(),
                    title: a.title.clone(),
                    body,
                })
                .map_err(err)?;
            let key = demo
                .list(Some(&space))
                .into_iter()
                .filter(|s| s.reporter.email == demo.email() && s.title == a.title.trim())
                .map(|s| s.key)
                .next()
                .ok_or_else(|| format!("the sample card {uid} was not filed"))?;
            demo.said(global, &space, &key, &format!("filed {key}"))
        }
        Command::Card(CardArgs {
            action: CardAction::Comment(a),
        }) => {
            let key = demo.real(&space, &a.key)?;
            core.comment(
                &card_ref(&space, &key),
                &NewComment {
                    body: super::text_arg(&a.text)?,
                    parent: a.reply,
                    internal: a.internal,
                },
            )
            .map_err(err)?;
            demo.said(global, &space, &key, &format!("commented on {key}"))
        }
        Command::Card(CardArgs {
            action: CardAction::Status(a),
        }) => {
            let lane = p99::card::Lane::parse(&a.status)
                .or_else(|| {
                    p99::card::Lane::EVERY
                        .into_iter()
                        .find(|l| l.name().eq_ignore_ascii_case(a.status.trim()))
                })
                .ok_or_else(|| {
                    format!(
                        "{} is not a lane the sample data moves to: new, planned, in-progress, validating, releasing or done",
                        a.status
                    )
                })?;
            let note = super::card::optional_text(&a.note)?;
            for raw in &a.keys {
                let key = demo.real(&space, raw)?;
                let card = card_ref(&space, &key);
                core.move_card(
                    &card,
                    &MoveTo {
                        lane: lane.word().to_owned(),
                        note: note.clone(),
                        ..MoveTo::default()
                    },
                )
                .map_err(err)?;
                if let Some(mark) = a.mark {
                    core.set_mark(&card, Some(mark.word()), note.as_deref())
                        .map_err(err)?;
                }
                demo.said(
                    global,
                    &space,
                    &key,
                    &format!("moved {key} to {}", lane.name()),
                )?;
            }
            Ok(())
        }
        Command::Card(CardArgs {
            action: CardAction::Move(a),
        }) => {
            let lane =
                p99::card::Lane::parse(&a.to).ok_or_else(|| format!("{} is not a lane", a.to))?;
            for raw in &a.keys {
                let key = demo.real(&space, raw)?;
                core.move_card(
                    &card_ref(&space, &key),
                    &MoveTo {
                        lane: lane.word().to_owned(),
                        before: a.before.clone(),
                        after: a.after.clone(),
                        note: None,
                    },
                )
                .map_err(err)?;
                demo.said(
                    global,
                    &space,
                    &key,
                    &format!("moved {key} to {}", lane.name()),
                )?;
            }
            Ok(())
        }
        Command::Card(CardArgs {
            action: CardAction::Link(a),
        }) => {
            let key = demo.real(&space, &a.key)?;
            core.add_link(&card_ref(&space, &key), &a.reference)
                .map_err(err)?;
            demo.said(
                global,
                &space,
                &key,
                &format!("linked {key} to {}", a.reference),
            )
        }
        Command::Assign(a) => {
            let (keys, who) = a.split()?;
            let mut done = Vec::new();
            for raw in keys {
                let key = demo.real(&space, raw)?;
                core.assign(&card_ref(&space, &key), who.as_deref())
                    .map_err(err)?;
                let what = match &who {
                    Some(who) => format!("assigned {key} to @{who}"),
                    None => format!("unassigned {key}"),
                };
                done.push((key, what));
            }
            demo.said_each(global, &space, &done)
        }
        Command::React(a) => {
            let key = demo.real(&space, &a.key)?;
            core.react(&card_ref(&space, &key), a.comment, &a.emoji, !a.off)
                .map_err(err)?;
            let what = if a.off { "took back" } else { "reacted" };
            demo.said(
                global,
                &space,
                &key,
                &format!("{what} {} on comment {}", a.emoji, a.comment),
            )
        }
        Command::Dismiss(a) => {
            let key = demo.real(&space, &a.key)?;
            let card = card_ref(&space, &key);
            if a.off {
                core.undismiss(&card).map_err(err)?;
            } else {
                core.dismiss(&card).map_err(err)?;
            }
            let what = if a.off {
                "took back the dismissal of"
            } else {
                "dismissed"
            };
            demo.said(global, &space, &key, &format!("{what} {key}"))
        }
        Command::Pin(a) => {
            let key = demo.real(&space, &a.key)?;
            core.pin(&card_ref(&space, &key), !a.off).map_err(err)?;
            let what = if a.off { "unpinned" } else { "pinned" };
            demo.said(global, &space, &key, &format!("{what} {key}"))
        }
        Command::Mark(a) => {
            let note = super::card::optional_text(&a.note)?;
            let mut done = Vec::new();
            for raw in &a.keys {
                let key = demo.real(&space, raw)?;
                core.set_mark(
                    &card_ref(&space, &key),
                    Some(a.mark.as_str()),
                    note.as_deref(),
                )
                .map_err(err)?;
                let what = match a.mark.as_str() {
                    "none" => format!("cleared the mark of {key}"),
                    mark => format!("marked {key} {mark}"),
                };
                done.push((key, what));
            }
            demo.said_each(global, &space, &done)
        }
        Command::Edit(a) => {
            if a.keys.len() > 1
                && (a.title.is_some()
                    || a.text.is_some()
                    || a.text_file.is_some()
                    || a.project.is_some())
            {
                return Err("--title, --text and --project change one card; name several only with --due or --kind".into());
            }
            let body = text_of(&a.text, &a.text_file)?;
            let mut done = Vec::new();
            for raw in &a.keys {
                let key = demo.real(&space, raw)?;
                let card = card_ref(&space, &key);
                if a.title.is_some() || body.is_some() || a.project.is_some() || a.kind.is_some() {
                    core.edit(
                        &card,
                        &CardEdit {
                            title: a.title.clone(),
                            body: body.clone(),
                            kind: a.kind.clone(),
                            project: a.project.clone(),
                        },
                    )
                    .map_err(err)?;
                }
                if let Some(due) = &a.due {
                    let due = match due.trim() {
                        "" | "none" => None,
                        day => Some(day),
                    };
                    core.set_due(&card, due).map_err(err)?;
                }
                let key = demo.real(&space, &key).unwrap_or(key);
                done.push((key.clone(), format!("edited {key}")));
            }
            demo.said_each(global, &space, &done)
        }
        Command::Merge(a) => {
            let keys = a
                .items
                .iter()
                .map(|k| demo.real(&space, k))
                .collect::<Result<Vec<_>, _>>()?;
            let Some(into) = &a.into else {
                return Err(
                    "the sample data folds cards but takes none out; run it without --demo".into(),
                );
            };
            let into = demo.real(&space, into)?;
            let merged = core.merge_cards(&space, &keys, &into).map_err(err)?;
            if global.json {
                return print_json(&json!({"sample": true, "merge": merged}));
            }
            println!("folded {} into {into} ({SAVED})", merged.merged.join(", "));
            Ok(())
        }
        Command::Report(a) => {
            let card = CardRef {
                key: demo.real(&space, &a.key)?,
                space: space.clone(),
            };
            let report = NewReport {
                comment: a.comment,
                reason: a.reason.clone(),
                note: a.note.clone(),
            };
            let done = core.report(&card, &report).map_err(err)?;
            if global.json {
                return print_json(
                    &json!({"sample": true, "space": space, "report": done.report, "said": done.said}),
                );
            }
            println!("{} ({SAVED})", done.said);
            Ok(())
        }
        Command::Reports(a) => {
            if let Some(super::moderation::ReportsAction::Dismiss(d)) = &a.action {
                let report = core.dismiss_report(&space, d.id).map_err(err)?;
                if global.json {
                    return print_json(&json!({"sample": true, "space": space, "report": report}));
                }
                println!("Dismissed report {} on {} ({SAVED})", report.id, report.key);
                return Ok(());
            }
            let reports = core.reports(&space, a.all).map_err(err)?;
            if global.json {
                return print_json(&json!({"sample": true, "space": space, "reports": reports}));
            }
            for r in &reports {
                println!("{}  {}  {}  {}", r.id, r.state, r.reason, r.key);
            }
            Ok(())
        }
        Command::Delete(a) if a.comment.is_some() => {
            let card = CardRef {
                key: demo.real(&space, &a.key)?,
                space: space.clone(),
            };
            let done = core
                .delete_comment(&card, a.comment.unwrap_or_default())
                .map_err(err)?;
            if global.json {
                return print_json(
                    &json!({"sample": true, "key": done.key, "comment": done.comment, "files": done.files, "reports": done.reports}),
                );
            }
            println!("{}: comment {} deleted ({SAVED})", done.key, done.comment);
            Ok(())
        }
        Command::Block(a) => blocking(core.block(&a.username).map_err(err)?, global, "Blocked"),
        Command::Unblock(a) => {
            blocking(core.unblock(&a.username).map_err(err)?, global, "Unblocked")
        }
        Command::Blocked => {
            let rows: Vec<Value> = core
                .blocked()
                .map_err(err)?
                .into_iter()
                .map(|b| json!({"username": b.username, "name": b.name, "spaces": b.spaces, "at": b.at}))
                .collect();
            if global.json {
                return print_json(&json!({"sample": true, "blocked": rows}));
            }
            if rows.is_empty() {
                println!("You haven't blocked anyone.");
            }
            for row in &rows {
                println!(
                    "{}  {}",
                    row["username"].as_str().unwrap_or_default(),
                    row["name"].as_str().unwrap_or_default()
                );
            }
            Ok(())
        }
        other => Err(refusal(&other)),
    }
}

fn blocking(view: BlockView, global: &Global, did: &str) -> Result<(), String> {
    if global.json {
        return print_json(
            &json!({"sample": true, "username": view.username, "name": view.name, "spaces": view.spaces, "at": view.at}),
        );
    }
    println!(
        "{did} {} (@{}) in {} ({SAVED})",
        view.name,
        view.username,
        view.spaces.join(", ")
    );
    Ok(())
}

fn spaces(demo: &Demo, global: &Global) -> Result<(), String> {
    let spaces = demo.core().spaces();
    let first = spaces.first().map(|s| s.slug.clone()).unwrap_or_default();
    let rows: Vec<Value> = spaces
        .iter()
        .map(|s| {
            let projects: Vec<String> = demo
                .core()
                .projects(&s.slug)
                .unwrap_or_default()
                .into_iter()
                .filter(|p| !p.archived)
                .map(|p| p.name)
                .collect();
            let actives = demo.core().project_activity(&s.slug).unwrap_or_default();
            let active = p99::forgotten::latest(
                actives
                    .iter()
                    .filter(|p| !p.archived)
                    .map(|p| p.active_at.as_deref()),
            )
            .map(str::to_owned);
            let now = demo.sample().clock().now;
            let forgotten = p99::forgotten::forgotten(active.as_deref(), now);
            json!({"slug": s.slug, "name": s.name, "url": format!("https://p99.{}.example.com", s.slug), "default": s.slug == first, "projects": projects, "colour": super::colour_json(s.tint), "active": active, "forgotten": forgotten, "sample": true})
        })
        .collect();
    if global.json {
        return print_json(&json!({"spaces": rows}));
    }
    let widest = spaces
        .iter()
        .map(|s| s.slug.chars().count())
        .fold(5, usize::max);
    let names = spaces
        .iter()
        .map(|s| s.name.chars().count())
        .fold(4, usize::max);
    println!("{:<widest$}  {:<names$}  COLOUR", "SPACE", "NAME");
    for s in &spaces {
        let slot = s.tint.unwrap_or_default();
        let colour = p99::colours::space_colour(slot);
        println!(
            "{:<widest$}  {:<names$}  {slot} {} {}",
            s.slug, s.name, colour.light, colour.dark
        );
    }
    Ok(())
}

fn cards(demo: &Demo, global: &Global, space: &str, args: &CardsArgs) -> Result<(), String> {
    if args.waiting {
        let mut list = demo.waiting();
        super::waiting::asks_first(&mut list);
        if global.json {
            return print_json(&list);
        }
        for line in super::waiting::lines(&list, demo.sample().clock().now) {
            println!("{line}");
        }
        return Ok(());
    }
    let core = demo.core();
    let found: Vec<CardSummary> = if args.due {
        core.due_cards()
            .map_err(|e| e.message)?
            .into_iter()
            .filter(|c| c.space == space)
            .collect()
    } else {
        let board = core
            .board(&BoardQuery {
                space: space.to_owned(),
                projects: args.project.clone(),
                ..BoardQuery::default()
            })
            .map_err(|e| e.message)?;
        let lanes: Vec<String> = args.status.iter().map(|l| l.word().to_owned()).collect();
        board
            .lanes
            .into_iter()
            .filter(|l| {
                if lanes.is_empty() {
                    l.lane != "done"
                } else {
                    lanes.contains(&l.lane)
                }
            })
            .flat_map(|l| l.cards)
            .filter(|c| {
                args.mark.is_empty() || args.mark.iter().any(|m| m.word() == c.mark.as_deref())
            })
            .take(args.limit as usize)
            .collect()
    };
    if global.json {
        let cards: Vec<p99::card::Card> = found
            .iter()
            .filter_map(|c| demo.card_of(c, json!({})))
            .collect();
        return print_json(&json!({"cards": cards, "next_cursor": null}));
    }
    for card in &found {
        println!("{}", line(card));
    }
    Ok(())
}

fn board(
    demo: &Demo,
    global: &Global,
    space: &str,
    args: &crate::boards::BoardArgs,
) -> Result<(), String> {
    let slugs: Vec<String> = if args.all_spaces {
        demo.core().spaces().into_iter().map(|s| s.slug).collect()
    } else {
        vec![space.to_owned()]
    };
    let mut boards = Vec::new();
    for slug in &slugs {
        let board = demo
            .core()
            .board(&BoardQuery {
                space: slug.clone(),
                projects: args.project.clone(),
                kinds: args.kind.clone(),
                marks: args
                    .mark
                    .iter()
                    .map(|m| m.word().unwrap_or("none").to_owned())
                    .collect(),
                assignee: args.assignee.as_deref().map(|who| {
                    match who.trim().trim_start_matches('@') {
                        "none" => String::new(),
                        who => who.to_owned(),
                    }
                }),
                done: Some(10),
            })
            .map_err(|e| e.message)?;
        boards.push(board);
    }
    if global.json {
        if let [board] = boards.as_slice() {
            return print_json(&json!({"sample": true, "board": board}));
        }
        return print_json(&json!({"sample": true, "boards": boards}));
    }
    for board in &boards {
        if args.all_spaces {
            println!("== {}", board.space);
        }
        for lane in &board.lanes {
            println!("{} ({})", lane.label, lane.total);
            for card in &lane.cards {
                println!("  {}", line(card));
            }
        }
    }
    Ok(())
}

fn refusal(command: &Command) -> String {
    let why = match command {
        Command::Invite(_) | Command::Relink(_) | Command::Revoke(_) | Command::Link(_) => {
            p99::demo::NO_INVITE
        }
        Command::Hooks(_) | Command::Github(_) | Command::Import(_) | Command::Announce(_) => {
            p99::demo::NO_CONNECTION
        }
        _ => "",
    };
    if why.is_empty() {
        refused_word(&format!("{command:?}"))
    } else {
        why.to_owned()
    }
}

pub fn refused_word(debug: &str) -> String {
    let name: String = debug
        .split(|c: char| !c.is_alphanumeric())
        .next()
        .unwrap_or_default()
        .to_lowercase();
    format!(
        "p99 {name} needs a space of your own; --demo covers spaces, list, show, cards, board, people, projects, invites and the card writes"
    )
}

fn summary_of(issue: &Issue) -> Summary {
    let reporter = &issue.reporter;
    let text = |field: &str| reporter[field].as_str().unwrap_or_default().to_owned();
    Summary {
        id: issue.id,
        key: issue.key.clone(),
        kind: issue.kind.clone(),
        status: issue.status.clone(),
        stage: issue.stage.clone(),
        label: issue.label.clone(),
        resolution: issue.resolution.clone(),
        project: issue.project.clone(),
        board: issue.board.clone(),
        position: issue.position,
        title: issue.title.clone(),
        mark: issue.mark.clone(),
        due: issue.due.clone(),
        overdue: issue.overdue,
        page: issue.page.clone(),
        reporter: Person {
            email: text("email"),
            name: text("name"),
            agent: reporter["agent"].as_bool().unwrap_or(false),
            via: reporter["via"].as_str().map(str::to_owned),
        },
        assignee: issue.assignee.clone(),
        created_at: issue.created_at.clone(),
        updated_at: issue.updated_at.clone(),
        comments: issue.comments,
        attachments: issue.attachments,
        unread: issue.unread,
        landing: issue.landing.clone(),
        labels: issue.labels.clone(),
        sending: false,
        space: None,
    }
}
