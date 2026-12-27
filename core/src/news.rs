use std::collections::HashMap;

use serde_json::Value;

use crate::api::Notice;
use crate::card::{civil_day, day_name};
use crate::mailbox::Ping;
use crate::pinger::{due_line, due_word};
use crate::pings::{ASKED, Me};
use crate::waits::VALIDATING;

const REPLY: &str = "reply";
const MENTION: &str = "mention";
const DUE: &str = "due";

#[derive(Default)]
struct State<'a> {
    said: Option<Said<'a>>,
    seen: bool,
    awaits: bool,
    due: Option<&'a str>,
    soon: bool,
}

#[derive(Clone, Copy)]
struct Said<'a> {
    reason: &'a str,
    at: &'a str,
    ask: &'a str,
}

impl State<'_> {
    fn loud(&self) -> bool {
        self.said.is_some() || !self.seen && (self.awaits || self.soon)
    }
}

fn holds(list: &Value, key: &str) -> bool {
    list.as_array()
        .is_some_and(|keys| keys.iter().any(|k| k.as_str() == Some(key)))
}

fn cards(board: &Value) -> &[Value] {
    board["cards"].as_array().map_or(&[], Vec::as_slice)
}

fn tomorrow(board: &Value) -> Option<String> {
    board["today"]
        .as_str()
        .and_then(civil_day)
        .map(|day| day_name(day + 1))
}

fn state<'a>(board: &'a Value, card: &'a Value, key: &str, me: &Me) -> State<'a> {
    let wait = &board["waits"][key];
    let said = (wait.is_object() || holds(&board["mentioned"], key)).then(|| Said {
        reason: wait["reason"].as_str().unwrap_or(MENTION),
        at: wait["at"].as_str().unwrap_or_default(),
        ask: board["asks"][key].as_str().unwrap_or_default(),
    });
    let mine = card["assignee"]
        .as_str()
        .or_else(|| card["reporter"].as_str())
        .is_some_and(|who| me.named(who));
    let due = card["due"]
        .as_str()
        .filter(|_| mine && card["status"].as_str() != Some("done"))
        .filter(|_| {
            board["dated"].is_null() || holds(&board["dated"], key) || holds(&board["seen"], key)
        });
    State {
        said,
        seen: holds(&board["seen"], key),
        awaits: mine && card["status"].as_str() == Some(VALIDATING) && card["mark"].is_null(),
        due,
        soon: due
            .zip(tomorrow(board))
            .is_some_and(|(due, tomorrow)| due <= tomorrow.as_str()),
    }
}

fn anew(now: &State, was: &State, cursor: &str) -> bool {
    let Some(said) = now.said else {
        return false;
    };
    if was.seen {
        return said.at > cursor;
    }
    was.said.is_none_or(|was| {
        said.at > was.at
            && (said.reason != was.reason || said.reason != ASKED || said.ask != was.ask)
    })
}

fn who(card: &Value) -> String {
    let by = &card["changed_by"];
    let name = crate::pings::someone(by["name"].as_str(), by["username"].as_str());
    if by["agent"] == true {
        format!("{name} {}", crate::agents::known(by["via"].as_str()).said)
    } else {
        name
    }
}

