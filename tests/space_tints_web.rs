use std::path::Path;
use std::process::Command;

use std::collections::BTreeMap;

use p99::colours::{self, Rgb};
use serde_json::Value;

const SERVED: &str = r#"
import { readFileSync } from "node:fs";
import { lookModule } from "./worker/src/look.js";
import { prefsMerged } from "./worker/src/prefs.js";
const source = lookModule(readFileSync("worker/src/web/look.json", "utf8"));
const look = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const USED = [[], [0], [4], [0, 1], [0, 5, 2], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
const his = look.spaceColours({}, ["docs", "shop", "main"], "main");
const four = look.spaceColours(his, ["main", "shop", "docs", "ada-lab"], "main");
const { main, ...rest } = four;
const then = look.spaceColours(rest, ["shop", "docs", "ada-lab", "grace-lab"], "main");
const grace = look.spaceColours(look.spaceColours({}, ["shop"], "shop"), ["shop", "main", "northwind"], "main");
const one = prefsMerged({}, { space_colours: { main: 0, shop: 4, docs: 2 } });
const clash = prefsMerged(one, { space_colours: { main: 3, shop: 2, "ada-lab": 2, "grace-lab": 4, odd: 99 } });
const late = prefsMerged(prefsMerged({}, { space_colours: { shop: 0 } }), { space_colours: { main: 0, lab: 0 } });
console.log(JSON.stringify({ day: look.default.tints, night: look.default.tintsDark, words: look.default.spaceWords, wordsDark: look.default.spaceWordsDark, slots: look.SLOTS, named: [0, 1, 2].map((n) => { look.keepColours({ ["s" + n]: n }); return look.wordsOf("s" + n); }), used: USED, lowest: USED.map((used) => look.lowestFree(look.SLOTS, used)), his, four, then, grace, clash: clash.space_colours, late: late.space_colours }));
"#;

fn served() -> &'static Value {
    static SERVED_ONCE: std::sync::OnceLock<Value> = std::sync::OnceLock::new();
    SERVED_ONCE.get_or_init(run_served)
}

fn run_served() -> Value {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let out = Command::new("node")
        .current_dir(root)
        .args(["--input-type=module", "-e", SERVED])
        .output()
        .expect("node runs");
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    serde_json::from_slice(&out.stdout).expect("the look module answers JSON")
}

fn rgb(hex: &str) -> Rgb {
    let at = |i: usize| u8::from_str_radix(&hex[1 + 2 * i..3 + 2 * i], 16).unwrap() as f32 / 255.0;
    [at(0), at(1), at(2)]
}

fn hex(c: Rgb) -> String {
    format!(
        "#{}",
        c.iter()
            .map(|v| format!("{:02x}", (v * 255.0).round() as u8))
            .collect::<String>()
    )
}

fn table(value: &Value) -> Vec<Rgb> {
    value
        .as_array()
        .unwrap()
        .iter()
        .map(|c| rgb(c.as_str().unwrap()))
        .collect()
}

fn look() -> Value {
    let text = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("worker/src/web/look.json"),
    )
    .unwrap();
    serde_json::from_str(&text).unwrap()
}

fn colour(value: &Value) -> Rgb {
    let all: Vec<f32> = value
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_f64().unwrap() as f32)
        .collect();
    [all[0], all[1], all[2]]
}

fn grounds(look: &Value, dark: bool) -> Vec<Rgb> {
    ["ground", "panel", "panel_hover"]
        .iter()
        .map(|name| rgb(look["roles"][name][usize::from(dark)].as_str().unwrap()))
        .collect()
}

fn table_of(value: &Value) -> Vec<Rgb> {
    value.as_array().unwrap().iter().map(colour).collect()
}

#[test]
fn space_tints_distinct_web_in_light_and_dark_for_2_to_12_spaces() {
    let web = served();
    let look = look();
    colours::check(
        &table(&web["day"]),
        &table(&web["night"]),
        &grounds(&look, false),
        &grounds(&look, true),
    )
    .unwrap();
}

