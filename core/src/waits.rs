use crate::card::Card;
use crate::local::{Pending, Queued, same_card};

pub const PINNED: &str = "pinned";
pub const ASKED: &str = "ask";
pub const VALIDATING: &str = "validating";

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Held {
    pub dismissed: bool,
    pub pin: Option<(bool, String)>,
    pub marked: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Wait {
    pub key: String,
    pub reason: String,
    pub pinned: bool,
    pub pinned_at: Option<String>,
}

pub fn held(queue: &[Queued], space: &str) -> Vec<(String, Held)> {
    let mut held: Vec<(String, Held)> = Vec::new();
    for w in queue {
        if w.space != space || w.refused.is_some() {
            continue;
        }
        let at = match held.iter().position(|(k, _)| same_card(k, &w.key)) {
            Some(at) => at,
            None => {
                held.push((w.key.clone(), Held::default()));
                held.len() - 1
            }
        };
        match w.write {
            Pending::Dismiss => held[at].1.dismissed = true,
            Pending::Undismiss => held[at].1.dismissed = false,
            Pending::Pin { on } => held[at].1.pin = Some((on, w.at.clone())),
            Pending::Mark { ref mark, .. } => held[at].1.marked = Some(mark.is_some()),
            Pending::Status { mark: Some(_), .. } => held[at].1.marked = Some(true),
            _ => {}
        }
    }
    held
}

pub fn waits(cards: &[Card], held: &[(String, Held)]) -> Vec<Wait> {
    let holding = |key: &str| held.iter().find(|(k, _)| same_card(k, key)).map(|h| &h.1);
    let mut out = Vec::new();
    for card in cards {
        let hold = holding(&card.key);
        let (pinned, pinned_at) = match hold.and_then(|h| h.pin.clone()) {
            Some((on, at)) => (on, on.then(|| card.pinned_at.clone().unwrap_or(at))),
            None => (card.pinned, card.pinned_at.clone()),
        };
        let mut reason = card
            .reason
            .clone()
            .unwrap_or_else(|| card.status.word().to_owned());
        if !pinned && reason == PINNED {
            continue;
        }
        let answered = reason == VALIDATING && hold.and_then(|h| h.marked) == Some(true);
        if answered || hold.is_some_and(|h| h.dismissed) {
            if !pinned {
                continue;
            }
            reason = PINNED.to_owned();
        }
        out.push(Wait {
            key: card.key.clone(),
            reason,
            pinned,
            pinned_at,
        });
    }
    for (key, hold) in held {
        let Some((true, at)) = &hold.pin else {
            continue;
        };
        if cards.iter().any(|c| same_card(&c.key, key)) {
            continue;
        }
        out.push(Wait {
            key: key.clone(),
            reason: PINNED.to_owned(),
            pinned: true,
            pinned_at: Some(at.clone()),
        });
    }
    out
}

pub fn first(pinned: bool, pinned_at: Option<&str>, reason: &str) -> (u8, Option<String>) {
    match (pinned, reason == ASKED) {
        (true, _) => (0, Some(pinned_at.unwrap_or_default().to_owned())),
        (false, true) => (1, None),
        (false, false) => (2, None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn card(key: &str, reason: &str, pinned_at: Option<&str>) -> Card {
        serde_json::from_value(json!({
            "key": key, "kind": "bug", "project": "Shop", "status": "new", "label": "New", "lane": null,
            "title": key, "reporter": {"name": "Grace Hopper"}, "created_at": "2026-10-01T09:00:00Z",
            "changed_at": "2026-10-01T09:00:00Z", "changed_by": null, "comments": 0,
            "reason": reason, "pinned": pinned_at.is_some(), "pinned_at": pinned_at,
        }))
        .unwrap()
    }

    fn queued(n: u64, key: &str, write: Pending) -> Queued {
        Queued {
            n,
            space: "acme".into(),
            key: key.into(),
            agent: false,
            via: None,
            at: format!("2026-10-0{n}T09:00:00Z"),
            write,
            refused: None,
            now: None,
        }
    }

    fn shown(cards: &[Card], queue: &[Queued]) -> Vec<(String, String, bool)> {
        waits(cards, &held(queue, "acme"))
            .into_iter()
            .map(|w| (w.key, w.reason, w.pinned))
            .collect()
    }

    #[test]
    fn the_answer_shows_as_the_worker_said_with_its_pins() {
        let cards = [
            card("BUG-1", "mention", None),
            card("BUG-2", PINNED, Some("2026-10-01T09:00:00Z")),
        ];
        assert_eq!(
            shown(&cards, &[]),
            [
                ("BUG-1".into(), "mention".into(), false),
                ("BUG-2".into(), PINNED.into(), true)
            ]
        );
    }

    #[test]
    fn a_queued_pin_shows_at_once_and_a_queued_unpin_takes_a_pin_only_card_off() {
        let cards = [
            card("BUG-1", "mention", None),
            card("BUG-2", PINNED, Some("2026-10-01T09:00:00Z")),
        ];
        let queue = [
            queued(1, "BUG-1", Pending::Pin { on: true }),
            queued(2, "BUG-2", Pending::Pin { on: false }),
            queued(3, "BUG-9", Pending::Pin { on: true }),
        ];
        let got = waits(&cards, &held(&queue, "acme"));
        assert_eq!(
            got.iter()
                .map(|w| (w.key.as_str(), w.pinned, w.pinned_at.as_deref()))
                .collect::<Vec<_>>(),
            [
                ("BUG-1", true, Some("2026-10-01T09:00:00Z")),
                ("BUG-9", true, Some("2026-10-03T09:00:00Z"))
            ]
        );
    }

    #[test]
    fn a_queued_seen_hides_the_card_unless_it_is_pinned_and_a_take_back_shows_it_again() {
        let cards = [
            card("BUG-1", "reply", None),
            card("BUG-2", "mention", Some("2026-10-01T09:00:00Z")),
        ];
        let queue = [
            queued(1, "BUG-1", Pending::Dismiss),
            queued(2, "BUG-2", Pending::Dismiss),
        ];
        assert_eq!(
            shown(&cards, &queue),
            [("BUG-2".into(), PINNED.into(), true)]
        );
        let back = [
            queued(1, "BUG-1", Pending::Dismiss),
            queued(2, "BUG-1", Pending::Undismiss),
        ];
        assert_eq!(
            shown(&cards[..1], &back),
            [("BUG-1".into(), "reply".into(), false)]
        );
    }

    #[test]
    fn a_queued_mark_ends_the_wait_for_one_and_clearing_it_first_brings_the_card_back() {
        let marked = |mark: Option<&str>| Pending::Mark {
            mark: mark.map(str::to_owned),
            note: None,
        };
        let cards = [
            card("BUG-1", VALIDATING, None),
            card("BUG-2", "mention", None),
            card("BUG-3", VALIDATING, Some("2026-10-01T09:00:00Z")),
        ];
        let queue = [
            queued(1, "BUG-1", marked(Some("check"))),
            queued(2, "BUG-2", marked(Some("check"))),
            queued(3, "BUG-3", marked(Some("cross"))),
        ];
        assert_eq!(
            shown(&cards, &queue),
            [
                ("BUG-2".into(), "mention".into(), false),
                ("BUG-3".into(), PINNED.into(), true)
            ]
        );
        let back = [
            queued(1, "BUG-1", marked(Some("check"))),
            queued(2, "BUG-1", marked(None)),
        ];
        assert_eq!(
            shown(&cards[..1], &back),
            [("BUG-1".into(), VALIDATING.into(), false)]
        );
    }

    #[test]
    fn refused_writes_and_other_spaces_change_nothing() {
        let cards = [card("BUG-1", "reply", None)];
        let mut refused = queued(1, "BUG-1", Pending::Dismiss);
        refused.refused = Some("no".into());
        let mut elsewhere = queued(2, "BUG-1", Pending::Dismiss);
        elsewhere.space = "lab".into();
        assert_eq!(
            shown(&cards, &[refused, elsewhere]),
            [("BUG-1".into(), "reply".into(), false)]
        );
    }

    #[test]
    fn pinned_come_first_oldest_pin_first_then_asks_then_the_rest() {
        let mut rows = [
            ("rest", first(false, None, "mention")),
            ("ask", first(false, None, ASKED)),
            ("late", first(true, Some("2026-10-03T09:00:00Z"), "mention")),
            ("early", first(true, Some("2026-10-01T09:00:00Z"), PINNED)),
        ];
        rows.sort_by(|a, b| a.1.cmp(&b.1));
        assert_eq!(
            rows.iter().map(|r| r.0).collect::<Vec<_>>(),
            ["early", "late", "ask", "rest"]
        );
    }
}
