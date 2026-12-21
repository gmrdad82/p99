use serde_json::{Value, json};

use crate::card::{Mark, civil, day_name, days_of, rfc3339};
use crate::one_board::{BoardCard, DoneFigures, OneBoard};

pub use crate::reach::DAY;

pub const MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub enum Stretch {
    #[default]
    Week,
    Month,
    Year,
    Range,
}

pub const PERIODS: [Stretch; 3] = [Stretch::Week, Stretch::Month, Stretch::Year];

pub const STRETCHES: [Stretch; 4] = [Stretch::Week, Stretch::Month, Stretch::Year, Stretch::Range];

impl Stretch {
    pub fn id(self) -> &'static str {
        match self {
            Stretch::Week => "this-week",
            Stretch::Month => "this-month",
            Stretch::Year => "this-year",
            Stretch::Range => "range",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Stretch::Week => "This week",
            Stretch::Month => "This month",
            Stretch::Year => "This year",
            Stretch::Range => "Range",
        }
    }

    pub fn short(self) -> &'static str {
        match self {
            Stretch::Week => "Week",
            Stretch::Month => "Month",
            Stretch::Year => "Year",
            Stretch::Range => "Range",
        }
    }

    pub fn next(self) -> Stretch {
        match self {
            Stretch::Week => Stretch::Month,
            Stretch::Month => Stretch::Year,
            Stretch::Year | Stretch::Range => Stretch::Week,
        }
    }

    pub fn days(self, today: i64) -> Option<Days> {
        let (year, month, _) = civil(today);
        match self {
            Stretch::Week => Some(Days::since(week_start(today))),
            Stretch::Month => Some(Days::since(days_of(year, month, 1))),
            Stretch::Year => Some(Days::since(days_of(year, 1, 1))),
            Stretch::Range => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Days {
    pub from: i64,
    pub to: Option<i64>,
}

impl Days {
    pub fn since(from: i64) -> Days {
        Days { from, to: None }
    }

    pub fn between(a: i64, b: i64) -> Days {
        Days {
            from: a.min(b),
            to: Some(a.max(b)),
        }
    }

    pub fn holds(self, day: i64) -> bool {
        day >= self.from && self.to.is_none_or(|to| day <= to)
    }

    pub fn last(self, today: i64) -> i64 {
        self.to.unwrap_or(today.max(self.from))
    }

    pub fn said(self, today: i64) -> String {
        let to = self.last(today);
        let (now, _, _) = civil(today);
        let ((fy, fm, fd), (ty, tm, td)) = (civil(self.from), civil(to));
        let year = |y: i64| {
            if y == now {
                String::new()
            } else {
                format!(" {y}")
            }
        };
        let month = |m: i64| MONTHS[(m - 1) as usize];
        if self.from == to {
            format!("{fd} {}{}", month(fm), year(fy))
        } else if (fy, fm) == (ty, tm) {
            format!("{fd}–{td} {}{}", month(tm), year(ty))
        } else if fy == ty {
            format!("{fd} {} – {td} {}{}", month(fm), month(tm), year(ty))
        } else {
            format!(
                "{fd} {}{} – {td} {}{}",
                month(fm),
                year(fy),
                month(tm),
                year(ty)
            )
        }
    }
}

pub fn week_start(day: i64) -> i64 {
    day - (day + 3).rem_euclid(7)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Zone {
    #[default]
    Local,
    Fixed(i64),
}

impl Zone {
    pub fn offset(self, at: i64) -> i64 {
        match self {
            Zone::Local => crate::reach::local_offset(at),
            Zone::Fixed(offset) => offset,
        }
    }

    pub fn day(self, at: i64) -> i64 {
        (at + self.offset(at)).div_euclid(DAY)
    }
}

pub fn compact(n: u64) -> String {
    let Some((unit, letter)) = [(1_000_000_000, "B"), (1_000_000, "M"), (1_000, "K")]
        .into_iter()
        .find(|(unit, _)| n >= *unit)
    else {
        return n.to_string();
    };
    let whole = n / unit;
    let tenth = n % unit * 10 / unit;
    if whole >= 10 || tenth == 0 {
        format!("{whole}{letter}")
    } else {
        format!("{whole}.{tenth}{letter}")
    }
}

pub fn short(n: u64) -> String {
    if n < 1000 {
        return n.to_string();
    }
    let mut digits = n.ilog10() + 1;
    let scale = 10u64.pow(digits - 3);
    let mut kept = (n + scale / 2) / scale;
    if kept >= 1000 {
        kept /= 10;
        digits += 1;
    }
    let (power, unit) = match digits {
        ..=6 => (3, "k"),
        7..=9 => (6, "M"),
        _ => (9, "B"),
    };
    let whole = (digits - power) as usize;
    let mut text = kept.to_string();
    if whole >= 3 {
        text.push_str(&"0".repeat(whole - 3));
    } else {
        text.insert(whole, '.');
        text = text.trim_end_matches('0').trim_end_matches('.').to_owned();
    }
    format!("{text}{unit}")
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Pick {
    pub stretch: Stretch,
    pub range: Option<Days>,
}

impl Pick {
    pub fn range(from: i64, to: i64) -> Pick {
        Pick {
            stretch: Stretch::Range,
            range: Some(Days::between(from, to)),
        }
    }

    pub fn days(self, today: i64) -> Days {
        match (self.stretch, self.range) {
            (Stretch::Range, Some(range)) => range,
            (stretch, _) => stretch
                .days(today)
                .unwrap_or_else(|| Days::since(week_start(today))),
        }
    }

    pub fn label(self, today: i64) -> String {
        match (self.stretch, self.range) {
            (Stretch::Range, Some(range)) => range.said(today),
            (stretch, _) => stretch.label().to_owned(),
        }
    }

    pub fn nothing_done(self, today: i64) -> String {
        let label = self.label(today);
        match self.stretch {
            Stretch::Range => format!("nothing done in {label}"),
            _ => format!("nothing done {}", label.to_lowercase()),
        }
    }
}

pub fn done_at(done_at: Option<&str>, changed_at: &str) -> Option<i64> {
    rfc3339(done_at.unwrap_or(changed_at))
}

fn done_day(card: &BoardCard, zone: Zone) -> Option<i64> {
    done_at(card.done_at.as_deref(), &card.changed_at).map(|at| zone.day(at))
}

fn utc_year(card: &BoardCard) -> Option<i64> {
    done_at(card.done_at.as_deref(), &card.changed_at).map(|at| civil(at.div_euclid(DAY)).0)
}

pub struct Tally<'a> {
    pub total: u64,
    pub today: i64,
    pub periods: Vec<(Stretch, Days, u64)>,
    pub picked: (Pick, Days, u64),
    pub cards: Vec<&'a BoardCard>,
}

pub fn tally<'a>(
    cards: &[&'a BoardCard],
    figures: Option<&DoneFigures>,
    now: i64,
    zone: Zone,
    pick: Pick,
) -> Tally<'a> {
    let today = zone.day(now);
    let dated: Vec<(&BoardCard, Option<i64>)> =
        cards.iter().map(|&c| (c, done_day(c, zone))).collect();
    let held = |days: Days| {
        dated
            .iter()
            .filter(move |(_, day)| day.is_some_and(|d| days.holds(d)))
            .map(|(c, _)| *c)
    };
    let within = |days: Days| held(days).count() as u64;
    let year_now = civil(today).0;
    let year_count = |days: Days| {
        let Some(figures) = figures else {
            return within(days);
        };
        let counted: u64 = figures
            .groups
            .iter()
            .filter(|g| g.year.map(i64::from) == Some(year_now))
            .map(|g| g.n)
            .sum();
        let brought = dated
            .iter()
            .filter(|(c, _)| utc_year(c) == Some(year_now))
            .count() as u64;
        (counted + within(days)).saturating_sub(brought)
    };
    let count = |stretch: Stretch, days: Days| match stretch {
        Stretch::Year => year_count(days),
        _ => within(days),
    };
    let periods = PERIODS
        .iter()
        .filter_map(|&s| s.days(today).map(|days| (s, days, count(s, days))))
        .collect();
    let days = pick.days(today);
    let picked = (pick, days, count(pick.stretch, days));
    let listed = held(days).collect();
    let total = figures.map_or(cards.len() as u64, |f| f.count.max(cards.len() as u64));
    Tally {
        total,
        today,
        periods,
        picked,
        cards: listed,
    }
}

pub fn keep_marks(figures: &mut DoneFigures, marks: &[Mark]) {
    if marks.is_empty() {
        return;
    }
    figures
        .groups
        .retain(|g| Mark::keeps(marks, g.mark.as_deref()));
    figures.count = figures.groups.iter().map(|g| g.n).sum();
}

pub fn done_cards(board: &OneBoard) -> Option<(&str, Vec<&BoardCard>)> {
    let lane = board.board.lanes.iter().find(|l| l.closes)?;
    let cards = board
        .cards
        .iter()
        .filter(|c| c.status == lane.word)
        .collect();
    Some((lane.label.as_str(), cards))
}

pub fn summary(board: &OneBoard, now: i64, zone: Zone, pick: Pick) -> Value {
    let Some((label, cards)) = done_cards(board) else {
        return Value::Null;
    };
    let tally = tally(&cards, board.done.as_ref(), now, zone, pick);
    let today = tally.today;
    let span = |days: Days| (day_name(days.from), day_name(days.last(today)));
    let (pick, days, count) = tally.picked;
    let (from, to) = span(days);
    json!({
        "lane": label,
        "total": tally.total,
        "period": {
            "id": pick.stretch.id(),
            "label": pick.label(today),
            "from": from,
            "to": to,
            "count": count,
            "keys": tally.cards.iter().map(|c| c.key.clone()).collect::<Vec<_>>(),
        },
        "periods": tally.periods.iter().map(|(stretch, days, count)| {
            let (from, to) = span(*days);
            json!({"id": stretch.id(), "label": stretch.label(), "from": from, "to": to, "count": count})
        }).collect::<Vec<_>>(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const MADRID: Zone = Zone::Fixed(3600);

    fn at(text: &str) -> i64 {
        rfc3339(text).unwrap()
    }

    fn day(text: &str) -> i64 {
        crate::card::civil_day(text).unwrap()
    }

    fn done(key: &str, when: &str) -> BoardCard {
        serde_json::from_value(
            json!({"key": key, "kind": "task", "status": "done", "label": "Done",
            "title": key, "changed_at": when, "done_at": when}),
        )
        .unwrap()
    }

    #[test]
    fn done_periods_the_week_starts_on_monday_at_the_persons_midnight() {
        let today = day("2026-12-10");
        let week = Stretch::Week.days(today).unwrap();
        assert_eq!(day_name(week.from), "2026-12-07");
        let sunday = MADRID.day(at("2026-12-06T22:59:00Z"));
        let monday = MADRID.day(at("2026-12-06T23:00:00Z"));
        assert_eq!(day_name(sunday), "2026-12-06", "Sunday 23:59 in Madrid");
        assert_eq!(day_name(monday), "2026-12-07", "Monday 00:00 in Madrid");
        assert!(!week.holds(sunday));
        assert!(week.holds(monday));
        assert_eq!(week_start(day("2026-12-07")), day("2026-12-07"));
        assert_eq!(week_start(day("2026-12-13")), day("2026-12-07"));
    }

    #[test]
    fn done_periods_the_month_and_year_start_on_their_first_day() {
        let today = day("2026-03-15");
        let month = Stretch::Month.days(today).unwrap();
        let year = Stretch::Year.days(today).unwrap();
        assert_eq!(day_name(month.from), "2026-03-01");
        assert_eq!(day_name(year.from), "2026-01-01");
        assert!(month.holds(MADRID.day(at("2026-02-28T23:00:00Z"))));
        assert!(!month.holds(MADRID.day(at("2026-02-28T22:59:59Z"))));
        assert!(year.holds(MADRID.day(at("2025-12-31T23:00:00Z"))));
        assert!(!year.holds(MADRID.day(at("2025-12-31T22:59:59Z"))));
        assert_eq!(Stretch::Range.days(today), None);
    }

    #[test]
    fn done_periods_count_each_period_and_list_the_picked_one() {
        let now = at("2026-12-10T12:00:00Z");
        let cards = [
            done("TSK-1", "2026-12-07T00:30:00Z"),
            done("TSK-2", "2026-12-06T22:59:00Z"),
            done("TSK-3", "2026-12-01T10:00:00Z"),
            done("TSK-4", "2026-11-30T22:59:00Z"),
            done("TSK-5", "2026-02-01T10:00:00Z"),
            done("TSK-6", "2025-12-31T22:59:00Z"),
        ];
        let refs: Vec<&BoardCard> = cards.iter().collect();
        let tally = tally(&refs, None, now, MADRID, Pick::default());
        let counts: Vec<(Stretch, u64)> = tally.periods.iter().map(|(s, _, n)| (*s, *n)).collect();
        assert_eq!(
            counts,
            [(Stretch::Week, 1), (Stretch::Month, 3), (Stretch::Year, 5)]
        );
        let keys: Vec<&str> = tally.cards.iter().map(|c| c.key.as_str()).collect();
        assert_eq!(keys, ["TSK-1"]);
        assert_eq!(tally.total, 6);
        let range = tally_of(
            &refs,
            now,
            Pick::range(day("2026-12-06"), day("2026-11-30")),
        );
        assert_eq!(
            range.picked.2, 3,
            "Nov 30 at 23:59 in Madrid is still Nov 30"
        );
        assert_eq!(
            range.picked.1,
            Days::between(day("2026-11-30"), day("2026-12-06"))
        );
    }

    fn tally_of<'a>(cards: &[&'a BoardCard], now: i64, pick: Pick) -> Tally<'a> {
        tally(cards, None, now, MADRID, pick)
    }

    #[test]
    fn done_periods_a_paged_board_counts_the_year_from_the_workers_figures() {
        use crate::one_board::DoneGroup;
        let now = at("2026-12-10T12:00:00Z");
        let cards = [
            done("TSK-1", "2026-12-08T10:00:00Z"),
            done("TSK-2", "2026-11-20T10:00:00Z"),
        ];
        let refs: Vec<&BoardCard> = cards.iter().collect();
        let group = |year: i32, n: u64| DoneGroup {
            project: None,
            mark: Some("check".to_owned()),
            year: Some(year),
            n,
        };
        let figures = DoneFigures {
            count: 1500,
            groups: vec![group(2026, 1223), group(2025, 277)],
        };
        let tally = tally(&refs, Some(&figures), now, MADRID, Pick::default());
        let counts: Vec<u64> = tally.periods.iter().map(|(_, _, n)| *n).collect();
        assert_eq!(counts, [1, 1, 1223]);
        assert_eq!(tally.total, 1500);
    }

    #[test]
    fn done_periods_short_numbers_keep_three_figures() {
        for (n, said) in [
            (0, "0"),
            (999, "999"),
            (1000, "1k"),
            (1223, "1.22k"),
            (1955, "1.96k"),
            (2480, "2.48k"),
            (5361, "5.36k"),
            (24_800, "24.8k"),
            (99_950, "100k"),
            (100_000, "100k"),
            (999_499, "999k"),
            (999_500, "1M"),
            (1_250_000, "1.25M"),
            (3_000_000_000, "3B"),
        ] {
            assert_eq!(short(n), said, "{n}");
        }
    }

    #[test]
    fn compact_floors_to_one_decimal_under_ten_and_whole_above() {
        for (n, said) in [
            (0, "0"),
            (999, "999"),
            (1000, "1K"),
            (1999, "1.9K"),
            (6035, "6K"),
            (6305, "6.3K"),
            (12_345, "12K"),
            (999_999, "999K"),
            (1_250_000, "1.2M"),
            (3_000_000_000, "3B"),
        ] {
            assert_eq!(compact(n), said, "{n}");
        }
    }

    #[test]
    fn done_periods_a_range_says_its_days_with_the_year_only_when_not_this_one() {
        let today = day("2026-12-12");
        let said = |a: &str, b: &str| Days::between(day(a), day(b)).said(today);
        assert_eq!(said("2026-12-03", "2026-12-12"), "3–12 Dec");
        assert_eq!(said("2026-12-12", "2026-12-03"), "3–12 Dec");
        assert_eq!(said("2026-11-28", "2026-12-03"), "28 Nov – 3 Dec");
        assert_eq!(said("2026-12-05", "2026-12-05"), "5 Dec");
        assert_eq!(said("2025-12-03", "2025-12-12"), "3–12 Dec 2025");
        assert_eq!(said("2025-12-28", "2026-01-03"), "28 Dec 2025 – 3 Jan");
    }

    #[test]
    fn done_periods_cycle_the_three_periods() {
        assert_eq!(Stretch::Week.next(), Stretch::Month);
        assert_eq!(Stretch::Month.next(), Stretch::Year);
        assert_eq!(Stretch::Year.next(), Stretch::Week);
        assert_eq!(Stretch::Range.next(), Stretch::Week);
        let ids: Vec<&str> = STRETCHES.iter().map(|s| s.id()).collect();
        assert_eq!(ids, ["this-week", "this-month", "this-year", "range"]);
    }
}