fn mix(a: Rgb, b: Rgb, share: f32) -> Rgb {
    [0, 1, 2].map(|i| a[i] * (1.0 - share) + b[i] * share)
}

#[test]
fn space_tints_distinct_web_names_in_the_card_panel_read_at_4_5_to_1() {
    let web = served();
    let look = look();
    let (day, night) = (table(&web["words"]), table(&web["wordsDark"]));
    let light = grounds(&look, false);
    for word in &day {
        let chip: Vec<Rgb> = light.iter().map(|g| mix(*g, *word, 0.11)).collect();
        colours::reads(&[*word], &[light.clone(), chip].concat()).unwrap();
    }
    let shown: Vec<Rgb> = night
        .iter()
        .map(|word| mix(*word, [1.0; 3], 0.55))
        .collect();
    colours::reads(&shown, &grounds(&look, true)).unwrap();
    let named: Vec<String> = web["named"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_str().unwrap().to_owned())
        .collect();
    let want: Vec<String> = (0..3)
        .map(|n| {
            format!(
                "light-dark({},{})",
                web["words"][n].as_str().unwrap(),
                web["wordsDark"][n].as_str().unwrap()
            )
        })
        .collect();
    assert_eq!(named, want, "the panel's space name takes the text tone");
}

fn numbers(value: &Value) -> Vec<usize> {
    value
        .as_array()
        .unwrap()
        .iter()
        .map(|n| n.as_u64().unwrap() as usize)
        .collect()
}

fn native() -> usize {
    table_of(&look()["tints"]["spaces"]).len()
}

fn map(value: &Value) -> BTreeMap<String, usize> {
    serde_json::from_value(value.clone()).unwrap()
}

fn settled(
    stored: &BTreeMap<String, usize>,
    slugs: &[&str],
    first: &str,
) -> BTreeMap<String, usize> {
    let slugs: Vec<String> = slugs.iter().map(|s| (*s).to_owned()).collect();
    colours::settled(native(), stored, &slugs, Some(first))
}

fn asked(pairs: &[(&str, i64)]) -> BTreeMap<String, Option<i64>> {
    pairs
        .iter()
        .map(|(s, n)| ((*s).to_owned(), Some(*n)))
        .collect()
}

fn distinct(colours: &BTreeMap<String, usize>) {
    let mut all: Vec<usize> = colours.values().copied().collect();
    all.sort_unstable();
    all.dedup();
    assert_eq!(
        all.len(),
        colours.len(),
        "two spaces share a colour: {colours:?}"
    );
}

#[test]
fn space_tints_distinct_web_has_as_many_slots_and_picks_the_same_free_slot_as_the_window() {
    let web = served();
    let slots = native();
    assert_eq!(
        web["slots"].as_u64(),
        Some(slots as u64),
        "worker/src/space-colours.js SLOTS is the number of space tints in look.json"
    );
    for (used, got) in web["used"]
        .as_array()
        .unwrap()
        .iter()
        .zip(numbers(&web["lowest"]))
    {
        let used = numbers(used);
        assert_eq!(got, colours::lowest_free(slots, &used), "after {used:?}");
    }
}

#[test]
fn space_tints_distinct_web_gives_three_spaces_the_colours_the_window_gives_and_keeps_them() {
    let web = served();
    let his = settled(&BTreeMap::new(), &["main", "shop", "docs"], "main");
    assert_eq!(map(&web["his"]), his, "native and web give the same three");
    assert_eq!(his["main"], 0, "the default space takes the first colour");
    distinct(&his);
    let four = settled(&his, &["main", "shop", "docs", "ada-lab"], "main");
    assert_eq!(map(&web["four"]), four);
    for slug in ["main", "shop", "docs"] {
        assert_eq!(
            four[slug], his[slug],
            "adding a space leaves {slug} as it was"
        );
    }
    let mut rest = four.clone();
    rest.remove("main");
    let then = settled(&rest, &["shop", "docs", "ada-lab", "grace-lab"], "main");
    assert_eq!(map(&web["then"]), then);
    for slug in ["shop", "docs", "ada-lab"] {
        assert_eq!(
            then[slug], four[slug],
            "removing a space leaves {slug} as it was"
        );
    }
    distinct(&then);
    let grace = settled(
        &settled(&BTreeMap::new(), &["shop"], "shop"),
        &["shop", "main", "northwind"],
        "main",
    );
    assert_eq!(
        map(&web["grace"]),
        grace,
        "another person sees their own spaces apart"
    );
    distinct(&grace);
}

