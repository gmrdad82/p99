use std::collections::HashMap;

use serde_json::Value;

use crate::card::Lane;
use crate::client::Client;
use crate::local::Local;
use crate::mailbox::{By, KEEP, Ledger, Mailbox, Ping, card_id};
use crate::one_board::{BoardCard, OneBoard};
use crate::pings::Me;

pub struct Pinger {
    mailbox: Mailbox,
    me: HashMap<String, Me>,
    blocked: HashMap<String, Vec<String>>,
}

fn stamp(card: &Value) -> Option<&str> {
    card["updated_at"]
        .as_str()
        .filter(|u| Some(*u) > card["changed_at"].as_str())
        .or_else(|| card["changed_at"].as_str())
}

fn cards(board: &Value) -> &[Value] {
    board["cards"].as_array().map_or(&[], Vec::as_slice)
}

pub fn changed(board: &Value, before: Option<&Value>, floor: &str) -> Vec<String> {
    let was: HashMap<&str, Option<&str>> = before
        .map(|b| {
            cards(b)
                .iter()
                .filter_map(|c| Some((c["key"].as_str()?, stamp(c))))
                .collect()
        })
        .unwrap_or_default();
    cards(board)
        .iter()
        .filter(|card| card["sending"] != true)
        .filter_map(|card| {
            let key = card["key"].as_str()?;
            let at = stamp(card)?;
            let moved = match was.get(key) {
                Some(then) => *then != Some(at),
                None => at >= floor,
            };
            moved.then(|| key.to_owned())
        })
        .collect()
}

fn due_word(due: &str, today: &str, tomorrow: &str) -> Option<&'static str> {
    if due < today {
        Some("overdue")
    } else if due == today {
        Some("today")
    } else if due == tomorrow {
        Some("tomorrow")
    } else {
        None
    }
}

pub fn due(space: &str, ledger: &mut Ledger, board: &OneBoard, me: &Me, now: i64) -> Vec<Ping> {
    let today = board
        .today
        .clone()
        .unwrap_or_else(|| crate::card::iso(now)[..10].to_owned());
    let tomorrow = crate::card::civil_day(&today)
        .map(|day| crate::card::day_name(day + 1))
        .unwrap_or_default();
    let first = ledger.since.is_none();
    let mut out = Vec::new();
    for card in &board.cards {
        let id = card_id(&card.key);
        let mine = card.assignee.as_deref().is_some_and(|who| me.named(who));
        let word = card
            .due
            .as_deref()
            .filter(|_| mine && card.status != Lane::Done)
            .and_then(|due| due_word(due, &today, &tomorrow).map(|w| (due, w)));
        let Some((day, word)) = word else {
            ledger.due.remove(&id);
            continue;
        };
        let seen = format!("{day} {word}");
        if ledger.due.get(&id) == Some(&seen) {
            continue;
        }
        ledger.due.insert(id, seen);
        if first {
            continue;
        }
        out.push(due_ping(space, card, word));
    }
    if first {
        ledger.since = Some(crate::card::iso(now));
    }
    out
}

fn due_ping(space: &str, card: &BoardCard, word: &str) -> Ping {
    let line = match word {
        "overdue" => format!("{} is overdue", card.key),
        word => format!("{} is due {word}", card.key),
    };
    Ping::new(
        space,
        card.project.as_deref(),
        &card.key,
        "due",
        By::default(),
        line,
    )
}

impl Pinger {
    pub fn new(mailbox: Mailbox) -> Pinger {
        Pinger {
            mailbox,
            me: HashMap::new(),
            blocked: HashMap::new(),
        }
    }

    pub fn blocking(&mut self, space: &str, usernames: Vec<String>) {
        self.blocked.insert(space.to_owned(), usernames);
    }

    pub fn met(&mut self, space: &str, me: Me) {
        self.me.insert(space.to_owned(), me);
    }

    fn me(&mut self, space: &str, client: &Client) -> Option<Me> {
        if let Some(me) = self.me.get(space) {
            return Some(me.clone());
        }
        let profile = crate::profile::read(client)
            .map(|value| crate::profile::Profile::read(&value))
            .ok()?;
        let me = Me {
            emails: vec![profile.email]
                .into_iter()
                .filter(|e| !e.is_empty())
                .collect(),
            usernames: vec![profile.username]
                .into_iter()
                .filter(|u| !u.is_empty())
                .collect(),
        };
        if me.emails.is_empty() && me.usernames.is_empty() {
            return None;
        }
        self.me.insert(space.to_owned(), me.clone());
        Some(me)
    }

    pub fn heard(
        &mut self,
        space: &str,
        client: &Client,
        local: &Local,
        board: &Value,
        before: Option<&Value>,
        now: i64,
    ) -> Vec<Ping> {
        let Some(me) = self.me(space, client) else {
            return Vec::new();
        };
        self.blocking(space, crate::blocks::of(local, space));
        let threads = |key: &str| local.kept_thread(space, key);
        self.hear(space, &me, threads, board, before, now)
    }

