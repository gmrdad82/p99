use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use super::cloudflare::{Cloud, all, cf_calls, never_shows, with, writes_in};
use super::export::{OTHER_TOKEN, listed, stocked, two_spaces};
use crate::home::{Home, Out};

const KEY: &str = "AGE-SECRET-KEY-STANDIN";
const DAY: i64 = 86_400;
const FIRST: i64 = 1_798_198_374;
const FIRST_NIGHT: &str = "20261225T113254Z";

const AGE: &str = r#"#!/bin/sh
[ "$1" = --version ] && { echo "age stand-in"; exit 0; }
if [ "$1" = -R ]; then
  { echo "sealed to $(cat "$2")"; cat "$5"; } > "$4"
  exit
fi
read -r key
[ "${key##*-}" = STANDIN ] || { echo "no identity matched" >&2; exit 1; }
tail -n +2 "$6" > "$5"
"#;

struct Desk {
    h: Home,
    path: String,
    mounts: PathBuf,
    disk: PathBuf,
}

impl Desk {
    fn new(h: Home) -> Desk {
        use std::os::unix::fs::PermissionsExt;
        let bin = h.dir.join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        let age = bin.join("age");
        std::fs::write(&age, AGE).unwrap();
        std::fs::set_permissions(&age, std::fs::Permissions::from_mode(0o755)).unwrap();
        std::fs::write(h.dir.join("recipient"), "age1us4standin\n").unwrap();
        let disk = h.dir.join("disk");
        std::fs::create_dir_all(&disk).unwrap();
        let desk = Desk {
            path: format!("{}:/usr/bin:/bin", bin.display()),
            mounts: h.dir.join("mounts"),
            disk,
            h,
        };
        desk.mount("cifs");
        desk
    }

    fn mount(&self, kind: &str) {
        let line = match kind {
            "" => String::new(),
            kind => format!(
                "47 33 0:42 / {} rw shared:21 - {kind} somewhere rw\n",
                self.disk.display()
            ),
        };
        std::fs::write(&self.mounts, line).unwrap();
    }

    fn ask(&self, args: &[&str], at: i64, more: &[(&str, &str)], key: Option<&str>) -> Out {
        let at = at.to_string();
        let mut envs = vec![
            ("PATH", self.path.as_str()),
            ("P99_BACKUP_MOUNTS", self.mounts.to_str().unwrap()),
            ("P99_NOW", at.as_str()),
            ("P99_TEST_PAUSES", "0.00001"),
        ];
        envs.extend(more);
        let mut said = vec!["backup"];
        said.extend(args);
        self.h.run(&said, &envs, key)
    }

    fn folder(&self) -> PathBuf {
        self.disk.join("Backups/P99")
    }

    fn set(&self) {
        let recipient = self.h.dir.join("recipient");
        self.ask(
            &[
                "--folder",
                self.folder().to_str().unwrap(),
                "--mount",
                self.disk.to_str().unwrap(),
                "--recipient",
                recipient.to_str().unwrap(),
            ],
            FIRST,
            &[],
            None,
        )
        .ok();
    }

    fn night(&self, at: i64) -> (Out, Value) {
        let out = self.ask(&["--json"], at, &[], None);
        let value = serde_json::from_str(&out.stdout).unwrap_or_else(|_| panic!("{}", all(&out)));
        (out, value)
    }

    fn sets(&self) -> Vec<String> {
        listed(&self.folder())
            .into_iter()
            .filter(|n| n.contains("-set-"))
            .collect()
    }
}

fn with_store() -> Cloud {
    let mut cloud = stocked();
    cloud.objects.push(super::export::object(
        "items/8/notes.txt/frame",
        "e7",
        b"a still",
    ));
    cloud
        .databases
        .push(("db-store".into(), "p99-profiles".into()));
    cloud
}

fn both(name: &str) -> (Desk, super::cloudflare::Shared) {
    let (h, cf) = with(name, with_store(), two_spaces(format!("\"{OTHER_TOKEN}\"")));
    let desk = Desk::new(h);
    desk.set();
    (desk, cf)
}

