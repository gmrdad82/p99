use crate::one_board::OneBoard;

pub const DAYS: i64 = 14;

pub fn forgotten(active: Option<&str>, now: i64) -> bool {
    let since = (now.div_euclid(86_400) - DAYS) * 86_400;
    active
        .and_then(crate::card::rfc3339)
        .is_none_or(|at| at < since)
}

pub fn latest<'a>(times: impl IntoIterator<Item = Option<&'a str>>) -> Option<&'a str> {
    times
        .into_iter()
        .flatten()
        .filter(|at| crate::card::rfc3339(at).is_some())
        .max_by_key(|at| crate::card::rfc3339(at))
}

pub fn space_active(board: &OneBoard) -> Option<String> {
    latest(
        board
            .projects
            .iter()
            .zip(&board.actives)
            .filter(|(name, _)| !board.archived.contains(name))
            .map(|(_, at)| at.as_deref()),
    )
    .map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_766_318_400;

    #[test]
    fn a_place_is_forgotten_with_no_activity_in_fourteen_days_from_today() {
        assert_eq!(crate::card::iso(NOW), "2025-12-21T12:00:00Z");
        assert!(!forgotten(Some("2025-12-07T00:00:00Z"), NOW));
        assert!(forgotten(Some("2025-12-06T23:59:59Z"), NOW));
        assert!(forgotten(None, NOW));
        assert!(forgotten(Some("not a time"), NOW));
    }

    #[test]
    fn a_space_is_as_active_as_its_newest_project_left_on_the_board() {
        let board = OneBoard {
            projects: vec!["Shop".into(), "Old".into(), "Blog".into()],
            actives: vec![
                Some("2025-12-01T10:00:00Z".into()),
                Some("2025-12-20T10:00:00Z".into()),
                None,
            ],
            archived: vec!["Old".into()],
            ..OneBoard::default()
        };
        assert_eq!(
            space_active(&board).as_deref(),
            Some("2025-12-01T10:00:00Z")
        );
        assert_eq!(space_active(&OneBoard::default()), None);
    }
}
