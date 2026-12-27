use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{
    BoardQuery, CardRef, CardSummary, Core, CoreError, ErrorKind, Event, Person, Space,
    config_error, from_door, invalid, store_error,
};
use crate::card::{Lane, Mark, civil_day, day_name};
use crate::client::Client;
use crate::done::{Days, Pick, Stretch};
use crate::local::same_card;
use crate::profile::{Profile, Sort};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProfileView {
    pub space: String,
    pub email: String,
    pub name: String,
    pub username: String,
    pub avatar: Option<String>,
    pub sort_spaces: String,
    pub sort_projects: String,
    pub space_order: Vec<String>,
    #[serde(default)]
    pub space_colours: std::collections::BTreeMap<String, usize>,
    #[serde(default)]
    pub fresh: bool,
    #[serde(default)]
    pub read_at: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProfileEdit {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub username: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct SortPrefs {
    #[serde(default)]
    pub sort_spaces: Option<String>,
    #[serde(default)]
    pub sort_projects: Option<String>,
    #[serde(default)]
    pub space_order: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProjectActivity {
    pub name: String,
    pub active_at: Option<String>,
    pub archived: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct DoneQuery {
    #[serde(flatten)]
    pub board: BoardQuery,
    #[serde(default)]
    pub period: String,
    #[serde(default)]
    pub from: Option<String>,
    #[serde(default)]
    pub to: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DonePeriod {
    pub id: String,
    pub label: String,
    pub from: String,
    pub to: String,
    pub count: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DoneView {
    pub space: String,
    pub label: String,
    pub total: u64,
    pub period: DonePeriod,
    pub periods: Vec<DonePeriod>,
    pub cards: Vec<CardSummary>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MarkNote {
    pub mark: String,
    pub by: Option<Person>,
    pub at: String,
    pub note: Option<String>,
    pub comment: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LinkView {
    pub reference: String,
    pub note: Option<String>,
    pub by: Option<Person>,
    pub at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CommitView {
    pub sha: String,
    pub subject: String,
    pub rel: String,
    pub hosts: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LandingView {
    pub host: String,
    pub at: String,
    pub sha: String,
    pub version: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GithubView {
    pub kind: String,
    pub rel: String,
    pub repo: String,
    pub number: i64,
    pub url: String,
    pub at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MergedView {
    pub key: String,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CardMore {
    pub space: String,
    pub key: String,
    pub mark: Option<MarkNote>,
    pub links: Vec<LinkView>,
    pub commits: Vec<CommitView>,
    pub landings: Vec<LandingView>,
    pub landing_branch: bool,
    pub github: Vec<GithubView>,
    pub duplicate_of: Option<String>,
    pub merged: Vec<MergedView>,
    pub fresh: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MergeView {
    pub into: String,
    pub merged: Vec<String>,
    pub unchanged: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DeletedView {
    pub key: String,
    pub comments: u64,
    pub files: u64,
    pub retrying: u64,
    pub unlinked: Vec<String>,
}

const LAST_35_DAYS: &str = "last-35-days";

fn profile_view(space: &str, value: &Value) -> ProfileView {
    let profile = Profile::read(value);
    ProfileView {
        space: space.to_owned(),
        email: profile.email,
        name: profile.name,
        username: profile.username,
        avatar: profile.avatar,
        sort_spaces: profile.sort_spaces.said().to_owned(),
        sort_projects: profile.sort_projects.said().to_owned(),
        space_order: profile.space_order,
        space_colours: profile.space_colours,
        fresh: true,
        read_at: None,
        note: None,
    }
}

fn missed_error(missed: crate::profile::Missed) -> CoreError {
    if missed.offline {
        return CoreError::new(ErrorKind::Offline, missed.said);
    }
    let said = match (
        crate::client::status_of(&missed.said),
        missed.said.rsplit_once(" ("),
    ) {
        (Some(_), Some((head, _))) if missed.refused => head.to_owned(),
        _ => missed.said,
    };
    CoreError::new(ErrorKind::Refused, said)
}

fn sort_word(word: Option<&str>) -> Result<Option<&'static str>, CoreError> {
    match word.map(str::trim) {
        None => Ok(None),
        Some(w @ ("smart" | "manual" | "activity")) => Ok(Some(Sort::from_word(w).word())),
        Some(other) => Err(invalid(format!("{other} isn't a sort: smart or manual"))),
    }
}

fn day_of(text: Option<&str>, which: &str) -> Result<i64, CoreError> {
    let text = text.map(str::trim).unwrap_or_default();
    civil_day(text).ok_or_else(|| {
        invalid(format!(
            "the range needs its {which} day as YYYY-MM-DD, such as 2026-12-03"
        ))
    })
}

pub(crate) fn pick_of(query: &DoneQuery) -> Result<Option<Pick>, CoreError> {
    let stretch = match query.period.trim() {
        "" | "this-week" | "week" => Stretch::Week,
        "this-month" | "month" => Stretch::Month,
        "this-year" | "year" => Stretch::Year,
        LAST_35_DAYS | "all" => return Ok(None),
        "range" => {
            let from = day_of(query.from.as_deref(), "first")?;
            let to = day_of(query.to.as_deref(), "last")?;
            return Ok(Some(Pick::range(from, to)));
        }
        other => {
            return Err(invalid(format!(
                "{other} isn't a period: this-week, this-month, this-year, last-35-days or range"
            )));
        }
    };
    Ok(Some(Pick {
        stretch,
        range: None,
    }))
}

fn period(id: &str, label: String, days: Days, today: i64, count: u64) -> DonePeriod {
    DonePeriod {
        id: id.to_owned(),
        label,
        from: day_name(days.from),
        to: day_name(days.last(today)),
        count,
    }
}

impl Core {
    fn online(&self) -> Result<(), CoreError> {
        if self.offline {
            return Err(CoreError::new(
                ErrorKind::Offline,
                "P99 was opened offline, so nothing can be sent",
            ));
        }
        Ok(())
    }

    fn reach(&self, space: &str) -> Result<Client, CoreError> {
        self.known(space)?;
        self.online()?;
        Client::for_account(&self.config(), space, &None)
            .map(|client| client.keeping(self.local.clone()))
            .map_err(config_error)
    }

    fn kept_person(&self) -> Option<Profile> {
        self.local
            .kept_profile()
            .map(|kept| Profile::read(&kept["profile"]))
    }

    fn ask_profile(&self, change: &crate::profile::Change) -> Result<ProfileView, CoreError> {
        let config = self.config();
        let order = self
            .kept_person()
            .map(|p| p.space_order)
            .unwrap_or_default();
        let places = crate::profile::places(&config, None, &order)
            .map_err(|why| CoreError::new(ErrorKind::NoSpace, why))?;
        self.online()?;
        let mine = crate::profile::ask(&config, Some(&self.local), &places, change, &None)
            .map_err(missed_error)?;
        let at = crate::card::iso(crate::client::now());
        let _ = self.local.keep_profile(&mine.value, mine.from.word(), &at);
        self.keep_my_face(&config, &mine);
        let mut view = profile_view(mine.from.word(), &mine.value);
        view.read_at = Some(at);
        if !mine.skipped.is_empty() {
            view.note = Some(mine.skipped.join("; "));
        }
        Ok(view)
    }

    fn keep_my_face(&self, config: &crate::config::Config, mine: &crate::profile::Mine) {
        let profile = Profile::read(&mine.value);
        let Some(version) = profile
            .avatar
            .as_deref()
            .and_then(crate::profile::face_version)
        else {
            return;
        };
        if profile.username.is_empty() {
            return;
        }
        let faces = crate::faces::Faces::here();
        if faces.kept_any(&profile.username, &version).is_some() {
            return;
        }
        match &mine.from {
            crate::profile::Place::Space(slug) => {
                if let Ok(client) = Client::for_account(config, slug, &None) {
                    let _ = faces.get(&client, slug, &profile.username, &version);
                }
            }
            crate::profile::Place::Door { base, token } => {
                if let Ok(bytes) = crate::profile::door_picture(base, token) {
                    let _ = faces.keep(crate::profile::SHARED, &profile.username, &version, &bytes);
                }
            }
        }
    }

    pub fn kept_profile(&self, note: Option<String>) -> Option<ProfileView> {
        if let Some(demo) = &self.demo {
            return demo.kept_profile();
        }
        let kept = self.local.kept_profile()?;
        let mut view = profile_view(kept["from"].as_str().unwrap_or_default(), &kept["profile"]);
        view.fresh = false;
        view.read_at = kept["read_at"].as_str().map(str::to_owned);
        view.note = note;
        Some(view)
    }

    fn ask_me_again(&self) {
        if let Some(merged) = self
            .merged
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .as_ref()
        {
            for at in 0..merged.spaces.len() {
                merged.ask_me(at);
            }
        }
    }

    fn number_of(&self, space: &str, raw: &str) -> Result<String, CoreError> {
        let raw = raw.trim();
        let real = if raw.starts_with('~') {
            self.local
                .renamed(space, raw)
                .map_err(store_error)?
                .ok_or_else(|| invalid(format!("{raw} waits to be filed and has no key yet")))?
        } else {
            raw.to_owned()
        };
        crate::wire::item_number(&real)
            .map(|n| n.to_string())
            .ok_or_else(|| invalid(format!("{raw} isn't a card key; try BUG-12 or 12")))
    }

    fn changed(&self, space: &str) {
        (self.listener)(Event::BoardChanged {
            space: space.to_owned(),
        });
        self.sync_now();
    }

    pub(crate) fn keep_sessions(&self) {
        if cfg!(test) {
            return;
        }
        let Ok(mut config) = crate::config::Config::load_from(&self.config_file) else {
            return;
        };
        let literal: Vec<String> = config
            .accounts
            .iter()
            .filter(|(_, account)| match &account.session {
                Some(crate::secret::Secret::Text(text)) => {
                    !text.is_empty() && !crate::vault::is_reference(text.as_str())
                }
                _ => false,
            })
            .map(|(slug, _)| slug.clone())
            .collect();
        let kept: Vec<&String> = literal
            .iter()
            .filter(|slug| {
                config
                    .keep_secret(
                        &format!("{slug}.session"),
                        &crate::keychain::Store::Keychain,
                    )
                    .is_ok()
            })
            .collect();
        if kept.is_empty() || config.save_to(&self.config_file).is_err() {
            return;
        }
        *self
            .config
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = config;
    }

    fn kept_space(
        &self,
        space: crate::door::Space,
        joined: &crate::door::Joined,
        held: Option<&str>,
    ) -> Result<Space, CoreError> {
        let space = crate::door::named(space, joined);
        let mut slug = String::new();
        let mut unkept = None;
        self.keep_config(|config| {
            slug = match held.filter(|held| config.accounts.contains_key(*held)) {
                Some(held) => {
                    crate::door::keep_joined_as(config, held, &space, joined);
                    held.to_owned()
                }
                None => crate::door::keep_joined(config, &space, joined),
            };
            unkept = config
                .keep_secret(
                    &format!("{slug}.session"),
                    &crate::keychain::Store::Keychain,
                )
                .err();
        })?;
        self.tell_unkept(&format!("your session in {slug}"), unkept);
        self.start();
        (self.listener)(Event::BoardChanged {
            space: slug.clone(),
        });
        self.spaces()
            .into_iter()
            .find(|s| s.slug == slug)
            .ok_or_else(|| CoreError::new(ErrorKind::Config, "the joined space was not kept"))
    }

    pub fn join_door(
        &self,
        slug: &str,
        code: &str,
        totp: Option<&str>,
    ) -> Result<Space, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        let door = crate::door::id_of(&self.config()).map_err(from_door)?;
        self.join_door_at(&door, slug, code, totp)
    }

    fn join_door_at(
        &self,
        door: &str,
        slug: &str,
        code: &str,
        totp: Option<&str>,
    ) -> Result<Space, CoreError> {
        let token = crate::door::token_of(&self.config()).ok_or_else(|| {
            CoreError::new(
                ErrorKind::Refused,
                "sign in first, then join a space it lists",
            )
        })?;
        let listed = crate::door::spaces_at(door, &token).map_err(from_door)?;
        let held = crate::door::joined_slugs(&self.config(), &listed);
        let at = listed
            .iter()
            .position(|s| s.handle == slug)
            .or_else(|| held.iter().position(|h| h.as_deref() == Some(slug)))
            .or_else(|| listed.iter().position(|s| s.slug == slug));
        let space = at
            .and_then(|at| listed.into_iter().nth(at))
            .ok_or_else(|| {
                CoreError::new(
                    ErrorKind::NoSpace,
                    format!("the sign-in lists no space {slug}"),
                )
            })?;
        let joined = crate::door::join(&space.url, code, totp).map_err(from_door)?;
        self.kept_space(space, &joined, None)
    }

    pub fn relink(&self, space: &str, code: &str, totp: Option<&str>) -> Result<Space, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        self.known(space)?;
        let config = self.config();
        let account = &config.accounts[space];
        let url = account
            .url
            .clone()
            .ok_or_else(|| config_error(format!("{space} has no address in the config")))?;
        let joined = crate::door::join(&url, code, totp).map_err(from_door)?;
        let found = match account.handle.as_deref().map(str::trim) {
            Some(handle) if !handle.is_empty() => crate::door::Space {
                handle: handle.to_owned(),
                slug: space.to_owned(),
                name: account.title(space).to_owned(),
                url,
                direct: account.board.is_some(),
                linked: false,
            },
            _ => crate::door::Space {
                handle: String::new(),
                slug: String::new(),
                name: String::new(),
                url,
                direct: account.board.is_some(),
                linked: false,
            },
        };
        self.kept_space(found, &joined, Some(space))
    }

    pub fn profile(&self) -> Result<ProfileView, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.profile();
        }
        match self.ask_profile(&crate::profile::Change::default()) {
            Ok(view) => Ok(self.colours_saved(view)),
            Err(error) => self.kept_profile(Some(error.message.clone())).ok_or(error),
        }
    }

    fn colours_saved(&self, view: ProfileView) -> ProfileView {
        let person = Profile {
            space_order: view.space_order.clone(),
            space_colours: view.space_colours.clone(),
            ..Default::default()
        };
        let all = self.space_slots(&self.config(), Some(person));
        if all == view.space_colours {
            return view;
        }
        self.ask_profile(&crate::profile::Change {
            space_colours: Some(&all),
            ..Default::default()
        })
        .unwrap_or(view)
    }

    pub fn set_profile(&self, edit: &ProfileEdit) -> Result<ProfileView, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.set_profile(edit);
        }
        let name = edit.name.as_deref().map(str::trim);
        let username = edit
            .username
            .as_deref()
            .map(|u| u.trim().trim_start_matches('@'));
        if name.is_some_and(str::is_empty) {
            return Err(invalid("a name needs words"));
        }
        if username.is_some_and(str::is_empty) {
            return Err(invalid("a username needs letters"));
        }
        let view = self.ask_profile(&crate::profile::Change {
            name,
            username,
            ..Default::default()
        })?;
        self.ask_me_again();
        Ok(view)
    }

    pub fn set_picture(&self, file: &Path) -> Result<ProfileView, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.set_picture(file);
        }
        let (kind, bytes) = crate::profile::picture_in(file).map_err(invalid)?;
        let view = self.ask_profile(&crate::profile::Change {
            picture: Some((kind, &bytes)),
            ..Default::default()
        })?;
        self.ask_me_again();
        Ok(view)
    }

    pub fn clear_picture(&self) -> Result<ProfileView, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.clear_picture();
        }
        let view = self.ask_profile(&crate::profile::Change {
            no_picture: true,
            ..Default::default()
        })?;
        self.ask_me_again();
        Ok(view)
    }

    pub fn set_sorts(&self, prefs: &SortPrefs) -> Result<ProfileView, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.set_sorts(prefs);
        }
        let spaces = sort_word(prefs.sort_spaces.as_deref())?;
        let projects = sort_word(prefs.sort_projects.as_deref())?;
        if spaces.is_none() && projects.is_none() && prefs.space_order.is_none() {
            return Err(invalid(
                "give sort_spaces, sort_projects or space_order to change",
            ));
        }
        let names = self.local.space_names();
        let config = self.config();
        let order: Option<Vec<String>> = prefs.space_order.as_ref().map(|order| {
            order
                .iter()
                .map(|slug| crate::colours::server_slug(&config, &names, slug).to_owned())
                .collect()
        });
        self.ask_profile(&crate::profile::Change {
            sort_spaces: spaces,
            sort_projects: projects,
            space_order: order.as_deref(),
            ..Default::default()
        })
    }

    pub fn set_project_order(&self, space: &str, names: &[String]) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.set_project_order(space, names);
        }
        let names = names
            .iter()
            .map(|name| crate::card::project(name))
            .collect::<Result<Vec<_>, _>>()
            .map_err(invalid)?;
        self.with_space(space, |merged, at| merged.set_order(at, names))
    }

    pub fn project_activity(&self, space: &str) -> Result<Vec<ProjectActivity>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.project_activity(space);
        }
        let Some(copy) = self.shown(space)? else {
            return Ok(Vec::new());
        };
        let board = &copy.board;
        Ok(board
            .projects
            .iter()
            .enumerate()
            .map(|(n, name)| ProjectActivity {
                name: name.clone(),
                active_at: board.actives.get(n).cloned().flatten(),
                archived: board.archived.contains(name),
            })
            .collect())
    }

    pub fn add_project(&self, space: &str, project: &str) -> Result<String, CoreError> {
        let name = crate::card::project(project).map_err(invalid)?;
        if let Some(demo) = &self.demo {
            demo.add_project(space, &name)?;
            return Ok(name);
        }
        let client = self.reach(space)?;
        let reply = client.add_project(&name).map_err(from_door)?;
        self.changed(space);
        Ok(reply["project"]["name"]
            .as_str()
            .map_or(name, str::to_owned))
    }

    pub fn archive_project(
        &self,
        space: &str,
        project: &str,
        archived: bool,
    ) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.archive_project(space, project, archived);
        }
        let name = crate::card::project(project).map_err(invalid)?;
        let client = self.reach(space)?;
        client.archive_project(&name, archived).map_err(from_door)?;
        self.changed(space);
        Ok(())
    }

    pub fn set_icon(
        &self,
        space: &str,
        project: Option<&str>,
        file: &Path,
    ) -> Result<(), CoreError> {
        let (kind, bytes) = crate::profile::picture_in(file).map_err(invalid)?;
        if let Some(demo) = &self.demo {
            return demo.set_icon(space, project, Some(file));
        }
        let name = project
            .map(crate::card::project)
            .transpose()
            .map_err(invalid)?;
        let client = self.reach(space)?;
        client
            .set_icon(name.as_deref(), kind, &bytes)
            .map_err(from_door)?;
        self.changed(space);
        Ok(())
    }

    pub fn clear_icon(&self, space: &str, project: Option<&str>) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.set_icon(space, project, None);
        }
        let name = project
            .map(crate::card::project)
            .transpose()
            .map_err(invalid)?;
        let client = self.reach(space)?;
        client.clear_icon(name.as_deref()).map_err(from_door)?;
        self.changed(space);
        Ok(())
    }

    pub fn done(&self, query: &DoneQuery) -> Result<DoneView, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.done(query);
        }
        let pick = pick_of(query)?;
        let shown = self.board(&query.board)?;
        let lane = shown
            .lanes
            .into_iter()
            .find(|l| l.lane == Lane::Done.word())
            .ok_or_else(|| CoreError::new(ErrorKind::Store, "the board has no Done lane"))?;
        let mut board = self
            .shown(&query.board.space)?
            .map(|copy| copy.board.clone())
            .unwrap_or_default();
        board.cards.retain(|c| {
            c.status != Lane::Done || lane.cards.iter().any(|s| same_card(&s.key, &c.key))
        });
        let narrowed = !query.board.projects.is_empty()
            || !query.board.kinds.is_empty()
            || query.board.assignee.is_some();
        if narrowed {
            board.done = None;
        } else if let Some(figures) = board.done.as_mut() {
            let marks: Vec<Mark> = query
                .board
                .marks
                .iter()
                .map(|m| Mark::of(Some(m)))
                .collect();
            crate::done::keep_marks(figures, &marks);
        }
        let now = crate::client::now();
        let done = crate::done::done_cards(&board).map(|(_, cards)| cards);
        let tally = crate::done::tally(
            done.as_deref().unwrap_or_default(),
            board.done.as_ref(),
            now,
            crate::done::Zone::Local,
            pick.unwrap_or_default(),
        );
        let today = tally.today;
        let periods = tally
            .periods
            .iter()
            .map(|(stretch, days, count)| {
                period(
                    stretch.id(),
                    stretch.label().to_owned(),
                    *days,
                    today,
                    *count,
                )
            })
            .collect();
        let (picked, cards) = match pick {
            Some(pick) => {
                let (_, days, count) = tally.picked;
                let keys: Vec<&str> = tally.cards.iter().map(|c| c.key.as_str()).collect();
                let cards = lane
                    .cards
                    .iter()
                    .filter(|s| keys.iter().any(|k| same_card(k, &s.key)))
                    .cloned()
                    .collect();
                (
                    period(pick.stretch.id(), pick.label(today), days, today, count),
                    cards,
                )
            }
            None => {
                let from = today - 34;
                let days = Days::between(from, today);
                let count = lane.cards.len() as u64;
                (
                    period(LAST_35_DAYS, "Last 35 days".to_owned(), days, today, count),
                    lane.cards.clone(),
                )
            }
        };
        Ok(DoneView {
            space: query.board.space.clone(),
            label: lane.label,
            total: tally.total,
            period: picked,
            periods,
            cards,
        })
    }

    pub fn card_more(&self, card: &CardRef) -> Result<CardMore, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.card_more(card);
        }
        let (copy, found) = self.board_card(card)?;
        let thread = self.local.kept_thread(&card.space, &card.key);
        if found.is_none() && thread.is_none() {
            return Err(CoreError::new(
                ErrorKind::NoCard,
                format!("{} has no card {}", card.space, card.key),
            ));
        }
        if let Some(merged) = self
            .merged
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .as_ref()
            && let Some(at) = merged.spaces.iter().position(|s| s.slug == card.space)
        {
            merged.open_card(at, &card.key);
        }
        let key = found
            .as_ref()
            .map(|c| c.key.clone())
            .unwrap_or_else(|| card.key.clone());
        let Some(thread) = thread else {
            return Ok(CardMore {
                space: card.space.clone(),
                key,
                mark: None,
                links: Vec::new(),
                commits: Vec::new(),
                landings: Vec::new(),
                landing_branch: false,
                github: Vec::new(),
                duplicate_of: None,
                merged: Vec::new(),
                fresh: false,
            });
        };
        let folks = self.folks(&card.space, &copy.people);
        let actor = |e: &crate::wire::Event| {
            let by = e.by.as_ref();
            (by.is_some() || e.actor_name.is_some()).then(|| {
                folks
                    .person(
                        by.and_then(|p| p.username.clone()),
                        e.actor_name
                            .clone()
                            .or_else(|| by.and_then(|p| p.name.clone()))
                            .unwrap_or_default(),
                        e.agent,
                    )
                    .through(e.via.as_deref())
            })
        };
        let mark = thread
            .events
            .iter()
            .rev()
            .find_map(|e| Some((e, crate::pings::mark_of(e)?)))
            .map(|(e, mark)| {
                let note = crate::pings::note_of(thread.comments.iter(), e);
                MarkNote {
                    mark: mark.to_owned(),
                    by: actor(e),
                    at: e.at.clone(),
                    note: note.map(|c| c.body.clone()),
                    comment: note.map(|c| c.id),
                }
            });
        let links = thread
            .events
            .iter()
            .filter(|e| e.kind == "link")
            .filter_map(|e| {
                Some(LinkView {
                    reference: e.detail.get("ref")?.as_str()?.to_owned(),
                    note: e
                        .detail
                        .get("note")
                        .and_then(Value::as_str)
                        .map(str::to_owned),
                    by: actor(e),
                    at: e.at.clone(),
                })
            })
            .collect();
        let issue = thread.issue;
        Ok(CardMore {
            space: card.space.clone(),
            key: issue.key.clone(),
            mark,
            links,
            commits: issue
                .commits
                .into_iter()
                .map(|c| CommitView {
                    sha: c.sha,
                    subject: c.subject,
                    rel: c.rel,
                    hosts: c.hosts,
                })
                .collect(),
            landings: issue
                .landing
                .hosts
                .into_iter()
                .map(|r| LandingView {
                    host: r.host,
                    at: r.at,
                    sha: r.sha,
                    version: r.version,
                })
                .collect(),
            landing_branch: issue.landing.branch,
            github: issue
                .github
                .into_iter()
                .map(|g| GithubView {
                    kind: g.kind,
                    rel: g.rel,
                    repo: g.repo,
                    number: g.number,
                    url: g.url,
                    at: g.at,
                })
                .collect(),
            duplicate_of: issue.duplicate_of,
            merged: issue
                .merged
                .into_iter()
                .map(|m| MergedView {
                    key: m.key,
                    title: m.title,
                })
                .collect(),
            fresh: false,
        })
    }

    pub fn add_link(&self, card: &CardRef, reference: &str) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.add_link(card, reference);
        }
        let reference = reference.trim();
        if reference.is_empty() || reference.chars().count() > 200 {
            return Err(invalid(
                "a link is a request id, a commit, a tag or a URL of 1 to 200 characters",
            ));
        }
        let found = self.located(card)?;
        self.with_space(&card.space, |merged, at| {
            merged.link(at, &found.key, reference)
        })
    }

    pub fn merge_cards(
        &self,
        space: &str,
        keys: &[String],
        into: &str,
    ) -> Result<MergeView, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.merge_cards(space, keys, into);
        }
        if keys.is_empty() {
            return Err(invalid("name the cards that repeat it"));
        }
        let target = self.number_of(space, into)?;
        let items = keys
            .iter()
            .map(|key| self.number_of(space, key))
            .collect::<Result<Vec<_>, _>>()?;
        let client = self.reach(space)?;
        let done = client.merge(&items, &target).map_err(from_door)?;
        self.changed(space);
        Ok(MergeView {
            into: done.into,
            merged: done.merged,
            unchanged: done.unchanged,
        })
    }

    pub fn delete_card(&self, card: &CardRef) -> Result<DeletedView, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.delete_card(card);
        }
        let number = self.number_of(&card.space, &card.key)?;
        let client = self.reach(&card.space)?;
        let done = client.delete_item(&number).map_err(from_door)?;
        self.local.forget_card(&card.space, &done.key);
        self.changed(&card.space);
        Ok(DeletedView {
            key: done.key,
            comments: done.comments,
            files: done.files,
            retrying: done.retrying,
            unlinked: done.unlinked,
        })
    }
}