#[test]
fn space_tints_distinct_web_two_devices_sending_clashing_maps_end_apart_and_the_first_keeps_0() {
    let web = served();
    let slots = native();
    let first = colours::repaired(
        slots,
        &BTreeMap::new(),
        &asked(&[("main", 0), ("shop", 4), ("docs", 2)]),
        None,
    );
    let stored = first
        .iter()
        .map(|(s, n)| (s.clone(), Some(*n as i64)))
        .collect();
    let clash = colours::repaired(
        slots,
        &stored,
        &asked(&[
            ("main", 3),
            ("shop", 2),
            ("ada-lab", 2),
            ("grace-lab", 4),
            ("odd", 99),
        ]),
        None,
    );
    assert_eq!(
        map(&web["clash"]),
        clash,
        "the Worker repairs as the window does"
    );
    assert_eq!(
        (clash["main"], clash["shop"], clash["docs"]),
        (0, 4, 2),
        "the numbers stored first keep their spaces"
    );
    distinct(&clash);
    let late = map(&web["late"]);
    assert_eq!(late["shop"], 0, "stored first, shop keeps 0");
    distinct(&late);
}

fn theme_list(theme: &str, name: &str) -> Vec<Vec<f64>> {
    let head = format!("readonly property var {name}: ");
    let line = theme
        .lines()
        .find_map(|l| l.trim().strip_prefix(&head))
        .unwrap_or_else(|| panic!("Theme.qml has {name}"));
    serde_json::from_str(line).unwrap()
}

#[test]
fn space_tints_distinct_web_and_the_app_draw_the_same_twelve_colours_light_and_dark() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let theme = std::fs::read_to_string(root.join("ui/qml/P99/Theme.qml")).unwrap();
    let look = look();
    let web = served();
    let (light, dark) = colours::space_palette();
    for (name, part, served, core) in [
        ("spaceRgb", "spaces", "day", &light),
        ("spaceRgbDark", "spaces_dark", "night", &dark),
    ] {
        let app = theme_list(&theme, name);
        let wanted: Vec<Vec<f64>> = serde_json::from_value(look["tints"][part].clone()).unwrap();
        assert_eq!(app, wanted, "Theme.qml {name} is look.json tints.{part}");
        let served: Vec<String> = serde_json::from_value(web[served].clone()).unwrap();
        assert_eq!(
            &served, core,
            "the web and p99-core give the same {part} hex"
        );
        assert_eq!(core.len(), colours::SLOTS);
    }
}

#[test]
fn a_space_chip_has_one_corner_token_on_the_app_and_the_web() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let theme = std::fs::read_to_string(root.join("ui/qml/P99/Theme.qml")).unwrap();
    let head = "readonly property real spaceCorner: ";
    let app: f64 = theme
        .lines()
        .find_map(|l| l.trim().strip_prefix(head))
        .expect("Theme.qml has spaceCorner")
        .parse()
        .unwrap();
    let web = look()["sizes"]["space_corner"].as_f64().unwrap();
    assert_eq!(
        app, web,
        "Theme.qml spaceCorner is look.json sizes.space_corner"
    );
    assert!(
        (0.28..=0.30).contains(&web),
        "a space chip's corner is 28 to 30 percent of its side"
    );
    let board = std::fs::read_to_string(root.join("worker/src/web/board-kit.js")).unwrap();
    assert!(
        board.contains("--space-corner:${Math.round(look.sizes.space_corner * 1000) / 10}%"),
        "the web board draws the corner from look.json"
    );
}