pub fn news(
    space: &str,
    board: &Value,
    before: Option<&Value>,
    me: &Me,
    pings: &[Ping],
) -> Vec<Notice> {
    let Some(before) = before else {
        return Vec::new();
    };
    let then: HashMap<&str, &Value> = cards(before)
        .iter()
        .filter_map(|card| Some((card["key"].as_str()?, card)))
        .collect();
    let cursor = before["cursor"]
        .as_str()
        .and_then(|c| c.split('|').next())
        .unwrap_or_default();
    cards(board)
        .iter()
        .filter(|card| card["sending"] != true)
        .filter_map(|card| {
            let key = card["key"].as_str()?;
            let is = state(board, card, key, me);
            if !is.loud() {
                return None;
            }
            let was = then
                .get(key)
                .map(|card| state(before, card, key, me))
                .unwrap_or_default();
            let ping = |kinds: &[&str]| {
                pings
                    .iter()
                    .rev()
                    .find(|p| p.key == key && kinds.contains(&p.kind.as_str()))
            };
            let by_hand = card["changed_by"]["agent"] != true
                && card["changed_by"]["username"]
                    .as_str()
                    .is_some_and(|who| me.named(who));
            let (kind, line) = if let Some(told) =
                ping(&[MENTION, REPLY]).filter(|_| is.said.is_some())
            {
                (told.kind.clone(), told.line.clone())
            } else if let Some(said) = is.said.filter(|_| anew(&is, &was, cursor)) {
                let line = match said.reason {
                    ASKED if !said.ask.is_empty() => {
                        format!("A question for you on {key}: {}", said.ask)
                    }
                    ASKED => format!("A question for you on {key}"),
                    REPLY => format!("{} replied to you on {key}", who(card)),
                    _ => format!("{} mentioned you on {key}", who(card)),
                };
                (said.reason.to_owned(), line)
            } else if was.loud() {
                return None;
            } else if is.awaits && !was.awaits && !by_hand {
                let line = ping(&[
                    "moved",
                    "assigned",
                    "reassigned",
                    crate::mailbox::MARK,
                    "filed",
                ])
                .map_or_else(|| format!("{key} waits for your check"), |p| p.line.clone());
                (VALIDATING.to_owned(), line)
            } else if is.soon && (was.due != is.due && !by_hand || was.due == is.due && !was.soon) {
                let today = board["today"].as_str().unwrap_or_default();
                let next = tomorrow(board).unwrap_or_default();
                let word = due_word(is.due.unwrap_or_default(), today, &next)?;
                (DUE.to_owned(), due_line(key, word))
            } else {
                return None;
            };
            Some(Notice {
                space: space.to_owned(),
                key: key.to_owned(),
                project: card["project"].as_str().map(str::to_owned),
                kind,
                title: card["title"].as_str().unwrap_or_default().to_owned(),
                body: line,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mailbox::By;
    use serde_json::json;

    const CURSOR: &str = "2026-12-19T09:00:00.000Z|9|0";
    const EARLIER: &str = "2026-12-19T08:00:00.000Z";
    const LATER: &str = "2026-12-19T10:00:00.000Z";
    const LAST: &str = "2026-12-19T11:00:00.000Z";

    fn ada() -> Me {
        Me {
            emails: vec!["ada@example.com".into()],
            usernames: vec!["ada".into()],
        }
    }

    fn board() -> Value {
        json!({
            "cursor": CURSOR, "today": "2026-12-19", "waits": {}, "asks": {}, "mentioned": [],
            "seen": [], "dated": [], "due": [],
            "cards": [{"key": "BUG-5", "kind": "bug", "project": "Storefront", "status": "in-progress",
                       "title": "Pay fails", "mark": null, "assignee": "ada", "reporter": "grace", "due": null,
                       "changed_by": {"name": "Grace Hopper", "username": "grace", "agent": false}}]
        })
    }

    fn with(board: &Value, changes: &[(&str, Value)]) -> Value {
        let mut board = board.clone();
        for (at, value) in changes {
            *board.pointer_mut(at).unwrap_or_else(|| panic!("no {at}")) = value.clone();
        }
        board
    }

    fn waits(board: &Value, reason: &str, at: &str, ask: &str) -> Value {
        let asks = if ask.is_empty() {
            json!({})
        } else {
            json!({"BUG-5": ask})
        };
        with(
            board,
            &[
                ("/waits", json!({"BUG-5": {"reason": reason, "at": at}})),
                ("/mentioned", json!(["BUG-5"])),
                ("/asks", asks),
                ("/seen", json!([])),
            ],
        )
    }

    fn told(before: &Value, now: &Value) -> Vec<(String, String)> {
        heard(before, now, &[])
    }

    fn heard(before: &Value, now: &Value, pings: &[Ping]) -> Vec<(String, String)> {
        news("acme", now, Some(before), &ada(), pings)
            .into_iter()
            .map(|n| (n.kind, n.body))
            .collect()
    }

    fn one(kind: &str, body: &str) -> Vec<(String, String)> {
        vec![(kind.to_owned(), body.to_owned())]
    }

    fn ping(kind: &str, line: &str) -> Ping {
        Ping::new("acme", None, "BUG-5", kind, By::default(), line.to_owned())
    }

    #[test]
    fn a_card_that_comes_to_validating_for_the_person_tells_once_and_a_mark_taken_off_tells_again()
    {
        let before = board();
        let now = with(&before, &[("/cards/0/status", json!("validating"))]);
        let line = "Grace moved BUG-5 from In progress to Validating";
        assert_eq!(
            heard(&before, &now, &[ping("moved", line)]),
            one(VALIDATING, line)
        );
        assert_eq!(told(&now, &now), []);
        let marked = with(&now, &[("/cards/0/mark", json!("check"))]);
        assert_eq!(told(&now, &marked), []);
        assert_eq!(
            told(&marked, &now),
            one(VALIDATING, "BUG-5 waits for your check")
        );
        let elsewhere = with(&now, &[("/cards/0/assignee", json!("grace"))]);
        assert_eq!(told(&before, &elsewhere), []);
        assert_eq!(told(&elsewhere, &now).len(), 1, "assigned while in it");
        let filed = with(&now, &[("/cards/0/assignee", Value::Null)]);
        assert_eq!(told(&before, &filed), [], "it waits for who filed it");
        let own = with(&now, &[("/cards/0/changed_by/username", json!("ada"))]);
        assert_eq!(told(&before, &own), [], "moved by the person");
        let agent = with(&own, &[("/cards/0/changed_by/agent", json!(true))]);
        assert_eq!(
            told(&before, &agent).len(),
            1,
            "moved by the person's agent"
        );
    }

    #[test]
    fn moves_edits_comments_reactions_and_assignments_tell_nothing() {
        let before = board();
        let pings: Vec<Ping> = [
            "moved",
            "commented",
            "reacted",
            "assigned",
            "attached",
            "edited",
            "mark",
        ]
        .map(|kind| ping(kind, "Grace did something"))
        .into();
        let now = with(&before, &[("/cards/0/status", json!("planned"))]);
        assert_eq!(heard(&before, &now, &pings), []);
        let first = with(&before, &[("/cards/0/assignee", json!("grace"))]);
        assert_eq!(heard(&first, &before, &pings), []);
        assert_eq!(news("acme", &now, None, &ada(), &pings).len(), 0);
    }

    #[test]
    fn a_question_tells_once_and_a_new_question_a_mention_and_a_reply_tell_on_a_card_that_waits() {
        let before = board();
        let asked = waits(&before, "ask", LATER, "Ship it?");
        assert_eq!(
            told(&before, &asked),
            one("ask", "A question for you on BUG-5: Ship it?")
        );
        assert_eq!(told(&asked, &waits(&before, "ask", LAST, "Ship it?")), []);
        assert_eq!(
            told(&asked, &waits(&before, "ask", LAST, "Or later?")),
            one("ask", "A question for you on BUG-5: Or later?")
        );
        let line = "Grace mentioned you on BUG-5";
        assert_eq!(
            heard(&asked, &asked, &[ping("mention", line)]),
            one("mention", line)
        );
        assert_eq!(
            told(&before, &waits(&before, "reply", LATER, "")),
            one("reply", "Grace Hopper replied to you on BUG-5")
        );
        assert_eq!(
            heard(&before, &before, &[ping("mention", line)]),
            [],
            "answered on another device before this one read it"
        );
    }

    #[test]
    fn a_dismissed_card_stays_silent_when_it_comes_back_and_tells_for_a_new_question() {
        let asked = waits(&board(), "ask", EARLIER, "Ship it?");
        let dismissed = with(&board(), &[("/seen", json!(["BUG-5"]))]);
        assert_eq!(told(&asked, &dismissed), []);
        assert_eq!(told(&dismissed, &dismissed), []);
        assert_eq!(told(&dismissed, &asked), [], "the same question is back");
        assert_eq!(
            told(&dismissed, &waits(&board(), "ask", LATER, "Ship it?")).len(),
            1
        );
    }

    #[test]
    fn a_due_day_tells_once_when_it_is_set_for_tomorrow_or_comes_a_day_away() {
        let dated = with(
            &board(),
            &[
                ("/cards/0/due", json!("2026-12-20")),
                ("/dated", json!(["BUG-5"])),
            ],
        );
        assert_eq!(told(&board(), &dated), one("due", "BUG-5 is due tomorrow"));
        let today = with(&dated, &[("/today", json!("2026-12-20"))]);
        assert_eq!(told(&dated, &today), []);
        let far = with(&dated, &[("/today", json!("2026-12-18"))]);
        assert_eq!(told(&board(), &far), []);
        assert_eq!(told(&far, &dated), one("due", "BUG-5 is due tomorrow"));
        let done = with(&dated, &[("/cards/0/status", json!("done"))]);
        assert_eq!(told(&board(), &done), []);
        let own = with(&dated, &[("/cards/0/changed_by/username", json!("ada"))]);
        assert_eq!(told(&board(), &own), [], "set by the person");
        assert_eq!(
            told(
                &with(&far, &[("/cards/0/changed_by/username", json!("ada"))]),
                &own
            )
            .len(),
            1,
            "the day came"
        );
        let asked = waits(&board(), "mention", EARLIER, "");
        let both = with(
            &asked,
            &[
                ("/cards/0/due", json!("2026-12-20")),
                ("/dated", json!(["BUG-5"])),
            ],
        );
        assert_eq!(told(&asked, &both), [], "it already waits");
    }

    #[test]
    fn an_older_worker_that_only_names_the_mentioned_cards_still_tells_a_mention() {
        let mut before = board();
        for field in ["waits", "asks", "seen", "dated", "due"] {
            before.as_object_mut().unwrap().remove(field);
        }
        let now = with(&before, &[("/mentioned", json!(["BUG-5"]))]);
        assert_eq!(told(&before, &now).len(), 1);
        assert_eq!(told(&now, &now), []);
    }
}
