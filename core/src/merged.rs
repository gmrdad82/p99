use std::cell::{Cell, RefCell};
use std::collections::{HashMap, VecDeque};
use std::net::{Shutdown, TcpStream};
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU8, AtomicUsize, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use crate::card::{NewCard, NewComment, StatusChange, refusal};
use crate::client::Client;
use crate::config::Config;
use crate::hub::{Face, Said, Start};
use crate::local::{
    Draft, Flushed, Local, Outcome, Pending, Queued, SpaceCopy, Under, Upload, out_of_reach,
};
use crate::one_board::raced;
use crate::stream::Link;
use crate::wire::{Download, MoveTo, Thread, item_number};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Named {
    pub slug: String,
    pub name: String,
    pub projects: Vec<String>,
}

#[derive(Debug)]
pub enum News {
    Link(usize, Link),
    Kept(usize),
    Read(usize, Box<SpaceCopy>),
    Reading(usize, u64),
    Missed(usize, String),
    Queue(Vec<Queued>),
    Card(usize, String, Result<Box<Thread>, String>),
    File(usize, i64, Result<Box<Download>, String>),
    Said(usize, String),
    Caught(usize, String),
    Held(String),
    Filed(usize, String, Result<String, String>),
    Attached(usize, String, Result<usize, String>),
    Commented(usize, String, Result<(), String>),
    Waiting(usize),
    Me(usize, Result<crate::profile::Profile, String>),
    Named(usize),
    Face(usize, String, String, Result<Vec<u8>, String>),
    Known(usize, Vec<crate::card_link::Said>),
    Notice(crate::api::Notice),
    Update(crate::api::Update),
    Busy,
}

#[derive(Debug, Clone)]
pub struct Order {
    pub key: String,
    pub from: String,
    pub to: String,
    pub before: Option<String>,
    pub after: Option<String>,
    pub over: Option<String>,
    pub under: Option<String>,
}

type Words = (String, String, Option<i64>);
type Half = Arc<Mutex<HashMap<Words, String>>>;

fn half(held: &Half) -> std::sync::MutexGuard<'_, HashMap<Words, String>> {
    held.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn files_wait(count: usize, key: &str, space: &str) -> String {
    let many = if count == 1 {
        "file waits"
    } else {
        "files wait"
    };
    format!("{count} {many} to attach to {key} · sends when {space} answers")
}

enum Job {
    Sync,
    Wake,
    Local,
    Move(Order),
    MoveMany(Vec<Order>),
    Open(String),
    File(i64),
    Frame {
        key: String,
        id: i64,
    },
    New(Box<NewCard>),
    Comment {
        key: String,
        comment: Box<NewComment>,
        files: Vec<PathBuf>,
    },
    Attach {
        key: String,
        files: Vec<PathBuf>,
    },
    Arrange(Vec<String>),
    React {
        key: String,
        comment: i64,
        emoji: String,
        on: bool,
    },
    Dismiss {
        key: String,
    },
    Undismiss {
        key: String,
    },
    Pin {
        key: String,
        on: bool,
    },
    Change {
        key: String,
        change: Box<crate::wire::Change>,
    },
    Status {
        key: String,
        change: Box<StatusChange>,
    },
    Link {
        key: String,
        link: crate::card::NewLink,
    },
    Project {
        key: String,
        project: String,
    },
    Me,
    Face {
        username: String,
        version: String,
    },
    Known(Vec<(String, String)>),
    Stop,
}

type Tell = Arc<dyn Fn(News) + Send + Sync>;

#[derive(Debug, Clone, Copy)]
pub struct Pace {
    pub gaps: &'static [Duration],
    pub every: Duration,
    pub grace: Duration,
    pub whole: bool,
}

impl Default for Pace {
    fn default() -> Pace {
        Pace {
            gaps: &crate::reach::GAPS,
            every: CATCH_UP_GAP,
            grace: GRACE,
            whole: true,
        }
    }
}

const CATCH_UP_GAP: Duration = Duration::from_secs(300);

const TODAY_GAP: Duration = Duration::from_secs(300);

const KEY_STEPS: usize = 2;

const GRACE: Duration = Duration::from_secs(20);

const KEY_STAGE: u8 = 0;

const BYTES_STAGE: u8 = 2;

const READ_STAGE: u8 = 1;

const LIVE_LOOK: Duration = Duration::from_secs(60);

#[derive(Debug, PartialEq, Eq)]
struct Idle {
    catch_up: bool,
    today: bool,
    wait: Duration,
}

impl Idle {
    fn at(live: bool, next: Instant, today: Instant, now: Instant) -> Idle {
        if live {
            return Idle {
                catch_up: false,
                today: false,
                wait: LIVE_LOOK,
            };
        }
        Idle {
            catch_up: next <= now,
            today: today <= now,
            wait: today
                .saturating_duration_since(now)
                .min(next.saturating_duration_since(now)),
        }
    }
}

pub(crate) fn reach_client(
    config: &Config,
    slug: &str,
    holder: &Result<Option<String>, String>,
    gaps: &'static [Duration],
    mut refused: impl FnMut(&str, Option<Duration>) -> bool,
) -> Option<Client> {
    let mut step = 0;
    loop {
        let tried = holder
            .clone()
            .and_then(|holder| Client::among(config, slug, holder.as_deref(), &None));
        let why = match tried {
            Ok(client) => return Some(client),
            Err(why) => why,
        };
        let wait = (holder.is_ok() && keyed(config, slug))
            .then(|| crate::reach::gap(gaps, step.min(KEY_STEPS)));
        let why = match wait {
            Some(_) => crate::reach::locked(&why),
            None => why,
        };
        step += 1;
        if !refused(&why, wait) {
            return None;
        }
    }
}

fn keyed(config: &Config, slug: &str) -> bool {
    config.accounts.get(slug).is_some_and(|account| {
        account.key.slow_source().is_some()
            || account
                .session
                .as_ref()
                .is_some_and(|session| session.slow_source().is_some())
    })
}

struct Retry {
    gaps: &'static [Duration],
    step: usize,
    due: Option<Instant>,
    unread: bool,
}

impl Retry {
    fn new(pace: Pace) -> Retry {
        Retry {
            gaps: pace.gaps,
            step: 0,
            due: None,
            unread: false,
        }
    }

    fn owe(&mut self, now: Instant) {
        if self.due.is_none() {
            self.due = Some(now + crate::reach::gap(self.gaps, self.step));
            self.step += 1;
        }
    }

    fn missed_card(&mut self, now: Instant) {
        self.unread = true;
        self.owe(now);
    }

    fn wake(&mut self) {
        self.due = None;
        self.step = 0;
    }

    fn synced(&mut self, owed: bool, now: Instant) {
        let unread = std::mem::take(&mut self.unread);
        if owed {
            self.owe(now);
            return;
        }
        self.due = None;
        if !unread {
            self.step = 0;
        }
    }

    fn left(&self, now: Instant) -> Option<Duration> {
        self.due.map(|due| due.saturating_duration_since(now))
    }

    fn ripe(&mut self, now: Instant) -> bool {
        let ripe = self.left(now).is_some_and(|left| left.is_zero());
        if ripe {
            self.due = None;
        }
        ripe
    }
}

struct Waits(Retry);

impl Waits {
    fn heard(&mut self, now: Instant) {
        self.0.wake();
        self.0.due = Some(now);
    }

    fn renewed(&mut self) {
        self.0.wake();
    }

    fn again(&mut self, now: Instant) {
        if self.0.step < self.0.gaps.len() {
            self.0.owe(now);
        }
    }

    fn missed(&mut self, why: &str, now: Instant, clock: i64) {
        if crate::reach::daily_limit(why) {
            let reset = crate::reach::next_midnight(clock) - clock;
            let after = crate::reach::gap(self.0.gaps, usize::MAX);
            self.0.wake();
            self.0.due = Some(now + Duration::from_secs(reset.unsigned_abs()) + after);
        } else if out_of_reach(why) {
            self.again(now);
        }
    }
}

pub struct Merged {
    pub spaces: Vec<Named>,
    jobs: Vec<Sender<Job>>,
    openers: Vec<Opener>,
    alive: Arc<AtomicBool>,
    working: Arc<AtomicUsize>,
    door: Arc<Mutex<Option<TcpStream>>>,
    hush: Option<Sender<()>>,
    ear: Option<JoinHandle<()>>,
}

impl Drop for Merged {
    fn drop(&mut self) {
        self.alive.store(false, Ordering::SeqCst);
        for jobs in &self.jobs {
            let _ = jobs.send(Job::Stop);
        }
        self.hush.take();
        if let Some(conn) = self
            .door
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .take()
        {
            let _ = conn.shutdown(Shutdown::Both);
        }
        if let Some(ear) = self.ear.take() {
            let _ = ear.join();
        }
    }
}

struct Ear {
    slug: String,
    at: usize,
    jobs: Sender<Job>,
    live: Arc<AtomicBool>,
    shown: Link,
}

struct Hearing {
    config: Config,
    local: Local,
    pace: Pace,
    tell: Tell,
    alive: Arc<AtomicBool>,
    door: Arc<Mutex<Option<TcpStream>>>,
    trouble: Arc<Mutex<Option<String>>>,
}

fn hear_hub(hearing: Hearing, mut ears: Vec<Ear>, hush: Receiver<()>) {
    let Hearing {
        config,
        local,
        pace,
        tell,
        alive,
        door,
        trouble,
    } = hearing;
    let start = Start::Within(Box::new(config.clone()), pace.gaps);
    let mut step = 0;
    let mut joined = false;
    while alive.load(Ordering::SeqCst) {
        let mut face = match Face::join(&local, &config, &start) {
            Ok(face) => face,
            Err(why) => {
                *trouble
                    .lock()
                    .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(why.clone());
                for ear in &ears {
                    tell(News::Said(ear.at, why.clone()));
                }
                let wait = crate::reach::gap(pace.gaps, step);
                step += 1;
                match hush.recv_timeout(wait) {
                    Err(RecvTimeoutError::Timeout) => continue,
                    _ => return,
                }
            }
        };
        step = 0;
        *trouble
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = None;
        *door.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = face.closer();
        if !alive.load(Ordering::SeqCst) {
            return;
        }
        if std::mem::replace(&mut joined, true) {
            for ear in &ears {
                let _ = ear.jobs.send(Job::Local);
            }
        }
        while let Some(said) = face.hear() {
            if !alive.load(Ordering::SeqCst) {
                return;
            }
            if let Said::Notice(notice) = said {
                tell(News::Notice(notice));
                continue;
            }
            if let Said::Update(update) = said {
                tell(News::Update(update));
                continue;
            }
            let Some(ear) = ears
                .iter_mut()
                .find(|ear| said.space() == Some(ear.slug.as_str()))
            else {
                continue;
            };
            let mut show = |link: Link| {
                let was = std::mem::replace(&mut ear.shown, link);
                if link != was {
                    tell(News::Link(ear.at, link));
                }
                was
            };
            let job = match said {
                Said::Live { .. } => {
                    ear.live.store(true, Ordering::SeqCst);
                    show(Link::Live);
                    None
                }
                Said::Dropped { .. } => {
                    ear.live.store(false, Ordering::SeqCst);
                    (show(Link::Off) == Link::Live).then_some(Job::Sync)
                }
                Said::Refused { .. } => {
                    ear.live.store(false, Ordering::SeqCst);
                    show(Link::Off);
                    Some(Job::Sync)
                }
                Said::Changed { missed: None, .. } => Some(Job::Local),
                Said::Changed {
                    missed: Some(_), ..
                } => Some(Job::Sync),
                Said::Caught { said, .. } => {
                    tell(News::Caught(ear.at, said));
                    None
                }
                Said::Welcome | Said::Stale | Said::Notice(_) | Said::Update(_) => None,
            };
            if let Some(job) = job {
                let _ = ear.jobs.send(job);
            }
        }
        for ear in &ears {
            ear.live.store(false, Ordering::SeqCst);
        }
    }
}

