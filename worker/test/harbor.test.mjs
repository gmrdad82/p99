import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { darkCss, hex, lookCss, lookDark, projectCss, rgbOf, rolesOf, tinted, toward } from "../src/look.js";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(repo, path), "utf8");
const raw = read("worker/src/web/look.json");
const look = JSON.parse(raw);
const theme = read("ui/qml/P99/Theme.qml");
const WHITE = [1, 1, 1];

const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const SIDES = [["light", 0], ["dark", 1]].map(([name, at]) => [name, at, Object.fromEntries(Object.entries(rolesOf(raw, at)).map(([k, v]) => [k, rgbOf(v)]))]);
const atLeast = (least, pairs) => {
  const low = pairs.map(([said, a, b]) => [said, contrast(a, b)]).filter(([, got]) => got < least).map(([said, got]) => `${said} ${got.toFixed(2)}`);
  assert.deepEqual(low, [], `under ${least} to 1`);
};

const SURFACES = ["ground", "rail", "lane", "panel", "panel_end", "panel_hover", "panel_on", "raised", "lifted"];
const CARD = ["panel", "panel_end", "panel_hover", "panel_on"];
const QML = { hair: "hairline", on_accent: "accentInk", on_danger: "dangerInk", on_toast: "toastInk", on_seen: "seenInk", on_kind: "kindInk" };
const qmlName = (role) => QML[role] || role.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const qmlColour = (value) => (value.length === 9 ? "#" + value.slice(7) + value.slice(1, 7) : value);

