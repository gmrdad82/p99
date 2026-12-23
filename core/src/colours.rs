use std::collections::BTreeMap;

pub type Rgb = [f32; 3];

pub const SLOTS: usize = 12;

const LOOK: &str = include_str!("../../worker/src/web/look.json");

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct SpaceColour {
    pub slot: usize,
    pub light: String,
    pub dark: String,
}

fn hex_of(value: &serde_json::Value) -> Option<String> {
    let parts = value.as_array()?;
    let mut out = String::from("#");
    for part in parts {
        let byte = (part.as_f64()? * 255.0).round().clamp(0.0, 255.0) as u8;
        out.push_str(&format!("{byte:02x}"));
    }
    Some(out)
}

pub fn space_palette() -> (Vec<String>, Vec<String>) {
    let look: serde_json::Value = serde_json::from_str(LOOK).unwrap_or_default();
    let list = |name: &str| -> Vec<String> {
        look["tints"][name]
            .as_array()
            .map(|all| all.iter().filter_map(hex_of).collect())
            .unwrap_or_default()
    };
    (list("spaces"), list("spaces_dark"))
}

pub fn space_colour(slot: usize) -> SpaceColour {
    let (light, dark) = space_palette();
    let pick = |all: &[String]| {
        all.get(slot % all.len().max(1))
            .cloned()
            .unwrap_or_default()
    };
    SpaceColour {
        slot,
        light: pick(&light),
        dark: pick(&dark),
    }
}

pub type SpaceNames = BTreeMap<String, (String, String)>;

pub fn server_slug<'a>(
    config: &'a crate::config::Config,
    names: &'a SpaceNames,
    slug: &'a str,
) -> &'a str {
    config
        .accounts
        .get(slug)
        .and_then(|account| account.handle.as_deref())
        .map(str::trim)
        .filter(|handle| !handle.is_empty())
        .or_else(|| names.get(slug).map(|(server, _)| server.as_str()))
        .unwrap_or(slug)
}

pub fn known_as(config: &crate::config::Config, names: &SpaceNames, slug: &str) -> Vec<String> {
    let mut out = vec![server_slug(config, names, slug).to_owned()];
    let others: Vec<&str> = config
        .accounts
        .keys()
        .filter(|other| other.as_str() != slug)
        .map(|other| server_slug(config, names, other))
        .collect();
    for word in names
        .get(slug)
        .map(|(server, _)| server.as_str())
        .into_iter()
        .chain([slug])
    {
        if !others.contains(&word) && !out.iter().any(|had| had == word) {
            out.push(word.to_owned());
        }
    }
    out
}

pub fn of_config(
    config: &crate::config::Config,
    person: &crate::profile::Profile,
    names: &SpaceNames,
) -> BTreeMap<String, usize> {
    let known: Vec<Vec<String>> = config
        .accounts
        .keys()
        .map(|slug| known_as(config, names, slug))
        .collect();
    let older = |word: &String| known.iter().any(|all| all[1..].contains(word));
    let named = |word: &String| known.iter().any(|all| all[0] == *word);
    let mut stored = BTreeMap::new();
    for (word, slot) in &person.space_colours {
        if named(word) || !older(word) {
            stored.insert(word.clone(), *slot);
        }
    }
    for all in &known {
        if let Some(slot) = all.iter().find_map(|word| person.space_colours.get(word)) {
            stored.entry(all[0].clone()).or_insert(*slot);
        }
    }
    let spaces: Vec<(String, Option<usize>)> = config
        .accounts
        .iter()
        .map(|(slug, account)| (server_slug(config, names, slug).to_owned(), account.colour))
        .collect();
    space_slots(&stored, &spaces, &person.space_order)
}

pub fn slug_slot(slug: &str, slots: usize) -> usize {
    let mut hash: u32 = 0x811c_9dc5;
    for byte in slug.bytes() {
        hash ^= u32::from(byte);
        hash = hash.wrapping_mul(0x0100_0193);
    }
    hash as usize % slots.max(1)
}

