import { spawn } from "node:child_process";
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { endGroup } from "./leash.mjs";

test("a group is ended only for a child that was started, still runs and has a pid of its own", async () => {
  const kill = mock.method(process, "kill", () => true);
  try {
    for (const pid of [undefined, null, 0, 1, -1, 1.5, NaN, "77"]) assert.equal(endGroup({ pid, exitCode: null, signalCode: null }), false, String(pid));
    assert.equal(endGroup(undefined), false);
    assert.equal(endGroup({ pid: 77, exitCode: 0, signalCode: null }), false, "it ended by itself");
    assert.equal(endGroup({ pid: 77, exitCode: null, signalCode: "SIGTERM" }), false, "it was ended before");
    assert.equal(kill.mock.callCount(), 0);
  } finally {
    kill.mock.restore();
  }
  const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { detached: true, stdio: "ignore" });
  await new Promise((done) => child.once("spawn", done));
  const gone = new Promise((done) => child.once("exit", (code, signal) => done(signal)));
  assert.equal(endGroup(child, "SIGKILL"), true);
  assert.equal(await gone, "SIGKILL");
  assert.equal(endGroup(child, "SIGKILL"), false);
});