test("every role has one light and one dark colour, and the web and the app draw the same ones", () => {
  const css = lookCss(raw), dark = lookDark(raw);
  for (const [role, pair] of Object.entries(look.roles)) {
    assert.equal(pair.length, 2, role);
    for (const value of pair) assert.match(value, /^#([0-9a-f]{6}|[0-9a-f]{8})$/, role);
    const said = `--d-${role.replace(/_/g, "-")}:`;
    assert.ok(css.includes(said + pair[0] + ";"), `web light ${role}`);
    assert.ok(dark.includes(said + pair[1] + ";"), `web dark ${role}`);
    const line = new RegExp(`readonly property color ${qmlName(role)}: (?:mix|veil)\\("(#[0-9a-f]+)", "(#[0-9a-f]+)"\\)`).exec(theme);
    assert.ok(line, `Theme.qml has no ${qmlName(role)}`);
    assert.deepEqual([line[1], line[2]], pair.map(qmlColour), `Theme.qml ${qmlName(role)} is look.json ${role}`);
  }
  for (const [old, role] of Object.entries(look.names)) {
    assert.ok(look.roles[role], `${old} is no role`);
    assert.ok(css.includes(`--w-${old}:${look.roles[role][0]};`) && dark.includes(`--w-${old}:${look.roles[role][1]};`), old);
  }
});

test("the approved Harbor colours are the ones in use", () => {
  const pairs = { ground: ["#f0f5fd", "#0b1220"], rail: ["#e4ecf9", "#0b111d"], lane: ["#e5edfa", "#111c2e"], panel: ["#ffffff", "#1d2d45"], panel_end: ["#ffffff", "#19263b"], hair: ["#cad8ec", "#2b3c55"], ink: ["#0d203c", "#f4f7ff"], soft: ["#354c6d", "#9baec8"], accent: ["#164fd0", "#84b6ff"] };
  for (const [role, pair] of Object.entries(pairs)) assert.deepEqual(look.roles[role], pair, role);
  assert.equal(look.roles.warn[0], "#8a5a00", "light amber text");
  assert.ok(lum(rgbOf(look.roles.on_accent[1])) < 0.05 && look.roles.on_accent[0] === "#ffffff", "dark ink on the bright blue, white on the deep one");
});

test("the corners are the same in the web and the app", () => {
  assert.deepEqual(look.shapes, { control: 10, chip: 8, menu: 12, card: 12, lane: 16, blunt: 18, mark: 5 });
  const css = lookCss(raw);
  assert.ok(css.includes("--d-r-pill:999px;") && theme.includes("function pill(height) { return height / 2 }"), "round ends");
  for (const [name, size] of Object.entries(look.shapes)) {
    assert.ok(css.includes(`--d-r-${name}:calc(${size}*var(--u));`), name);
    assert.match(theme, new RegExp(`readonly property int radius${name[0].toUpperCase() + name.slice(1)}: ${size}\\n`), name);
  }
});

test("text reads at 4.5 to 1 and lines, borders and focus at 3 to 1 on every surface they sit on, light and dark", () => {
  for (const [name, dark, r] of SIDES) {
    atLeast(4.5, ["ink", "soft", "faint", "accent", "good", "warn", "bad"].flatMap((text) => SURFACES.map((on) => [`${name} ${text} on ${on}`, r[text], r[on]])));
    atLeast(3, ["edge", "focus"].flatMap((line) => SURFACES.map((on) => [`${name} ${line} on ${on}`, r[line], r[on]])));
    atLeast(4.5, [["on_accent", "accent"], ["on_accent", "accent_hover"], ["on_accent", "accent_press"], ["on_danger", "danger"], ["on_danger", "danger_press"], ["on_toast", "toast"], ["on_seen", "seen"], ["work_ink", "work"], ["ink", "work"], ["wait_ink", "wait"], ["ink", "wait"]].map(([a, b]) => [`${name} ${a} on ${b}`, r[a], r[b]]));
    for (const tone of ["accent", "good", "warn", "bad"]) {
      const share = dark ? look.mixes.tint_dark : look.mixes.tint;
      atLeast(4.5, CARD.concat("ground", "lane", "rail").map((on) => [`${name} ${tone} on its own tint over ${on}`, r[tone], toward(r[on], r[tone], share)]));
    }
  }
});

function chips(dark, r) {
  const m = look.mixes;
  return look.tints.projects.map((c) => ({ text: dark ? toward(c, WHITE, m.project_lift) : toward(c, r.ink, m.project_ink), ground: toward(r.panel, c, dark ? m.project_ground_dark : m.project_ground) }));
}

test("a project's name reads on its chip and off it in all 32 colours, light and dark, at rest, hovered and selected", () => {
  assert.equal(look.tints.projects.length, 32);
  for (const [name, dark, r] of SIDES) {
    const all = chips(dark, r);
    atLeast(4.5, all.map((c, n) => [`${name} project ${n} on its chip`, c.text, c.ground]));
    atLeast(3, all.flatMap((c, n) => SURFACES.map((on) => [`${name} project ${n} dot on ${on}`, c.text, r[on]])));
  }
  const css = projectCss(raw), m = look.mixes;
  assert.ok(css.includes(`var(--pi) ${(1 - m.project_ink) * 100}%,var(--d-ink)`) && css.includes(`var(--pi) ${(1 - m.project_lift) * 100}%,#ffffff`));
  assert.ok(css.includes(`var(--pi) ${m.project_ground * 100}%,var(--d-panel)`) && css.includes(`var(--pi) ${m.project_ground_dark * 100}%,var(--d-panel)`), "a chip's ground is solid, so a hovered or selected card never changes it");
  assert.match(theme, new RegExp(`projectInkShare: ${m.project_ink}\\n`));
  assert.match(theme, new RegExp(`projectLift: ${m.project_lift}\\n`));
  assert.match(theme, new RegExp(`projectGroundShare: dark \\? ${m.project_ground_dark} : ${m.project_ground}\\n`));
});

test("kinds and lanes show at 3 to 1 on every surface, a kind's glyph reads on its disc, and a lane's count reads in ink on the lane's tint", () => {
  for (const [name, dark, r] of SIDES) {
    const kinds = tinted(raw, look.tints.kinds, "kind")[dark].map(rgbOf), lanes = tinted(raw, look.tints.lanes, "lane")[dark].map(rgbOf);
    atLeast(3, kinds.flatMap((c, n) => SURFACES.map((on) => [`${name} kind ${n} on ${on}`, c, r[on]])));
    atLeast(3, lanes.flatMap((c, n) => SURFACES.map((on) => [`${name} lane ${n} on ${on}`, c, r[on]])));
    atLeast(4.5, kinds.map((c, n) => [`${name} kind ${n} glyph`, r.on_kind, c]));
    atLeast(4.5, lanes.flatMap((c, n) => ["lane", "ground", "panel"].map((on) => [`${name} lane ${n} count on ${on}`, r.ink, toward(r[on], c, look.mixes.lane_tint)])));
  }
  assert.deepEqual(JSON.parse(/laneRgb: (\[\[.*?\]\])/.exec(theme)[1]), look.tints.lanes);
  for (const [prop, key] of Object.entries({ kindInkShare: "kind_ink", kindLift: "kind_lift", laneInkShare: "lane_ink", laneLift: "lane_lift", laneTintShare: "lane_tint" })) assert.match(theme, new RegExp(`${prop}: ${look.mixes[key]}\\n`), prop);
  assert.match(theme, new RegExp(`tintShare: dark \\? ${look.mixes.tint_dark} : ${look.mixes.tint}\\n`));
  assert.deepEqual(JSON.parse(/projectRgb: (\[\[.*?\]\])/.exec(theme)[1]), look.tints.projects);
});

test("the new icons are drawn from the same paths in the web and the app", () => {
  const drawn = JSON.parse(/readonly property var drawings: \((\{.*\})\)\n/.exec(read("ui/qml/P99/Icon.qml"))[1]);
  assert.deepEqual(drawn, look.icons);
  const names = ["new", "planned", "progress", "validating", "releasing", "done"].map((x) => "lane-" + x);
  assert.deepEqual(JSON.parse(/laneIcons: (\[.*?\])/.exec(theme)[1]), names);
  assert.ok(read("worker/src/web/board-kit.js").includes(`LANE_ICONS = ${JSON.stringify(names).replace(/,/g, ", ")}`));
  for (const name of names.concat(["bug", "feature", "improvement", "question", "task", "video"].map((x) => "kind-" + x), "calendar", "comment", "filters", "nobody")) assert.ok(look.icons[name].line || look.icons[name].fill, name);
});

test("a page follows the device until Light or Dark is chosen, and only look.json writes a role's colour", () => {
  const auto = ":root:not([data-look=light],[data-look=dark])";
  assert.ok(darkCss(raw).includes(`@media (prefers-color-scheme:dark){${auto},${auto} p99-root{`));
  const web = join(repo, "worker/src/web");
  for (const file of readdirSync(web).filter((f) => /\.(css|js)$/.test(f))) assert.doesNotMatch(readFileSync(join(web, file), "utf8"), /--[dw]-(?!r-|pill|round)[a-z-]+:\s*#/, `${file} writes a role's colour itself`);
  assert.equal(hex(rgbOf("#164fd0")), "#164fd0");
});