pub fn space_slots(
    stored: &BTreeMap<String, usize>,
    spaces: &[(String, Option<usize>)],
    _order: &[String],
) -> BTreeMap<String, usize> {
    let mut out = BTreeMap::new();
    let mut used: Vec<usize> = Vec::new();
    fn take(slug: &str, slot: usize, out: &mut BTreeMap<String, usize>, used: &mut Vec<usize>) {
        out.insert(slug.to_owned(), slot);
        used.push(slot);
    }
    for (slug, slot) in stored {
        if *slot < SLOTS && (!used.contains(slot) || used.len() >= SLOTS) {
            take(slug, *slot, &mut out, &mut used);
        }
    }
    let mut later: Vec<&str> = Vec::new();
    for (slug, seed) in spaces {
        if out.contains_key(slug) {
            continue;
        }
        match seed.filter(|s| *s < SLOTS && !used.contains(s)) {
            Some(slot) => take(slug, slot, &mut out, &mut used),
            None => later.push(slug),
        }
    }
    for slug in stored.keys() {
        if !out.contains_key(slug) && !later.contains(&slug.as_str()) {
            later.push(slug);
        }
    }
    later.sort_unstable();
    later.dedup();
    for slug in later {
        let start = slug_slot(slug, SLOTS);
        let slot = (0..SLOTS)
            .map(|step| (start + step) % SLOTS)
            .find(|at| !used.contains(at))
            .unwrap_or(start);
        take(slug, slot, &mut out, &mut used);
    }
    out
}

pub fn lowest_free(slots: usize, used: &[usize]) -> usize {
    (0..slots)
        .find(|at| !used.contains(at))
        .unwrap_or(used.len() % slots.max(1))
}

pub fn repaired(
    slots: usize,
    stored: &BTreeMap<String, Option<i64>>,
    asked: &BTreeMap<String, Option<i64>>,
    first: Option<&str>,
) -> BTreeMap<String, usize> {
    let entries = stored
        .iter()
        .chain(asked.iter().filter(|(s, _)| !stored.contains_key(*s)))
        .map(|(s, v)| (s.clone(), *v));
    let mut out = BTreeMap::new();
    let mut used: Vec<usize> = Vec::new();
    let mut later = Vec::new();
    for (slug, v) in entries {
        match v
            .and_then(|v| usize::try_from(v).ok())
            .filter(|v| *v < slots && (!used.contains(v) || used.len() >= slots))
        {
            Some(v) => {
                out.insert(slug, v);
                used.push(v);
            }
            None => later.push(slug),
        }
    }
    later.sort_by_key(|slug| Some(slug.as_str()) != first);
    for slug in later {
        let colour = lowest_free(slots, &used);
        out.insert(slug, colour);
        used.push(colour);
    }
    out
}

pub fn settled(
    slots: usize,
    stored: &BTreeMap<String, usize>,
    slugs: &[String],
    first: Option<&str>,
) -> BTreeMap<String, usize> {
    let stored = stored
        .iter()
        .map(|(s, n)| (s.clone(), i64::try_from(*n).ok()))
        .collect();
    let fresh = slugs.iter().map(|s| (s.clone(), None)).collect();
    repaired(slots, &stored, &fresh, first)
}

const CONTRAST: f32 = 3.0;
const TEXT: f32 = 4.5;

pub const FLOORS: [(usize, f32, f32); 11] = [
    (2, 0.344, 0.311),
    (3, 0.267, 0.114),
    (4, 0.21, 0.11),
    (5, 0.171, 0.092),
    (6, 0.162, 0.084),
    (7, 0.141, 0.07),
    (8, 0.139, 0.056),
    (9, 0.113, 0.056),
    (10, 0.112, 0.056),
    (11, 0.106, 0.051),
    (12, 0.106, 0.051),
];

const SMALL: (usize, f32, f32) = (6, 0.15, 0.08);
const LARGE: (f32, f32) = (0.10, 0.05);

const CHROMA: f64 = 0.12;
const DAY_L: (f64, f64) = (0.45, 0.72);
const NIGHT_L: (f64, f64) = (0.62, 0.88);
const OLIVE: (f64, f64) = (70.0, 135.0);
const ORANGE: (f64, f64) = (20.0, 70.0);
const ORANGE_L: f64 = 0.55;
const ORANGE_C: f64 = 0.14;

