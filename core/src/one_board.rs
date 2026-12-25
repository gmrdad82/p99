use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::card::{Card, Lane, Mark, Person, Source, TookPart};
use crate::client::Client;
use crate::local::Standing;
use crate::wire::Issue;

pub const NO_LANES: &str = "this board has no lanes yet; run p99 deploy";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LaneInfo {
    pub word: Lane,
    pub label: String,
    #[serde(default)]
    pub closes: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Lanes {
    #[serde(default)]
    pub lanes: Vec<LaneInfo>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BoardCard {
    #[serde(deserialize_with = "crate::wire::key_today")]
    pub key: String,
    pub kind: String,
    #[serde(default)]
    pub project: Option<String>,
    pub status: Lane,
    pub label: String,
    #[serde(default)]
    pub lane: Option<u32>,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mark: Option<String>,
    #[serde(default)]
    pub assignee: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reporter: Option<String>,
    #[serde(default)]
    pub order: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub due: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub due_from: Option<String>,
    pub changed_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub done_at: Option<String>,
    #[serde(default)]
    pub changed_by: Option<Person>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub people: Vec<TookPart>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub comments: Option<u64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sent: Vec<Sent>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub handling: Option<crate::card::Handling>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub turn: Option<crate::turns::NextUp>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sent {
    pub at: String,
    pub agent: bool,
    #[serde(default)]
    pub via: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Place<'a> {
    pub lane: Lane,
    pub order: Option<&'a str>,
    pub key: &'a str,
    pub done: &'a str,
}

impl<'a> Place<'a> {
    pub fn of(card: &'a BoardCard) -> Place<'a> {
        Place {
            lane: card.status,
            order: card.order.as_deref(),
            key: &card.key,
            done: card
                .done_at
                .as_deref()
                .filter(|at| !at.is_empty())
                .unwrap_or(&card.changed_at),
        }
    }

    pub fn of_json(card: &'a serde_json::Value) -> Place<'a> {
        let text = |field: &str| card[field].as_str().filter(|s| !s.is_empty());
        Place {
            lane: Lane::deserialize(&card["status"]).unwrap_or(Lane::New),
            order: card["order"].as_str(),
            key: card["key"].as_str().unwrap_or_default(),
            done: text("done_at").or(text("changed_at")).unwrap_or_default(),
        }
    }
}

pub fn lane_order(a: &Place, b: &Place) -> std::cmp::Ordering {
    let number = |key: &str| crate::wire::item_number(key).unwrap_or(0);
    if a.lane != b.lane {
        return (a.lane as u8).cmp(&(b.lane as u8));
    }
    if a.lane == Lane::Done {
        let (x, y) = (crate::card::rfc3339(a.done), crate::card::rfc3339(b.done));
        return x
            .is_none()
            .cmp(&y.is_none())
            .then_with(|| y.cmp(&x))
            .then_with(|| b.done.cmp(a.done))
            .then_with(|| b.key.cmp(a.key));
    }
    a.order
        .is_some()
        .cmp(&b.order.is_some())
        .then_with(|| a.order.cmp(&b.order))
        .then_with(|| number(b.key).cmp(&number(a.key)))
}

pub fn in_lane_order(cards: &mut [BoardCard]) {
    cards.sort_by(|a, b| lane_order(&Place::of(a), &Place::of(b)));
}

pub fn in_lane_order_json(cards: &mut [serde_json::Value]) {
    cards.sort_by(|a, b| lane_order(&Place::of_json(a), &Place::of_json(b)));
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct OneBoard {
    pub board: Lanes,
    #[serde(default)]
    pub cards: Vec<BoardCard>,
    #[serde(default, skip_serializing)]
    pub projects: Vec<String>,
    #[serde(default, skip_serializing)]
    pub tints: Vec<usize>,
    #[serde(default, skip_serializing)]
    pub actives: Vec<Option<String>>,
    #[serde(default, skip_serializing)]
    pub archived: Vec<String>,
    #[serde(default, skip_serializing)]
    pub icon: Option<String>,
    #[serde(default, skip_serializing)]
    pub icons: Vec<Option<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cursor: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub done: Option<DoneFigures>,
    #[serde(default, skip_serializing)]
    pub people: Vec<Folk>,
    #[serde(default, skip_serializing)]
    pub today: Option<String>,
    #[serde(default, skip_serializing)]
    pub mentioned: Vec<String>,
    #[serde(default, skip_serializing)]
    pub turns: std::collections::HashMap<String, crate::turns::NextUp>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Folk {
    pub username: String,
    #[serde(default)]
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub projects: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub avatar: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct DoneFigures {
    #[serde(default)]
    pub count: u64,
    #[serde(default)]
    pub groups: Vec<DoneGroup>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct DoneGroup {
    #[serde(default)]
    pub project: Option<String>,
    #[serde(default)]
    pub mark: Option<String>,
    #[serde(default)]
    pub year: Option<i32>,
    #[serde(default)]
    pub n: u64,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Waiting {
    pub count: u64,
    #[serde(default)]
    pub cards: Vec<Card>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct BoardQuery {
    pub projects: Vec<String>,
    pub source: Option<Source>,
    pub statuses: Vec<Lane>,
    pub done: Option<u32>,
    pub since: Option<String>,
    pub marks: Vec<Mark>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "clap", derive(clap::ValueEnum))]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Owner,
    #[default]
    #[serde(alias = "user")]
    Editor,
    Viewer,
}

impl Role {
    pub fn of(manager: bool) -> Role {
        if manager { Role::Owner } else { Role::Editor }
    }

    pub fn word(self) -> &'static str {
        match self {
            Role::Owner => "Owner",
            Role::Editor => "Editor",
            Role::Viewer => "Viewer",
        }
    }

    pub fn said(self) -> &'static str {
        match self {
            Role::Owner => "an Owner",
            Role::Editor => "an Editor",
            Role::Viewer => "a Viewer",
        }
    }

    pub fn next(self) -> Role {
        match self {
            Role::Owner => Role::Editor,
            Role::Editor => Role::Viewer,
            Role::Viewer => Role::Owner,
        }
    }
}

fn same(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

pub fn lane_name(to: &str, lanes: &[LaneInfo]) -> String {
    match Lane::parse(to) {
        Some(lane) => lanes
            .iter()
            .find(|l| l.word == lane)
            .map_or_else(|| lane.name().to_owned(), |l| l.label.clone()),
        None => to.trim().to_owned(),
    }
}

pub fn meanwhile(key: &str, now: &str, to: &str) -> String {
    if same(now, to) {
        format!("{key} moved to {now} meanwhile; nothing left to move")
    } else {
        format!("{key} moved to {now} meanwhile; run it again to move it from there")
    }
}

pub fn raced(client: &Client, key: &str, to: &str, error: String) -> String {
    if crate::client::status_of(&error) != Some(409) {
        return crate::card::refusal(error);
    }
    match client.thread(key).map(|thread| thread.issue) {
        Ok(Issue {
            key,
            label: Some(now),
            ..
        }) => {
            client.stands(&key, Standing::In(&now));
            let lanes = lanes_of(client);
            meanwhile(&key, &now, &lane_name(to, &lanes))
        }
        _ => crate::card::refusal(error),
    }
}

fn lanes_of(client: &Client) -> Vec<LaneInfo> {
    client
        .label_list()
        .map(|labels| lanes_from(&labels))
        .unwrap_or_default()
}

fn card_line(card: &BoardCard) -> String {
    let mut line = format!(
        "  {:<9} {:<12} {}",
        card.key,
        card.project.as_deref().unwrap_or(""),
        card.title
    );
    if let Some(who) = card.assignee.as_deref().filter(|w| !w.is_empty()) {
        line.push_str(&format!("  @{who}"));
    }
    line
}

pub fn board_lines(
    board: &OneBoard,
    now: i64,
    zone: crate::done::Zone,
    pick: crate::done::Pick,
) -> Vec<String> {
    if board.board.lanes.is_empty() && board.cards.is_empty() {
        return vec![NO_LANES.to_owned()];
    }
    let mut lines = Vec::new();
    for lane in &board.board.lanes {
        let cards: Vec<&BoardCard> = board
            .cards
            .iter()
            .filter(|c| c.status == lane.word)
            .collect();
        if !lines.is_empty() {
            lines.push(String::new());
        }
        if lane.closes {
            let tally = crate::done::tally(&cards, board.done.as_ref(), now, zone, pick);
            lines.push(format!(
                "{} ({}), closes",
                lane.label,
                crate::done::short(tally.total)
            ));
            let (pick, _, count) = tally.picked;
            let label = pick.label(tally.today);
            lines.push(format!("  {label} ({})", crate::done::short(count)));
            if tally.cards.is_empty() {
                lines.push(format!("  {}", pick.nothing_done(tally.today)));
            }
            lines.extend(tally.cards.into_iter().map(card_line));
            for (stretch, _, count) in &tally.periods {
                if *stretch != pick.stretch {
                    lines.push(format!(
                        "  {} ({})",
                        stretch.label(),
                        crate::done::short(*count)
                    ));
                }
            }
        } else {
            lines.push(format!(
                "{} ({})",
                lane.label,
                crate::done::short(cards.len() as u64)
            ));
            lines.extend(cards.into_iter().map(card_line));
        }
    }
    let strays: Vec<&BoardCard> = board
        .cards
        .iter()
        .filter(|c| !board.board.lanes.iter().any(|l| l.word == c.status))
        .collect();
    for card in strays {
        lines.push(format!("{}  in {}", card_line(card), card.label));
    }
    lines
}

fn word_of<'a>(lanes: &'a [LaneInfo], name: &str) -> Option<&'a LaneInfo> {
    lanes
        .iter()
        .find(|l| l.label.to_lowercase() == name.to_lowercase())
}

pub fn lane_lines(labels: &[crate::wire::LabelEntry], lanes: &[LaneInfo]) -> Vec<String> {
    let mut ordered: Vec<&crate::wire::LabelEntry> = labels.iter().collect();
    ordered.sort_by_key(|label| {
        lanes
            .iter()
            .position(|l| l.label.to_lowercase() == label.name.to_lowercase())
            .unwrap_or(usize::MAX)
    });
    ordered
        .into_iter()
        .map(|label| {
            let word = word_of(lanes, &label.name).map_or("", |l| l.word.word());
            format!(
                "{word:<12} {:<20} {}",
                label.name,
                if label.closes { "closes" } else { "" }
            )
            .trim_end()
            .to_owned()
        })
        .collect()
}

pub fn lanes_from(labels: &[crate::wire::LabelEntry]) -> Vec<LaneInfo> {
    let mut lanes: Vec<LaneInfo> = labels
        .iter()
        .filter_map(|label| {
            Some(LaneInfo {
                word: Lane::parse(label.word.as_deref()?)?,
                label: label.name.clone(),
                closes: label.closes,
            })
        })
        .collect();
    lanes.sort_by_key(|lane| Lane::EVERY.iter().position(|v| *v == lane.word));
    lanes
}

pub fn lane_named<'a>(
    labels: &'a [crate::wire::LabelEntry],
    lanes: &[LaneInfo],
    raw: &str,
) -> Option<&'a crate::wire::LabelEntry> {
    let wanted = raw.trim().to_lowercase();
    labels
        .iter()
        .find(|l| l.name.to_lowercase() == wanted)
        .or_else(|| {
            let lane = Lane::parse(raw)?;
            let name = &lanes.iter().find(|l| l.word == lane)?.label;
            labels
                .iter()
                .find(|l| l.name.to_lowercase() == name.to_lowercase())
        })
}

pub fn narrowed(card: &Value, kinds: &[String], assignee: Option<&str>) -> bool {
    let kind_ok = kinds.is_empty()
        || card["kind"]
            .as_str()
            .is_some_and(|k| kinds.iter().any(|w| w.eq_ignore_ascii_case(k)));
    let held = card["assignee"].as_str().filter(|who| !who.is_empty());
    let assignee_ok = match assignee.map(|who| who.trim().trim_start_matches('@')) {
        None => true,
        Some("" | "none") => held.is_none(),
        Some(who) => held.is_some_and(|held| held.eq_ignore_ascii_case(who)),
    };
    kind_ok && assignee_ok
}

pub fn narrow(board: &mut Value, kinds: &[String], assignee: Option<&str>) {
    if kinds.is_empty() && assignee.is_none() {
        return;
    }
    if let Some(cards) = board.get_mut("cards").and_then(Value::as_array_mut) {
        cards.retain(|card| narrowed(card, kinds, assignee));
    }
    if let Some(map) = board.as_object_mut() {
        map.remove("done");
    }
}

pub fn figures(cards: &[Value]) -> Value {
    let mut kinds = serde_json::Map::new();
    let mut done = 0;
    for card in cards {
        if card["status"].as_str() == Some(Lane::Done.word()) {
            done += 1;
        }
        let kind = card["kind"].as_str().unwrap_or_default().to_owned();
        let n = kinds.get(&kind).and_then(Value::as_u64).unwrap_or(0) + 1;
        kinds.insert(kind, Value::from(n));
    }
    serde_json::json!({
        "total": cards.len(),
        "open": cards.len() - done,
        "done": done,
        "kinds": kinds,
    })
}

pub fn query(q: &BoardQuery) -> String {
    let mut pairs: Vec<(&str, String)> = Vec::new();
    for name in &q.projects {
        pairs.push(("project", name.clone()));
    }
    if let Some(source) = q.source {
        pairs.push(("source", source.word().to_owned()));
    }
    for lane in &q.statuses {
        pairs.push(("status", lane.word().to_owned()));
    }
    for mark in &q.marks {
        pairs.push(("mark", mark.param().to_owned()));
    }
    if let Some(done) = q.done {
        pairs.push(("done", done.to_string()));
    }
    if let Some(since) = &q.since {
        pairs.push(("since", since.clone()));
    }
    crate::client::pairs(pairs)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::wire::LabelEntry;

    fn lanes() -> Lanes {
        Lanes {
            lanes: Lane::EVERY
                .iter()
                .map(|l| LaneInfo {
                    word: *l,
                    label: l.name().to_owned(),
                    closes: *l == Lane::Done,
                })
                .collect(),
        }
    }

    fn card(key: &str, status: Lane, project: Option<&str>, assignee: Option<&str>) -> BoardCard {
        BoardCard {
            key: key.to_owned(),
            kind: "feature".to_owned(),
            project: project.map(str::to_owned),
            status,
            label: status.name().to_owned(),
            lane: Some(1),
            title: format!("{key} title"),
            mark: None,
            assignee: assignee.map(str::to_owned),
            reporter: None,
            order: Some("a0".to_owned()),
            due: None,
            due_from: None,
            changed_at: "2026-10-22T09:12:00.000Z".to_owned(),
            updated_at: None,
            done_at: None,
            changed_by: None,
            people: Vec::new(),
            comments: None,
            sent: Vec::new(),
            created_at: None,
            handling: None,
            turn: None,
        }
    }

    const SHARED_LANE: &str = include_str!("../../worker/test/lane-order.json");

    fn fixture() -> serde_json::Value {
        serde_json::from_str(SHARED_LANE).unwrap()
    }

    fn shared_cards(field: &str) -> Vec<BoardCard> {
        fixture()[field]
            .as_array()
            .unwrap()
            .iter()
            .map(|row| {
                let mut card = card(row["key"].as_str().unwrap(), Lane::Validating, None, None);
                card.status = Lane::deserialize(&row["status"]).unwrap();
                card.order = row["order"].as_str().map(str::to_owned);
                card.changed_at = row["changed_at"].as_str().unwrap().to_owned();
                card.done_at = row["done_at"].as_str().map(str::to_owned);
                card
            })
            .collect()
    }

    fn shared_keys(field: &str) -> Vec<String> {
        serde_json::from_value(fixture()[field].clone()).unwrap()
    }

    fn keys_of(cards: &[BoardCard]) -> Vec<String> {
        cards.iter().map(|c| c.key.clone()).collect()
    }

    #[test]
    fn a_lane_reads_unplaced_cards_newest_first_then_by_its_stored_place_as_the_web_board_does() {
        let mut lane = shared_cards("lane");
        in_lane_order(&mut lane);
        assert_eq!(keys_of(&lane), shared_keys("before"));
        let fixture = fixture();
        let moved = fixture["move"]["key"].as_str().unwrap();
        for card in &mut lane {
            if card.key == moved {
                card.order = fixture["move"]["order"].as_str().map(str::to_owned);
            }
        }
        in_lane_order(&mut lane);
        assert_eq!(keys_of(&lane), shared_keys("after"));
        let mut raw: Vec<serde_json::Value> = fixture["lane"].as_array().unwrap().clone();
        in_lane_order_json(&mut raw);
        let json_keys: Vec<&str> = raw.iter().filter_map(|c| c["key"].as_str()).collect();
        assert_eq!(json_keys, shared_keys("before"));
    }

    #[test]
    fn the_done_lane_reads_newest_done_first_as_the_web_board_does() {
        let mut done = shared_cards("done");
        in_lane_order(&mut done);
        assert_eq!(keys_of(&done), shared_keys("done_order"));
    }

    const NOW: i64 = 1_791_972_000;
    const ZONE: crate::done::Zone = crate::done::Zone::Fixed(0);
    const PICK: crate::done::Pick = crate::done::Pick {
        stretch: crate::done::Stretch::Week,
        range: None,
    };

    fn entries(names: &[&str]) -> Vec<LabelEntry> {
        names
            .iter()
            .enumerate()
            .map(|(i, n)| LabelEntry {
                id: i as i64 + 10,
                name: (*n).to_owned(),
                word: None,
                closes: *n == "Done",
                boards: Vec::new(),
            })
            .collect()
    }

    #[test]
    fn a_card_on_the_board_ignores_an_old_host_and_writes_none() {
        let raw = serde_json::json!({
            "board": {"lanes": [{"word": "new", "label": "New"}]},
            "cards": [{
                "key": "FTR-7", "kind": "feature", "project": "Ops", "status": "new",
                "label": "New", "lane": 1, "title": "Old host", "host": "shop.example.com",
                "changed_at": "2026-10-22T09:12:00.000Z"
            }]
        });
        let board: OneBoard = serde_json::from_value(raw).unwrap();
        assert!(
            board_lines(&board, NOW, ZONE, PICK)
                .iter()
                .any(|l| l.contains("FTR-7"))
        );
        let back = serde_json::to_value(&board.cards[0]).unwrap();
        assert!(back.get("host").is_none());
    }

    #[test]
    fn the_lanes_come_from_the_labels_words_in_lane_order_and_a_label_without_one_is_left_out() {
        let mut labels = entries(&["Done", "Waiting on me", "New", "Inbox", "Odd"]);
        labels[0].word = Some("done".into());
        labels[1].word = Some("validating".into());
        labels[2].word = Some("new".into());
        labels[4].word = Some("someday".into());
        let lanes = lanes_from(&labels);
        assert_eq!(
            lanes
                .iter()
                .map(|l| (l.word, l.label.as_str(), l.closes))
                .collect::<Vec<_>>(),
            [
                (Lane::New, "New", false),
                (Lane::Validating, "Waiting on me", false),
                (Lane::Done, "Done", true),
            ]
        );
        assert!(lanes_from(&entries(&["Inbox", "Done"])).is_empty());
        assert_eq!(
            lane_named(&labels, &lanes, "validating").map(|l| l.id),
            Some(11)
        );
    }

    #[test]
    fn the_board_prints_every_lane_in_order_with_its_count_and_cards() {
        let board = OneBoard {
            projects: Vec::new(),
            tints: Vec::new(),
            actives: Vec::new(),
            archived: Vec::new(),
            icon: None,
            icons: Vec::new(),
            people: Vec::new(),
            today: None,
            mentioned: Vec::new(),
            turns: std::collections::HashMap::new(),
            cursor: None,
            done: None,
            board: lanes(),
            cards: vec![
                card("FTR-41", Lane::Validating, Some("Catalog"), None),
                card("BUG-12", Lane::New, None, Some("grace")),
                card("FTR-40", Lane::Validating, Some("Paper"), Some("")),
            ],
        };
        let lines = board_lines(&board, NOW, ZONE, PICK);
        assert_eq!(lines[0], "New (1)");
        assert_eq!(
            lines[1],
            format!("  {:<9} {:<12} BUG-12 title  @grace", "BUG-12", "")
        );
        let needs = lines.iter().position(|l| l == "Validating (2)").unwrap();
        assert_eq!(
            lines[needs + 1],
            format!("  {:<9} {:<12} FTR-41 title", "FTR-41", "Catalog")
        );
        assert_eq!(
            lines[needs + 2],
            format!("  {:<9} {:<12} FTR-40 title", "FTR-40", "Paper")
        );
        let done = lines.iter().position(|l| l == "Done (0), closes").unwrap();
        assert_eq!(
            lines[done + 1..],
            [
                "  This week (0)",
                "  nothing done this week",
                "  This month (0)",
                "  This year (0)"
            ]
        );
        assert_eq!(lines.iter().filter(|l| l.is_empty()).count(), 5);
    }

    #[test]
    fn a_renamed_lane_prints_its_name_and_a_card_outside_the_lanes_still_shows() {
        let mut board = OneBoard {
            projects: Vec::new(),
            tints: Vec::new(),
            actives: Vec::new(),
            archived: Vec::new(),
            icon: None,
            icons: Vec::new(),
            people: Vec::new(),
            today: None,
            mentioned: Vec::new(),
            turns: std::collections::HashMap::new(),
            cursor: None,
            done: None,
            board: lanes(),
            cards: vec![card("FTR-9", Lane::Releasing, Some("Catalog"), None)],
        };
        board.board.lanes[4].label = "Blocked".to_owned();
        board.board.lanes.truncate(5);
        board
            .cards
            .push(card("FTR-8", Lane::Done, Some("Catalog"), None));
        let lines = board_lines(&board, NOW, ZONE, PICK);
        assert!(lines.contains(&"Blocked (1)".to_owned()), "{lines:?}");
        assert_eq!(
            lines.last().unwrap(),
            &format!("  {:<9} {:<12} FTR-8 title  in Done", "FTR-8", "Catalog")
        );
        assert_eq!(
            board_lines(&OneBoard::default(), NOW, ZONE, PICK),
            [NO_LANES]
        );
        let stray_only = OneBoard {
            projects: Vec::new(),
            tints: Vec::new(),
            actives: Vec::new(),
            archived: Vec::new(),
            icon: None,
            icons: Vec::new(),
            people: Vec::new(),
            today: None,
            mentioned: Vec::new(),
            turns: std::collections::HashMap::new(),
            cursor: None,
            done: None,
            board: Lanes::default(),
            cards: vec![card("FTR-3", Lane::New, None, None)],
        };
        assert_eq!(
            board_lines(&stray_only, NOW, ZONE, PICK),
            [format!("  {:<9} {:<12} FTR-3 title  in New", "FTR-3", "")]
        );
    }

    #[test]
    fn each_label_takes_its_word_from_the_boards_lanes_by_name_not_by_position() {
        let base_order = entries(&[
            "New",
            "In progress",
            "Done",
            "Validating",
            "Planned",
            "Releasing",
        ]);
        let lines = lane_lines(&base_order, &lanes().lanes);
        assert_eq!(
            lines,
            [
                format!("{:<12} New", "new"),
                format!("{:<12} Planned", "planned"),
                format!("{:<12} In progress", "in-progress"),
                format!("{:<12} Validating", "validating"),
                format!("{:<12} Releasing", "releasing"),
                format!("{:<12} {:<20} closes", "done", "Done"),
            ]
        );
        let old = lane_lines(
            &entries(&["Inbox", "Doing", "Review", "Done", "QA", "Ops", "Web"]),
            &[],
        );
        assert_eq!(old[0], format!("{:<12} Inbox", ""));
        assert_eq!(old[3], format!("{:<12} {:<20} closes", "", "Done"));
        let custom = lane_lines(&entries(&["Triage", "New"]), &lanes().lanes);
        assert_eq!(
            custom,
            [format!("{:<12} New", "new"), format!("{:<12} Triage", "")]
        );
    }

    #[test]
    fn a_lane_is_found_by_its_name_in_any_case_or_by_its_word_through_the_boards_lanes() {
        let base_order = entries(&[
            "New",
            "In progress",
            "Done",
            "Waiting on me",
            "Planned",
            "Releasing",
        ]);
        let mut renamed = lanes();
        renamed.lanes[3].label = "Waiting on me".to_owned();
        assert_eq!(
            lane_named(&base_order, &renamed.lanes, "waiting ON me")
                .unwrap()
                .id,
            13
        );
        assert_eq!(
            lane_named(&base_order, &renamed.lanes, "validating")
                .unwrap()
                .id,
            13
        );
        assert_eq!(
            lane_named(&base_order, &renamed.lanes, " validating ")
                .unwrap()
                .id,
            13
        );
        assert_eq!(
            lane_named(&base_order, &renamed.lanes, "in-progress")
                .unwrap()
                .id,
            11
        );
        assert_eq!(
            lane_named(&base_order, &renamed.lanes, "done").unwrap().id,
            12
        );
        assert!(lane_named(&base_order, &renamed.lanes, "QA ready").is_none());
        let old = entries(&["Inbox", "Doing", "Review", "Done", "QA", "Ops", "Web"]);
        assert!(lane_named(&old, &[], "validating").is_none());
        assert!(lane_named(&old, &[], "new").is_none());
        assert_eq!(lane_named(&old, &[], "done").unwrap().id, 13);
        assert_eq!(lane_named(&old, &[], "qa").unwrap().id, 14);
    }

    #[test]
    fn a_board_narrows_by_kind_and_person_and_counts_what_it_keeps() {
        let mut board = serde_json::json!({
            "cards": [
                {"key": "BUG-1", "kind": "bug", "status": "new", "assignee": "ada"},
                {"key": "TSK-2", "kind": "task", "status": "done", "assignee": null},
                {"key": "BUG-3", "kind": "bug", "status": "done", "assignee": ""},
            ],
            "done": {"total": 2},
        });
        assert_eq!(
            figures(board["cards"].as_array().unwrap()),
            serde_json::json!({"total": 3, "open": 1, "done": 2, "kinds": {"bug": 2, "task": 1}})
        );
        let untouched = board.clone();
        narrow(&mut board, &[], None);
        assert_eq!(board, untouched);
        narrow(&mut board, &["BUG".to_owned()], Some("none"));
        let keys: Vec<&str> = board["cards"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c["key"].as_str().unwrap())
            .collect();
        assert_eq!(keys, ["BUG-3"]);
        assert!(board.get("done").is_none());
        let ada = serde_json::json!({"kind": "bug", "assignee": "Ada"});
        assert!(narrowed(&ada, &[], Some("@ada")));
        assert!(!narrowed(&ada, &[], Some("grace")));
    }

    #[test]
    fn the_board_query_carries_each_filter_once_and_skips_empty_ones() {
        let q = BoardQuery {
            projects: vec!["Catalog".to_owned(), "Paper Two".to_owned(), String::new()],
            source: Some(Source::Agent),
            statuses: vec![Lane::Validating, Lane::Releasing],
            done: Some(50),
            since: Some("2026-12-05T10:00:00.000Z|33".to_owned()),
            marks: vec![Mark::Cross],
        };
        assert_eq!(
            query(&q),
            "?project=Catalog&project=Paper%20Two&source=agent&status=validating&status=releasing&mark=cross&done=50&since=2026-12-05T10%3A00%3A00.000Z%7C33"
        );
        assert_eq!(query(&BoardQuery::default()), "");
    }

    #[cfg(feature = "clap")]
    #[test]
    fn the_role_words_are_owner_editor_and_viewer_alone() {
        use clap::ValueEnum;
        assert_eq!(Role::of(true), Role::Owner);
        assert_eq!(Role::of(false), Role::Editor);
        for (word, role) in [
            ("owner", Role::Owner),
            ("editor", Role::Editor),
            ("viewer", Role::Viewer),
        ] {
            assert_eq!(Role::from_str(word, true).unwrap(), role);
            assert_eq!(serde_json::to_string(&role).unwrap(), format!("\"{word}\""));
        }
        for old in ["manager", "person", "reporter", "user"] {
            assert!(Role::from_str(old, true).is_err(), "{old}");
        }
        assert_eq!(
            serde_json::from_str::<Role>("\"user\"").unwrap(),
            Role::Editor
        );
        assert_eq!(Role::Owner.next().next().next(), Role::Owner);
        assert_eq!(
            [Role::Owner, Role::Editor, Role::Viewer].map(Role::said),
            ["an Owner", "an Editor", "a Viewer"]
        );
    }
}
