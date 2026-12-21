import fs from "node:fs";

const [file, dryArg, wanted = ""] = process.argv.slice(2);
const dry = dryArg === "1";
const fail = (why) => {
  process.stderr.write(`package ios: ${why}\n`);
  process.exit(1);
};

const all = JSON.parse(fs.readFileSync(file, "utf8")).result.devices;
const kind = (d) => {
  const hp = d.hardwareProperties || {};
  return hp.deviceType || (/^iPad/.test(hp.productType || "") ? "iPad" : /^iPhone/.test(hp.productType || "") ? "iPhone" : "");
};
const mobile = (d) => /^(iPhone|iPad)$/.test(kind(d)) || (d.hardwareProperties || {}).platform === "iOS";
const real = all.filter((d) => (d.hardwareProperties || {}).reality === (dry ? "simulated" : "physical") && mobile(d));
const label = (d) => `${d.deviceProperties.name} (${d.hardwareProperties.udid})`;
const known = real.length ? real.map(label).join(", ") : "none";

let chosen;
const pick = wanted.trim();
if (pick === "all") {
  chosen = real;
} else if (pick) {
  const low = pick.toLowerCase();
  chosen = real.filter((d) => [d.hardwareProperties.udid, d.identifier].some((id) => String(id).toLowerCase() === low));
  if (!chosen.length) chosen = real.filter((d) => d.deviceProperties.name.toLowerCase() === low);
  if (chosen.length > 1) fail(`more than one device is named "${pick}": set P99_DEVICE to one udid of ${chosen.map(label).join(", ")}`);
  if (!chosen.length) fail(`no iPhone or iPad matches P99_DEVICE="${pick}"; seen: ${known}`);
} else if (dry) {
  chosen = real.filter((d) => kind(d) === "iPhone" || /^iPhone/.test(d.deviceProperties.name)).slice(0, 1);
} else {
  if (real.length > 1) fail(`${real.length} devices are reachable: set P99_DEVICE to a name or udid, or to all; seen: ${known}`);
  chosen = real;
}
if (!chosen.length) fail(dry ? "no iPhone simulator found" : "no iPhone or iPad found: plug it in by cable, unlock it and tap Trust");

for (const d of chosen) {
  const p = d.connectionProperties || {};
  console.log([d.identifier, d.hardwareProperties.udid, d.deviceProperties.developerModeStatus || "unknown", p.pairingState || "unknown", d.deviceProperties.name].join(" "));
}
