use std::time::Duration;

pub fn pause(wait: Duration) {
    std::thread::sleep(paced("P99_TEST_PAUSES", wait));
}

pub fn limit(wait: Duration) -> Duration {
    paced("P99_TEST_LIMITS", wait)
}

fn paced(name: &str, wait: Duration) -> Duration {
    if cfg!(debug_assertions) {
        let said = std::env::var(name).ok();
        scaled(wait, said.and_then(|s| s.parse().ok()))
    } else {
        wait
    }
}

fn scaled(wait: Duration, by: Option<f64>) -> Duration {
    match by {
        Some(by) if by.is_finite() && by > 0.0 && by < 1.0 => wait.mul_f64(by),
        _ => wait,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_wait_only_ever_shrinks_and_keeps_its_length_with_nothing_said() {
        let wait = Duration::from_secs(10);
        assert_eq!(scaled(wait, Some(0.1)), Duration::from_secs(1));
        for by in [
            None,
            Some(0.0),
            Some(-1.0),
            Some(1.0),
            Some(9.0),
            Some(f64::NAN),
        ] {
            assert_eq!(scaled(wait, by), wait);
        }
    }
}
