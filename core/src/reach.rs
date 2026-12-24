use std::time::Duration;

pub const DAY: i64 = 86_400;

pub const GAPS: [Duration; 5] = [
    Duration::from_secs(5),
    Duration::from_secs(15),
    Duration::from_secs(60),
    Duration::from_secs(300),
    Duration::from_secs(900),
];

pub const PAUSE: &str = "This space reached its Cloudflare daily limit. It comes back at the daily reset, or once the Cloudflare plan is upgraded. Your cards are safe.";
pub const LOCKED: &str = "its key can't be read; trying again on its own";

pub fn locked(why: &str) -> String {
    format!("{LOCKED} ({})", why.trim())
}

pub fn is_locked(why: &str) -> bool {
    why.starts_with(LOCKED)
}

#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub enum Reach {
    #[default]
    Online,
    Offline(String),
    Limited {
        until: i64,
    },
}

impl Reach {
    pub fn of(missed: Option<&str>, now: i64) -> Reach {
        match missed {
            None => Reach::Online,
            Some(why) if daily_limit(why) => Reach::Limited {
                until: next_midnight(now),
            },
            Some(why) => Reach::Offline(reason(why)),
        }
    }

    pub fn word(&self) -> &'static str {
        match self {
            Reach::Online => "online",
            Reach::Offline(_) => "offline",
            Reach::Limited { .. } => "limited",
        }
    }

    pub fn online(&self) -> bool {
        matches!(self, Reach::Online)
    }

    pub fn said(&self) -> String {
        match self {
            Reach::Online => "online".to_owned(),
            Reach::Offline(why) => why.clone(),
            Reach::Limited { .. } => PAUSE.to_owned(),
        }
    }
}

pub fn pause_of(why: &str) -> bool {
    let low = why.to_lowercase();
    daily_limit(why)
        || low.contains("taking a break")
        || (low.contains("cloudflare")
            && low.contains("daily")
            && low.contains("limit")
            && low.contains("reached"))
}

pub fn paused(why: &str) -> Option<String> {
    pause_of(why).then(|| PAUSE.to_owned())
}

pub fn daily_limit(why: &str) -> bool {
    let low = why.to_lowercase();
    let daily = low.contains("midnight utc")
        || low.contains("taking a break")
        || low.contains("daily reset")
        || (low.contains("daily") && low.contains("limit"));
    crate::client::server_trouble(why) && daily
}

pub fn reason(why: &str) -> String {
    let why = why.trim();
    if let Some(rest) = why.strip_prefix("cannot reach ") {
        let base = rest.split(": ").next().unwrap_or(rest);
        let host = base.split_once("://").map_or(base, |(_, rest)| rest);
        let host = host.split(['/', '?', '#']).next().unwrap_or(host);
        return format!("no answer from {host}");
    }
    if crate::client::server_trouble(why)
        && let Some(cut) = why.rfind(" (")
    {
        return why[..cut].to_owned();
    }
    why.to_owned()
}

pub fn refused(why: &str) -> bool {
    crate::client::status_of(why) == Some(401) && !why.starts_with("the signature's timestamp")
}

pub fn next_midnight(now: i64) -> i64 {
    (now.div_euclid(DAY) + 1) * DAY
}

#[cfg(unix)]
#[allow(clippy::useless_conversion)]
pub fn local_offset(at: i64) -> i64 {
    let time = at as libc::time_t;
    let mut tm = std::mem::MaybeUninit::<libc::tm>::zeroed();
    let filled = unsafe { libc::localtime_r(&time, tm.as_mut_ptr()) };
    if filled.is_null() {
        return 0;
    }
    i64::from(unsafe { tm.assume_init() }.tm_gmtoff)
}

#[cfg(not(unix))]
pub fn local_offset(_at: i64) -> i64 {
    0
}

