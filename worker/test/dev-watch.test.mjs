import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { deathText, failureLines, watchDev } from "./dev-watch.mjs";

const idle = () => spawn(process.execPath, ["-e", "process.stdin.resume()"], { stdio: ["pipe", "ignore", "ignore"] });
const exited = (child) => new Promise((resolve) => child.once("exit", resolve));

test("a dev server killed during a run is named by its signal", async () => {
  const child = idle();
  const watch = watchDev(child, "test-dev.log");
  const gone = exited(child);
  child.kill("SIGKILL");
  await gone;
  assert.deepEqual(watch.death, { code: null, signal: "SIGKILL", logName: "test-dev.log" });
  const lines = failureLines("an issue being opened", new Error("expected 409, got 500"), watch);
  assert.equal(lines[0], "not ok - an issue being opened # the dev server died during the run (signal SIGKILL; see .wrangler/test-dev.log)");
  assert.match(lines[1], /symptom of the dead server: expected 409, got 500$/);
  assert.equal(lines.length, 2);
});

test("a dev server that exits with a code is named by the code", async () => {
  const child = spawn(process.execPath, ["-e", "process.exit(7)"], { stdio: "ignore" });
  const watch = watchDev(child, "test-dev-hideable.log");
  await exited(child);
  assert.equal(deathText(watch.death), "the dev server died during the run (exit code 7; see .wrangler/test-dev-hideable.log)");
});

test("a dev server stopped on purpose is no death, and a failure with a live server keeps its stack", async () => {
  const child = idle();
  const watch = watchDev(child, "test-dev.log");
  watch.stopping = true;
  const gone = exited(child);
  child.kill("SIGTERM");
  await gone;
  assert.equal(watch.death, null);
  const error = new Error("expected 409, got 500");
  const lines = failureLines("an issue being opened", error, watch);
  assert.deepEqual(lines, ["not ok - an issue being opened", error.stack]);
});