fn settles(news: &News) -> Option<usize> {
    match news {
        News::Link(at, Link::Live | Link::Off) | News::Read(at, _) | News::Missed(at, _) => {
            Some(*at)
        }
        _ => None,
    }
}

fn host_of(config: &Config, slug: &str) -> String {
    config
        .bases(slug, None)
        .ok()
        .and_then(|bases| bases.into_iter().next())
        .map(|base| {
            let rest = base
                .split_once("://")
                .map_or(base.as_str(), |(_, rest)| rest);
            rest.split(['/', '?', '#'])
                .next()
                .unwrap_or(rest)
                .to_owned()
        })
        .unwrap_or_else(|| slug.to_owned())
}

struct Watch {
    hosts: Vec<String>,
    settled: Arc<Vec<AtomicBool>>,
    stages: Arc<Vec<AtomicU8>>,
    trouble: Arc<Mutex<Option<String>>>,
    tell: Tell,
    alive: Arc<AtomicBool>,
    grace: Duration,
}

pub fn still_connecting(host: &str, keyed: bool, grace: Duration, hub: Option<&str>) -> String {
    let secs = grace.as_secs().max(1);
    let said = if keyed {
        format!("its key isn't read yet: the secrets command hasn't answered in {secs} s")
    } else {
        format!("no answer from {host} in {secs} s; still trying")
    };
    match hub {
        Some(why) => format!("{said}; the sync process: {why}"),
        None => said,
    }
}

fn watch_connecting(watch: Watch) {
    thread::spawn(move || {
        let began = Instant::now();
        let look = (watch.grace / 4).clamp(Duration::from_millis(20), Duration::from_secs(1));
        let mut told = vec![false; watch.hosts.len()];
        loop {
            if !watch.alive.load(Ordering::SeqCst) {
                return;
            }
            let open: Vec<usize> = (0..watch.hosts.len())
                .filter(|&at| !told[at] && !watch.settled[at].load(Ordering::SeqCst))
                .collect();
            if open.is_empty() {
                return;
            }
            if began.elapsed() >= watch.grace {
                let hub = watch
                    .trouble
                    .lock()
                    .unwrap_or_else(|poisoned| poisoned.into_inner())
                    .clone();
                for at in open {
                    told[at] = true;
                    if watch.stages[at].load(Ordering::SeqCst) == BYTES_STAGE {
                        continue;
                    }
                    let keyed = watch.stages[at].load(Ordering::SeqCst) == KEY_STAGE;
                    let said =
                        still_connecting(&watch.hosts[at], keyed, watch.grace, hub.as_deref());
                    (watch.tell)(News::Missed(at, said));
                }
            }
            thread::sleep(look);
        }
    });
}

pub fn named(config: &Config) -> Vec<Named> {
    config
        .accounts
        .iter()
        .map(|(slug, account)| Named {
            slug: slug.clone(),
            name: account.title(slug).to_owned(),
            projects: account.projects.keys().cloned().collect(),
        })
        .collect()
}

impl Merged {
    pub fn start(
        config: Config,
        local: Local,
        pace: Pace,
        tell: impl Fn(News) + Send + Sync + 'static,
    ) -> Result<Merged, String> {
        let spaces = named(&config);
        if spaces.is_empty() {
            return Err("no space yet; p99 setup makes one".into());
        }
        let holder = crate::config::key_holder(&config)?;
        let settled: Arc<Vec<AtomicBool>> =
            Arc::new(spaces.iter().map(|_| AtomicBool::new(false)).collect());
        let stages: Arc<Vec<AtomicU8>> =
            Arc::new(spaces.iter().map(|_| AtomicU8::new(KEY_STAGE)).collect());
        let tell: Tell = {
            let settled = Arc::clone(&settled);
            Arc::new(move |news: News| {
                if let Some(at) = settles(&news)
                    && let Some(flag) = settled.get(at)
                {
                    flag.store(true, Ordering::SeqCst);
                }
                tell(news);
            })
        };
        let alive = Arc::new(AtomicBool::new(true));
        let working = Arc::new(AtomicUsize::new(0));
        let shared = Arc::new(config.clone());
        let mut ears = Vec::new();
        let mut openers = Vec::new();
        let jobs = spaces
            .iter()
            .enumerate()
            .map(|(at, space)| {
                let (send, take) = channel();
                let live = Arc::new(AtomicBool::new(false));
                ears.push(Ear {
                    slug: space.slug.clone(),
                    at,
                    jobs: send.clone(),
                    live: Arc::clone(&live),
                    shown: Link::Connecting,
                });
                let seat = Seat {
                    at,
                    slug: space.slug.clone(),
                    name: space.name.clone(),
                    local: local.clone(),
                    tell: Arc::clone(&tell),
                    alive: Arc::clone(&alive),
                    half: Half::default(),
                    whole: Arc::new(AtomicBool::new(pace.whole)),
                    people: Arc::new(AtomicBool::new(true)),
                    live,
                    today_due: Cell::new(Instant::now()),
                    people_due: Cell::new(Instant::now() + TODAY_GAP),
                    waits: RefCell::new(Waits(Retry::new(pace))),
                    working: Arc::clone(&working),
                    opener: Opener {
                        at,
                        slug: space.slug.clone(),
                        local: local.clone(),
                        tell: Arc::clone(&tell),
                        unopened: Arc::new(AtomicBool::new(false)),
                        client: Arc::new(Mutex::new(None)),
                    },
                    stages: Arc::clone(&stages),
                };
                openers.push(seat.opener.clone());
                let (config, holder) = (Arc::clone(&shared), Ok(holder.clone()));
                let stages = Arc::clone(&stages);
                thread::spawn(move || {
                    seat.opening();
                    let mut missed = false;
                    let client =
                        reach_client(&config, &seat.slug, &holder, pace.gaps, |why, wait| {
                            missed = true;
                            seat.refuse(why, &take, wait)
                        });
                    if let Some(client) = client {
                        if missed {
                            seat.reached();
                        }
                        let client = client.keeping(seat.local.clone());
                        *seat
                            .opener
                            .client
                            .lock()
                            .unwrap_or_else(|poisoned| poisoned.into_inner()) =
                            Some(client.clone());
                        if let Some(stage) = stages.get(at) {
                            stage.store(READ_STAGE, Ordering::SeqCst);
                        }
                        seat.work(&client, &take, Retry::new(pace), pace.every);
                    }
                });
                send
            })
            .collect();
        let door = Arc::new(Mutex::new(None));
        let trouble = Arc::new(Mutex::new(None));
        watch_connecting(Watch {
            hosts: spaces
                .iter()
                .map(|space| host_of(&config, &space.slug))
                .collect(),
            settled,
            stages,
            trouble: Arc::clone(&trouble),
            tell: Arc::clone(&tell),
            alive: Arc::clone(&alive),
            grace: pace.grace,
        });
        let (hush, hushed) = channel();
        let ear = {
            let hearing = Hearing {
                config,
                local,
                pace,
                tell: Arc::clone(&tell),
                alive: Arc::clone(&alive),
                door: Arc::clone(&door),
                trouble,
            };
            thread::spawn(move || hear_hub(hearing, ears, hushed))
        };
        Ok(Merged {
            spaces,
            jobs,
            openers,
            alive,
            working,
            door,
            hush: Some(hush),
            ear: Some(ear),
        })
    }

    pub fn open_file(&self, space: usize, id: i64) -> bool {
        self.give(space, Job::File(id))
    }

    pub fn give_frame(&self, space: usize, key: &str, id: i64) -> bool {
        self.give(
            space,
            Job::Frame {
                key: key.to_owned(),
                id,
            },
        )
    }

    pub fn working(&self) -> bool {
        self.working.load(Ordering::SeqCst) > 0
    }

    fn give(&self, space: usize, job: Job) -> bool {
        self.jobs
            .get(space)
            .is_some_and(|jobs| jobs.send(job).is_ok())
    }

    pub fn sync(&self) {
        for space in 0..self.jobs.len() {
            self.give(space, Job::Wake);
        }
    }

    pub fn move_card(&self, space: usize, order: Order) -> bool {
        self.give(space, Job::Move(order))
    }

    pub fn move_many(&self, space: usize, orders: Vec<Order>) -> bool {
        self.give(space, Job::MoveMany(orders))
    }

    pub fn new_card(&self, space: usize, card: NewCard) -> bool {
        self.give(space, Job::New(Box::new(card)))
    }

    pub fn comment(
        &self,
        space: usize,
        key: &str,
        comment: NewComment,
        files: Vec<PathBuf>,
    ) -> bool {
        self.give(
            space,
            Job::Comment {
                key: key.to_owned(),
                comment: Box::new(comment),
                files,
            },
        )
    }

    pub fn attach(&self, space: usize, key: &str, files: Vec<PathBuf>) -> bool {
        self.give(
            space,
            Job::Attach {
                key: key.to_owned(),
                files,
            },
        )
    }

    pub fn set_order(&self, space: usize, names: Vec<String>) -> bool {
        self.give(space, Job::Arrange(names))
    }

    pub fn react(&self, space: usize, key: &str, comment: i64, emoji: &str, on: bool) -> bool {
        self.give(
            space,
            Job::React {
                key: key.to_owned(),
                comment,
                emoji: emoji.to_owned(),
                on,
            },
        )
    }

    pub fn dismiss(&self, space: usize, key: &str) -> bool {
        self.give(
            space,
            Job::Dismiss {
                key: key.to_owned(),
            },
        )
    }

    pub fn undismiss(&self, space: usize, key: &str) -> bool {
        self.give(
            space,
            Job::Undismiss {
                key: key.to_owned(),
            },
        )
    }

    pub fn pin(&self, space: usize, key: &str, on: bool) -> bool {
        self.give(
            space,
            Job::Pin {
                key: key.to_owned(),
                on,
            },
        )
    }

    pub fn change(&self, space: usize, key: &str, change: crate::wire::Change) -> bool {
        self.give(
            space,
            Job::Change {
                key: key.to_owned(),
                change: Box::new(change),
            },
        )
    }

    pub fn status(&self, space: usize, key: &str, change: StatusChange) -> bool {
        self.give(
            space,
            Job::Status {
                key: key.to_owned(),
                change: Box::new(change),
            },
        )
    }

    pub fn link(&self, space: usize, key: &str, reference: &str) -> bool {
        self.give(
            space,
            Job::Link {
                key: key.to_owned(),
                link: crate::card::NewLink {
                    reference: reference.to_owned(),
                    note: None,
                },
            },
        )
    }

    pub fn project(&self, space: usize, key: &str, project: &str) -> bool {
        self.give(
            space,
            Job::Project {
                key: key.to_owned(),
                project: project.to_owned(),
            },
        )
    }

    pub fn ask_me(&self, space: usize) -> bool {
        self.give(space, Job::Me)
    }

    pub fn face(&self, space: usize, username: &str, version: &str) -> bool {
        self.give(
            space,
            Job::Face {
                username: username.to_owned(),
                version: version.to_owned(),
            },
        )
    }

    pub fn known(&self, space: usize, keys: Vec<(String, String)>) -> bool {
        self.give(space, Job::Known(keys))
    }

    pub fn open_card(&self, space: usize, key: &str) -> bool {
        if self
            .openers
            .get(space)
            .is_some_and(|opener| opener.open(key))
        {
            return true;
        }
        self.give(space, Job::Open(key.to_owned()))
    }
}

#[derive(Clone)]
struct Opener {
    at: usize,
    slug: String,
    local: Local,
    tell: Tell,
    unopened: Arc<AtomicBool>,
    client: Arc<Mutex<Option<Client>>>,
}

impl Opener {
    fn open(&self, key: &str) -> bool {
        let client = self
            .client
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone();
        let Some(client) = client else {
            return false;
        };
        self.fetch(client, key.to_owned());
        true
    }