    pub fn hear(
        &mut self,
        space: &str,
        me: &Me,
        threads: impl Fn(&str) -> Option<crate::wire::Thread>,
        board: &Value,
        before: Option<&Value>,
        now: i64,
    ) -> Vec<Ping> {
        let was = self.mailbox.ledger(space);
        let mut ledger = was.clone().unwrap_or_else(|| Ledger::new(now));
        ledger.settle(now);
        let shown: OneBoard = serde_json::from_value(board.clone()).unwrap_or_default();
        let mut pings = due(space, &mut ledger, &shown, me, now);
        let floor = crate::card::iso(ledger.heard_from.max(now - KEEP));
        for key in changed(board, before, &floor) {
            if let Some(thread) = threads(&key) {
                pings.extend(crate::pings::thread(space, &mut ledger, &thread, me, now));
            }
        }
        ledger.trim(now);
        if was.as_ref() != Some(&ledger) {
            let _ = self.mailbox.keep_ledger(space, &ledger, now);
        }
        if let Some(blocked) = self.blocked.get(space) {
            pings.retain(|ping| !crate::blocks::hides(blocked, ping.by.username.as_deref()));
        }
        let posted: Vec<&Ping> = pings
            .iter()
            .filter(|ping| ping.reason != crate::pings::ASKED)
            .collect();
        let ids = self.mailbox.post(&posted, now).unwrap_or_default();
        let mut ids = ids.into_iter();
        pings
            .into_iter()
            .map(|ping| {
                if ping.reason == crate::pings::ASKED {
                    return ping;
                }
                Ping {
                    id: ids.next().unwrap_or_default(),
                    at: crate::card::iso(now),
                    ..ping
                }
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const NOW: i64 = 1_796_000_000;

    fn board(stamp: &str, due: Option<&str>) -> Value {
        json!({
            "board": {"lanes": []},
            "today": "2026-12-19",
            "cards": [
                {"key": "BUG-5", "kind": "bug", "project": "Storefront", "status": "validating", "label": "Validating",
                 "title": "Pay fails", "assignee": "grace", "changed_at": stamp},
                {"key": "TSK-2", "kind": "task", "project": "Checkout", "status": "planned", "label": "Planned",
                 "title": "Ship it", "assignee": "ada", "due": due, "changed_at": "2026-12-01T00:00:00.000Z"}
            ]
        })
    }

    fn thread(seconds: i64) -> crate::wire::Thread {
        let at = |s: i64| crate::card::iso(NOW + s);
        serde_json::from_value(json!({
            "issue": {"id": 5, "key": "BUG-5", "kind": "bug", "title": "Pay fails", "project": "Storefront",
                      "created_at": at(-100), "updated_at": at(seconds),
                      "reporter": {"email": "ada@example.com", "name": "Ada"}, "assignee": {"username": "grace"}},
            "comments": [{"id": 9, "author": {"email": "grace@example.com", "name": "Grace", "username": "grace"},
                          "body": "Which browser?", "created_at": at(seconds)}],
            "events": [{"actor": "ada@example.com", "kind": "created", "detail": {}, "at": at(-100),
                        "by": {"name": "Ada", "username": "ada"}}]
        }))
        .unwrap()
    }

    #[test]
    fn the_sync_process_turns_a_changed_card_and_a_due_day_into_pings_once_and_keeps_its_place() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("p99-pinger-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let me = Me {
            emails: vec!["ada@example.com".into()],
            usernames: vec!["ada".into()],
        };
        let first = board("2026-12-01T00:00:00.000Z", Some("2026-12-25"));
        let mut pinger = Pinger::new(Mailbox::at(root.clone()));
        let none = |_: &str| None;
        assert_eq!(pinger.hear("acme", &me, none, &first, None, NOW).len(), 0);
        let later = board(&crate::card::iso(NOW + 10), Some("2026-12-20"));
        let threads = |key: &str| (key == "BUG-5").then(|| thread(10));
        assert_eq!(
            pinger
                .hear("acme", &me, threads, &later, Some(&first), NOW + 20)
                .len(),
            2
        );
        let mut pinger = Pinger::new(Mailbox::at(root.clone()));
        assert_eq!(
            pinger
                .hear("acme", &me, threads, &later, Some(&first), NOW + 30)
                .len(),
            0,
            "a restart says nothing twice"
        );
        let mut lines: Vec<String> = Mailbox::at(root.clone())
            .waiting()
            .into_iter()
            .map(|p| format!("{} {} {}", p.key, p.kind, p.line))
            .collect();
        lines.sort();
        assert_eq!(
            lines,
            [
                "BUG-5 commented Grace commented on BUG-5: Which browser?",
                "TSK-2 due TSK-2 is due tomorrow"
            ]
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_blocked_person_s_comment_pings_no_one_and_a_due_day_still_does() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("p99-pinger-blocked-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let me = Me {
            emails: vec!["ada@example.com".into()],
            usernames: vec!["ada".into()],
        };
        let first = board("2026-12-01T00:00:00.000Z", Some("2026-12-25"));
        let mut pinger = Pinger::new(Mailbox::at(root.clone()));
        pinger.blocking("acme", vec!["grace".into()]);
        let none = |_: &str| None;
        assert!(pinger.hear("acme", &me, none, &first, None, NOW).is_empty());
        let later = board(&crate::card::iso(NOW + 10), Some("2026-12-20"));
        let threads = |key: &str| (key == "BUG-5").then(|| thread(10));
        let pings = pinger.hear("acme", &me, threads, &later, Some(&first), NOW + 20);
        let kinds: Vec<&str> = pings.iter().map(|p| p.kind.as_str()).collect();
        assert_eq!(kinds, ["due"]);
        let waiting: Vec<String> = Mailbox::at(root.clone())
            .waiting()
            .into_iter()
            .map(|p| p.key)
            .collect();
        assert_eq!(waiting, ["TSK-2"]);
        let _ = std::fs::remove_dir_all(&root);
    }
}
