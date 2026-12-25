import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { run } from "node:test";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { endGroup } from "./leash.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const SLOW = 5;
const LIMIT = Number(process.env.P99_WEB_LIMIT || 30);
const WHOLE = Number(process.env.P99_WEB_WHOLE || 280);
const JOBS = Number(process.env.P99_WEB_JOBS || 10);
const LOCAL = ["reads.mjs", "store-reads.mjs", "connector-local.mjs"];

const asked = process.argv.slice(2).map((name) => {
  const found = [name, join(here, name), join(here, `${name}.mjs`), join(here, `${name}.test.mjs`)].map((path) => resolve(path)).find((path) => path.endsWith(".mjs") && existsSync(path));
  if (!found) throw new Error(`no such test file: ${name}`);
  return found;
});
const files = asked.length ? asked.filter((file) => file.endsWith(".test.mjs")) : readdirSync(here).filter((name) => name.endsWith(".test.mjs")).sort().map((name) => join(here, name));
const local = asked.length ? asked.filter((file) => !file.endsWith(".test.mjs")) : LOCAL.map((name) => join(here, name));

const book = join(root, ".wrangler", "test-times.json");
const known = existsSync(book) ? JSON.parse(readFileSync(book, "utf8")) : {};
files.sort((a, b) => (known[basename(b)] ?? 5) - (known[basename(a)] ?? 5));

const began = performance.now();
const since = () => (performance.now() - began) / 1000;
const took = [];
const count = { pass: 0, fail: 0, skip: 0 };
const spent = new Map();
const broken = new Set();
const noise = new Map();
const ended = new Set();
const add = (e) => {
  took.push([e.details.duration_ms / 1000, `${basename(e.file)}: ${e.name}`]);
  spent.set(basename(e.file), (spent.get(basename(e.file)) ?? 0) + e.details.duration_ms / 1000);
};

const stops = new Set();

function units() {
  if (!files.length) return Promise.resolve();
  return new Promise((done) => {
    const stop = new AbortController();
    stops.add(stop);
    const whole = setTimeout(() => {
      count.fail++;
      const open = files.filter((file) => !ended.has(file)).map((file) => basename(file));
      console.log(`FAIL the browser and unit tests ran over ${WHOLE} s; these files had not ended: ${open.join(", ")}`);
      stop.abort();
    }, WHOLE * 1000);
    const all = run({ files, concurrency: JOBS, signal: stop.signal, execArgv: [`--test-timeout=${LIMIT * 1000}`] });
    const said = (e) => e.details.type === "suite" || e.name === e.file || resolve(root, e.name) === e.file;
    all.on("test:pass", (e) => {
      if (e.skip !== undefined) count.skip++;
      else if (!said(e)) {
        count.pass++;
        add(e);
      }
    });
    all.on("test:fail", (e) => {
      if (e.details.type === "suite" && e.details.error?.failureType === "subtestsFailed") return;
      count.fail++;
      const error = e.details.error;
      broken.add(e.file);
      add(e);
      const late = error?.failureType === "testTimeoutFailure" ? `ran over ${LIMIT} s\n` : "";
      console.log(`FAIL ${basename(e.file)}: ${e.name}\n${late}${inspect(error?.cause ?? error, { depth: 4 })}\n`);
    });
    all.on("test:stderr", (e) => noise.set(e.file, (noise.get(e.file) ?? "") + e.message));
    all.on("test:summary", (e) => { if (e.file) ended.add(resolve(e.file)); });
    all.on("end", () => {
      clearTimeout(whole);
      done();
    });
    all.resume();
  });
}

const scripts = new Set();
for (const name of ["SIGTERM", "SIGINT", "SIGHUP"]) process.once(name, () => {
  for (const child of scripts) endGroup(child);
  for (const stop of stops) stop.abort();
  setTimeout(() => process.exit(143), 3500);
});

function script(file) {
  const name = basename(file);
  const out = join(root, ".wrangler", `${name}.log`);
  mkdirSync(dirname(out), { recursive: true });
  const log = openSync(out, "w");
  const from = performance.now();
  return new Promise((done) => {
    const child = spawn(process.execPath, [file], { cwd: root, stdio: ["ignore", log, log], detached: true });
    scripts.add(child);
    let late = false;
    const whole = setTimeout(() => {
      late = true;
      endGroup(child);
    }, WHOLE * 1000);
    child.once("exit", (code, signal) => {
      scripts.delete(child);
      clearTimeout(whole);
      const text = readFileSync(out, "utf8");
      const bad = text.split("\n").filter((line) => line.startsWith("not ok"));
      const ok = text.split("\n").filter((line) => line.startsWith("ok")).length;
      const secs = (performance.now() - from) / 1000;
      if (code === 0) console.log(`${name}: ${ok} checks on a local Worker in ${secs.toFixed(1)} s`);
      else {
        count.fail++;
        console.log(`FAIL ${name}${late ? ` ran over ${WHOLE} s` : signal ? ` ended by ${signal}` : ""}\n${bad.length ? bad.join("\n") : text.trimEnd().split("\n").slice(-30).join("\n")}\n`);
      }
      done();
    });
  });
}

await Promise.all([units(), ...local.map(script)]);
for (const file of broken) if (noise.has(file)) console.log(`${basename(file)} wrote:\n${noise.get(file)}`);
if (spent.size) writeFileSync(book, JSON.stringify({ ...known, ...Object.fromEntries(spent) }));
took.sort((a, b) => b[0] - a[0]);
if (took.length > 1) {
  console.log("slowest:");
  for (const [secs, name] of took.slice(0, 10)) console.log(`  ${secs.toFixed(2).padStart(6)} s  ${name}${secs > SLOW ? `  over ${SLOW} s` : ""}`);
}
for (const file of files) {
  if (spent.has(basename(file)) || broken.has(file)) continue;
  count.fail++;
  console.log(`FAIL ${basename(file)}: no test ran`);
}
console.log(`web tests: ${count.pass} passed, ${count.fail} failed, ${count.skip} skipped in ${Math.ceil(since())} s`);
process.exit(count.fail ? 1 : 0);