pub fn gap(gaps: &[Duration], step: usize) -> Duration {
    match gaps.len() {
        0 => GAPS[0],
        n => gaps[step.min(n - 1)],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_796_515_200 + 13 * 3600 + 25 * 60;

    #[test]
    fn a_daily_limit_answer_is_limited_until_the_next_midnight_utc_and_says_the_one_pause() {
        let reads = "This space's database has used up today's free Cloudflare reads; it works again after midnight UTC, or on a paid Workers plan (503)";
        let writes = "This space's database has used up today's free Cloudflare writes; it works again after midnight UTC, or on a paid Workers plan (503)";
        let any = "This space has reached a Cloudflare limit; it works again after midnight UTC, or on a paid Workers plan (503)";
        for why in [
            reads,
            "D1_ERROR: Exceeded the daily limit of rows read (500)",
            "the Worker answered 503: daily read limit",
            writes,
            any,
            &format!("{PAUSE} (503)"),
        ] {
            let reach = Reach::of(Some(why), NOW);
            let until = 1_796_515_200 + DAY;
            assert_eq!(reach, Reach::Limited { until }, "{why}");
            assert_eq!(reach.word(), "limited");
            assert_eq!(reach.said(), PAUSE);
        }
        assert!(!daily_limit(&reads.replace("(503)", "(429)")));
    }

    #[test]
    fn every_daily_limit_says_the_limit_was_reached_and_the_reset_or_an_upgrade_brings_it_back() {
        assert!(PAUSE.contains("reached its Cloudflare daily limit"));
        assert!(PAUSE.contains("daily reset"));
        assert!(PAUSE.contains("Cloudflare plan is upgraded"));
        assert!(!PAUSE.to_lowercase().contains("free"));
        assert!(!PAUSE.chars().any(|c| c.is_ascii_digit()));
        let old = "This space's Cloudflare account reached its free daily D1 read limit, not a P99 problem; it works again at 00:00 UTC. The limit is the Cloudflare account's, shared with anything else on it: raise it on its Cloudflare plan";
        let calm = "This space is taking a break until 00:00 UTC. It has used today's free allowance. Your cards are safe, and it comes back by itself.";
        for why in [
            old,
            calm,
            PAUSE,
            &format!("{old} (503)"),
            &format!("{calm} (503)"),
            &format!("{PAUSE} (503)"),
        ] {
            assert_eq!(paused(why).as_deref(), Some(PAUSE), "{why}");
        }
        for other in [
            "This space's database is full; delete old cards or upgrade the Cloudflare plan (503)",
            "today's limit of 100 mails is reached (429)",
            "no such route (404)",
            "cannot reach https://p99.example.com/_p99: connection refused",
        ] {
            assert_eq!(paused(other), None, "{other}");
        }
    }

    #[test]
    fn a_bare_500_a_network_error_or_a_refusal_is_offline() {
        let cases = [
            ("the Worker answered 500", "the Worker answered 500"),
            ("the Worker answered 503", "the Worker answered 503"),
            (
                "cannot reach https://p99.example.com/_p99: connection refused",
                "no answer from p99.example.com",
            ),
            ("the hub is busy (503)", "the hub is busy"),
            (
                "This space's database is full; delete old cards or upgrade the Cloudflare plan (503)",
                "This space's database is full; delete old cards or upgrade the Cloudflare plan",
            ),
            (
                "today's limit of 100 mails is reached (429)",
                "today's limit of 100 mails is reached (429)",
            ),
        ];
        for (why, said) in cases {
            let reach = Reach::of(Some(why), NOW);
            assert_eq!(reach, Reach::Offline(said.to_owned()), "{why}");
            assert_eq!(reach.word(), "offline");
            assert_eq!(reach.said(), said);
        }
        assert_eq!(Reach::of(None, NOW), Reach::Online);
        assert_eq!(Reach::Online.word(), "online");
    }

    #[test]
    fn only_a_key_the_space_turns_down_is_refused() {
        for why in [
            "the signature does not verify (401)",
            "unknown or missing X-P99-Key-Id (401)",
        ] {
            assert!(refused(why), "{why}");
        }
        for why in [
            "cannot reach https://p99.example.com: refused",
            "the Worker answered 500",
            "today's limit of 100 mails is reached (429)",
            "a parked code opens nothing (403)",
            "the signature's timestamp is more than a minute away from the Worker's clock; check this computer's clock (401)",
        ] {
            assert!(!refused(why), "{why}");
        }
    }

    #[test]
    fn midnight_wraps_the_day() {
        assert_eq!(next_midnight(0), DAY);
        assert_eq!(next_midnight(DAY - 1), DAY);
        assert_eq!(next_midnight(DAY), 2 * DAY);
    }

    #[test]
    fn the_gaps_grow_to_fifteen_minutes_and_stay_there() {
        let seen: Vec<u64> = (0..8).map(|step| gap(&GAPS, step).as_secs()).collect();
        assert_eq!(seen, [5, 15, 60, 300, 900, 900, 900, 900]);
        assert_eq!(gap(&[], 3), GAPS[0]);
    }
}