#[cfg(test)]
#[allow(clippy::duplicate_mod)]
#[path = "../../tests/cli/stub.rs"]
mod stub;

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{Arc, Mutex};

    use serde_json::json;

    use super::stub::{Reply, Req, Stub};
    use super::*;
    use crate::api::OpenOptions;

    static NEXT: AtomicUsize = AtomicUsize::new(0);

    fn copy_tree(from: &Path, to: &Path) {
        fs::create_dir_all(to).unwrap();
        for entry in fs::read_dir(from).unwrap() {
            let entry = entry.unwrap();
            let target = to.join(entry.file_name());
            if entry.file_type().unwrap().is_dir() {
                copy_tree(&entry.path(), &target);
            } else {
                fs::copy(entry.path(), &target).unwrap();
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    fs::set_permissions(&target, fs::Permissions::from_mode(0o600)).unwrap();
                }
            }
        }
    }

    struct Home {
        dir: PathBuf,
        core: Core,
        heard: Arc<Mutex<Vec<Event>>>,
    }

    impl Home {
        fn config(&self) -> crate::config::Config {
            crate::config::Config::load_from(&self.dir.join(".config/p99/config.toml")).unwrap()
        }

        fn heard(&self) -> Vec<Event> {
            self.heard.lock().unwrap().clone()
        }
    }

    fn home(url: Option<&str>, online: bool) -> Home {
        let url = url.map(str::to_owned);
        home_edited(
            move |text| match &url {
                Some(url) => text.replace(
                    "url = \"https://p99.example.com\"",
                    &format!("url = \"{url}\""),
                ),
                None => text,
            },
            online,
        )
    }

    fn two(acme: &str, lab: &str, door: Option<&str>, online: bool) -> Home {
        let (acme, lab) = (acme.to_owned(), lab.to_owned());
        let door = door.unwrap_or("none").to_owned();
        home_edited(
            move |text| {
                text.replace(
                    "url = \"https://p99.example.com\"",
                    &format!("url = \"{acme}\""),
                )
                .replace(
                    "url = \"https://p99.lab.example.com\"\n\n[spaces.lab.key]\nenv = \"P99_LAB_KEY\"",
                    &format!("url = \"{lab}\"\nsession = \"lab-session\""),
                )
                .replace("address = \"none\"", &format!("address = \"{door}\""))
            },
            online,
        )
    }

    fn home_edited(edit: impl FnOnce(String) -> String, online: bool) -> Home {
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        let dir = manifest.join("tmp").join("api-more").join(format!(
            "{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = fs::remove_dir_all(&dir);
        copy_tree(&manifest.join("tests/fixtures/home-4.2.16"), &dir);
        let config = dir.join(".config/p99/config.toml");
        let text = fs::read_to_string(&config).unwrap().replace(
            "token = \"made-up-door-token\"",
            "token = \"made-up-door-token\"\naddress = \"none\"",
        );
        fs::write(&config, edit(text)).unwrap();
        let heard = Arc::new(Mutex::new(Vec::new()));
        let keep = Arc::clone(&heard);
        let mut core = Core::open(
            OpenOptions {
                config: Some(config),
                data: Some(dir.join(".local/share/p99")),
                offline: true,
            },
            move |event| keep.lock().unwrap().push(event),
        )
        .unwrap();
        core.offline = !online;
        Home { dir, core, heard }
    }

    fn reopen(h: &Home, online: bool) -> Core {
        let mut core = Core::open(
            OpenOptions {
                config: Some(h.dir.join(".config/p99/config.toml")),
                data: Some(h.dir.join(".local/share/p99")),
                offline: true,
            },
            |_| {},
        )
        .unwrap();
        core.offline = !online;
        core
    }

    fn old_space(req: &Req) -> Reply {
        if req.is("GET", "/health") {
            Reply::ok(json!({"ok": true, "version": "4.2.16"}))
        } else {
            Reply::problem(404, "no such route")
        }
    }

    fn stored(req: &Req) -> Reply {
        let mut profile = json!({
            "email": "ada@example.com", "name": "Ada Lovelace", "username": "ada.lovelace",
            "avatar": "/_p99/api/avatars/ada.lovelace?v=7", "sort_spaces": "manual",
            "sort_projects": "manual", "space_order": ["lab", "acme"],
        });
        if req.method == "PATCH" {
            for (field, value) in req.json().as_object().unwrap() {
                profile[field] = value.clone();
            }
        }
        if req.is("GET", "/api/avatars/ada.lovelace") {
            return Reply::raw(200, "image/png", b"\x89PNG\r\n\x1a\nface");
        }
        Reply::ok(profile)
    }

    fn card(key: &str) -> CardRef {
        CardRef {
            space: "acme".into(),
            key: key.into(),
        }
    }

    fn profile_answer(req: &Req) -> Reply {
        let mut profile = json!({
            "email": "ada@example.com", "name": "Ada Lovelace", "username": "ada",
            "avatar": "v1", "sort_spaces": "activity", "sort_projects": "manual",
            "space_order": ["acme", "lab"],
        });
        if req.method == "PATCH" {
            for (field, value) in req.json().as_object().unwrap() {
                profile[field] = value.clone();
            }
        }
        Reply::ok(profile)
    }

    #[test]
    fn join_door_joins_a_space_the_sign_in_lists_with_its_code() {
        let space = Stub::new(|req| {
            if req.is("POST", "/news/app/session") && req.json()["code"] == "abcdefghjkmn" {
                Reply::ok(json!({
                    "token": "news-session", "expires_at": "2027-01-01T00:00:00Z",
                    "email": "ada@example.com", "name": "Ada Lovelace", "role": "member",
                    "space": {"slug": "news", "name": "News", "handle": "news"},
                }))
            } else {
                Reply::problem(401, "that code isn't known")
            }
        });
        let listing = Stub::new({
            let base = space.base.clone();
            move |req| {
                if req.header("authorization") != Some("Bearer made-up-door-token") {
                    return Reply::problem(401, "sign in again");
                }
                Reply::ok(json!({"email": "ada@example.com", "spaces": [{
                    "handle": "news", "slug": "news", "name": "News", "url": format!("{base}/news/"),
                }]}))
            }
        });
        let h = home(None, false);
        let joined = h
            .core
            .join_door_at(
                &listing.base,
                "news",
                "https://p99.example.com/news#p99=abcdefghjkmn",
                None,
            )
            .unwrap();
        assert_eq!(joined.slug, "news");
        assert_eq!(joined.name, "News");
        let account = &h.config().accounts["news"];
        assert_eq!(account.handle.as_deref(), Some("news"));
        assert_eq!(
            account.url.as_deref(),
            Some(format!("{}/news", space.base).as_str())
        );
        assert!(h.heard().contains(&Event::BoardChanged {
            space: "news".into()
        }));
        let err = h
            .core
            .join_door_at(&listing.base, "nowhere", "abcdefghjkmn", None)
            .unwrap_err();
        assert_eq!(err.kind, ErrorKind::NoSpace);
        let err = h
            .core
            .join_door_at(&listing.base, "news", "wrong", None)
            .unwrap_err();
        assert_eq!(err.kind, ErrorKind::Refused);
    }

    #[test]
    fn join_door_picks_the_listed_space_whose_handle_was_asked() {
        let space = Stub::new(|req| {
            let named = |handle: &str| {
                Reply::ok(json!({
                    "token": format!("{handle}-session"), "expires_at": "2027-01-01T00:00:00Z",
                    "email": "ada@example.com", "name": "Ada Lovelace", "role": "member",
                    "space": {"slug": "two", "name": handle, "handle": handle},
                }))
            };
            if req.is("POST", "/one/app/session") {
                named("one")
            } else if req.is("POST", "/two/app/session") {
                named("two")
            } else {
                Reply::problem(401, "that code isn't known")
            }
        });
        let listing = Stub::new({
            let base = space.base.clone();
            move |_| {
                Reply::ok(json!({"email": "ada@example.com", "spaces": [
                    {"handle": "one", "slug": "two", "name": "One", "url": format!("{base}/one/")},
                    {"handle": "two", "slug": "two", "name": "Two", "url": format!("{base}/two/")},
                ]}))
            }
        });
        let h = home(None, false);
        let joined = h
            .core
            .join_door_at(&listing.base, "two", "abcdefghjkmn", None)
            .unwrap();
        assert_eq!((joined.slug.as_str(), joined.name.as_str()), ("two", "Two"));
        assert_eq!(space.calls("POST", "/two/app/session").len(), 1);
        assert!(space.calls("POST", "/one/app/session").is_empty());
        let config = h.config();
        assert_eq!(
            config.accounts["two"].url.as_deref(),
            Some(format!("{}/two", space.base).as_str())
        );
        let joined = h
            .core
            .join_door_at(&listing.base, "one", "abcdefghjkmn", None)
            .unwrap();
        assert_eq!(joined.slug, "one");
        assert_eq!(h.config().accounts.len(), 4);
        let listed = h.core.door_spaces_at(&listing.base).unwrap();
        assert_eq!(
            listed
                .iter()
                .map(|s| (s.slug.as_str(), s.joined))
                .collect::<Vec<_>>(),
            [("one", true), ("two", true)]
        );
    }

    #[test]
    fn a_space_with_the_name_of_one_held_here_on_another_address_joins_under_its_own_entry() {
        let space = Stub::new(|req| {
            if req.is("POST", "/_p99/app/session") {
                Reply::ok(json!({
                    "token": "their-session", "expires_at": "2027-01-01T00:00:00Z",
                    "email": "ada@example.com", "name": "Ada Lovelace", "role": "viewer",
                    "space": {"slug": "main", "name": "Their Acme", "handle": "acme"},
                }))
            } else {
                Reply::problem(404, "no such route")
            }
        });
        let listing = Stub::new({
            let base = space.base.clone();
            move |_| {
                Reply::ok(json!({"email": "ada@example.com", "spaces": [
                    {"handle": "acme", "slug": "acme", "name": "Their Acme", "url": format!("{base}/_p99/")},
                ]}))
            }
        });
        let h = home(None, false);
        let before = h.config().accounts["acme"].clone();
        let listed = h.core.door_spaces_at(&listing.base).unwrap();
        assert_eq!((listed[0].slug.as_str(), listed[0].joined), ("acme", false));
        let joined = h
            .core
            .join_door_at(&listing.base, "acme", "abcdefghjkmn", None)
            .unwrap();
        assert_eq!(joined.slug, "acme-2");
        let config = h.config();
        let mine = &config.accounts["acme"];
        assert_eq!(mine.url, before.url);
        assert_eq!(mine.board, before.board);
        assert_eq!(
            mine.session.as_ref().map(crate::config::secret),
            before.session.as_ref().map(crate::config::secret)
        );
        let theirs = &config.accounts["acme-2"];
        assert_eq!(theirs.handle.as_deref(), Some("acme"));
        assert_eq!(
            theirs.url.as_deref(),
            Some(format!("{}/_p99", space.base).as_str())
        );
        assert_eq!(
            theirs.session.as_ref().map(crate::config::secret),
            Some(Ok("their-session".to_owned()))
        );
        let listed = h.core.door_spaces_at(&listing.base).unwrap();
        assert_eq!(
            (listed[0].slug.as_str(), listed[0].joined),
            ("acme-2", true)
        );
        let again = h.core.join_at(&space.base, "abcdefghjkmn", None).unwrap();
        assert_eq!(again.slug, "acme-2");
        assert_eq!(h.config().accounts.len(), 3);
    }

    #[test]
    fn a_listing_under_another_handle_on_a_joined_space_s_address_is_adopted_and_adds_no_entry() {
        let listing = Stub::new(|_| {
            Reply::ok(json!({"email": "ada@example.com", "spaces": [
                {"handle": "shop", "slug": "shop", "name": "Shop Co", "url": "https://p99.example.com/"},
            ]}))
        });
        let h = home(None, false);
        let listed = h.core.door_spaces_at(&listing.base).unwrap();
        assert_eq!((listed[0].slug.as_str(), listed[0].joined), ("acme", true));
        let config = h.config();
        assert_eq!(config.accounts["acme"].handle.as_deref(), Some("shop"));
        assert_eq!(config.accounts.len(), 2);
    }

    #[test]
    fn the_space_order_written_here_names_each_space_by_the_handle_the_sign_in_lists() {
        let stub = Stub::new(|req| {
            let mut profile = json!({
                "email": "ada@example.com", "name": "Ada Lovelace", "username": "ada",
                "avatar": "v1", "sort_spaces": "manual", "sort_projects": "manual",
                "space_order": ["main", "lab"], "space_colours": {"main": 9},
            });
            if req.method == "PATCH" {
                for (field, value) in req.json().as_object().unwrap() {
                    profile[field] = value.clone();
                }
            }
            Reply::ok(profile)
        });
        let url = stub.base.clone();
        let h = home_edited(
            move |text| {
                text.replace(
                    "url = \"https://p99.example.com\"",
                    &format!("url = \"{url}\""),
                )
                .replace("handle = \"acme\"", "handle = \"shop\"")
            },
            true,
        );
        h.core
            .local
            .keep_space_name("acme", "main", "Shop Co")
            .unwrap();
        h.core
            .local
            .keep_profile(
                &json!({"email": "ada@example.com", "name": "Ada Lovelace", "username": "ada",
                        "sort_spaces": "manual", "sort_projects": "manual",
                        "space_order": ["main", "lab"], "space_colours": {"main": 9}}),
                "door",
                "2026-12-20T00:00:00Z",
            )
            .unwrap();
        assert_eq!(listed(&h.core), ["acme", "lab"]);
        assert_eq!(
            tints(&h.core)[0],
            ("acme".into(), Some(9)),
            "a colour kept under the space's own slug is still its colour"
        );
        h.core
            .set_sorts(&SortPrefs {
                space_order: Some(vec!["lab".into(), "acme".into()]),
                ..SortPrefs::default()
            })
            .unwrap();
        assert_eq!(
            stub.call("PATCH", "/api/me/profile").json()["space_order"],
            json!(["lab", "shop"])
        );
        assert_eq!(listed(&h.core), ["lab", "acme"]);
    }

    fn harbor() -> Stub {
        Stub::new(|req| {
            if req.is("POST", "/_p99/app/session") && req.json()["code"] == "harborcode12" {
                if req.json()["totp"] != "123456" {
                    return Reply::problem(401, crate::door::NEEDS_TOTP);
                }
                Reply::ok(json!({
                    "token": "harbor-session", "expires_at": "2027-01-01T00:00:00Z",
                    "email": "ada@example.com", "name": "Ada Lovelace", "role": "editor",
                    "space": {"slug": "harbor", "name": "Harbor Bikes", "handle": "harbor"},
                }))
            } else {
                Reply::problem(401, "that code isn't known")
            }
        })
    }

    fn waits(key: &str) -> crate::one_board::Waiting {
        serde_json::from_value(json!({"count": 1, "cards": [{
            "key": key, "kind": "bug", "project": "Shop", "status": "in-progress", "label": "In progress",
            "lane": 2, "title": format!("Waiting {key}"), "reporter": {"name": null, "username": null},
            "created_at": "2026-12-01T00:00:00Z", "changed_at": "2026-12-01T00:00:00Z", "changed_by": null,
            "comments": 1, "reason": "mention"}]}))
        .unwrap()
    }

    #[test]
    fn a_waiting_card_carries_when_it_began_to_wait_from_the_board() {
        let space = Stub::new(|req| {
            if req.is("GET", "/api/board") {
                return Reply::ok(json!({
                    "board": {"lanes": [{"word": "new", "label": "New"}, {"word": "done", "label": "Done", "closes": true}]},
                    "cards": [{"key": "BUG-1", "kind": "bug", "status": "new", "label": "New", "title": "One",
                        "order": "a0", "changed_at": "2026-12-01T00:00:00.000Z", "created_at": "2026-11-01T00:00:00.000Z"}],
                    "projects": ["Shop"], "waits": {"BUG-1": {"reason": "mention", "at": "2026-11-20T08:00:00.000Z"}},
                    "cursor": "2026-12-01T00:00:00.000Z|1",
                }));
            }
            Reply::problem(404, "no such route")
        });
        let h = home(Some(&space.base), false);
        h.core.local.keep_waiting("acme", &waits("BUG-1")).unwrap();
        assert_eq!(h.core.waiting().unwrap()[0].waits_at, None);
        let client = Client::for_account(&h.config(), "acme", &None).unwrap();
        h.core.local.catch_up(&client, "acme", "Acme").unwrap();
        assert_eq!(
            h.core.waiting().unwrap()[0].waits_at.as_deref(),
            Some("2026-11-20T08:00:00.000Z")
        );
    }

    #[test]
    fn a_board_card_says_whose_turn_it_is_and_an_opened_card_who_still_waits_for_an_answer() {
        let space = Stub::new(|req| {
            if req.is("GET", "/api/board") {
                let card = |key: &str, order: &str| {
                    json!({"key": key, "kind": "bug", "status": "new", "label": "New", "title": "One",
                        "order": order, "changed_at": "2026-12-01T00:00:00.000Z", "created_at": "2026-11-01T00:00:00.000Z"})
                };
                return Reply::ok(json!({
                    "board": {"lanes": [{"word": "new", "label": "New"}, {"word": "done", "label": "Done", "closes": true}]},
                    "cards": [card("BUG-1", "a0"), card("BUG-2", "a1")],
                    "projects": ["Shop"],
                    "turns": {"BUG-1": {"kind": "comment", "from": "claude", "to": "codex", "state": "sent", "unseen_at": "2026-12-01T00:30:00.000Z"}},
                    "cursor": "2026-12-01T00:00:00.000Z|1",
                }));
            }
            Reply::problem(404, "no such route")
        });
        let h = home(Some(&space.base), false);
        let client = Client::for_account(&h.config(), "acme", &None).unwrap();
        h.core.local.catch_up(&client, "acme", "Acme").unwrap();
        let turn = shown(&h.core, "BUG-1").turn.unwrap();
        assert_eq!(
            (
                turn.to.as_str(),
                turn.state.as_str(),
                turn.unseen_at.as_deref()
            ),
            ("codex", "sent", Some("2026-12-01T00:30:00.000Z"))
        );
        assert_eq!(shown(&h.core, "BUG-2").turn, None);

        let thread = |more: Value| -> crate::wire::Thread {
            let mut thread = json!({
                "issue": {"id": 1, "key": "BUG-1", "kind": "bug", "title": "One", "body": "", "status": "inbox", "stage": "inbox",
                    "created_at": "2026-11-01T00:00:00.000Z", "updated_at": "2026-12-01T00:00:00.000Z"},
                "comments": [{"id": 3, "body": "Is it the cart?", "created_at": "2026-12-01T00:00:00.000Z", "author": {"name": "Grace Hopper", "username": "grace"}}],
            });
            thread
                .as_object_mut()
                .unwrap()
                .extend(more.as_object().unwrap().clone());
            serde_json::from_value(thread).unwrap()
        };
        let open = CardRef {
            space: "acme".into(),
            key: "BUG-1".into(),
        };
        h.core.local.keep_read("acme", &thread(json!({})));
        let before = h.core.card(&open).unwrap();
        assert!(before.answer_to.is_none() && before.talk.is_none() && before.turns.is_empty());
        h.core.local.keep_read(
            "acme",
            &thread(json!({
                "answer_to": {"comment": 3, "author": {"name": "Grace Hopper", "username": "grace", "agent": false, "via": null}, "at": "2026-12-01T00:00:00.000Z"},
                "talk": {"state": "stopped", "agent": "claude", "other": "codex", "turns": 8, "most": 8, "comment": null, "revision": null, "at": "2026-12-01T00:00:00.000Z", "ask": "Claude and Codex don't agree."},
                "turns": [],
            })),
        );
        let after = h.core.card(&open).unwrap();
        let asked = after.answer_to.unwrap();
        assert_eq!(
            (asked.comment, asked.author.name.as_str()),
            (Some(3), "Grace Hopper")
        );
        assert_eq!(
            after.talk.unwrap().ask.as_deref(),
            Some("Claude and Codex don't agree.")
        );
    }

    #[test]
    fn a_cards_history_never_repeats_a_comment_a_reply_a_question_or_a_former_private_note() {
        let h = home(None, false);
        let grace = json!({"name": "Grace Hopper", "username": "grace"});
        let at = "2026-12-01T00:00:00.000Z";
        let event = |kind: &str, detail: Value| json!({"actor": "grace@example.com", "actor_name": "Grace Hopper", "kind": kind, "detail": detail, "at": at});
        let others = [
            ("created", json!({})),
            (
                "label",
                json!({"from": "New", "to": "Planned", "internal": true}),
            ),
            ("assignee", json!({"to": "grace"})),
            ("title", json!({"from": "One", "to": "Two"})),
            ("body", json!({"from": "a", "to": "b"})),
            (
                "attachment",
                json!({"comment_id": null, "name": "console.txt"}),
            ),
            ("mark", json!({"to": "check"})),
            ("answer", json!({"to": "Ada Lovelace"})),
        ];
        let mut events: Vec<Value> = others
            .iter()
            .map(|(kind, detail)| event(kind, detail.clone()))
            .collect();
        for (n, detail) in [
            json!({"comment_id": 3}),
            json!({"comment_id": 4, "parent_id": 3}),
            json!({"comment_id": 5, "internal": true}),
        ]
        .into_iter()
        .enumerate()
        {
            events.insert(n * 3, event("comment", detail));
        }
        events.push(event(
            "attachment",
            json!({"comment_id": 5, "name": "total.png"}),
        ));
        events.push(event("ask", json!({})));
        let thread: crate::wire::Thread = serde_json::from_value(json!({
            "issue": {"id": 1, "key": "BUG-1", "kind": "bug", "title": "Two", "body": "b", "status": "inbox", "stage": "inbox",
                "created_at": at, "updated_at": at},
            "comments": [
                {"id": 5, "body": "Only we saw this.", "internal": true, "created_at": at, "author": grace},
                {"id": 4, "parent_id": 3, "body": "It is.", "internal": false, "created_at": at, "author": grace},
                {"id": 3, "body": "Is it the cart?", "internal": false, "created_at": at, "author": grace},
            ],
            "events": events,
        }))
        .unwrap();
        h.core.local.keep_read("acme", &thread);
        let shown = h
            .core
            .card(&CardRef {
                space: "acme".into(),
                key: "BUG-1".into(),
            })
            .unwrap();
        let mut said: Vec<&str> = shown.comments.iter().map(|c| c.body.as_str()).collect();
        said.sort_unstable();
        assert_eq!(said, ["Is it the cart?", "It is.", "Only we saw this."]);
        let kinds: Vec<&str> = shown.events.iter().map(|e| e.kind.as_str()).collect();
        assert_eq!(kinds, others.map(|(kind, _)| kind));
        let first = serde_json::to_value(&shown.comments).unwrap();
        assert!(first[0].get("internal").is_none(), "{first}");
    }

    fn took(card: &crate::api::CardSummary) -> Vec<(String, bool, Option<String>)> {
        card.people
            .iter()
            .map(|p| (p.username.clone().unwrap(), p.agent, p.via.clone()))
            .collect()
    }

    fn shown(core: &Core, key: &str) -> crate::api::CardSummary {
        let board = core
            .board(&crate::api::BoardQuery {
                space: "acme".into(),
                ..crate::api::BoardQuery::default()
            })
            .unwrap();
        board
            .lanes
            .into_iter()
            .flat_map(|l| l.cards)
            .find(|c| c.key == key)
            .unwrap()
    }

    #[test]
    fn a_cards_people_come_with_the_board_and_your_own_waiting_comment_puts_you_first() {
        let grace =
            json!({"name": "Grace Hopper", "username": "grace", "agent": false, "via": null});
        let ada =
            json!({"name": "Ada Lovelace", "username": "ada", "agent": true, "via": "claude-code"});
        let at = |who: &Value, at: &str| {
            let mut who = who.clone();
            who["at"] = json!(at);
            who["avatar"] = Value::Null;
            who
        };
        let (g, a) = (grace.clone(), ada.clone());
        let space = Stub::new(move |req| {
            if req.is("GET", "/api/board") {
                return Reply::ok(json!({
                    "board": {"lanes": [{"word": "new", "label": "New"}, {"word": "done", "label": "Done", "closes": true}]},
                    "cards": [
                        {"key": "BUG-11", "kind": "bug", "status": "new", "label": "New", "title": "One", "order": "a0",
                         "changed_at": "2026-12-01T00:00:00.000Z", "created_at": "2026-11-01T00:00:00.000Z", "changed_by": g,
                         "people": [at(&g, "2026-12-01T00:00:00.000Z"), at(&a, "2026-11-20T00:00:00.000Z")]},
                        {"key": "BUG-12", "kind": "bug", "status": "new", "label": "New", "title": "Two", "order": "a1",
                         "changed_at": "2026-12-01T00:00:00.000Z", "created_at": "2026-11-01T00:00:00.000Z", "changed_by": a}],
                    "projects": ["Shop"], "cursor": "2026-12-01T00:00:00.000Z|1", "took_part": true,
                }));
            }
            Reply::problem(503, "away")
        });
        let h = home(Some(&space.base), false);
        h.core
            .local
            .keep_profile(
                &json!({"email": "ada@example.com", "name": "Ada Lovelace", "username": "ada"}),
                "door",
                "2026-12-20T00:00:00Z",
            )
            .unwrap();
        let client = Client::for_account(&h.config(), "acme", &None).unwrap();
        h.core.local.catch_up(&client, "acme", "Acme").unwrap();
        let claude = Some("claude-code".to_owned());
        let one = shown(&h.core, "BUG-11");
        assert_eq!(
            took(&one),
            [
                ("grace".to_owned(), false, None),
                ("ada".to_owned(), true, claude.clone())
            ]
        );
        assert_eq!(one.last.as_ref(), one.people.first());
        let two = shown(&h.core, "BUG-12");
        assert_eq!(
            took(&two),
            [("ada".to_owned(), true, claude.clone())],
            "a card from a Worker that knows only the last one shows that one"
        );
        h.core
            .local
            .push(
                &client,
                crate::local::Draft {
                    space: "acme".into(),
                    key: "BUG-11".into(),
                    write: crate::local::Pending::Comment {
                        client_uid: "made-up-uid".into(),
                        body: "On it.".into(),
                        internal: false,
                        parent: None,
                    },
                },
            )
            .unwrap();
        let one = shown(&h.core, "BUG-11");
        assert!(one.queued);
        assert_eq!(
            took(&one),
            [
                ("ada".to_owned(), false, None),
                ("grace".to_owned(), false, None),
                ("ada".to_owned(), true, claude)
            ],
            "yourself and yourself with an agent are two"
        );
        assert_eq!(one.last.as_ref(), one.people.first());
        assert_eq!(one.people[0].name, "Ada Lovelace");
    }

    #[test]
    fn a_copy_kept_before_cards_had_people_is_read_whole_once_for_its_done_cards() {
        let asked = std::sync::Arc::new(std::sync::Mutex::new(Vec::<bool>::new()));
        let knows = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let (log, new) = (asked.clone(), knows.clone());
        let space = Stub::new(move |req| {
            if !req.is("GET", "/api/board") {
                return Reply::problem(404, "no such route");
            }
            let since = req.target.contains("since=");
            log.lock().unwrap().push(since);
            let new = new.load(std::sync::atomic::Ordering::SeqCst);
            let mut old = json!({"key": "BUG-11", "kind": "bug", "status": "done", "label": "Done", "title": "One",
                "changed_at": "2026-12-01T00:00:00.000Z", "done_at": "2026-12-01T00:00:00.000Z", "created_at": "2026-11-01T00:00:00.000Z",
                "changed_by": {"name": "Ada Lovelace", "username": "ada", "agent": false, "via": null}});
            if new {
                old["people"] = json!([
                    {"name": "Ada Lovelace", "username": "ada", "agent": false, "via": null, "avatar": null, "at": "2026-12-01T00:00:00.000Z"},
                    {"name": "Grace Hopper", "username": "grace", "agent": false, "via": null, "avatar": null, "at": "2026-11-01T00:00:00.000Z"}]);
            }
            let mut answer = json!({
                "board": {"lanes": [{"word": "new", "label": "New"}, {"word": "done", "label": "Done", "closes": true}]},
                "cards": if since { json!([]) } else { json!([old]) },
                "projects": ["Shop"], "cursor": "2026-12-01T00:00:00.000Z|1",
            });
            if new {
                answer["took_part"] = json!(true);
            }
            Reply::ok(answer)
        });
        let h = home(Some(&space.base), false);
        let client = Client::for_account(&h.config(), "acme", &None).unwrap();
        let catch_up = || h.core.local.catch_up(&client, "acme", "Acme").unwrap();
        catch_up();
        catch_up();
        assert_eq!(took(&shown(&h.core, "BUG-11")).len(), 1);
        knows.store(true, std::sync::atomic::Ordering::SeqCst);
        catch_up();
        assert_eq!(took(&shown(&h.core, "BUG-11")).len(), 2);
        catch_up();
        assert_eq!(took(&shown(&h.core, "BUG-11")).len(), 2);
        let asked = asked.lock().unwrap().clone();
        assert_eq!(asked[asked.len() - 3..], [true, false, true], "{asked:?}");
    }

    #[test]
    fn a_card_says_how_many_comments_it_holds_and_an_older_worker_or_copy_leaves_it_unknown() {
        let knows = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let new = knows.clone();
        let space = Stub::new(move |req| {
            if !req.is("GET", "/api/board") {
                return Reply::problem(503, "away");
            }
            let since = req.target.contains("since=");
            let new = new.load(std::sync::atomic::Ordering::SeqCst);
            let card = |key: &str, n: u64| {
                let mut card = json!({"key": key, "kind": "bug", "status": "done", "label": "Done", "title": key,
                    "changed_at": "2026-12-01T00:00:00.000Z", "done_at": "2026-12-01T00:00:00.000Z", "created_at": "2026-11-01T00:00:00.000Z",
                    "changed_by": {"name": "Ada Lovelace", "username": "ada", "agent": false, "via": null}});
                if new {
                    card["comments"] = json!(n);
                }
                card
            };
            let mut answer = json!({
                "board": {"lanes": [{"word": "new", "label": "New"}, {"word": "done", "label": "Done", "closes": true}]},
                "cards": if since { json!([]) } else { json!([card("BUG-11", 4), card("BUG-12", 0)]) },
                "projects": ["Shop"], "cursor": "2026-12-01T00:00:00.000Z|1", "took_part": true,
            });
            if new {
                answer["comment_counts"] = json!(true);
            }
            Reply::ok(answer)
        });
        let h = home(Some(&space.base), false);
        let client = Client::for_account(&h.config(), "acme", &None).unwrap();
        let catch_up = || h.core.local.catch_up(&client, "acme", "Acme").unwrap();
        let said = || ["BUG-11", "BUG-12"].map(|key| shown(&h.core, key).comments);
        catch_up();
        catch_up();
        assert_eq!(said(), [None, None]);
        let comment = |key: &str| {
            h.core
                .local
                .push(
                    &client,
                    crate::local::Draft {
                        space: "acme".into(),
                        key: key.into(),
                        write: crate::local::Pending::Comment {
                            client_uid: format!("made-up-{key}"),
                            body: "On it.".into(),
                            internal: false,
                            parent: None,
                        },
                    },
                )
                .unwrap();
        };
        comment("BUG-12");
        assert_eq!(
            said(),
            [None, None],
            "one of ours never turns unknown into one"
        );
        knows.store(true, std::sync::atomic::Ordering::SeqCst);
        catch_up();
        assert_eq!(said(), [Some(4), Some(1)], "ours waits on top of zero");
        comment("BUG-11");
        assert_eq!(said(), [Some(5), Some(1)]);
        catch_up();
        assert_eq!(said(), [Some(5), Some(1)]);
    }

    #[test]
    fn a_companion_refusal_is_its_own_kind_and_every_call_says_which_client_asks() {
        let space = Stub::new(|req| {
            if req.header("x-p99-client") == Some(crate::platform::CLIENT) {
                Reply::json(
                    403,
                    json!({"error": "desktop_first", "message": crate::door::DESKTOP_FIRST, "said": crate::door::DESKTOP_FIRST}),
                )
            } else {
                Reply::problem(400, "no client named")
            }
        });
        let h = two(
            "https://p99.example.com",
            "https://p99.lab.example.com",
            None,
            false,
        );
        let err = h
            .core
            .join_at(&space.base, "newcomercode1", None)
            .unwrap_err();
        assert_eq!(err.kind, ErrorKind::DesktopFirst);
        assert_eq!(err.message, crate::door::DESKTOP_FIRST);
        assert_eq!(crate::platform::CLIENT, "desktop");
        let kit =
            std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../worker/src/kit.js"))
                .unwrap();
        assert!(
            kit.contains(&format!(
                "export const DESKTOP_FIRST = \"{}\";",
                crate::door::DESKTOP_FIRST
            )),
            "the Worker and the app say the same sentence"
        );
    }

    #[test]
    fn join_at_joins_a_space_by_its_own_address_and_asks_the_shared_sign_in_nothing_to_find_it() {
        let door = Stub::new(|_| Reply::problem(500, "the shared sign-in must not be asked"));
        let space = harbor();
        let address = space.base.trim_start_matches("http://").to_owned();
        let h = two(
            "https://p99.example.com",
            "https://p99.lab.example.com",
            Some(&door.base),
            false,
        );
        let err = h
            .core
            .join_at(&format!("http://{address}"), "harborcode12", None)
            .unwrap_err();
        assert_eq!(err.kind, ErrorKind::NeedsTotp);
        let joined = h
            .core
            .join_at(
                &format!("http://{address}/"),
                "harborcode12",
                Some("123456"),
            )
            .unwrap();
        assert_eq!(joined.slug, "harbor");
        assert_eq!(joined.name, "Harbor Bikes");
        let base = format!("{}/_p99", space.base);
        assert_eq!(joined.board.as_deref(), Some(base.as_str()));
        let account = &h.config().accounts["harbor"];
        assert_eq!(account.url.as_deref(), Some(base.as_str()));
        assert_eq!(account.board.as_deref(), Some(base.as_str()));
        assert_eq!(
            crate::config::secret(account.session.as_ref().unwrap()).unwrap(),
            "harbor-session"
        );
        assert_eq!(space.calls("POST", "/_p99/app/session").len(), 2);
        assert!(
            door.seen().is_empty(),
            "the shared sign-in was asked: {:?}",
            door.seen()
                .iter()
                .map(|r| r.path.clone())
                .collect::<Vec<_>>()
        );
        assert_eq!(
            h.core
                .join_at("not an address", "harborcode12", None)
                .unwrap_err()
                .kind,
            ErrorKind::Invalid
        );
    }

    fn seen_soon(door: &Stub, method: &str, path: &str) -> Vec<Req> {
        let until = std::time::Instant::now() + std::time::Duration::from_secs(10);
        loop {
            let calls = door.calls(method, path);
            if !calls.is_empty() || std::time::Instant::now() > until {
                return calls;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
    }

    fn inviting(address: String) -> Stub {
        Stub::new(move |req| {
            if req.header("authorization") != Some("Bearer made-up-door-token") {
                return Reply::problem(401, "sign in again");
            }
            let url = format!("{address}/_p99/");
            if req.is("GET", "/id/api/spaces") {
                Reply::ok(json!({"email": "ada@example.com", "spaces": [],
                    "invites": [{"handle": "harbor", "name": "Harbor Bikes", "url": url}]}))
            } else if req.is("POST", "/id/api/accept") {
                Reply::ok(
                    json!({"accepted": true, "space": {"handle": "harbor", "slug": "harbor",
                    "name": "Harbor Bikes", "url": url, "linked": true, "version": null}}),
                )
            } else {
                Reply::problem(404, "no such route")
            }
        })
    }

    #[test]
    fn a_join_by_code_and_address_accepts_the_invitation_of_that_address_when_signed_in() {
        let space = harbor();
        let door = inviting(space.base.clone());
        let h = two(
            "https://p99.example.com",
            "https://p99.lab.example.com",
            Some(&door.base),
            true,
        );
        h.core
            .join_at(&space.base, "harborcode12", Some("123456"))
            .unwrap();
        let accepts = seen_soon(&door, "POST", "/id/api/accept");
        assert_eq!(accepts.len(), 1);
        assert_eq!(
            accepts[0].json(),
            json!({"url": format!("{}/_p99/", space.base)})
        );
        std::thread::sleep(std::time::Duration::from_millis(200));
        let seen = door.seen();
        let paths: Vec<String> = seen
            .iter()
            .map(|r| format!("{} {}", r.method, r.path))
            .collect();
        assert_eq!(paths, ["GET /id/api/spaces", "POST /id/api/accept"]);
        for call in &seen {
            assert!(!call.text().contains("harborcode12"), "the code left");
        }

        let elsewhere = inviting("https://p99.other.example.net".to_owned());
        let other = two(
            "https://p99.example.com",
            "https://p99.lab.example.com",
            Some(&elsewhere.base),
            true,
        );
        other
            .core
            .join(&format!("{}/#p99=harborcode12", space.base), Some("123456"))
            .unwrap();
        assert_eq!(seen_soon(&elsewhere, "GET", "/id/api/spaces").len(), 1);
        std::thread::sleep(std::time::Duration::from_millis(200));
        let seen = elsewhere.seen();
        assert_eq!(seen.len(), 1, "an address no invitation names isn't sent");
        let host = space.base.trim_start_matches("http://");
        assert!(!seen[0].text().contains(host) && !seen[0].path.contains(host));
    }

    #[test]
    fn a_join_with_no_sign_in_at_the_door_sends_it_nothing() {
        let space = harbor();
        let door = inviting(space.base.clone());
        let door_base = door.base.clone();
        let h = home_edited(
            move |text| {
                text.replace(
                    "token = \"made-up-door-token\"\naddress = \"none\"",
                    &format!("address = \"{door_base}\""),
                )
            },
            true,
        );
        assert!(crate::door::token_of(&h.config()).is_none());
        h.core
            .join_at(&space.base, "harborcode12", Some("123456"))
            .unwrap();
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert!(door.seen().is_empty(), "the shared sign-in was asked");
    }

    #[test]
    fn an_invite_link_on_the_space_s_own_address_joins_there_without_the_shared_sign_in() {
        let door = Stub::new(|_| Reply::problem(500, "the shared sign-in must not be asked"));
        let space = harbor();
        let h = two(
            "https://p99.example.com",
            "https://p99.lab.example.com",
            Some(&door.base),
            false,
        );
        let joined = h
            .core
            .join(&format!("{}/#p99=harborcode12", space.base), Some("123456"))
            .unwrap();
        assert_eq!(joined.slug, "harbor");
        assert!(door.seen().is_empty());
        let shared = Stub::new(|req| {
            if req.is("POST", "/id/api/find") {
                Reply::ok(json!({"spaces": []}))
            } else {
                Reply::problem(404, "no such route")
            }
        });
        let other = two(
            "https://p99.example.com",
            "https://p99.lab.example.com",
            Some(&shared.base),
            false,
        );
        let _ = other
            .core
            .join(&format!("{}/news#p99=harborcode12", shared.base), None);
        assert_eq!(
            shared.calls("POST", "/id/api/find").len(),
            1,
            "a link on the shared sign-in still asks it"
        );
    }

    #[test]
    fn a_person_on_the_shared_sign_in_keeps_every_space_beside_a_direct_one() {
        let door = Stub::new(|_| Reply::problem(500, "the shared sign-in must not be asked"));
        let space = harbor();
        let h = two(
            "https://p99.example.com",
            "https://p99.lab.example.com",
            Some(&door.base),
            false,
        );
        h.core
            .local
            .keep_profile(
                &json!({"email": "ada@example.com", "name": "Ada Lovelace", "username": "ada",
                        "sort_spaces": "manual", "sort_projects": "manual",
                        "space_order": ["lab", "harbor", "acme"], "space_colours": {}}),
                "door",
                "2026-12-20T00:00:00Z",
            )
            .unwrap();
        let before: Vec<String> = h.core.spaces().into_iter().map(|s| s.slug).collect();
        assert_eq!(before, ["lab", "acme"]);
        h.core
            .join_at(&space.base, "harborcode12", Some("123456"))
            .unwrap();
        let config = h.config();
        assert!(
            crate::door::token_of(&config).is_some(),
            "still signed in on the shared sign-in"
        );
        for slug in ["acme", "lab"] {
            assert!(
                config.accounts[slug].board.is_none(),
                "{slug} stays on the shared board"
            );
        }
        let spaces = h.core.spaces();
        let order: Vec<&str> = spaces.iter().map(|s| s.slug.as_str()).collect();
        assert_eq!(
            order,
            ["lab", "harbor", "acme"],
            "one space order across both kinds"
        );
        let tints: std::collections::BTreeSet<Option<usize>> =
            spaces.iter().map(|s| s.tint).collect();
        assert_eq!(tints.len(), 3, "each space its own colour: {spaces:?}");
        assert!(spaces.iter().all(|s| s.tint.is_some()));
        h.core.local.keep_waiting("acme", &waits("BUG-1")).unwrap();
        h.core
            .local
            .keep_waiting("harbor", &waits("BUG-7"))
            .unwrap();
        let waiting: Vec<(String, String)> = h
            .core
            .waiting()
            .unwrap()
            .into_iter()
            .map(|w| (w.card.space, w.card.key))
            .collect();
        assert!(
            waiting.contains(&("acme".to_owned(), "BUG-1".to_owned())),
            "{waiting:?}"
        );
        assert!(
            waiting.contains(&("harbor".to_owned(), "BUG-7".to_owned())),
            "{waiting:?}"
        );
        assert!(door.seen().is_empty());
    }

    #[test]
    fn relink_takes_a_new_session_for_a_joined_space_from_its_own_address() {
        let stub = Stub::new(|req| {
            if req.is("POST", "/app/session") && req.json()["code"] == "freshcode123" {
                Reply::ok(json!({
                    "token": "fresh-session", "expires_at": "2027-01-01T00:00:00Z",
                    "email": "ada@example.com", "name": "Ada Lovelace", "role": "editor",
                    "space": {"slug": "acme", "name": "Acme", "handle": "acme"},
                }))
            } else {
                Reply::problem(401, "that code isn't known")
            }
        });
        let h = home(Some(&stub.base), false);
        let space = h.core.relink("acme", "freshcode123", None).unwrap();
        assert_eq!(space.slug, "acme");
        let account = &h.config().accounts["acme"];
        assert_eq!(
            crate::config::secret(account.session.as_ref().unwrap()).unwrap(),
            "fresh-session"
        );
        assert_eq!(h.config().accounts.len(), 2);
        assert_eq!(
            h.core.relink("acme", "stale", None).unwrap_err().kind,
            ErrorKind::Refused
        );
        assert_eq!(
            h.core
                .relink("nope", "freshcode123", None)
                .unwrap_err()
                .kind,
            ErrorKind::NoSpace
        );
    }

    #[test]
    fn profile_reads_the_name_username_picture_and_sorts() {
        let stub = Stub::new(profile_answer);
        let h = home(Some(&stub.base), true);
        let view = h.core.profile().unwrap();
        assert_eq!(view.space, "acme");
        assert_eq!(view.username, "ada");
        assert_eq!(view.avatar.as_deref(), Some("v1"));
        assert_eq!(view.sort_spaces, "smart");
        assert_eq!(view.sort_projects, "manual");
        assert_eq!(view.space_order, ["acme", "lab"]);
        assert!(
            stub.call("GET", "/api/me/profile")
                .header("authorization")
                .is_some()
        );
        let offline = home(Some(&stub.base), false);
        assert_eq!(offline.core.profile().unwrap_err().kind, ErrorKind::Offline);
    }

    #[test]
    fn set_profile_sends_the_name_and_username_and_refuses_blanks() {
        let stub = Stub::new(profile_answer);
        let h = home(Some(&stub.base), true);
        let view = h
            .core
            .set_profile(&ProfileEdit {
                name: Some(" Ada King ".into()),
                username: Some("@ada.king".into()),
            })
            .unwrap();
        assert_eq!(view.name, "Ada King");
        assert_eq!(view.username, "ada.king");
        assert_eq!(
            stub.call("PATCH", "/api/me/profile").json(),
            json!({"name": "Ada King", "username": "ada.king"})
        );
        let blank = ProfileEdit {
            name: Some("  ".into()),
            username: None,
        };
        assert_eq!(
            h.core.set_profile(&blank).unwrap_err().kind,
            ErrorKind::Invalid
        );
    }

    #[test]
    fn set_picture_uploads_an_image_and_refuses_anything_else() {
        let stub = Stub::new(|req| {
            if req.is("PUT", "/api/me/avatar") {
                Reply::ok(json!({"avatar": "v2"}))
            } else {
                profile_answer(req)
            }
        });
        let h = home(Some(&stub.base), true);
        let png = h.dir.join("face.png");
        fs::write(&png, b"\x89PNG\r\n\x1a\nmade-up").unwrap();
        let view = h.core.set_picture(&png).unwrap();
        assert_eq!(view.avatar.as_deref(), Some("v2"));
        let put = stub.call("PUT", "/api/me/avatar");
        assert_eq!(put.header("content-type"), Some("image/png"));
        let gif = h.dir.join("face.gif");
        fs::write(&gif, b"GIF89a").unwrap();
        assert_eq!(
            h.core.set_picture(&gif).unwrap_err().kind,
            ErrorKind::Invalid
        );
    }

    #[test]
    fn clear_picture_deletes_the_uploaded_picture() {
        let stub = Stub::new(|req| {
            if req.is("DELETE", "/api/me/avatar") {
                Reply::raw(204, "", b"")
            } else {
                let mut answer =
                    json!({"email": "ada@example.com", "username": "ada", "avatar": null});
                answer["name"] = json!("Ada Lovelace");
                Reply::ok(answer)
            }
        });
        let h = home(Some(&stub.base), true);
        let view = h.core.clear_picture().unwrap();
        assert_eq!(view.avatar, None);
        stub.call("DELETE", "/api/me/avatar");
    }

    fn tints(core: &Core) -> Vec<(String, Option<usize>)> {
        let mut all: Vec<(String, Option<usize>)> = core
            .spaces()
            .into_iter()
            .map(|s| (s.slug, s.tint))
            .collect();
        all.sort();
        all
    }

    fn listed(core: &Core) -> Vec<String> {
        core.spaces().into_iter().map(|s| s.slug).collect()
    }

    #[test]
    fn profile_gives_a_space_without_a_stored_colour_the_slot_of_its_slug_and_saves_it() {
        let stub = Stub::new(profile_answer);
        let h = home(Some(&stub.base), true);
        let view = h.core.profile().unwrap();
        let lab = crate::colours::slug_slot("lab", crate::colours::SLOTS);
        assert_eq!(
            stub.call("PATCH", "/api/me/profile").json(),
            json!({"space_colours": {"acme": 3, "lab": lab}}),
            "acme keeps the colour its older config held; lab takes its slug's"
        );
        assert_eq!(view.space_colours["lab"], lab);
        assert_eq!(
            tints(&h.core),
            [("acme".into(), Some(3)), ("lab".into(), Some(lab))]
        );
    }

    #[test]
    fn a_space_shows_the_servers_name_and_its_server_slugs_colour_on_every_device() {
        let plain = |text: String| {
            text.replace("colour = 3\n", "")
                .replace("handle = \"acme\"\n", "")
        };
        let linux = home_edited(plain, false);
        let mac = home_edited(plain, false);
        linux
            .core
            .local
            .keep_space_name("acme", "shop", "Shop Co")
            .unwrap();
        mac.core
            .local
            .keep_space_name("lab", "shop", "Shop Co")
            .unwrap();
        let shown = |core: &Core, slug: &str| {
            core.spaces()
                .into_iter()
                .find(|s| s.slug == slug)
                .map(|s| (s.name, s.tint))
                .unwrap()
        };
        let one = shown(&linux.core, "acme");
        assert_eq!(one.0, "Shop Co");
        assert_eq!(one, shown(&mac.core, "lab"));
        assert_eq!(one, shown(&reopen(&mac, false), "lab"));
    }

    #[test]
    fn stored_colours_are_shown_and_survive_a_reorder() {
        let stub = Stub::new(|req| {
            let mut profile = json!({
                "email": "ada@example.com", "name": "Ada Lovelace", "username": "ada",
                "avatar": "v1", "sort_spaces": "manual", "sort_projects": "manual",
                "space_order": ["acme", "lab"],
                "space_colours": {"acme": 7, "lab": 2, "elsewhere": 0},
            });
            if req.method == "PATCH" {
                for (field, value) in req.json().as_object().unwrap() {
                    profile[field] = value.clone();
                }
            }
            Reply::ok(profile)
        });
        let h = home(Some(&stub.base), true);
        h.core.profile().unwrap();
        assert!(stub.calls("PATCH", "/api/me/profile").is_empty());
        let before = tints(&h.core);
        assert_eq!(before, [("acme".into(), Some(7)), ("lab".into(), Some(2))]);
        h.core
            .set_sorts(&SortPrefs {
                space_order: Some(vec!["lab".into(), "acme".into()]),
                ..SortPrefs::default()
            })
            .unwrap();
        assert_eq!(tints(&h.core), before);
        assert_eq!(listed(&h.core), ["lab", "acme"]);
        assert_eq!(
            listed(&reopen(&h, false)),
            ["lab", "acme"],
            "the order outlives a restart"
        );
    }

    #[test]
    fn offline_the_colours_are_the_same_choice_and_wait_to_be_saved() {
        let h = home(None, false);
        let lab = crate::colours::slug_slot("lab", crate::colours::SLOTS);
        assert_eq!(
            tints(&h.core),
            [("acme".into(), Some(3)), ("lab".into(), Some(lab))]
        );
        assert_eq!(tints(&reopen(&h, false)), tints(&h.core));
    }

    #[test]
    fn set_sorts_sends_the_words_the_worker_keeps_and_refuses_others() {
        let stub = Stub::new(profile_answer);
        let h = home(Some(&stub.base), true);
        let view = h
            .core
            .set_sorts(&SortPrefs {
                sort_spaces: Some("manual".into()),
                sort_projects: Some("smart".into()),
                space_order: Some(vec!["lab".into(), "acme".into()]),
            })
            .unwrap();
        assert_eq!(
            stub.call("PATCH", "/api/me/profile").json(),
            json!({"sort_spaces": "manual", "sort_projects": "activity", "space_order": ["lab", "acme"]})
        );
        assert_eq!(view.sort_spaces, "manual");
        assert_eq!(view.sort_projects, "smart");
        assert_eq!(view.space_order, ["lab", "acme"]);
        let odd = SortPrefs {
            sort_spaces: Some("random".into()),
            ..SortPrefs::default()
        };
        assert_eq!(h.core.set_sorts(&odd).unwrap_err().kind, ErrorKind::Invalid);
        assert_eq!(
            h.core.set_sorts(&SortPrefs::default()).unwrap_err().kind,
            ErrorKind::Invalid
        );
    }

    #[test]
    fn the_profile_skips_a_space_on_an_older_p99_and_reads_the_next_one() {
        let acme = Stub::new(old_space);
        let lab = Stub::new(stored);
        let h = two(&acme.base, &lab.base, None, true);
        let view = h.core.profile().unwrap();
        assert_eq!(view.space, "lab");
        assert_eq!(view.username, "ada.lovelace");
        assert_eq!(view.sort_spaces, "manual");
        assert!(view.fresh);
        let note = view.note.unwrap();
        assert!(
            note.contains("the space acme runs an older P99 (4.2.16)"),
            "{note}"
        );
        assert!(!note.contains(crate::card::NOT_YET));
        acme.call("GET", "/api/me/profile");
        lab.call("GET", "/api/me/profile");
    }

    #[test]
    fn manual_reaches_the_space_that_answers_when_another_is_resting_for_the_day() {
        let acme = Stub::new(|_| {
            Reply::problem(
                503,
                "This space's Cloudflare account reached its free daily D1 read limit, not a P99 problem; it works again at 00:00 UTC.",
            )
        });
        let lab = Stub::new(stored);
        let h = two(&acme.base, &lab.base, None, true);
        let view = h
            .core
            .set_sorts(&SortPrefs {
                sort_spaces: Some("manual".into()),
                ..SortPrefs::default()
            })
            .unwrap();
        assert_eq!(view.sort_spaces, "manual");
        assert_eq!(view.space, "lab");
        assert_eq!(
            lab.call("PATCH", "/api/me/profile").json(),
            json!({"sort_spaces": "manual"})
        );
        assert!(view.note.unwrap().contains(
            "the space acme reached its Cloudflare daily limit; it comes back at the daily reset"
        ));
    }

    #[test]
    fn a_profile_route_missing_everywhere_says_which_p99_runs_and_never_run_p99_deploy() {
        let acme = Stub::new(old_space);
        let h = two(&acme.base, &Stub::closed(), None, true);
        let err = h
            .core
            .set_sorts(&SortPrefs {
                sort_spaces: Some("manual".into()),
                ..SortPrefs::default()
            })
            .unwrap_err();
        assert_eq!(err.kind, ErrorKind::Refused);
        assert!(err.message.starts_with("Your profile couldn't be saved: "));
        assert!(
            err.message
                .contains("the space acme runs an older P99 (4.2.16)"),
            "{}",
            err.message
        );
        assert!(
            err.message
                .to_lowercase()
                .contains("the space lab didn't answer")
        );
        assert!(!err.message.contains("run p99 deploy"));
        let unread = h.core.profile().unwrap_err();
        assert_eq!(unread.kind, ErrorKind::Refused);
        assert!(!unread.message.contains("run p99 deploy"));
    }

    #[test]
    fn a_username_taken_is_said_at_once_and_no_other_space_is_tried() {
        let acme = Stub::new(|req| {
            if req.method == "PATCH" {
                Reply::problem(
                    409,
                    "@grace is taken, or too close to someone else's username",
                )
            } else {
                stored(req)
            }
        });
        let lab = Stub::new(stored);
        let h = two(&acme.base, &lab.base, None, true);
        let err = h
            .core
            .set_profile(&ProfileEdit {
                name: None,
                username: Some("grace".into()),
            })
            .unwrap_err();
        assert_eq!(err.kind, ErrorKind::Refused);
        assert_eq!(
            err.message,
            "The username @grace is taken, or too close to someone else's. Pick another one."
        );
        assert!(lab.seen().is_empty());
    }

    #[test]
    fn the_shared_sign_in_answers_first_and_the_spaces_are_not_asked() {
        let door = Stub::new(|req| {
            if req.header("authorization") != Some("Bearer made-up-door-token") {
                return Reply::problem(401, "sign in again");
            }
            match (req.method.as_str(), req.path.as_str()) {
                ("GET", "/id/api/profile") => Reply::ok(json!({"profile": {
                    "email": "ada@example.com", "name": "Ada Lovelace", "username": "ada.lovelace",
                    "avatar": "a1b2.png", "prefs": {"sort_spaces": "manual", "sort_projects": "activity", "space_order": ["lab"], "space_colours": {"acme": 1, "lab": 4}},
                }})),
                ("PATCH", "/id/api/prefs") => Reply::ok(json!({"prefs": req.json()})),
                ("GET", "/id/api/avatar") => Reply::raw(200, "image/png", b"\x89PNG\r\n\x1a\ndoor"),
                _ => Reply::problem(404, "no such route"),
            }
        });
        let acme = Stub::new(stored);
        let lab = Stub::new(stored);
        let h = two(&acme.base, &lab.base, Some(&door.base), true);
        let view = h.core.profile().unwrap();
        assert_eq!(view.space, crate::profile::SHARED);
        assert_eq!(view.sort_spaces, "manual");
        assert_eq!(view.sort_projects, "smart");
        assert_eq!(
            tints(&h.core),
            [("acme".into(), Some(1)), ("lab".into(), Some(4))],
            "the shared profile's colours"
        );
        h.core
            .set_sorts(&SortPrefs {
                sort_projects: Some("manual".into()),
                ..SortPrefs::default()
            })
            .unwrap();
        assert_eq!(
            door.call("PATCH", "/id/api/prefs").json(),
            json!({"sort_projects": "manual"})
        );
        assert!(acme.seen().is_empty() && lab.seen().is_empty());
        let me = h.core.me();
        assert!(
            me.iter()
                .all(|m| m.username.as_deref() == Some("ada.lovelace"))
        );
        let face = me[0].avatar.clone().unwrap();
        assert_eq!(fs::read(face).unwrap(), b"\x89PNG\r\n\x1a\ndoor");
    }

    #[test]
    fn a_picture_from_the_shared_sign_in_shows_on_the_cards_and_people_of_every_space() {
        let door = Stub::new(|req| match (req.method.as_str(), req.path.as_str()) {
            ("GET", "/id/api/profile") => Reply::ok(json!({"profile": {
                "email": "ada@example.com", "name": "Ada Lovelace", "username": "ada",
                "avatar": "c3d4e5f6a7b8c9d0", "prefs": {},
            }})),
            ("PATCH", "/id/api/prefs") => Reply::ok(json!({"prefs": req.json()})),
            ("GET", "/id/api/avatar") => Reply::raw(200, "image/png", b"\x89PNG\r\n\x1a\nshared"),
            _ => Reply::problem(404, "no such route"),
        });
        let acme = Stub::new(stored);
        let lab = Stub::new(stored);
        let h = two(&acme.base, &lab.base, Some(&door.base), true);
        assert_eq!(h.core.profile().unwrap().space, crate::profile::SHARED);
        let people = h.core.people("acme").unwrap();
        let ada = people.iter().find(|p| p.username == "ada").unwrap();
        let face = ada
            .avatar
            .clone()
            .expect("the shared picture on the space's people");
        assert_eq!(fs::read(face).unwrap(), b"\x89PNG\r\n\x1a\nshared");
        let grace = people.iter().find(|p| p.username == "grace").unwrap();
        assert!(grace.avatar.is_none());
    }

    #[test]
    fn offline_the_last_profile_read_shows_with_its_stored_username_picture_and_sorts() {
        let acme = Stub::new(stored);
        let lab = Stub::new(stored);
        let h = two(&acme.base, &lab.base, None, true);
        assert!(h.core.profile().unwrap().fresh);
        let never = home(None, false);
        assert_eq!(never.core.profile().unwrap_err().kind, ErrorKind::Offline);
        let offline = reopen(&h, false);
        let view = offline.profile().unwrap();
        assert!(!view.fresh);
        assert!(view.read_at.is_some());
        assert_eq!(view.name, "Ada Lovelace");
        assert_eq!(view.username, "ada.lovelace");
        assert_eq!(view.sort_spaces, "manual");
        assert_eq!(
            view.avatar.as_deref(),
            Some("/_p99/api/avatars/ada.lovelace?v=7")
        );
        let me = offline.me();
        assert_eq!(me.len(), 2);
        for m in &me {
            assert_eq!(m.username.as_deref(), Some("ada.lovelace"));
            assert_eq!(m.name, "Ada Lovelace");
            assert_eq!(
                fs::read(m.avatar.as_ref().unwrap()).unwrap(),
                b"\x89PNG\r\n\x1a\nface"
            );
        }
        assert_eq!(
            offline
                .set_sorts(&SortPrefs {
                    sort_spaces: Some("smart".into()),
                    ..SortPrefs::default()
                })
                .unwrap_err()
                .kind,
            ErrorKind::Offline
        );
    }

    #[test]
    fn set_project_order_checks_the_names_and_goes_to_the_space_s_sync() {
        let h = home(None, false);
        let order = ["Blog".to_owned(), "Shop".to_owned()];
        assert_eq!(
            h.core.set_project_order("acme", &order).unwrap_err().kind,
            ErrorKind::Offline
        );
        assert_eq!(
            h.core
                .set_project_order("acme", &["  ".to_owned()])
                .unwrap_err()
                .kind,
            ErrorKind::Invalid
        );
        assert_eq!(
            h.core.set_project_order("nope", &order).unwrap_err().kind,
            ErrorKind::NoSpace
        );
    }

    #[test]
    fn project_activity_lists_the_projects_in_the_person_s_order() {
        let h = home(None, false);
        let projects = h.core.project_activity("acme").unwrap();
        let names: Vec<&str> = projects.iter().map(|p| p.name.as_str()).collect();
        assert_eq!(names, ["Shop", "Blog"]);
        assert!(
            projects
                .iter()
                .all(|p| p.active_at.is_none() && !p.archived)
        );
        assert!(h.core.project_activity("lab").unwrap().is_empty());
        assert_eq!(
            h.core.project_activity("nope").unwrap_err().kind,
            ErrorKind::NoSpace
        );
    }

    #[test]
    fn add_project_posts_the_name_and_reads_the_board_again() {
        let stub = Stub::new(|req| {
            Reply::json(
                201,
                json!({"project": {"name": req.json()["name"], "open": 0, "closed": 0}}),
            )
        });
        let h = home(Some(&stub.base), true);
        assert_eq!(h.core.add_project("acme", " Mobile ").unwrap(), "Mobile");
        assert_eq!(
            stub.call("POST", "/api/projects").json(),
            json!({"name": "Mobile"})
        );
        assert!(h.heard().contains(&Event::BoardChanged {
            space: "acme".into()
        }));
        assert_eq!(
            h.core.add_project("acme", "  ").unwrap_err().kind,
            ErrorKind::Invalid
        );
    }

    #[test]
    fn add_project_says_the_viewers_refusal() {
        let stub = Stub::new(|_| {
            Reply::json(
                403,
                json!({"error": "forbidden", "message": "a Viewer sees cards and comments on them; only an Editor or an Owner changes a card"}),
            )
        });
        let h = home(Some(&stub.base), true);
        let refused = h.core.add_project("acme", "Mobile").unwrap_err();
        assert_eq!(
            refused.message,
            "You can read cards and comment on them. Only an Editor or an Owner can change a card."
        );
    }

    #[test]
    fn archive_project_patches_the_project_and_reads_the_board_again() {
        let stub = Stub::new(|req| {
            Reply::ok(json!({"project": {"name": "Shop", "archived": req.json()["archived"]}}))
        });
        let h = home(Some(&stub.base), true);
        h.core.archive_project("acme", "Shop", true).unwrap();
        assert_eq!(
            stub.call("PATCH", "/api/projects/Shop").json(),
            json!({"archived": true})
        );
        assert!(h.heard().contains(&Event::BoardChanged {
            space: "acme".into()
        }));
        assert_eq!(
            h.core.archive_project("acme", "", false).unwrap_err().kind,
            ErrorKind::Invalid
        );
    }

    #[test]
    fn done_lists_the_done_cards_of_a_period_from_the_copy() {
        let h = home(None, false);
        let query = |period: &str, from: Option<&str>, to: Option<&str>| DoneQuery {
            board: BoardQuery {
                space: "acme".into(),
                ..BoardQuery::default()
            },
            period: period.into(),
            from: from.map(str::to_owned),
            to: to.map(str::to_owned),
        };
        let all = h.core.done(&query("last-35-days", None, None)).unwrap();
        assert_eq!(all.label, "Done");
        assert_eq!(all.period.id, "last-35-days");
        assert_eq!(all.cards[0].key, "TSK-3");
        assert_eq!(all.periods.len(), 3);
        let held = h
            .core
            .done(&query("range", Some("2026-12-14"), Some("2026-12-18")))
            .unwrap();
        assert_eq!(held.period.id, "range");
        assert_eq!(
            (held.period.from.as_str(), held.period.to.as_str()),
            ("2026-12-14", "2026-12-18")
        );
        assert_eq!(held.period.count, 1);
        assert_eq!(held.cards.len(), 1);
        let none = h
            .core
            .done(&query("range", Some("2026-11-01"), Some("2026-11-30")))
            .unwrap();
        assert!(none.cards.is_empty() && none.period.count == 0);
        assert_eq!(
            h.core
                .done(&query("range", Some("2026-11-01"), None))
                .unwrap_err()
                .kind,
            ErrorKind::Invalid
        );
        assert_eq!(
            h.core.done(&query("decade", None, None)).unwrap_err().kind,
            ErrorKind::Invalid
        );
        let json: DoneQuery = serde_json::from_value(json!({
            "space": "acme", "marks": ["cross"], "period": "this-year"
        }))
        .unwrap();
        assert_eq!(json.board.marks, ["cross"]);
        assert!(h.core.done(&json).unwrap().cards.is_empty());
    }

    #[test]
    fn a_card_names_who_acted_and_reacted_by_name_or_username_and_never_by_e_mail() {
        let h = home(None, false);
        let thread: crate::wire::Thread = serde_json::from_value(json!({
            "issue": {"id": 1, "key": "BUG-1", "kind": "bug", "title": "Checkout button does nothing",
                      "updated_at": "2026-12-18T08:00:00Z"},
            "comments": [
                {"id": 30, "author": {"email": "grace@example.com", "name": "Grace Hopper", "username": "grace"},
                 "body": "Still fails", "created_at": "2026-12-18T10:00:00.500Z",
                 "reactions": [{"emoji": "👍", "count": 3, "by": [
                     {"email": "ada@example.com", "name": "Ada Lovelace", "username": "ada", "agent": true, "via": "codex"},
                     {"email": "alan@example.com", "username": "alan"},
                     {"email": "edsger@example.com"}]}]},
            ],
            "events": [
                {"kind": "created", "actor": "ada@example.com", "actor_name": "Ada Lovelace",
                 "by": {"name": "Ada Lovelace", "username": "ada"}, "detail": {}, "at": "2026-12-18T07:00:00.000Z"},
                {"kind": "title", "actor": "alan@example.com", "actor_name": null,
                 "by": {"name": null, "username": "alan"}, "detail": {}, "at": "2026-12-18T08:00:00.000Z"},
                {"kind": "label", "actor": "edsger@example.com", "detail": {"to": "Planned"}, "at": "2026-12-18T09:00:00.000Z"},
            ],
        }))
        .unwrap();
        h.core.local.keep_read("acme", &thread);
        let detail = h.core.card(&card("BUG-1")).unwrap();
        let ada = detail.events[0].actor.as_ref().unwrap();
        assert_eq!(
            (ada.name.as_str(), ada.username.as_deref()),
            ("Ada Lovelace", Some("ada"))
        );
        let alan = detail.events[1].actor.as_ref().unwrap();
        assert_eq!(
            (alan.name.as_str(), alan.username.as_deref()),
            ("alan", Some("alan"))
        );
        assert!(detail.events[2].actor.is_none());
        assert_eq!(detail.comments[0].reactions[0].by, ["Ada Lovelace", "alan"]);
        assert_eq!(detail.comments[0].reactions[0].count, 3);
        let givers: Vec<_> = detail.comments[0].reactions[0]
            .givers
            .iter()
            .map(|g| (g.name.as_str(), g.agent, g.via.as_deref()))
            .collect();
        assert_eq!(
            givers,
            [("Ada Lovelace", true, Some("codex")), ("alan", false, None)]
        );
        let shown = serde_json::to_string(&(&detail.events, &detail.comments)).unwrap();
        for mail in ["ada@example.com", "alan@example.com", "edsger@example.com"] {
            assert!(!shown.contains(mail), "{mail} is shown");
        }
    }

    #[test]
    fn filed_by_takes_the_boards_username_when_the_thread_names_the_reporter_only_by_name() {
        let h = home(None, false);
        let thread: crate::wire::Thread = serde_json::from_value(json!({
            "issue": {"id": 1, "key": "BUG-1", "kind": "bug", "title": "Checkout button does nothing",
                      "updated_at": "2026-12-18T08:00:00Z",
                      "reporter": {"email": "ada@example.com", "name": "Ada Lovelace", "agent": true}},
        }))
        .unwrap();
        h.core.local.keep_read("acme", &thread);
        let summary = h.core.card(&card("BUG-1")).unwrap().summary;
        let people = [json!({"username": "ada", "avatar": "/_p99/api/avatars/ada?v=7"})];
        let folks = h.core.folks("acme", &people);
        let filed = |reporter: Option<&str>| {
            h.core
                .detail(
                    &card("BUG-1"),
                    summary.clone(),
                    thread.clone(),
                    &folks,
                    reporter.map(str::to_owned),
                )
                .filed_by
                .unwrap()
        };
        let ada = filed(Some("ada"));
        assert_eq!(
            (ada.name.as_str(), ada.username.as_deref(), ada.agent),
            ("Ada Lovelace", Some("ada"), true)
        );
        assert_eq!(filed(None).username, None);
        assert_eq!(filed(Some("")).username, None);
    }

    #[test]
    fn card_more_reads_the_mark_note_links_commits_and_landings_from_the_kept_thread() {
        let h = home(None, false);
        let thread: crate::wire::Thread = serde_json::from_value(json!({
            "issue": {
                "id": 1, "key": "BUG-1", "kind": "bug", "title": "Checkout button does nothing",
                "updated_at": "2026-12-18T08:00:00Z",
                "commits": [{"sha": "0123456789abcdef", "subject": "Fix the button", "rel": "fixes", "hosts": ["shop.example.com"]}],
                "landing": {"branch": true, "hosts": [{"host": "shop.example.com", "at": "2026-12-18T09:00:00Z", "sha": "0123456789abcdef", "version": "1.2.0"}]},
                "github": [{"kind": "pull", "rel": "fixes", "repo": "example/shop", "number": 7, "url": "https://github.com/example/shop/pull/7", "at": "2026-12-18T09:30:00Z"}],
                "merged": [{"key": "BUG-4", "title": "Pay does nothing", "host": "shop.example.com", "reporter": {}}],
            },
            "comments": [
                {"id": 30, "author": {"email": "grace@example.com", "name": "Grace Hopper", "username": "grace"},
                 "body": "Still fails on Safari", "created_at": "2026-12-18T10:00:00.500Z"},
            ],
            "events": [
                {"kind": "link", "actor": "ada@example.com", "actor_name": "Ada Lovelace", "agent": true,
                 "by": {"name": "Ada Lovelace", "username": "ada", "agent": true},
                 "detail": {"ref": "pci#2700", "note": "Export batch"}, "at": "2026-12-18T07:00:00.000Z"},
                {"kind": "mark", "actor": "grace@example.com", "actor_name": "Grace Hopper",
                 "by": {"name": "Grace Hopper", "username": "grace"},
                 "detail": {"from": null, "to": "cross"}, "at": "2026-12-18T10:00:00.000Z"},
            ],
        }))
        .unwrap();
        h.core.local.keep_read("acme", &thread);
        let more = h.core.card_more(&card("BUG-1")).unwrap();
        let mark = more.mark.unwrap();
        assert_eq!(mark.mark, "cross");
        assert_eq!(mark.note.as_deref(), Some("Still fails on Safari"));
        assert_eq!(mark.comment, Some(30));
        assert_eq!(mark.by.unwrap().username.as_deref(), Some("grace"));
        assert_eq!(more.links[0].reference, "pci#2700");
        assert_eq!(more.links[0].note.as_deref(), Some("Export batch"));
        assert!(more.links[0].by.as_ref().unwrap().agent);
        assert_eq!(more.commits[0].rel, "fixes");
        assert_eq!(more.landings[0].version.as_deref(), Some("1.2.0"));
        assert!(more.landing_branch);
        assert_eq!(more.github[0].number, 7);
        assert_eq!(more.merged[0].key, "BUG-4");
        let bare = h.core.card_more(&card("FTR-2")).unwrap();
        assert!(bare.mark.is_none() && bare.links.is_empty());
        assert_eq!(
            h.core.card_more(&card("BUG-99")).unwrap_err().kind,
            ErrorKind::NoCard
        );
    }

    #[test]
    fn a_card_not_on_this_device_yet_is_asked_for_and_a_miss_is_told_only_by_the_space() {
        let asked = Arc::new(Mutex::new(Vec::new()));
        let seen = Arc::clone(&asked);
        let stub = Stub::new(move |req| {
            seen.lock().unwrap().push(req.path.clone());
            Reply::problem(404, "no card BUG-99")
        });
        let h = home(Some(&stub.base), true);
        let merged = crate::merged::Merged::start(
            h.config(),
            h.core.local.clone(),
            crate::merged::Pace::default(),
            |_| {},
        )
        .unwrap();
        *h.core.merged.lock().unwrap() = Some(merged);
        assert_eq!(
            h.core.card(&card("BUG-99")).unwrap_err().kind,
            ErrorKind::NoCard
        );
        let until = std::time::Instant::now() + std::time::Duration::from_secs(10);
        while !asked.lock().unwrap().iter().any(|p| p.contains("BUG-99")) {
            assert!(
                std::time::Instant::now() < until,
                "the space was never asked"
            );
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        let told = |why: &str| {
            crate::api::translate(
                &["acme".to_owned()],
                &h.core.local,
                &h.core.heard,
                crate::merged::News::Card(0, "BUG-99".into(), Err(why.into())),
            )
        };
        assert!(told("cannot reach https://p99.example.com: no route").is_empty());
        assert_eq!(
            told("no card BUG-99 (404)"),
            [Event::CardMissed {
                space: "acme".into(),
                key: "BUG-99".into(),
                reason: crate::said::said("no card BUG-99 (404)"),
            }]
        );
    }

    #[test]
    fn add_link_checks_the_reference_and_goes_to_the_space_s_sync() {
        let h = home(None, false);
        assert_eq!(
            h.core
                .add_link(&card("BUG-1"), "pci#2700")
                .unwrap_err()
                .kind,
            ErrorKind::Offline
        );
        assert_eq!(
            h.core.add_link(&card("BUG-1"), " ").unwrap_err().kind,
            ErrorKind::Invalid
        );
        assert_eq!(
            h.core
                .add_link(&card("BUG-1"), &"x".repeat(201))
                .unwrap_err()
                .kind,
            ErrorKind::Invalid
        );
        assert_eq!(
            h.core
                .add_link(&card("BUG-99"), "pci#2700")
                .unwrap_err()
                .kind,
            ErrorKind::NoCard
        );
    }

    #[test]
    fn merge_cards_folds_duplicates_by_number_into_one_card() {
        let stub = Stub::new(|req| {
            Reply::ok(json!({"into": "BUG-1", "merged": ["FTR-2"], "unchanged": []}))
                .with("x-seen", req.path.as_str())
        });
        let h = home(Some(&stub.base), true);
        let done = h
            .core
            .merge_cards("acme", &["FTR-2".to_owned()], "BUG-1")
            .unwrap();
        assert_eq!(done.into, "BUG-1");
        assert_eq!(done.merged, ["FTR-2"]);
        let sent = stub.under("POST", "/api/merge");
        assert_eq!(sent.len(), 1);
        assert_eq!(sent[0].json(), json!({"items": ["2"], "into": "1"}));
        assert_eq!(
            h.core
                .merge_cards("acme", &["nonsense".to_owned()], "BUG-1")
                .unwrap_err()
                .kind,
            ErrorKind::Invalid
        );
        assert_eq!(
            h.core.merge_cards("acme", &[], "BUG-1").unwrap_err().kind,
            ErrorKind::Invalid
        );
    }

    #[test]
    fn delete_card_deletes_it_for_good_and_forgets_the_copy_s_card() {
        let stub = Stub::new(|_| {
            Reply::ok(
                json!({"key": "FTR-2", "comments": 2, "files": 1, "retrying": 0, "unlinked": []}),
            )
        });
        let h = home(Some(&stub.base), true);
        let done = h.core.delete_card(&card("FTR-2")).unwrap();
        assert_eq!(
            (done.key.as_str(), done.comments, done.files),
            ("FTR-2", 2, 1)
        );
        assert_eq!(stub.under("DELETE", "/api/issues/2").len(), 1);
        assert!(h.heard().contains(&Event::BoardChanged {
            space: "acme".into()
        }));
        let offline = home(Some(&stub.base), false);
        assert_eq!(
            offline.core.delete_card(&card("FTR-2")).unwrap_err().kind,
            ErrorKind::Offline
        );
    }
}