    fn fetch(&self, client: Client, key: String) {
        let (at, tell) = (self.at, Arc::clone(&self.tell));
        let (local, slug, unopened) = (
            self.local.clone(),
            self.slug.clone(),
            Arc::clone(&self.unopened),
        );
        thread::spawn(move || {
            let before = crate::wire::item_number(&key)
                .and_then(|n| local.thread(&slug, n).ok().flatten())
                .map(|(_, value)| value);
            match client.thread(&key) {
                Ok(thread) => {
                    let same = before.is_some() && serde_json::to_value(&thread).ok() == before;
                    local.keep_read(&slug, &thread);
                    if !same {
                        tell(News::Card(at, key, Ok(Box::new(thread))));
                    }
                }
                Err(why) if out_of_reach(&why) => unopened.store(true, Ordering::SeqCst),
                Err(why) => tell(News::Card(at, key, Err(why))),
            }
        });
    }
}

struct Seat {
    at: usize,
    slug: String,
    name: String,
    local: Local,
    tell: Tell,
    half: Half,
    alive: Arc<AtomicBool>,
    whole: Arc<AtomicBool>,
    people: Arc<AtomicBool>,
    live: Arc<AtomicBool>,
    today_due: Cell<Instant>,
    people_due: Cell<Instant>,
    waits: RefCell<Waits>,
    working: Arc<AtomicUsize>,
    opener: Opener,
    stages: Arc<Vec<AtomicU8>>,
}

struct Working<'a>(&'a Seat);

impl<'a> Working<'a> {
    fn on(seat: &'a Seat) -> Self {
        if seat.working.fetch_add(1, Ordering::SeqCst) == 0 {
            (seat.tell)(News::Busy);
        }
        Working(seat)
    }
}

impl Drop for Working<'_> {
    fn drop(&mut self) {
        if self.0.working.fetch_sub(1, Ordering::SeqCst) == 1 {
            (self.0.tell)(News::Busy);
        }
    }
}

impl Seat {
    fn tell(&self, news: News) {
        if self.alive.load(Ordering::SeqCst) {
            (self.tell)(news);
        }
    }

    fn queue(&self) {
        match self.local.queue() {
            Ok(queue) => self.tell(News::Queue(queue)),
            Err(why) => self.tell(News::Said(self.at, why)),
        }
    }

    fn kept(&self) {
        match self.local.read_at(&self.slug) {
            Ok(Some(_)) => self.tell(News::Kept(self.at)),
            Ok(None) => {}
            Err(why) => self.tell(News::Said(self.at, why)),
        }
    }

    fn opening(&self) {
        self.tell(News::Link(self.at, Link::Connecting));
        self.queue();
        self.kept();
    }

    fn missed(&self, why: String) {
        self.tell(News::Missed(self.at, why));
        self.kept();
    }

    fn reached(&self) {
        let live = self.live.load(Ordering::SeqCst);
        let link = if live { Link::Live } else { Link::Connecting };
        self.tell(News::Link(self.at, link));
    }

    fn refuse(&self, why: &str, jobs: &Receiver<Job>, wait: Option<Duration>) -> bool {
        self.tell(News::Link(self.at, Link::Off));
        self.tell(News::Missed(self.at, why.to_owned()));
        let until = wait.map(|wait| Instant::now() + wait);
        loop {
            let job = match until {
                Some(until) => jobs.recv_timeout(until.saturating_duration_since(Instant::now())),
                None => jobs.recv().map_err(|_| RecvTimeoutError::Disconnected),
            };
            let job = match job {
                Ok(job) => job,
                Err(RecvTimeoutError::Timeout) => return true,
                Err(RecvTimeoutError::Disconnected) => return false,
            };
            match job {
                Job::Sync | Job::Wake => return true,
                Job::Local => self.tell(News::Missed(self.at, why.to_owned())),
                Job::Me => self.tell(News::Me(self.at, Err(why.to_owned()))),
                Job::Face { username, version } => {
                    let kept = crate::faces::Faces::here()
                        .shown(&self.slug, &username, &version)
                        .map(|face| face.bytes)
                        .ok_or_else(|| why.to_owned());
                    self.tell(News::Face(self.at, username, version, kept));
                }
                Job::Move(_)
                | Job::MoveMany(_)
                | Job::Arrange(_)
                | Job::React { .. }
                | Job::Dismiss { .. }
                | Job::Undismiss { .. }
                | Job::Pin { .. }
                | Job::Change { .. }
                | Job::Status { .. }
                | Job::Link { .. }
                | Job::Project { .. } => self.tell(News::Said(self.at, why.to_owned())),
                Job::Open(key) => {
                    let kept = self.local.kept_thread(&self.slug, &key);
                    let thread = kept.map(Box::new).ok_or_else(|| why.to_owned());
                    self.tell(News::Card(self.at, key, thread));
                }
                Job::File(id) => {
                    self.tell(News::File(self.at, id, Err(why.to_owned())));
                }
                Job::Frame { .. } => {}
                Job::Known(keys) => self.tell(News::Known(
                    self.at,
                    keys.into_iter()
                        .map(|(written, now)| (written, now, None))
                        .collect(),
                )),
                Job::New(card) => {
                    let said = Err(why.to_owned());
                    self.tell(News::Filed(self.at, card.client_uid, said));
                }
                Job::Attach { key, .. } => {
                    self.tell(News::Attached(self.at, key, Err(why.to_owned())));
                }
                Job::Comment { key, .. } => {
                    self.tell(News::Commented(self.at, key, Err(why.to_owned())));
                }
                Job::Stop => return false,
            }
        }
    }

    fn work(&self, client: &Client, jobs: &Receiver<Job>, mut retry: Retry, every: Duration) {
        let mut waiting = VecDeque::from([Job::Sync]);
        let mut next = Instant::now() + every;
        loop {
            if self.opener.unopened.swap(false, Ordering::SeqCst) {
                retry.missed_card(Instant::now());
            }
            let live = self.live.load(Ordering::SeqCst);
            let idle = Idle::at(live, next, self.today_due.get(), Instant::now());
            if retry.ripe(Instant::now()) || idle.catch_up {
                waiting.push_back(Job::Sync);
                next = Instant::now() + every;
            }
            waiting.extend(jobs.try_iter());
            if waiting.is_empty() {
                if self.waits.borrow_mut().0.ripe(Instant::now()) {
                    self.waiting(client);
                    continue;
                }
                if idle.today {
                    let _working = Working::on(self);
                    self.today(client);
                }
                let idle = Idle::at(live, next, self.today_due.get(), Instant::now());
                let now = Instant::now();
                let left = [retry.left(now), self.waits.borrow().0.left(now)]
                    .into_iter()
                    .flatten()
                    .fold(idle.wait, Duration::min);
                let heard = jobs.recv_timeout(left);
                match heard {
                    Ok(job) => waiting.push_back(job),
                    Err(RecvTimeoutError::Timeout) => continue,
                    Err(RecvTimeoutError::Disconnected) => return,
                }
            }
            waiting.extend(jobs.try_iter());
            let Some(job) = waiting.pop_front() else {
                continue;
            };
            let _working = Working::on(self);
            match job {
                Job::Sync => {
                    waiting.retain(|job| !matches!(job, Job::Sync | Job::Wake | Job::Local));
                    self.sync(client, &mut retry);
                    next = Instant::now() + every;
                }
                Job::Wake => {
                    retry.wake();
                    waiting.push_front(Job::Sync);
                }
                Job::Local => {
                    if waiting.iter().any(|job| matches!(job, Job::Sync)) {
                        continue;
                    }
                    waiting.retain(|job| !matches!(job, Job::Local));
                    self.read_kept(client, &mut retry);
                }
                Job::Move(order) => self.send(client, order, &mut retry),
                Job::MoveMany(orders) => self.send_many(client, orders, &mut retry),
                Job::Open(key) => self.open(client.clone(), key),
                Job::File(id) => self.fetch(client.clone(), id),
                Job::Frame { key, id } => self.frame(client.clone(), key, id),
                Job::Face { username, version } => self.face(client.clone(), username, version),
                Job::Known(keys) => self.known(client.clone(), keys),
                Job::New(card) => self.file(client, *card, &mut retry),
                Job::Comment {
                    key,
                    comment,
                    files,
                } => {
                    self.comment(client, &key, *comment, &files, &mut retry);
                }
                Job::Attach { key, files } => {
                    self.attach(client.clone(), key, files);
                }
                Job::Arrange(names) => self.arrange(client, &names, &mut retry),
                Job::React {
                    key,
                    comment,
                    emoji,
                    on,
                } => {
                    let write = Pending::React {
                        comment,
                        emoji: emoji.clone(),
                        on,
                    };
                    let direct = |key: &str| client.react(key, comment, &emoji, on);
                    self.write(client, &key, write, direct, &mut retry);
                }
                Job::Dismiss { key } => {
                    let direct = |key: &str| client.dismiss(key);
                    if self.write(client, &key, Pending::Dismiss, direct, &mut retry) {
                        waiting.push_back(Job::Sync);
                    }
                }
                Job::Undismiss { key } => {
                    let direct = |key: &str| client.undismiss(key);
                    if self.write(client, &key, Pending::Undismiss, direct, &mut retry) {
                        waiting.push_back(Job::Sync);
                    }
                }
                Job::Pin { key, on } => {
                    let direct = |key: &str| client.pin(key, on);
                    if self.write(client, &key, Pending::Pin { on }, direct, &mut retry) {
                        waiting.push_back(Job::Sync);
                    }
                }
                Job::Change { key, change } => match later_of(&change) {
                    Some(write) => {
                        let direct = |key: &str| client.change(key, &change);
                        if self.write(client, &key, write, direct, &mut retry) {
                            waiting.push_back(Job::Sync);
                        }
                    }
                    None => match client.change(&key, &change) {
                        Ok(_) => {
                            let thread = client.thread(&key).map(Box::new);
                            self.tell(News::Card(self.at, key, thread));
                            waiting.push_back(Job::Sync);
                        }
                        Err(why) => self.tell(News::Said(self.at, refusal(why))),
                    },
                },
                Job::Project { key, project } => {
                    let write = Pending::Project { project };
                    let sent = write.clone();
                    let direct = |key: &str| crate::local::send_now(client, key, &sent);
                    if self.write(client, &key, write, direct, &mut retry) {
                        waiting.push_back(Job::Sync);
                    }
                }
                Job::Status { key, change } => {
                    let write = Pending::status(change.status.word(), &change);
                    let direct = |key: &str| client.card_status(key, &change);
                    if self.write(client, &key, write, direct, &mut retry) {
                        waiting.push_back(Job::Sync);
                    }
                }
                Job::Link { key, link } => match client.link(&key, &link) {
                    Ok(_) => {
                        let thread = client.thread(&key).map(Box::new);
                        self.tell(News::Card(self.at, key, thread));
                    }
                    Err(why) => self.tell(News::Said(self.at, refusal(why))),
                },
                Job::Me => {
                    let me = crate::profile::read(client)
                        .map(|value| crate::profile::Profile::read(&value));
                    if let Ok(view) = client.space()
                        && self
                            .local
                            .keep_space_name(&self.slug, &view.space.slug, &view.space.name)
                            .unwrap_or(false)
                    {
                        self.tell(News::Named(self.at));
                    }
                    self.tell(News::Me(self.at, me));
                }
                Job::Stop => return,
            }
        }
    }

    fn attach(&self, client: Client, key: String, files: Vec<PathBuf>) {
        let (at, tell, alive) = (self.at, Arc::clone(&self.tell), Arc::clone(&self.alive));
        let (local, slug, name) = (self.local.clone(), self.slug.clone(), self.name.clone());
        thread::spawn(move || {
            let done = crate::wire::read_files(&files)
                .and_then(|files| local.attach(&client, &slug, &key, &files, Under::Card));
            if !alive.load(Ordering::SeqCst) {
                return;
            }
            let done = match done {
                Ok(done) => done,
                Err(why) => {
                    tell(News::Attached(at, key, Err(why)));
                    return;
                }
            };
            if let Ok(queue) = local.queue() {
                tell(News::Queue(queue));
            }
            if done.queued.is_empty() {
                tell(News::Attached(at, key.clone(), Ok(done.sent.len())));
                let thread = client.thread(&key).map(Box::new);
                tell(News::Card(at, key, thread));
                return;
            }
            tell(News::Held(files_wait(done.queued.len(), &key, &name)));
        });
    }