const DEUTAN: [[f64; 3]; 3] = [
    [0.367_322, 0.860_646, -0.227_968],
    [0.280_085, 0.672_501, 0.047_413],
    [-0.011_820, 0.042_940, 0.968_881],
];
const PROTAN: [[f64; 3]; 3] = [
    [0.152_286, 1.052_583, -0.204_868],
    [0.114_503, 0.786_281, 0.099_216],
    [-0.003_882, -0.048_116, 1.051_998],
];

fn linear(c: f32) -> f32 {
    linear64(f64::from(c)) as f32
}

fn linear64(c: f64) -> f64 {
    if c <= 0.040_45 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

fn times(m: &[[f64; 3]; 3], v: [f64; 3]) -> [f64; 3] {
    m.map(|row| (row[0] * v[0] + row[1] * v[1] + row[2] * v[2]).clamp(0.0, 1.0))
}

fn oklab([r, g, b]: [f64; 3]) -> [f64; 3] {
    let l = (0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b).cbrt();
    let m = (0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b).cbrt();
    let s = (0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b).cbrt();
    [
        0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s,
        1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s,
        0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s,
    ]
}

fn sights(srgb: Rgb) -> [[f64; 3]; 3] {
    let lin = srgb.map(|c| linear64(f64::from(c)));
    [
        oklab(lin),
        oklab(times(&DEUTAN, lin)),
        oklab(times(&PROTAN, lin)),
    ]
}

fn distance(a: [f64; 3], b: [f64; 3]) -> f64 {
    a.iter()
        .zip(b)
        .map(|(x, y)| (x - y) * (x - y))
        .sum::<f64>()
        .sqrt()
}

fn apart(a: Rgb, b: Rgb) -> (f32, f32) {
    let (a, b) = (sights(a), sights(b));
    (
        distance(a[0], b[0]) as f32,
        distance(a[1], b[1]).min(distance(a[2], b[2])) as f32,
    )
}

fn lch(srgb: Rgb) -> (f64, f64, f64) {
    let [l, a, b] = oklab(srgb.map(|c| linear64(f64::from(c))));
    (l, a.hypot(b), b.atan2(a).to_degrees().rem_euclid(360.0))
}

pub fn vivid(tint: Rgb, dark: bool) -> Result<(), String> {
    let (l, c, h) = lch(tint);
    let (lo, hi) = if dark { NIGHT_L } else { DAY_L };
    let within = |(from, to): (f64, f64)| from <= h && h < to;
    if c < CHROMA {
        return Err(format!("{tint:?} is greyish: chroma {c:.3} under {CHROMA}"));
    }
    if l < lo || l > hi {
        return Err(format!(
            "{tint:?} is too dark or too light: lightness {l:.3} outside {lo} to {hi}"
        ));
    }
    if within(OLIVE) {
        return Err(format!("{tint:?} is olive or yellow: hue {h:.0}"));
    }
    if within(ORANGE) && (l < ORANGE_L || c < ORANGE_C) {
        return Err(format!(
            "{tint:?} is brown: hue {h:.0}, lightness {l:.3}, chroma {c:.3}"
        ));
    }
    Ok(())
}

pub fn luminance(colour: Rgb) -> f32 {
    let [r, g, b] = colour.map(linear);
    0.2126 * r + 0.7152 * g + 0.0722 * b
}

fn contrast(a: Rgb, b: Rgb) -> f32 {
    let (a, b) = (luminance(a), luminance(b));
    let (hi, lo) = (a.max(b), a.min(b));
    (hi + 0.05) / (lo + 0.05)
}

pub fn closest(tints: &[Rgb]) -> (f32, f32) {
    let mut least = (f32::MAX, f32::MAX);
    for (at, a) in tints.iter().enumerate() {
        for b in &tints[at + 1..] {
            let (normal, cvd) = apart(*a, *b);
            least = (least.0.min(normal), least.1.min(cvd));
        }
    }
    least
}

pub fn reads(words: &[Rgb], grounds: &[Rgb]) -> Result<(), String> {
    for (at, tint) in words.iter().enumerate() {
        for ground in grounds {
            let ratio = contrast(*tint, *ground);
            if ratio < TEXT {
                return Err(format!(
                    "space name colour {at} {tint:?} reads at {ratio:.2}:1 on {ground:?}, under {TEXT}:1"
                ));
            }
        }
    }
    Ok(())
}

pub fn check(day: &[Rgb], night: &[Rgb], light: &[Rgb], dark: &[Rgb]) -> Result<(), String> {
    let most = FLOORS[FLOORS.len() - 1].0;
    if day.len() != night.len() || day.len() < most {
        return Err(format!(
            "{} light and {} dark space tints; both want {most}",
            day.len(),
            night.len()
        ));
    }
    for (n, normal, cvd) in FLOORS {
        let (bar_normal, bar_cvd) = if n <= SMALL.0 {
            (SMALL.1, SMALL.2)
        } else {
            LARGE
        };
        if normal < bar_normal || cvd < bar_cvd {
            return Err(format!(
                "the floor for {n} spaces, {normal} and {cvd}, is under {bar_normal} and {bar_cvd}"
            ));
        }
    }
    for (tints, grounds, look) in [(day, light, "light"), (night, dark, "dark")] {
        for (at, tint) in tints.iter().enumerate() {
            vivid(*tint, look == "dark").map_err(|why| format!("{look} space tint {at}: {why}"))?;
            for ground in grounds {
                let ratio = contrast(*tint, *ground);
                if ratio < CONTRAST {
                    return Err(format!(
                        "{look} space tint {at} {tint:?} has {ratio:.2}:1 on {ground:?}, under {CONTRAST}:1"
                    ));
                }
            }
        }
        for (n, normal, cvd) in FLOORS {
            let (got_normal, got_cvd) = closest(&tints[..n]);
            if got_normal < normal || got_cvd < cvd {
                return Err(format!(
                    "{n} {look} space tints are {got_normal:.3} apart in OKLab and {got_cvd:.3} for colour-blind eyes, under {normal} and {cvd}"
                ));
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn map(pairs: &[(&str, Option<i64>)]) -> BTreeMap<String, Option<i64>> {
        pairs.iter().map(|(s, v)| ((*s).to_owned(), *v)).collect()
    }

    #[test]
    fn a_space_with_no_colour_takes_the_lowest_free_slot() {
        assert_eq!(lowest_free(4, &[]), 0);
        assert_eq!(lowest_free(4, &[0, 2]), 1);
        assert_eq!(lowest_free(4, &[1, 0, 2]), 3);
        assert_eq!(lowest_free(2, &[0, 1]), 0, "past the table it wraps");
    }

    #[test]
    fn the_number_stored_first_keeps_its_space_and_the_rest_take_the_lowest_free() {
        let got = repaired(
            4,
            &map(&[("north", Some(2)), ("ada", Some(9))]),
            &map(&[("north", Some(0)), ("lab", Some(2)), ("home", Some(0))]),
            Some("home"),
        );
        assert_eq!(got["north"], 2, "a stored number never moves");
        assert_eq!(got["home"], 0);
        assert_eq!(
            (got["ada"], got["lab"]),
            (1, 3),
            "repaired to the lowest free slots"
        );
        let late = repaired(
            4,
            &map(&[("ada", Some(7))]),
            &map(&[("home", None)]),
            Some("home"),
        );
        assert_eq!(
            (late["home"], late["ada"]),
            (0, 1),
            "the default takes 0 when it is free"
        );
    }

    fn of(pairs: &[(&str, usize)]) -> BTreeMap<String, usize> {
        pairs.iter().map(|(s, v)| ((*s).to_owned(), *v)).collect()
    }

    fn names(slugs: &[&str]) -> Vec<String> {
        slugs.iter().map(|s| (*s).to_owned()).collect()
    }

    #[test]
    fn default_space_takes_first_colour() {
        let all = names(&["ada", "grace", "lab"]);
        let fresh = settled(6, &BTreeMap::new(), &all, Some("lab"));
        assert_eq!(fresh, of(&[("lab", 0), ("ada", 1), ("grace", 2)]));

        assert_eq!(
            settled(6, &BTreeMap::new(), &all, None),
            of(&[("ada", 0), ("grace", 1), ("lab", 2)]),
            "with no default the spaces number in their stable order"
        );

        let held = of(&[("grace", 0)]);
        assert_eq!(
            settled(6, &held, &all, Some("lab")),
            of(&[("grace", 0), ("lab", 1), ("ada", 2)]),
            "a stored 0 is kept and the default takes the lowest free"
        );

        assert_eq!(
            settled(6, &fresh, &all, Some("grace")),
            fresh,
            "a new default repaints nothing"
        );
        let more = names(&["ada", "grace", "lab", "north"]);
        assert_eq!(
            settled(6, &fresh, &more, Some("north"))["north"],
            3,
            "a new default takes 0 only while 0 is free"
        );
        let mut gone = fresh.clone();
        gone.remove("lab");
        assert_eq!(
            settled(6, &gone, &names(&["ada", "grace", "north"]), Some("north"))["north"],
            0,
            "a new default takes 0 once it is free"
        );
    }

    fn plain(slugs: &[&str]) -> Vec<(String, Option<usize>)> {
        slugs.iter().map(|s| ((*s).to_owned(), None)).collect()
    }

    #[test]
    fn stored_slots_are_kept_and_a_new_space_takes_the_slot_of_its_slug() {
        let stored = of(&[("acme", 3), ("lab", 0)]);
        let got = space_slots(&stored, &plain(&["acme", "lab", "north"]), &[]);
        assert_eq!(got["acme"], 3);
        assert_eq!(got["lab"], 0);
        assert!(![0, 3].contains(&got["north"]));
        let alone = space_slots(&BTreeMap::new(), &plain(&["north"]), &[]);
        assert_eq!(alone["north"], slug_slot("north", SLOTS));
    }

    #[test]
    fn a_colour_comes_from_the_slug_never_from_the_order_or_the_list() {
        let one = space_slots(
            &BTreeMap::new(),
            &plain(&["acme", "globex", "initech"]),
            &names(&["acme"]),
        );
        for order in [["initech", "acme", "globex"], ["globex", "initech", "acme"]] {
            let list: Vec<&str> = order.to_vec();
            assert_eq!(
                space_slots(&BTreeMap::new(), &plain(&list), &names(&order)),
                one,
                "order {order:?}"
            );
        }
        let mut slots: Vec<usize> = one.values().copied().collect();
        slots.sort_unstable();
        slots.dedup();
        assert_eq!(slots.len(), 3, "three spaces, three colours");
        for order in [["c", "b", "a"], ["b", "a", "c"]] {
            let stored = space_slots(&BTreeMap::new(), &plain(&["a", "b", "c"]), &names(&["a"]));
            assert_eq!(space_slots(&stored, &plain(&order), &names(&order)), stored);
        }
    }

    #[test]
    fn a_seed_from_an_older_config_is_used_only_where_the_profile_has_none() {
        let seeds = vec![("acme".to_owned(), Some(3)), ("lab".to_owned(), None)];
        let got = space_slots(&BTreeMap::new(), &seeds, &[]);
        assert_eq!(got["acme"], 3);
        assert_ne!(got["lab"], 3);
        assert_eq!(
            space_slots(&of(&[("acme", 5), ("lab", 3)]), &seeds, &[]),
            of(&[("acme", 5), ("lab", 3)]),
            "the profile's slots win"
        );
    }

    #[test]
    fn past_twelve_spaces_every_slot_is_used_and_the_rest_wrap() {
        let slugs: Vec<String> = (0..14).map(|n| format!("s{n:02}")).collect();
        let spaces: Vec<(String, Option<usize>)> =
            slugs.iter().map(|s| (s.clone(), None)).collect();
        let got = space_slots(&BTreeMap::new(), &spaces, &[]);
        let mut slots: Vec<usize> = got.values().copied().collect();
        slots.sort_unstable();
        slots.dedup();
        assert_eq!(slots.len(), 12);
        assert_eq!(space_slots(&got, &spaces, &names(&["s13"])), got);
    }

    #[test]
    fn the_palette_has_a_light_and_a_dark_colour_for_every_slot() {
        let (light, dark) = space_palette();
        assert_eq!((light.len(), dark.len()), (SLOTS, SLOTS));
        assert_eq!(light[0], "#7036d1");
        let wrapped = space_colour(SLOTS + 2);
        assert_eq!(
            (wrapped.light, wrapped.dark),
            (light[2].clone(), dark[2].clone())
        );
    }
}