fn read(path: &Path) -> String {
    std::fs::read_to_string(path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

#[test]
fn us_night_001_a_night_holds_every_space_and_the_profile_store_and_comes_back() {
    let (desk, cf) = both("us-night-night");
    let before = cf.lock().unwrap().state();

    let dry = desk.ask(&["--dry-run"], FIRST, &[], None);
    dry.ok();
    assert!(dry.stdout.contains("shop: would be kept"), "{}", dry.stdout);
    assert!(cf_calls(&desk.h).is_empty());
    assert!(!desk.folder().exists());

    let (out, said) = desk.night(FIRST);
    assert_eq!(out.code, Some(0), "{}", all(&out));
    assert_eq!((&said["ok"], &said["warnings"]), (&json!(true), &json!([])));
    assert_eq!(said["spaces"][1]["space"], "shop");
    assert_eq!(said["spaces"][2]["space"], "p99-profiles");
    assert_eq!(said["spaces"][2]["files"], 5);
    assert_eq!(said["spaces"][0]["files"], 4);
    assert_eq!(said["spaces"][0]["rows"], 4);

    let mut want: Vec<String> = ["main", "p99-profiles", "shop"]
        .iter()
        .flat_map(|s| {
            [
                format!("{s}-d1-{FIRST_NIGHT}.sql.age"),
                format!("{s}-files-{FIRST_NIGHT}.tar.age"),
                format!("{s}-manifest-{FIRST_NIGHT}.json.age"),
            ]
        })
        .collect();
    want.push(format!("p99-set-{FIRST_NIGHT}.json"));
    want.sort();
    assert_eq!(listed(&desk.folder()), want);
    let set: Value =
        serde_json::from_str(&read(&desk.folder().join(desk.sets()[0].as_str()))).unwrap();
    assert_eq!(set["name"], "P99");
    assert_eq!(set["stamp"], FIRST_NIGHT);
    assert_eq!(set["lines"], json!(["main", "shop", "p99-profiles"]));
    assert_eq!(set["files"].as_array().unwrap().len(), 9);
    let sealed = read(&desk.folder().join(format!("main-d1-{FIRST_NIGHT}.sql.age")));
    assert!(sealed.starts_with("sealed to age1us4standin"), "{sealed}");
    assert_eq!(set["files"][0]["bytes"], sealed.len());
    assert!(!desk.h.dir.join("cache/p99/backup").exists());
    assert!(writes_in(&cf_calls(&desk.h)).is_empty());
    assert_eq!(cf.lock().unwrap().state(), before);

    let status = desk.ask(&["--status"], FIRST + 60, &[], None);
    status.ok();
    assert!(
        status.stdout.contains("whole nights: 1"),
        "{}",
        status.stdout
    );

    let none = desk.ask(&["--verify"], FIRST, &[], Some(""));
    assert_eq!(none.code, Some(1));
    assert!(none.stderr.contains("standard input"), "{}", none.stderr);
    let wrong = desk.ask(&["--verify"], FIRST, &[], Some("AGE-SECRET-KEY-1NOPE\n"));
    assert_eq!(wrong.code, Some(1));
    assert!(wrong.stdout.contains("doesn't open it"), "{}", all(&wrong));
    let checked = desk.ask(&["--verify"], FIRST, &[], Some(KEY));
    checked.ok();
    assert!(checked.stdout.contains("shop: whole"), "{}", checked.stdout);

    let into = desk.h.dir.join("back");
    let to = into.to_str().unwrap();
    let back = desk.ask(
        &["--restore", "newest", "--into", to],
        FIRST,
        &[],
        Some(KEY),
    );
    back.ok();
    assert!(read(&into.join("main-d1.sql")).contains("Ada''s first card"));
    assert_eq!(
        read(&into.join("shop-files/items/8/notes.txt")),
        "notes from Grace Hopper"
    );
    assert_eq!(
        read(&into.join("shop-files/items/8/notes.txt.frame")),
        "a still"
    );
    assert!(
        into.join("p99-profiles-files/backups/2026-10-26/items-0001.json")
            .exists()
    );
    let again = desk.ask(
        &["--restore", FIRST_NIGHT, "--into", to],
        FIRST,
        &[],
        Some(KEY),
    );
    assert_eq!(again.code, Some(1));
    assert!(
        again.stderr.contains("isn't an empty folder"),
        "{}",
        again.stderr
    );
    never_shows(
        &[&dry, &out, &status, &wrong, &checked, &back, &again],
        &[OTHER_TOKEN, KEY],
    );
}

#[test]
fn us_night_001_a_space_that_fails_is_named_and_the_others_are_kept() {
    let (h, _cf) = with(
        "us-night-one-fails",
        with_store(),
        two_spaces("{ env = \"P99_US_UNSET_TOKEN\" }".into()),
    );
    let desk = Desk::new(h);
    desk.set();
    let (out, said) = desk.night(FIRST);
    assert_eq!(out.code, Some(1), "{}", all(&out));
    assert_eq!(said["ok"], false);
    let warnings = said["warnings"].to_string();
    assert!(warnings.contains("shop isn't kept tonight"), "{warnings}");
    assert!(warnings.contains("P99_US_UNSET_TOKEN"), "{warnings}");
    assert_eq!(said["spaces"][0]["state"], "kept");
    assert_eq!(said["spaces"][1]["state"], "failed");
    assert_eq!(said["spaces"][2]["state"], "kept");
    assert_eq!(listed(&desk.folder()).len(), 6);
    assert!(desk.sets().is_empty(), "half a night is no night");
    let status = desk.ask(&["--status", "--json"], FIRST, &[], None);
    assert_eq!(status.code, Some(1));
    let status: Value = serde_json::from_str(&status.stdout).unwrap();
    assert_eq!(status["last_good"], Value::Null);
    assert_eq!(status["nights"], json!([]));
}

#[test]
fn us_night_001_only_a_real_mount_counts() {
    let (desk, _cf) = both("us-night-mount");
    for kind in ["", "autofs"] {
        desk.mount(kind);
        let (out, said) = desk.night(FIRST);
        assert_eq!(out.code, Some(1), "{}", all(&out));
        assert!(
            said["warnings"][0]
                .as_str()
                .unwrap()
                .contains("isn't mounted")
        );
        assert!(listed(&desk.disk).is_empty(), "{kind}");
    }
    assert!(cf_calls(&desk.h).is_empty());
    let trial = desk.h.dir.join("trial");
    desk.ask(&["--to", trial.to_str().unwrap()], FIRST, &[], None)
        .ok();
    assert_eq!(listed(&trial).len(), 10);
    assert!(listed(&desk.disk).is_empty());
    let status = desk.ask(&["--status"], FIRST, &[], None);
    assert!(status.stdout.contains("last one without a warning none"));
}

#[test]
fn us_night_001_the_last_whole_night_stays_whatever_its_age() {
    let (desk, cf) = both("us-night-age");
    let theirs = desk.folder().join("notes.txt");
    desk.night(FIRST);
    std::fs::write(&theirs, "not P99's").unwrap();
    cf.lock().unwrap().refuse = true;
    let (_, said) = desk.night(FIRST + 20 * DAY);
    assert!(
        said["warnings"]
            .to_string()
            .contains("the newest whole night is 2026-12-25"),
        "{said}"
    );
    assert_eq!(desk.sets(), [format!("p99-set-{FIRST_NIGHT}.json")]);
    desk.ask(&["--verify"], FIRST, &[], Some(KEY)).ok();

    cf.lock().unwrap().refuse = false;
    let (out, _) = desk.night(FIRST + 21 * DAY);
    assert_eq!(out.code, Some(0), "{}", all(&out));
    assert_eq!(desk.sets(), ["p99-set-20270115T113254Z.json"]);
    assert_eq!(read(&theirs), "not P99's");

    let config = read(&desk.h.file());
    std::fs::write(desk.h.file(), config.split("[spaces.shop]").next().unwrap()).unwrap();
    let (_, said) = desk.night(FIRST + 36 * DAY);
    assert!(
        said["warnings"][0]
            .as_str()
            .unwrap()
            .contains("shop is in the night of 2027-01-15"),
        "{said}"
    );
    desk.night(FIRST + 60 * DAY);
    assert_eq!(
        desk.sets(),
        [
            "p99-set-20270115T113254Z.json",
            "p99-set-20270223T113254Z.json"
        ],
        "the last night that holds the shop stays"
    );

    let sealed = desk.folder().join("main-d1-20270223T113254Z.sql.age");
    let whole = read(&sealed);
    std::fs::write(&sealed, whole.replace("Ada", "Eve")).unwrap();
    let rotten = desk.ask(&["--verify"], FIRST, &[], Some(KEY));
    assert_eq!(rotten.code, Some(1));
    assert!(
        rotten.stdout.contains("isn't the file that was written"),
        "{}",
        all(&rotten)
    );
}

#[test]
fn us_night_001_a_backup_with_no_folder_or_no_key_says_what_to_set() {
    let (h, _cf) = with("us-night-unset", stocked(), super::cloudflare::space_config);
    let desk = Desk::new(h);
    let (out, said) = desk.night(FIRST);
    assert_eq!(out.code, Some(1));
    assert_eq!(said["ok"], false);
    assert!(
        said["warnings"][0]
            .as_str()
            .unwrap()
            .contains("p99 backup --folder")
    );
    let private = desk.h.dir.join("private");
    std::fs::write(&private, KEY).unwrap();
    let refused = desk.ask(
        &[
            "--folder",
            "nights",
            "--recipient",
            private.to_str().unwrap(),
        ],
        FIRST,
        &[],
        None,
    );
    assert_eq!(refused.code, Some(1));
    assert!(refused.stderr.contains("no age1"), "{}", refused.stderr);
    never_shows(&[&out, &refused], &[KEY]);
}