    fn open(&self, client: Client, key: String) {
        self.opener.fetch(client, key);
    }

    fn fetch(&self, client: Client, id: i64) {
        let (at, tell, alive) = (self.at, Arc::clone(&self.tell), Arc::clone(&self.alive));
        thread::spawn(move || {
            let file = client.download(id).map(Box::new);
            if alive.load(Ordering::SeqCst) {
                tell(News::File(at, id, file));
            }
        });
    }

    fn frame(&self, client: Client, key: String, id: i64) {
        let (opener, alive) = (self.opener.clone(), Arc::clone(&self.alive));
        thread::spawn(move || {
            if matches!(client.give_frame(id), Ok(true)) && alive.load(Ordering::SeqCst) {
                opener.fetch(client, key);
            }
        });
    }

    fn face(&self, client: Client, username: String, version: String) {
        let (at, slug, tell) = (self.at, self.slug.clone(), Arc::clone(&self.tell));
        let alive = Arc::clone(&self.alive);
        thread::spawn(move || {
            let face = crate::faces::Faces::here()
                .get(&client, &slug, &username, &version)
                .map(|face| face.bytes);
            if alive.load(Ordering::SeqCst) {
                tell(News::Face(at, username, version, face));
            }
        });
    }

    fn known(&self, client: Client, keys: Vec<(String, String)>) {
        let (at, tell, alive) = (self.at, Arc::clone(&self.tell), Arc::clone(&self.alive));
        thread::spawn(move || {
            let mut said = Vec::new();
            for some in keys.chunks(crate::card_link::MOST_ASKED) {
                let names: Vec<&str> = some.iter().map(|(written, _)| written.as_str()).collect();
                let answer = client.json::<serde_json::Value>(
                    "GET",
                    &format!("/v1/known?keys={}", names.join(",")),
                    None,
                );
                said.extend(some.iter().map(|(written, now)| {
                    let had = match &answer {
                        Ok(value) => Some(value["cards"].get(written).is_some()),
                        Err(why) if out_of_reach(why) => None,
                        Err(_) => Some(false),
                    };
                    (written.clone(), now.clone(), had)
                }));
            }
            if alive.load(Ordering::SeqCst) {
                tell(News::Known(at, said));
            }
        });
    }

    fn today(&self, client: &Client) {
        self.today_due.set(Instant::now() + TODAY_GAP);
        if self.people_due.get() <= Instant::now() {
            self.people_due.set(Instant::now() + TODAY_GAP);
            if let Ok(Some(copy)) = self.local.people(client, &self.slug) {
                self.tell(News::Read(self.at, Box::new(copy)));
            }
        }
    }

    fn waiting(&self, client: &Client) {
        let asked = client.waiting();
        let mut waits = self.waits.borrow_mut();
        match asked {
            Ok(waiting) => match self.local.keep_waiting(&self.slug, &waiting) {
                Ok(()) => {
                    waits.renewed();
                    self.tell(News::Waiting(self.at));
                }
                Err(_) => waits.again(Instant::now()),
            },
            Err(why) => waits.missed(&why, Instant::now(), crate::client::now()),
        }
    }

    fn sync(&self, client: &Client, retry: &mut Retry) {
        self.waits.borrow_mut().renewed();
        let first = self.whole.load(Ordering::SeqCst) || !self.local.has_copy(&self.slug);
        if first {
            self.tell(News::Reading(self.at, 0));
        }
        match self.local.waiting(&self.slug) {
            Ok(true) => match self.local.send(client, &self.slug) {
                Ok(flushed) => self.told(flushed),
                Err(why) => self.tell(News::Said(self.at, why)),
            },
            Ok(false) => {}
            Err(why) => self.tell(News::Said(self.at, why)),
        }
        let renamed = self.people.swap(false, Ordering::SeqCst);
        let moved = if renamed {
            self.local.people_moved(client, &self.slug).ok().flatten()
        } else {
            None
        };
        let whole = self.whole.swap(false, Ordering::SeqCst) || moved == Some(true);
        let watched;
        let reader = if first || whole {
            let (at, tell, alive) = (self.at, Arc::clone(&self.tell), Arc::clone(&self.alive));
            let stages = Arc::clone(&self.stages);
            watched = client.clone().watching(Arc::new(move |read| {
                if let Some(stage) = stages.get(at) {
                    stage.store(BYTES_STAGE, Ordering::SeqCst);
                }
                if alive.load(Ordering::SeqCst) {
                    tell(News::Reading(at, read));
                }
            }));
            &watched
        } else {
            client
        };
        let name = self
            .local
            .space_names()
            .remove(&self.slug)
            .map(|(_, name)| name)
            .unwrap_or_else(|| self.name.clone());
        let copy = if whole {
            self.local.whole(reader, &self.slug, &name)
        } else {
            self.local.catch_up(reader, &self.slug, &name)
        };
        let (read, limited) = match copy {
            Ok(copy) => {
                let copy = if renamed && moved.is_none() {
                    match self.local.people(client, &self.slug) {
                        Ok(Some(named)) => named,
                        Ok(None) | Err(_) => copy,
                    }
                } else {
                    copy
                };
                self.tell(News::Read(self.at, Box::new(copy)));
                self.waiting(client);
                (true, false)
            }
            Err(why) => {
                if whole {
                    self.whole.store(true, Ordering::SeqCst);
                }
                let limited = crate::reach::daily_limit(&why);
                self.missed(why);
                (false, limited)
            }
        };
        self.queue();
        if limited || (read && self.today_due.get() <= Instant::now()) {
            self.today(client);
        }
        let unsent = self.local.waiting(&self.slug).unwrap_or(false);
        retry.synced(!read || unsent, Instant::now());
    }

    fn read_kept(&self, client: &Client, retry: &mut Retry) {
        let fresh = !self.whole.load(Ordering::SeqCst) && !self.people.load(Ordering::SeqCst);
        let copy = match fresh {
            true => self.local.copy(&self.slug),
            false => Ok(None),
        };
        match copy {
            Ok(Some(copy)) => {
                self.tell(News::Read(self.at, Box::new(copy)));
                self.waits.borrow_mut().heard(Instant::now());
                self.queue();
                let unsent = self.local.waiting(&self.slug).unwrap_or(false);
                retry.synced(unsent, Instant::now());
            }
            Ok(None) | Err(_) => self.sync(client, retry),
        }
    }

    fn arrange(&self, client: &Client, names: &[String], retry: &mut Retry) {
        match client.project_order(names) {
            Ok(_) => self.sync(client, retry),
            Err(why) => self.tell(News::Said(self.at, refusal(why))),
        }
    }

    fn file(&self, client: &Client, card: NewCard, retry: &mut Retry) {
        let later = || Draft {
            space: self.slug.clone(),
            key: "new".to_owned(),
            write: Pending::New {
                client_uid: card.client_uid.clone(),
                project: card.project.clone(),
                title: card.title.clone(),
                body: card.body.clone(),
                kind: card.kind.clone(),
                page: card.page.clone(),
            },
        };
        let through = self
            .local
            .through(client, &self.slug, |_| client.new_card(&card), later);
        let key = match through.map(|through| through.outcome) {
            Ok(Ok(Outcome::Sent(reply))) => {
                self.sync(client, retry);
                Ok(reply.card.key)
            }
            Ok(Ok(Outcome::Queued { write, why })) => {
                self.queue();
                self.missed(why);
                self.kept();
                retry.owe(Instant::now());
                Ok(write.key)
            }
            Ok(Err(why)) | Err(why) => Err(refusal(why)),
        };
        self.tell(News::Filed(self.at, card.client_uid, key));
    }

    fn comment(
        &self,
        client: &Client,
        key: &str,
        mut comment: NewComment,
        files: &[PathBuf],
        retry: &mut Retry,
    ) {
        let files = match crate::wire::read_files(files) {
            Ok(files) => files,
            Err(why) => {
                self.tell(News::Commented(self.at, key.to_owned(), Err(why)));
                return;
            }
        };
        let sound = comment.voice.take().map(|voice| crate::voice::Sound {
            ms: voice.ms,
            upload: voice.sound,
        });
        let heard = sound.as_ref().map(|s| {
            let (name, _, bytes) = &s.upload;
            crate::wire::file_uid("", name, bytes)
        });
        let words = (
            key.to_owned(),
            comment.body.clone() + heard.as_deref().unwrap_or_default(),
            comment.parent,
        );
        if let Some(uid) = half(&self.half).get(&words) {
            comment.client_uid = uid.clone();
        }
        comment.voice = sound.map(|s| s.for_comment(&comment.client_uid));
        if let Err(why) = self.local.hold_voice(&comment) {
            self.tell(News::Commented(self.at, key.to_owned(), Err(why)));
            return;
        }
        let comment = &comment;
        let direct = |key: &str| client.card_comment(key, comment);
        let later = || Draft {
            space: self.slug.clone(),
            key: key.to_owned(),
            write: Pending::comment(comment),
        };
        let through = match self.local.through(client, &self.slug, direct, later) {
            Ok(through) => through,
            Err(why) => {
                self.tell(News::Commented(self.at, key.to_owned(), Err(why)));
                return;
            }
        };
        self.told(through.flushed);
        match through.outcome {
            Ok(Outcome::Sent(reply)) if !files.is_empty() => {
                let under = (reply.comment.id, comment.client_uid.clone());
                self.under(client.clone(), under, words, files);
            }
            Ok(Outcome::Sent(_)) => {
                half(&self.half).remove(&words);
                self.tell(News::Commented(self.at, key.to_owned(), Ok(())));
                self.reread(client, key);
            }
            Ok(Outcome::Queued { why, write }) => {
                let uid = &comment.client_uid;
                let waits = self.local.attach_named(
                    client,
                    &self.slug,
                    &write.key,
                    &files,
                    Under::Waiting(uid),
                    |(name, _, bytes)| crate::wire::file_uid(uid, name, bytes),
                );
                if waits.is_err() {
                    half(&self.half).insert(words, uid.clone());
                }
                self.tell(News::Commented(self.at, key.to_owned(), waits.map(drop)));
                let said = format!(
                    "Your comment on {key} waits · sends when {} answers",
                    self.name
                );
                self.held(why, said, retry);
            }
            Err(why) => {
                let said = refusal(why);
                self.tell(News::Commented(self.at, key.to_owned(), Err(said)));
            }
        }
    }

    fn under(
        &self,
        client: Client,
        (comment, uid): (i64, String),
        words: Words,
        files: Vec<Upload>,
    ) {
        let (at, tell, alive) = (self.at, Arc::clone(&self.tell), Arc::clone(&self.alive));
        let (local, slug, name) = (self.local.clone(), self.slug.clone(), self.name.clone());
        let halves = Arc::clone(&self.half);
        half(&halves).insert(words.clone(), uid.clone());
        thread::spawn(move || {
            let key = words.0.clone();
            let done = local.attach_named(
                &client,
                &slug,
                &key,
                &files,
                Under::Comment(comment),
                |(name, _, bytes)| crate::wire::file_uid(&uid, name, bytes),
            );
            if done.is_ok() {
                half(&halves).remove(&words);
            }
            if !alive.load(Ordering::SeqCst) {
                return;
            }
            if let Ok(queue) = local.queue() {
                tell(News::Queue(queue));
            }
            let thread = client.thread(&key).map(Box::new);
            if let Ok(thread) = &thread {
                local.keep_read(&slug, thread);
            }
            tell(News::Card(at, key.clone(), thread));
            match done {
                Ok(done) if done.queued.is_empty() => tell(News::Commented(at, key, Ok(()))),
                Ok(done) => tell(News::Held(files_wait(done.queued.len(), &key, &name))),
                Err(why) => {
                    let said = format!(
                        "your comment is on {key}, but {why}; send it again and only what is missing goes"
                    );
                    tell(News::Commented(at, key, Err(said)));
                }
            }
        });
    }

