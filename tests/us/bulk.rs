use serde_json::json;

use crate::desk::{Desk, Item};

#[test]
fn us_bulk_001_p99_card_status_moves_several_cards_in_one_write_and_answers_per_key() {
    let desk = Desk::new(
        "us-bulk-001-cli",
        vec![
            Item::new(12, "The total does not update").in_lane("Planned"),
            Item::new(13, "The coupon is refused").in_lane("In progress"),
            Item::new(14, "The cart empties itself").in_lane("Validating"),
        ],
    );
    let moved = desk
        .home
        .p99(&["card", "status", "BUG-12", "13", "BUG-14", "new"]);
    moved.ok();
    assert_eq!(
        moved.stdout,
        "BUG-12 is in New\nBUG-13 is in New\nBUG-14 is in New\n"
    );
    let writes = desk.calls("POST", "/_p99/v1/move");
    assert_eq!(writes.len(), 1, "several keys go in one write");
    assert_eq!(
        writes[0].json(),
        json!({"keys": ["12", "13", "14"], "lane": "new"})
    );
    assert!(
        desk.calls("POST", "/_p99/v1/cards/BUG-12/status")
            .is_empty()
    );

    let answered = desk.home.p99(&[
        "card", "status", "BUG-12", "BUG-99", "BUG-13", "planned", "--json",
    ]);
    assert_eq!(answered.code, Some(1), "{}", answered.stderr);
    let list = serde_json::from_str::<serde_json::Value>(&answered.stdout).unwrap();
    assert_eq!(list[0]["key"], "BUG-12");
    assert_eq!(list[0]["label"], "Planned");
    assert_eq!(list[1], json!({"key": "BUG-99", "error": "no card BUG-99"}));
    assert_eq!(list[2]["label"], "Planned");
    assert_eq!(answered.stderr, "p99: BUG-99: no card BUG-99\n");
}