    fn write<T>(
        &self,
        client: &Client,
        key: &str,
        write: Pending,
        direct: impl FnOnce(&str) -> Result<T, String>,
        retry: &mut Retry,
    ) -> bool {
        let words = write.words();
        let later = || Draft {
            space: self.slug.clone(),
            key: key.to_owned(),
            write: write.clone(),
        };
        let through = match self.local.through(client, &self.slug, direct, later) {
            Ok(through) => through,
            Err(why) => {
                self.tell(News::Said(self.at, why));
                return false;
            }
        };
        self.told(through.flushed);
        match through.outcome {
            Ok(Outcome::Sent(_)) => {
                self.reread(client, key);
                return true;
            }
            Ok(Outcome::Queued { why, .. }) => {
                let said = format!("{key} waits to {words} · sends when {} answers", self.name);
                self.held(why, said, retry);
            }
            Err(why) => self.tell(News::Said(self.at, refusal(why))),
        }
        false
    }

    fn told(&self, flushed: Flushed) {
        for entry in flushed.refused {
            self.tell(News::Said(self.at, entry.refused.unwrap_or_default()));
        }
        for notice in flushed.notices {
            self.tell(News::Said(self.at, notice));
        }
    }

    fn reread(&self, client: &Client, key: &str) {
        let thread = client.thread(key).map(Box::new);
        if let Ok(thread) = &thread {
            self.local.keep_read(&self.slug, thread);
        }
        self.tell(News::Card(self.at, key.to_owned(), thread));
    }

    fn held(&self, why: String, said: String, retry: &mut Retry) {
        self.queue();
        self.missed(why);
        self.tell(News::Held(said));
        retry.owe(Instant::now());
    }

    fn send_many(&self, client: &Client, orders: Vec<Order>, retry: &mut Retry) {
        let mut due = false;
        let (keyed, drafts): (Vec<Order>, Vec<Order>) = orders
            .into_iter()
            .partition(|order| item_number(&order.key).is_some());
        for order in &drafts {
            due |= self.deliver(client, order, retry);
        }
        if let Some(to) = keyed.first().map(|order| order.to.clone()) {
            let keys: Vec<String> = keyed.iter().map(|order| order.key.clone()).collect();
            match client.move_many(&keys, &to) {
                Ok(moved) => {
                    let landed = moved.iter().filter(|one| one.error.is_none()).count();
                    for (key, why) in moved
                        .iter()
                        .filter_map(|one| Some((&one.key, one.error.as_ref()?)))
                    {
                        self.tell(News::Said(self.at, format!("{key}: {why}")));
                    }
                    self.tell(News::Said(self.at, format!("{landed} cards moved to {to}")));
                    due = true;
                }
                Err(_) => {
                    for order in &keyed {
                        due |= self.deliver(client, order, retry);
                    }
                }
            }
        }
        if due {
            self.sync(client, retry);
        }
    }

    fn send(&self, client: &Client, order: Order, retry: &mut Retry) {
        if self.deliver(client, &order, retry) {
            self.sync(client, retry);
        }
    }

    fn deliver(&self, client: &Client, order: &Order, retry: &mut Retry) -> bool {
        if item_number(&order.key).is_none() && !order.key.starts_with('~') {
            self.tell(News::Said(
                self.at,
                format!("{} isn't a card key", order.key),
            ));
            return false;
        }
        let beside = |key: &Option<String>| {
            key.as_deref()
                .and_then(item_number)
                .map(|number| number.to_string())
        };
        let (before, after) = (beside(&order.before), beside(&order.after));
        let direct = |key: &str| {
            let number = item_number(key).ok_or_else(|| format!("{key} isn't a card key"))?;
            client.move_to(&MoveTo {
                key: number.to_string(),
                from: order.from.clone(),
                to: order.to.clone(),
                board: None,
                before: before.clone(),
                after: after.clone(),
                over: order.over.clone(),
                under: order.under.clone(),
            })
        };
        let later = || Draft {
            space: self.slug.clone(),
            key: order.key.clone(),
            write: Pending::Move {
                from: order.from.clone(),
                to: order.to.clone(),
                before: before.clone(),
                after: after.clone(),
                over: order.over.clone(),
                under: order.under.clone(),
            },
        };
        let through = match self.local.through(client, &self.slug, direct, later) {
            Ok(through) => through,
            Err(why) => {
                self.tell(News::Said(self.at, why));
                return false;
            }
        };
        self.told(through.flushed);
        match through.outcome {
            Ok(Outcome::Sent(_)) => {
                if order.from != order.to {
                    self.tell(News::Said(
                        self.at,
                        format!("{} moved to {}", order.key, order.to),
                    ));
                }
                true
            }
            Ok(Outcome::Queued { why, .. }) => {
                let said = format!(
                    "{} is waiting to move to {} · sends when {} answers",
                    order.key, order.to, self.name
                );
                self.held(why, said, retry);
                false
            }
            Err(why) => {
                let said = raced(client, &order.key, &order.to, why);
                self.tell(News::Said(self.at, said));
                true
            }
        }
    }
}

fn later_of(change: &crate::wire::Change) -> Option<Pending> {
    if let crate::wire::Change {
        status: None,
        resolution: None,
        kind: Some(kind),
        assignee: None,
        mark: None,
        note: None,
        duplicate_of: None,
        title: None,
        body: None,
        labels: None,
        due: None,
    } = change
    {
        return Some(Pending::Kind { kind: kind.clone() });
    }
    let crate::wire::Change {
        status: None,
        resolution: None,
        kind: None,
        assignee,
        mark,
        note,
        duplicate_of: None,
        title,
        body,
        labels: None,
        due,
    } = change.clone()
    else {
        return None;
    };
    let text = title.is_some() || body.is_some();
    let asked = [text, assignee.is_some(), mark.is_some(), due.is_some()];
    if asked.iter().filter(|set| **set).count() != 1 || (note.is_some() && mark.is_none()) {
        return None;
    }
    if text {
        return Some(Pending::Edit {
            title,
            body,
            seen_title: None,
            seen_body: None,
        });
    }
    assignee
        .map(|assignee| Pending::Assign { assignee })
        .or(mark.map(|mark| Pending::Mark { mark, note }))
        .or(due.map(|due| Pending::Due { due }))
}

#[cfg(test)]
#[allow(clippy::duplicate_mod)]
#[path = "../../tests/cli/stub.rs"]
mod stub;

#[cfg(test)]
mod tests {
    use super::*;

    static QUICK: [Duration; 1] = [Duration::from_millis(20)];

    #[test]
    fn a_space_that_stays_connecting_says_why_after_the_grace() {
        use super::stub::{KEY, Reply, Stub};
        let told = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let answered = std::sync::Arc::clone(&told);
        let worker = Stub::new(move |req| {
            let end = Instant::now() + Duration::from_secs(8);
            while req.under("GET", "/_p99/v1/")
                && !answered.load(std::sync::atomic::Ordering::SeqCst)
                && Instant::now() < end
            {
                thread::sleep(Duration::from_millis(5));
            }
            Reply::problem(404, "no such route")
        });
        let mut config = Config::default();
        config.accounts.insert(
            "acme".into(),
            crate::config::Account {
                url: Some(worker.worker()),
                key: crate::config::Secret::from(KEY),
                ..crate::config::Account::default()
            },
        );
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("merged-tests")
            .join(format!("grace-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let (send, take) = channel();
        let send = Mutex::new(send);
        let pace = Pace {
            gaps: &QUICK,
            every: Duration::from_secs(300),
            grace: Duration::from_millis(900),
            whole: true,
        };
        let merged = Merged::start(config, Local::at(dir), pace, move |news| {
            let said = match news {
                News::Missed(at, why) => Some((at, why)),
                _ => None,
            };
            if let Some(said) = said {
                let _ = send.lock().unwrap().send(said);
            }
        })
        .unwrap();
        let (at, why) = take
            .recv_timeout(Duration::from_secs(8))
            .expect("the grace ends with a reason");
        told.store(true, std::sync::atomic::Ordering::SeqCst);
        assert_eq!(at, 0);
        let host = worker.base.trim_start_matches("http://").to_owned();
        assert!(
            why.starts_with(&format!("no answer from {host} in 1 s; still trying")),
            "{why}"
        );
        drop(merged);
    }

    fn space_at(base: String, name: &str) -> (Config, Local) {
        let mut config = Config::default();
        config.accounts.insert(
            "acme".into(),
            crate::config::Account {
                url: Some(base),
                key: crate::config::Secret::from(super::stub::KEY),
                ..crate::config::Account::default()
            },
        );
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("merged-tests")
            .join(format!("{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        (config, Local::at(dir))
    }

    fn pace(whole: bool) -> Pace {
        Pace {
            gaps: &QUICK,
            every: Duration::from_secs(300),
            grace: Duration::from_secs(20),
            whole,
        }
    }

    #[test]
    fn two_devices_with_different_stale_names_take_the_servers_name_after_a_sync() {
        use super::stub::{Reply, Stub};
        let worker = Stub::new(|req| {
            if req.is("GET", "/_p99/v1/space") {
                return Reply::ok(serde_json::json!({
                    "space": {"slug": "ac", "name": "Acme"}, "projects": [],
                }));
            }
            if req.is("GET", "/_p99/v1/me/profile") {
                return Reply::ok(
                    serde_json::json!({"email": "ada@example.com", "username": "ada"}),
                );
            }
            Reply::problem(404, "no such route")
        });
        let device = |local_slug: &str, stale: &str, dir: &str| {
            let mut config = Config::default();
            config.accounts.insert(
                local_slug.into(),
                crate::config::Account {
                    name: Some(stale.into()),
                    url: Some(worker.worker()),
                    key: crate::config::Secret::from(super::stub::KEY),
                    ..crate::config::Account::default()
                },
            );
            let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("tmp")
                .join("merged-tests")
                .join(format!("{dir}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            (config, Local::at(dir))
        };
        let mut kept = Vec::new();
        for (slug, stale, dir) in [
            ("ac", "ACME", "names-linux"),
            ("acme", "Acme Inc", "names-mac"),
        ] {
            let (config, local) = device(slug, stale, dir);
            let (send, take) = channel();
            let send = Mutex::new(send);
            let merged = Merged::start(config, local.clone(), pace(false), move |news| {
                if let News::Named(at) = news {
                    let _ = send.lock().unwrap().send(at);
                }
            })
            .unwrap();
            assert!(merged.ask_me(0));
            assert_eq!(take.recv_timeout(Duration::from_secs(5)).unwrap(), 0);
            drop(merged);
            kept.push(local.space_names().remove(slug).unwrap());
        }
        assert_eq!(kept[0], ("ac".to_owned(), "Acme".to_owned()));
        assert_eq!(kept[0], kept[1]);
    }

    #[test]
    fn a_card_opens_while_its_space_is_still_in_its_first_read() {
        use super::stub::{Reply, Stub, thread};
        let worker = Stub::new(|req| {
            if req.is("GET", "/_p99/v1/issues/BUG-7") {
                return Reply::ok(thread(7, "The cart total stays at zero"));
            }
            if req.under("GET", "/_p99/v1/board") {
                thread::sleep(Duration::from_secs(3));
            }
            Reply::problem(404, "no such route")
        });
        let (config, local) = space_at(worker.worker(), "open-while-reading");
        let (send, take) = channel();
        let send = Mutex::new(send);
        let merged = Merged::start(config, local, pace(true), move |news| {
            if let News::Card(at, key, Ok(_)) = news {
                let _ = send.lock().unwrap().send((at, key));
            }
        })
        .unwrap();
        thread::sleep(Duration::from_millis(300));
        let asked = Instant::now();
        assert!(merged.open_card(0, "BUG-7"));
        let (at, key) = take
            .recv_timeout(Duration::from_secs(2))
            .expect("the card comes while the board is still being read");
        assert_eq!((at, key.as_str()), (0, "BUG-7"));
        assert!(asked.elapsed() < Duration::from_secs(2));
        drop(merged);
    }

    #[test]
    fn a_space_whose_read_is_flowing_is_not_called_unanswered_after_the_grace() {
        let (send, take) = channel();
        let send = Mutex::new(send);
        let stages = Arc::new(vec![AtomicU8::new(BYTES_STAGE), AtomicU8::new(READ_STAGE)]);
        watch_connecting(Watch {
            hosts: vec!["big.example.com".into(), "quiet.example.com".into()],
            settled: Arc::new(vec![AtomicBool::new(false), AtomicBool::new(false)]),
            stages,
            trouble: Arc::new(Mutex::new(None)),
            tell: Arc::new(move |news| {
                if let News::Missed(at, why) = news {
                    let _ = send.lock().unwrap().send((at, why));
                }
            }),
            alive: Arc::new(AtomicBool::new(true)),
            grace: Duration::from_millis(50),
        });
        let (at, why) = take.recv_timeout(Duration::from_secs(1)).unwrap();
        assert_eq!(at, 1);
        assert!(why.starts_with("no answer from quiet.example.com"), "{why}");
        assert!(take.recv_timeout(Duration::from_millis(300)).is_err());
    }

    #[test]
    fn a_restart_catches_up_from_the_kept_copy_instead_of_reading_the_space_whole_again() {
        use super::stub::{Reply, Stub};
        let worker = Stub::new(|req| {
            if req.under("GET", "/_p99/v1/board") {
                return Reply::ok(serde_json::json!({
                    "board": {"lanes": [{"word": "new", "label": "New"}, {"word": "done", "label": "Done", "closes": true}]},
                    "cards": [{"key": "TSK-1", "kind": "task", "status": "new", "label": "New", "title": "One",
                        "order": "a0", "changed_at": "2026-12-01T00:00:00.000Z", "created_at": "2026-11-01T00:00:00.000Z"}],
                    "projects": ["Shop"],
                    "cursor": "2026-12-01T00:00:00.000Z|1",
                }));
            }
            Reply::problem(404, "no such route")
        });
        let (config, local) = space_at(worker.worker(), "restart-catches-up");
        for whole in [true, false] {
            let (send, take) = channel();
            let send = Mutex::new(send);
            let merged = Merged::start(config.clone(), local.clone(), pace(whole), move |news| {
                if let News::Read(at, _) = news {
                    let _ = send.lock().unwrap().send(at);
                }
            })
            .unwrap();
            assert_eq!(take.recv_timeout(Duration::from_secs(5)).unwrap(), 0);
            drop(merged);
        }
        let since: Vec<Option<String>> = worker
            .under("GET", "/_p99/v1/board")
            .iter()
            .map(|req| req.param("since").map(str::to_owned))
            .collect();
        assert_eq!(since.first(), Some(&None));
        assert!(since.len() > 1, "{since:?}");
        assert!(
            since[1..]
                .iter()
                .all(|s| s.as_deref() == Some("2026-12-01T00:00:00.000Z|1")),
            "{since:?}"
        );
    }

    #[test]
    fn the_reason_names_the_key_or_the_host_and_the_sync_process_trouble() {
        let grace = Duration::from_secs(20);
        assert_eq!(
            still_connecting("p99.example.com", false, grace, None),
            "no answer from p99.example.com in 20 s; still trying"
        );
        assert_eq!(
            still_connecting("p99.example.com", true, grace, Some("no sync process runs")),
            "its key isn't read yet: the secrets command hasn't answered in 20 s; the sync process: no sync process runs"
        );
    }

    #[test]
    fn a_live_stream_skips_the_timed_catch_up_and_the_today_and_people_reads() {
        let now = Instant::now();
        let past = now - Duration::from_secs(1);
        let soon = now + Duration::from_secs(40);
        let live = Idle::at(true, past, past, now);
        assert_eq!(
            live,
            Idle {
                catch_up: false,
                today: false,
                wait: LIVE_LOOK,
            }
        );
        let off = Idle::at(false, past, past, now);
        assert!(off.catch_up && off.today && off.wait.is_zero());
        let waiting = Idle::at(false, soon, now + Duration::from_secs(90), now);
        assert!(!waiting.catch_up && !waiting.today);
        assert_eq!(waiting.wait, Duration::from_secs(40));
    }

    #[test]
    fn a_failing_space_waits_longer_each_time_and_starts_over_once_it_answers() {
        let mut at = Instant::now();
        let mut retry = Retry::new(Pace::default());
        assert_eq!(retry.left(at), None);
        let mut gaps = Vec::new();
        for _ in 0..7 {
            retry.synced(true, at);
            let left = retry.left(at).unwrap();
            gaps.push(left.as_secs());
            retry.owe(at);
            assert_eq!(retry.left(at), Some(left), "a second miss keeps the gap");
            assert!(!retry.ripe(at + left - Duration::from_millis(1)));
            at += left;
            assert!(retry.ripe(at));
            assert_eq!(retry.left(at), None);
        }
        assert_eq!(gaps, [5, 15, 60, 300, 900, 900, 900]);
        retry.synced(false, at);
        assert_eq!(retry.left(at), None);
        retry.synced(true, at);
        assert_eq!(retry.left(at), Some(Duration::from_secs(5)));
    }

    #[test]
    fn a_person_back_in_the_app_ends_the_wait_and_starts_the_gaps_over() {
        let mut at = Instant::now();
        let mut retry = Retry::new(Pace::default());
        for _ in 0..5 {
            retry.synced(true, at);
            at += retry.left(at).unwrap();
            assert!(retry.ripe(at));
        }
        retry.synced(true, at);
        assert_eq!(retry.left(at), Some(Duration::from_secs(900)));
        retry.wake();
        assert_eq!(retry.left(at), None);
        retry.synced(true, at);
        assert_eq!(retry.left(at), Some(Duration::from_secs(5)));
    }

    #[derive(Default)]
    struct Desk {
        away: bool,
        refuses: String,
        comments: Vec<serde_json::Value>,
        files: Vec<(String, String, Option<String>, usize)>,
        puts: usize,
    }

    fn desk(name: &str) -> (super::stub::Stub, Arc<Mutex<Desk>>, Merged, Receiver<News>) {
        use super::stub::{Reply, Stub, thread as card};
        use serde_json::json;
        let desk = Arc::new(Mutex::new(Desk::default()));
        let shared = Arc::clone(&desk);
        let worker = Stub::new(move |req| {
            let mut desk = shared.lock().unwrap();
            if desk.away {
                return Reply::problem(503, "away");
            }
            if req.under("GET", "/_p99/v1/board") {
                return Reply::ok(json!({
                    "board": {"lanes": [{"word": "new", "label": "New"}]},
                    "cards": [], "projects": [], "cursor": "2026-12-01T00:00:00.000Z|1",
                }));
            }
            if req.is("GET", "/_p99/v1/issues/12") {
                let mut shown = card(12, "The total doesn't update");
                shown["comments"] = json!(desk.comments);
                return Reply::ok(shown);
            }
            if req.under("POST", "/_p99/v1/cards/") && req.path.ends_with("/comments") {
                let sent = req.json();
                let old = desk
                    .comments
                    .iter()
                    .find(|one| one["client_uid"] == sent["client_uid"])
                    .cloned();
                let new = old.is_none();
                let said = old.unwrap_or_else(|| {
                    json!({"id": 31 + desk.comments.len(), "client_uid": sent["client_uid"],
                        "author": {"email": "ada@example.com", "name": "Ada Lovelace"},
                        "body": sent["body"], "said_as": sent["voice"], "created_at": "2026-12-01T00:00:00.000Z"})
                });
                if new {
                    desk.comments.push(said.clone());
                }
                return Reply::json(
                    if new { 201 } else { 200 },
                    json!({"key": "BUG-12", "comment": said}),
                );
            }
            if req.under("PUT", "/_p99/v1/issues/") {
                desk.puts += 1;
                let uid = req.path.rsplit('/').next().unwrap().to_owned();
                let name = req.param("name").unwrap().to_owned();
                if name == desk.refuses {
                    return Reply::problem(415, "that file can't be kept");
                }
                let under = req.param("comment").or(req.param("for")).map(str::to_owned);
                if !desk.files.iter().any(|one| one.0 == uid) {
                    desk.files
                        .push((uid.clone(), name.clone(), under, req.body.len()));
                }
                return Reply::json(
                    201,
                    json!({"id": 41, "client_uid": uid, "role": "file", "name": name,
                        "type": "text/plain", "bytes": req.body.len()}),
                );
            }
            Reply::problem(404, "no such route")
        });
        let (config, local) = space_at(worker.worker(), name);
        let (send, take) = channel();
        let send = Mutex::new(send);
        let merged = Merged::start(config, local, pace(true), move |news| {
            let _ = send.lock().unwrap().send(news);
        })
        .unwrap();
        wait(&take, |news| matches!(news, News::Read(..)).then_some(()));
        (worker, desk, merged, take)
    }

    fn wait<T>(take: &Receiver<News>, mut pick: impl FnMut(News) -> Option<T>) -> T {
        let end = Instant::now() + Duration::from_secs(10);
        loop {
            let news = take
                .recv_timeout(end.saturating_duration_since(Instant::now()))
                .expect("the news within ten seconds");
            if let Some(found) = pick(news) {
                return found;
            }
        }
    }

    fn commented(news: News) -> Option<Result<(), String>> {
        match news {
            News::Commented(_, _, done) => Some(done),
            _ => None,
        }
    }

    fn two_files(name: &str) -> Vec<PathBuf> {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("merged-tests")
            .join(format!("{name}-files-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        ["cart.txt", "total.txt"]
            .iter()
            .map(|file| {
                let path = dir.join(file);
                std::fs::write(&path, format!("words of {file}")).unwrap();
                path
            })
            .collect()
    }

    fn said(uid: &str) -> NewComment {
        NewComment {
            client_uid: uid.into(),
            body: "Look at the total.".into(),
            parent: None,
            answers: None,
            voice: None,
        }
    }

    static STEPS: [Duration; 3] = [Duration::from_millis(40); 3];

    #[derive(Default)]
    struct Space {
        waits: Vec<i64>,
        done: Vec<i64>,
        fails: VecDeque<u16>,
        held: bool,
        asked: usize,
        whole: usize,
    }

    struct Linked {
        worker: super::stub::Stub,
        space: Arc<Mutex<Space>>,
        line: super::stub::Line,
        local: Local,
        take: Receiver<News>,
        merged: Merged,
    }

    impl Linked {
        fn to(name: &str, waits: &[i64]) -> Linked {
            use super::stub::{Line, Reply, Stub};
            use serde_json::json;
            let space = Arc::new(Mutex::new(Space {
                waits: waits.to_vec(),
                ..Space::default()
            }));
            let line = Line::default();
            let (shared, stream) = (Arc::clone(&space), line.clone());
            let card = |n: i64, lane: &str| {
                json!({"key": format!("BUG-{n}"), "kind": "bug", "status": lane, "label": lane,
                    "title": "The total doesn't update", "order": "a0", "project": "Shop",
                    "changed_at": "2026-12-01T00:00:00.000Z", "created_at": "2026-11-01T00:00:00.000Z"})
            };
            let worker = Stub::new(move |req| {
                if req.is("GET", "/_p99/v1/stream") {
                    return Reply::Line(stream.clone());
                }
                if req.under("GET", "/_p99/v1/board") {
                    let mut space = shared.lock().unwrap();
                    space.whole += usize::from(req.param("since").is_none());
                    let cards: Vec<_> = space.done.iter().map(|n| card(*n, "done")).collect();
                    return Reply::ok(json!({
                        "board": {"lanes": [{"word": "new", "label": "New"},
                            {"word": "done", "label": "Done", "closes": true}]},
                        "cards": cards, "projects": [], "cursor": "2026-12-01T00:00:00.000Z|1",
                    }));
                }
                if req.is("GET", "/_p99/v1/cards/waiting") {
                    let (waits, fails) = {
                        let mut space = shared.lock().unwrap();
                        space.asked += 1;
                        (space.waits.clone(), space.fails.pop_front())
                    };
                    let end = Instant::now() + Duration::from_secs(8);
                    while shared.lock().unwrap().held && Instant::now() < end {
                        thread::sleep(Duration::from_millis(5));
                    }
                    if let Some(status) = fails {
                        return Reply::problem(status, "not now");
                    }
                    let cards: Vec<_> = waits
                        .iter()
                        .map(|n| {
                            let mut card = card(*n, "new");
                            card["lane"] = json!(0);
                            card["comments"] = json!(1);
                            card["reporter"] = json!({"name": null, "username": null});
                            card
                        })
                        .collect();
                    return Reply::ok(json!({"count": cards.len(), "cards": cards}));
                }
                Reply::problem(404, "no such route")
            });
            let (config, local) = space_at(worker.worker(), name);
            let (send, take) = channel();
            let send = Mutex::new(send);
            let pace = Pace {
                gaps: &STEPS,
                ..pace(true)
            };
            let merged = Merged::start(config, local.clone(), pace, move |news| {
                let _ = send.lock().unwrap().send(news);
            })
            .unwrap();
            let linked = Linked {
                worker,
                space,
                line,
                local,
                take,
                merged,
            };
            wait(&linked.take, |news| {
                matches!(news, News::Link(_, Link::Live)).then_some(())
            });
            linked.until("the first list", |linked| linked.shown() == waits);
            linked.quiet();
            linked.space.lock().unwrap().asked = 0;
            linked
        }

        fn set(&self, change: impl FnOnce(&mut Space)) {
            change(&mut self.space.lock().unwrap());
        }

        fn say(&self, n: i64) {
            let event =
                serde_json::json!({"type": "comment", "key": format!("BUG-{n}"), "space": "acme"});
            self.line.say(&event.to_string());
        }

        fn shown(&self) -> Vec<i64> {
            let kept = self.local.kept_waiting("acme").unwrap_or_default();
            kept.cards
                .iter()
                .filter_map(|card| item_number(&card.key))
                .collect()
        }

        fn asked(&self) -> usize {
            self.space.lock().unwrap().asked
        }

        fn boards(&self) -> usize {
            self.worker.under("GET", "/_p99/v1/board").len()
        }

        fn quiet(&self) {
            while self.take.recv_timeout(Duration::from_millis(500)).is_ok() {}
        }

        fn until(&self, what: &str, check: impl Fn(&Linked) -> bool) {
            let end = Instant::now() + Duration::from_secs(8);
            while !check(self) {
                assert!(Instant::now() < end, "waited 8 s for {what}");
                thread::sleep(Duration::from_millis(5));
            }
        }
    }

    #[test]
    fn a_change_heard_live_brings_a_new_wait_after_the_cards() {
        let linked = Linked::to("waits-new", &[12]);
        linked.set(|space| space.waits = vec![12, 14]);
        linked.say(14);
        let mut read = false;
        wait(&linked.take, |news| match news {
            News::Read(..) => {
                read = true;
                None
            }
            News::Waiting(0) => Some(()),
            _ => None,
        });
        assert!(read, "the cards come before the list");
        assert_eq!(linked.shown(), [12, 14]);
        linked.quiet();
        assert_eq!(linked.asked(), 1);
    }

    #[test]
    fn an_answer_heard_live_takes_its_card_off_waiting() {
        let linked = Linked::to("waits-answered", &[12, 14]);
        linked.set(|space| space.waits = vec![14]);
        linked.say(12);
        linked.until("the answered card to leave", |linked| {
            linked.shown() == [14]
        });
    }

    #[test]
    fn a_card_done_elsewhere_leaves_waiting_live() {
        let linked = Linked::to("waits-done", &[12]);
        linked.set(|space| {
            space.done = vec![12];
            space.waits.clear();
        });
        linked.say(12);
        wait(&linked.take, |news| match news {
            News::Read(_, copy) => (copy.board["cards"][0]["status"] == "done").then_some(()),
            _ => None,
        });
        linked.until("the done card to leave", |linked| linked.shown().is_empty());
    }

    #[test]
    fn a_burst_of_changes_asks_for_what_waits_a_few_times_and_ends_on_the_last_answer() {
        let linked = Linked::to("waits-burst", &[12]);
        linked.set(|space| space.held = true);
        linked.say(12);
        linked.until("the first request", |linked| linked.asked() == 1);
        let boards = linked.boards();
        for n in 20..60 {
            linked.set(|space| space.waits = vec![n]);
            linked.say(n);
        }
        linked.until("the burst to be read", |linked| linked.boards() > boards);
        thread::sleep(Duration::from_millis(300));
        assert_eq!(linked.asked(), 1, "one request at a time");
        linked.set(|space| space.held = false);
        linked.until("the last list", |linked| linked.shown() == [59]);
        linked.quiet();
        assert!(linked.asked() <= 4, "{} requests", linked.asked());
        assert_eq!(linked.shown(), [59]);
    }

    #[test]
    fn a_change_during_a_request_brings_one_more_and_the_late_answer_never_wins() {
        let linked = Linked::to("waits-during", &[12]);
        linked.set(|space| {
            space.held = true;
            space.waits = vec![14];
        });
        linked.say(14);
        linked.until("the first request", |linked| linked.asked() == 1);
        let boards = linked.boards();
        linked.set(|space| space.waits = vec![15]);
        linked.say(15);
        linked.until("the second change", |linked| linked.boards() > boards);
        thread::sleep(Duration::from_millis(300));
        linked.set(|space| space.held = false);
        linked.until("the newer list", |linked| linked.shown() == [15]);
        linked.quiet();
        assert_eq!((linked.asked(), linked.shown()), (2, vec![15]));
    }

    #[test]
    fn a_failed_request_for_what_waits_recovers_with_no_further_change() {
        let linked = Linked::to("waits-recovers", &[12]);
        linked.set(|space| {
            space.fails = [503, 429].into();
            space.waits = vec![14];
        });
        linked.say(14);
        linked.until("the list after two failures", |linked| {
            linked.shown() == [14]
        });
        linked.quiet();
        assert_eq!(linked.asked(), 3);
    }

    #[test]
    fn a_request_that_keeps_failing_keeps_the_last_list_and_stops_after_the_gaps() {
        let linked = Linked::to("waits-bounded", &[12]);
        linked.set(|space| {
            space.fails = [503; 20].into();
            space.waits = vec![14];
        });
        linked.say(14);
        linked.until("every try", |linked| linked.asked() == 1 + STEPS.len());
        linked.quiet();
        assert_eq!((linked.asked(), linked.shown()), (4, vec![12]));
        linked.set(|space| space.fails.clear());
        linked.say(14);
        linked.until("the next change", |linked| linked.shown() == [14]);
    }

    #[test]
    fn a_refused_request_for_what_waits_is_not_asked_again_until_the_next_change() {
        let linked = Linked::to("waits-refused", &[12]);
        linked.set(|space| {
            space.fails = [403].into();
            space.waits = vec![14];
        });
        linked.say(14);
        linked.until("the refused request", |linked| linked.asked() == 1);
        linked.quiet();
        assert_eq!((linked.asked(), linked.shown()), (1, vec![12]));
        linked.say(14);
        linked.until("the next change", |linked| linked.shown() == [14]);
    }

    #[test]
    fn a_change_with_no_kept_copy_reads_the_space_and_asks_for_what_waits_once() {
        let linked = Linked::to("waits-no-copy", &[12]);
        linked.local.keep_only(&[]).unwrap();
        let whole = linked.space.lock().unwrap().whole;
        linked.set(|space| space.waits = vec![14]);
        assert!(linked.merged.give(0, Job::Local));
        linked.until("the list", |linked| linked.shown() == [14]);
        linked.quiet();
        assert_eq!(linked.asked(), 1);
        assert_eq!(linked.space.lock().unwrap().whole, whole + 1);
    }

    #[test]
    fn the_daily_limit_puts_the_next_request_after_the_reset() {
        let now = Instant::now();
        let mut waits = Waits(Retry::new(Pace::default()));
        let limit = format!("{} (503)", crate::reach::PAUSE);
        waits.missed(&limit, now, crate::reach::DAY - 100);
        assert_eq!(waits.0.left(now), Some(Duration::from_secs(1000)));
        waits.heard(now);
        assert!(waits.0.ripe(now), "a change heard is asked for at once");
        assert_eq!(waits.0.left(now), None);
    }

    #[test]
    fn a_comment_with_two_files_is_told_once_both_are_under_it() {
        let (_worker, desk, merged, take) = desk("files-online");
        assert!(merged.comment(0, "BUG-12", said("uid-one"), two_files("files-online")));
        assert_eq!(wait(&take, commented), Ok(()));
        let desk = desk.lock().unwrap();
        assert_eq!(desk.comments.len(), 1);
        let under: Vec<(&str, Option<&str>)> = desk
            .files
            .iter()
            .map(|one| (one.1.as_str(), one.2.as_deref()))
            .collect();
        assert_eq!(under, [("cart.txt", Some("31")), ("total.txt", Some("31"))]);
    }

    #[test]
    fn a_comment_queued_offline_sends_later_with_its_files_under_it_once() {
        let (_worker, desk, merged, take) = desk("files-offline");
        desk.lock().unwrap().away = true;
        assert!(merged.comment(0, "BUG-12", said("uid-two"), two_files("files-offline")));
        assert_eq!(wait(&take, commented), Ok(()));
        assert!(desk.lock().unwrap().comments.is_empty());
        desk.lock().unwrap().away = false;
        merged.sync();
        let end = Instant::now() + Duration::from_secs(10);
        while desk.lock().unwrap().files.len() < 2 {
            assert!(Instant::now() < end, "the files go with the comment");
            thread::sleep(Duration::from_millis(10));
        }
        merged.sync();
        thread::sleep(Duration::from_millis(100));
        let desk = desk.lock().unwrap();
        assert_eq!((desk.comments.len(), desk.files.len()), (1, 2));
        assert!(
            desk.files.iter().all(|one| one.2.as_deref() == Some("31")),
            "{:?}",
            desk.files
        );
    }

    fn voice_note(uid: &str) -> NewComment {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../worker/test/fixtures/voice.ogg");
        let sound = crate::voice::Sound::read(&path).unwrap();
        NewComment {
            body: crate::voice::label(sound.ms),
            voice: Some(sound.for_comment(uid)),
            ..said(uid)
        }
    }

    fn held(name: &str) -> usize {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("merged-tests")
            .join(format!("{name}-{}", std::process::id()))
            .join("outbox");
        std::fs::read_dir(dir).map_or(0, |files| files.flatten().count())
    }

    #[test]
    fn a_voice_note_sends_its_sound_first_and_leaves_no_copy_in_the_outbox() {
        let (_worker, desk, merged, take) = desk("voice-now");
        assert!(merged.comment(0, "BUG-12", voice_note("uid-voice"), Vec::new()));
        assert_eq!(wait(&take, commented), Ok(()));
        let desk = desk.lock().unwrap();
        assert_eq!((desk.comments.len(), desk.files.len()), (1, 1));
        assert_eq!(desk.files[0].2.as_deref(), Some("voice"));
        assert_eq!(desk.comments[0]["body"], "Voice note, 0:03");
        assert_eq!(
            desk.comments[0]["said_as"]["file"],
            desk.files[0].0.as_str()
        );
        assert_eq!(desk.comments[0]["said_as"]["ms"], 3000);
        assert_eq!(held("voice-now"), 0);
    }

    #[test]
    fn a_voice_note_sent_offline_waits_with_its_files_and_goes_once() {
        let (_worker, desk, merged, take) = desk("voice-offline");
        desk.lock().unwrap().away = true;
        let files = two_files("voice-offline");
        assert!(merged.comment(0, "BUG-12", voice_note("uid-later"), files));
        assert_eq!(wait(&take, commented), Ok(()));
        assert_eq!(held("voice-offline"), 3);
        desk.lock().unwrap().away = false;
        merged.sync();
        let end = Instant::now() + Duration::from_secs(10);
        while desk.lock().unwrap().files.len() < 3 || held("voice-offline") > 0 {
            assert!(Instant::now() < end, "the voice note goes with its files");
            thread::sleep(Duration::from_millis(10));
        }
        merged.sync();
        thread::sleep(Duration::from_millis(100));
        let desk = desk.lock().unwrap();
        assert_eq!((desk.comments.len(), desk.files.len()), (1, 3));
        let under: Vec<_> = desk.files.iter().map(|one| one.2.as_deref()).collect();
        assert_eq!(under, [Some("voice"), Some("31"), Some("31")]);
        assert_eq!(
            desk.comments[0]["said_as"]["file"],
            desk.files[0].0.as_str()
        );
    }

    #[test]
    fn a_private_note_left_in_an_older_outbox_keeps_its_text_and_is_never_sent() {
        use crate::local::{Draft, Queued, Under};
        let (worker, desk, merged, _take) = desk("private-left");
        desk.lock().unwrap().away = true;
        let write = |internal| Pending::Comment {
            client_uid: "uid-old".into(),
            body: "Look at the total.".into(),
            internal,
            parent: None,
        };
        let kept = serde_json::to_value(write(false)).unwrap().to_string();
        assert!(kept.contains("\"internal\":false"), "an older p99 reads it");
        let (config, _) = space_at(worker.worker(), "private-left-client");
        let local = Local::at(
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("tmp")
                .join("merged-tests")
                .join(format!("private-left-{}", std::process::id())),
        );
        let client = Client::for_account(&config, "acme", &None).unwrap();
        let old = Draft {
            space: "acme".into(),
            key: "BUG-12".into(),
            write: write(true),
        };
        local.push(&client, old).unwrap();
        let files = crate::wire::read_files(&two_files("private-left")).unwrap();
        local
            .attach(&client, "acme", "BUG-12", &files, Under::Waiting("uid-old"))
            .unwrap();
        desk.lock().unwrap().away = false;
        merged.sync();
        let end = Instant::now() + Duration::from_secs(10);
        let left: Vec<Queued> = loop {
            let queue = local.queue().unwrap();
            if queue.len() == 3 && queue.iter().all(|one| one.refused.is_some()) {
                break queue;
            }
            assert!(Instant::now() < end, "{queue:?}");
            thread::sleep(Duration::from_millis(10));
        };
        for one in &left {
            assert_eq!(
                one.refused.as_deref(),
                Some("Private notes are gone. Send it as an ordinary comment.")
            );
        }
        assert!(
            matches!(&left[0].write, Pending::Comment { body, .. } if body == "Look at the total.")
        );
        let desk = desk.lock().unwrap();
        assert!(desk.comments.is_empty() && desk.files.is_empty());
    }

    #[test]
    fn an_opened_older_video_gets_its_frame_and_every_device_reads_only_that() {
        use super::stub::{Reply, Stub, thread as card};
        use serde_json::json;
        const FILM: &[u8] = include_bytes!("../tests/fixtures/films/scene.mp4");
        let kept: Arc<Mutex<Option<Vec<u8>>>> = Arc::default();
        let shared = Arc::clone(&kept);
        let worker = Stub::new(move |req| {
            let mut kept = shared.lock().unwrap();
            let film = json!({"id": 41, "name": "older.mp4", "type": "video/mp4", "role": "file",
                "bytes": FILM.len(), "frame": kept.is_some(), "seconds": kept.as_ref().map(|_| 10)});
            if req.under("GET", "/_p99/v1/board") {
                return Reply::ok(json!({
                    "board": {"lanes": [{"word": "new", "label": "New"}]},
                    "cards": [], "projects": [], "cursor": "2026-12-01T00:00:00.000Z|1",
                }));
            }
            if req.under("GET", "/_p99/v1/issues/") {
                let mut shown = card(12, "The total doesn't update");
                shown["attachments"] = json!([film]);
                return Reply::ok(shown);
            }
            if req.is("GET", "/_p99/v1/files/41") {
                return Reply::raw(200, "video/mp4", FILM);
            }
            if req.is("PUT", "/_p99/v1/files/41/frame") {
                assert_eq!(req.param("seconds"), Some("10"));
                *kept = Some(req.body.clone());
                return Reply::json(201, film);
            }
            if req.is("GET", "/_p99/v1/files/41/frame")
                && let Some(jpeg) = kept.as_ref()
            {
                return Reply::raw(200, "image/jpeg", jpeg);
            }
            Reply::problem(404, "no such route")
        });
        let start = |name: &str| {
            let (config, local) = space_at(worker.worker(), name);
            let (send, take) = channel();
            let send = Mutex::new(send);
            let merged = Merged::start(config, local, pace(true), move |news| {
                let _ = send.lock().unwrap().send(news);
            })
            .unwrap();
            wait(&take, |news| matches!(news, News::Read(..)).then_some(()));
            (merged, take)
        };
        let came = |news| match news {
            News::File(_, id, file) => Some((id, file)),
            _ => None,
        };
        let (first, take) = start("frame-giver");
        assert!(first.open_file(0, -41));
        let (id, none) = wait(&take, came);
        assert!(id == -41 && none.is_err(), "no frame is there yet");
        assert!(first.give_frame(0, "BUG-12", 41));
        let thread = wait(&take, |news| match news {
            News::Card(_, _, Ok(thread)) => Some(thread),
            _ => None,
        });
        assert_eq!(thread.attachments[0].frame, Some(true));
        assert_eq!(thread.attachments[0].seconds, Some(10));
        let (second, take) = start("frame-reader");
        assert!(second.open_file(0, -41));
        let (id, file) = wait(&take, came);
        let file = file.unwrap();
        assert_eq!((id, file.content_type.as_str()), (-41, "image/jpeg"));
        assert_eq!(Some(file.bytes), kept.lock().unwrap().clone());
        let films = worker.calls("GET", "/_p99/v1/files/41").len();
        assert_eq!(films, 1, "only the device that opened it read the video");
    }

    #[test]
    fn an_unreadable_file_writes_nothing() {
        let (worker, desk, merged, take) = desk("files-unreadable");
        let mut files = two_files("files-unreadable");
        files.push(files[0].with_file_name("gone.txt"));
        assert!(merged.comment(0, "BUG-12", said("uid-three"), files));
        let why = wait(&take, commented).unwrap_err();
        assert!(why.contains("gone.txt"), "{why}");
        assert!(desk.lock().unwrap().comments.is_empty());
        assert!(worker.writes().is_empty());
    }

    #[test]
    fn a_failed_file_is_named_and_sending_again_makes_no_second_comment_or_file() {
        let (_worker, desk, merged, take) = desk("files-failed");
        desk.lock().unwrap().refuses = "total.txt".into();
        let files = two_files("files-failed");
        assert!(merged.comment(0, "BUG-12", said("uid-four"), files.clone()));
        let why = wait(&take, commented).unwrap_err();
        assert_eq!(
            why,
            "your comment is on BUG-12, but total.txt isn't attached: that file can't be kept; send it again and only what is missing goes"
        );
        desk.lock().unwrap().refuses.clear();
        assert!(merged.comment(0, "BUG-12", said("uid-five"), files.clone()));
        assert_eq!(wait(&take, commented), Ok(()));
        {
            let desk = desk.lock().unwrap();
            assert_eq!((desk.comments.len(), desk.files.len()), (1, 2));
        }
        assert!(merged.comment(0, "BUG-12", said("uid-six"), Vec::new()));
        assert_eq!(wait(&take, commented), Ok(()));
        assert_eq!(
            desk.lock().unwrap().comments.len(),
            2,
            "the same words later are a new comment"
        );
    }

    #[test]
    fn a_space_that_failed_is_read_at_once_when_the_person_is_back() {
        use super::stub::{Reply, Stub};
        static HOUR: [Duration; 1] = [Duration::from_secs(3600)];
        let back = Arc::new(AtomicBool::new(false));
        let up = Arc::clone(&back);
        let worker = Stub::new(move |req| {
            if up.load(Ordering::SeqCst) && req.under("GET", "/_p99/v1/board") {
                return Reply::ok(serde_json::json!({
                    "board": {"lanes": [{"word": "new", "label": "New"}]},
                    "cards": [],
                    "projects": [],
                    "cursor": "2026-12-01T00:00:00.000Z|1",
                }));
            }
            Reply::problem(503, "away")
        });
        let (config, local) = space_at(worker.worker(), "back-in-the-app");
        let (send, take) = channel();
        let send = Mutex::new(send);
        let pace = Pace {
            gaps: &HOUR,
            ..pace(true)
        };
        let merged = Merged::start(config, local, pace, move |news| {
            let read = match news {
                News::Read(..) => Some(true),
                News::Missed(..) => Some(false),
                _ => None,
            };
            if let Some(read) = read {
                let _ = send.lock().unwrap().send(read);
            }
        })
        .unwrap();
        assert!(!take.recv_timeout(Duration::from_secs(5)).unwrap());
        back.store(true, Ordering::SeqCst);
        merged.sync();
        let end = Instant::now() + Duration::from_secs(5);
        while !take
            .recv_timeout(end.saturating_duration_since(Instant::now()))
            .expect("the space is read without waiting out the hour")
        {}
        drop(merged);
    }

    #[test]
    fn an_unread_card_keeps_the_gap_growing_after_the_board_answers() {
        let at = Instant::now();
        let mut retry = Retry::new(Pace::default());
        retry.missed_card(at);
        assert_eq!(retry.left(at), Some(Duration::from_secs(5)));
        assert!(retry.ripe(at + Duration::from_secs(5)));
        retry.synced(false, at);
        retry.missed_card(at);
        assert_eq!(retry.left(at), Some(Duration::from_secs(15)));
    }

    #[test]
    fn a_window_change_waits_in_the_outbox_when_it_is_one_write_and_goes_straight_otherwise() {
        use crate::wire::Change;
        let title = Change {
            title: Some("New words".into()),
            ..Change::default()
        };
        assert!(matches!(
            later_of(&title),
            Some(Pending::Edit {
                title: Some(_),
                body: None,
                ..
            })
        ));
        let due = Change {
            due: Some(Some("2026-12-24".into())),
            ..Change::default()
        };
        assert_eq!(
            later_of(&due),
            Some(Pending::Due {
                due: Some("2026-12-24".into())
            })
        );
        let mark = Change {
            mark: Some(Some("check".into())),
            note: Some("lgtm".into()),
            ..Change::default()
        };
        assert_eq!(
            later_of(&mark),
            Some(Pending::Mark {
                mark: Some("check".into()),
                note: Some("lgtm".into())
            })
        );
        let assign = Change {
            assignee: Some(None),
            ..Change::default()
        };
        assert_eq!(later_of(&assign), Some(Pending::Assign { assignee: None }));
        let kind = Change {
            kind: Some("bug".into()),
            ..Change::default()
        };
        assert_eq!(later_of(&kind), Some(Pending::Kind { kind: "bug".into() }));
        let both = Change {
            kind: Some("bug".into()),
            title: Some("t".into()),
            ..Change::default()
        };
        assert_eq!(later_of(&both), None);
        for direct in [
            Change {
                duplicate_of: Some("BUG-1".into()),
                ..Change::default()
            },
            Change {
                title: Some("Both".into()),
                due: Some(None),
                ..Change::default()
            },
        ] {
            assert_eq!(later_of(&direct), None, "{direct:?}");
        }
    }
}
