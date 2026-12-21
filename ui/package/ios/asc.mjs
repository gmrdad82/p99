import crypto from "node:crypto";
import fs from "node:fs";

const API = "https://api.appstoreconnect.apple.com";
const fail = (message) => {
  console.error(`asc: ${message}`);
  process.exit(1);
};

function token() {
  const { ASC_KEY: pem, ASC_KEY_ID: kid, ASC_ISSUER: iss } = process.env;
  if (!pem || !kid || !iss) fail("ASC_KEY, ASC_KEY_ID and ASC_ISSUER hold the App Store Connect API key");
  const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64u({ alg: "ES256", kid, typ: "JWT" });
  const body = b64u({ iss, iat: now, exp: now + 900, aud: "appstoreconnect-v1" });
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${body}`), {
    key: crypto.createPrivateKey(pem),
    dsaEncoding: "ieee-p1363",
  });
  return `${head}.${body}.${sig.toString("base64url")}`;
}

const jwt = token();
const dry = process.env.ASC_DRY === "1";

async function call(method, path, data, soft = false) {
  if (dry && method !== "GET") {
    console.log(`dry: ${method} ${path}`);
    return { data: { id: "dry", attributes: {} } };
  }
  const response = await fetch(API + path, {
    method,
    headers: { authorization: `Bearer ${jwt}`, "content-type": "application/json" },
    body: data ? JSON.stringify({ data }) : undefined,
  });
  if (response.status === 204) return {};
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const why = (json.errors || []).map((e) => `${e.code}: ${e.detail || e.title}`).join("; ");
    if (soft) return { refused: `${response.status} ${why}` };
    fail(`${method} ${path} -> ${response.status} ${why}`);
  }
  return json;
}

const one = (rel) => ({ data: rel });

async function bundle(identifier, name) {
  const found = await call("GET", `/v1/bundleIds?filter[identifier]=${encodeURIComponent(identifier)}&include=bundleIdCapabilities&limit=50`);
  const hit = found.data.find((b) => b.attributes.identifier === identifier);
  if (hit) {
    const caps = (found.included || []).filter((c) => c.type === "bundleIdCapabilities").map((c) => c.attributes.capabilityType);
    return { id: hit.id, platform: hit.attributes.platform, caps, created: false };
  }
  const made = await call("POST", "/v1/bundleIds", {
    type: "bundleIds",
    attributes: { identifier, name, platform: "UNIVERSAL" },
  });
  return { id: made.data.id, platform: "UNIVERSAL", caps: [], created: true };
}

async function enable(bundleId, caps, wanted) {
  const added = [];
  const refused = [];
  for (const want of wanted) {
    const optional = want.startsWith("?");
    const capabilityType = optional ? want.slice(1) : want;
    if (caps.includes(capabilityType)) continue;
    const made = await call(
      "POST",
      "/v1/bundleIdCapabilities",
      {
        type: "bundleIdCapabilities",
        attributes: { capabilityType },
        relationships: { bundleId: one({ type: "bundleIds", id: bundleId }) },
      },
      optional,
    );
    if (made.refused) refused.push(capabilityType);
    else added.push(capabilityType);
  }
  return { added, refused };
}

function holds(profile, keys) {
  const text = Buffer.from(profile.attributes.profileContent || "", "base64").toString("latin1");
  return keys.every((k) => text.includes(`<key>${k}</key>`));
}

const der = (path) => {
  const text = fs.readFileSync(path, "utf8");
  return text.includes("-----BEGIN") ? text.replace(/-----[^-]+-----|\s/g, "") : fs.readFileSync(path).toString("base64");
};

async function certificate(cer, type = "DEVELOPMENT") {
  const content = der(cer);
  const list = await call("GET", `/v1/certificates?filter[certificateType]=${type}&limit=200`);
  const hit = list.data.find((c) => c.attributes.certificateContent === content);
  if (!hit) fail(`no ${type} certificate in the account matches ${cer}`);
  return hit.id;
}

async function app(identifier) {
  const found = await call("GET", `/v1/apps?filter[bundleId]=${encodeURIComponent(identifier)}&limit=10`);
  const hit = found.data.find((a) => a.attributes.bundleId === identifier);
  if (!hit) fail(`no app record in App Store Connect for ${identifier}`);
  return hit.id;
}

const commands = {
  async bundle([identifier, name, ...wanted]) {
    if (!identifier || !name) fail("bundle <identifier> <name> [capability...]");
    const caps = wanted.length === 0 ? ["PUSH_NOTIFICATIONS"] : wanted.filter((c) => c !== "NONE");
    const b = await bundle(identifier, name);
    const { added, refused } = await enable(b.id, b.caps, caps);
    const named = caps.map((c) => c.replace(/^\?/, ""));
    const said = named.length === 0 ? "no capability" : `${named.join(", ")}: ${added.length ? `enabled ${added.join(", ")}` : "nothing to enable"}`;
    console.log(`bundle id ${identifier} ${b.created ? "registered" : "already registered"} (${b.platform}), ${said}`);
    for (const c of refused) console.log(`asc: the API cannot turn on ${c} for ${identifier}; the build checks the profile for it`);
  },
  async certificate([csr, out]) {
    if (!csr || !out) fail("certificate <request.csr> <out.cer>");
    const made = await call("POST", "/v1/certificates", {
      type: "certificates",
      attributes: { certificateType: "DEVELOPMENT", csrContent: fs.readFileSync(csr, "utf8") },
    });
    if (!dry) fs.writeFileSync(out, Buffer.from(made.data.attributes.certificateContent, "base64"));
    console.log(`certificate "${made.data.attributes.displayName || "dry"}" expires ${String(made.data.attributes.expirationDate).slice(0, 10)}`);
  },
  async distribution([csr, out]) {
    if (!csr || !out) fail("distribution <request.csr> <out.cer>");
    const made = await call("POST", "/v1/certificates", {
      type: "certificates",
      attributes: { certificateType: "DISTRIBUTION", csrContent: fs.readFileSync(csr, "utf8") },
    });
    if (!dry) fs.writeFileSync(out, Buffer.from(made.data.attributes.certificateContent, "base64"));
    console.log(`certificate "${made.data.attributes.name || "dry"}" ${made.data.id} expires ${String(made.data.attributes.expirationDate).slice(0, 10)}`);
  },
  async "store-profile"([identifier, cer, name, out, ...needs]) {
    if (!identifier || !cer || !name || !out) fail("store-profile <identifier> <certificate.cer> <name> <out.mobileprovision> [entitlement...]");
    const b = await bundle(identifier, identifier);
    if (b.created && !dry) fail(`${identifier} was not registered`);
    const cert = await certificate(cer, "DISTRIBUTION");
    const old = await call("GET", `/v1/profiles?filter[name]=${encodeURIComponent(name)}&filter[profileType]=IOS_APP_STORE&include=certificates&limit=10`);
    const live = old.data.find(
      (p) =>
        p.attributes.name === name &&
        p.attributes.profileState === "ACTIVE" &&
        (p.relationships?.certificates?.data || []).some((c) => c.id === cert) &&
        (dry || holds(p, needs)),
    );
    const stale = old.data.filter((p) => p.attributes.name === name && p !== live && needs.length > 0);
    for (const p of stale) await call("DELETE", `/v1/profiles/${p.id}`);
    let profile = live;
    if (!profile) {
      const made = await call("POST", "/v1/profiles", {
        type: "profiles",
        attributes: { name: old.data.some((p) => p.attributes.name === name && !stale.includes(p)) ? `${name} ${new Date().toISOString().slice(0, 10)}` : name, profileType: "IOS_APP_STORE" },
        relationships: { bundleId: one({ type: "bundleIds", id: b.id }), certificates: { data: [{ type: "certificates", id: cert }] } },
      });
      profile = made.data;
    }
    if (!dry) fs.writeFileSync(out, Buffer.from(profile.attributes.profileContent, "base64"));
    console.log(`profile "${profile.attributes.name}" ${profile.id} ${live ? "already made" : "made"}, expires ${String(profile.attributes.expirationDate).slice(0, 10)}`);
  },
  async "next-build"([identifier]) {
    if (!identifier) fail("next-build <identifier>");
    const id = await app(identifier);
    const builds = await call("GET", `/v1/builds?filter[app]=${id}&limit=200&fields[builds]=version`);
    const top = builds.data.map((b) => parseInt(b.attributes.version, 10)).filter(Number.isFinite);
    console.log(String(Math.max(0, ...top) + 1));
  },
  async device([udid, name]) {
    if (!udid || !name) fail("device <udid> <name>");
    const found = await call("GET", `/v1/devices?filter[udid]=${encodeURIComponent(udid)}&limit=10`);
    const hit = found.data.find((d) => d.attributes.udid.toLowerCase() === udid.toLowerCase());
    if (hit) {
      console.log(`device ${hit.attributes.name} already registered (${hit.attributes.status})`);
      return;
    }
    await call("POST", "/v1/devices", { type: "devices", attributes: { name, udid, platform: "IOS" } });
    console.log(`device ${name} registered`);
  },
  async profile([identifier, cer, name, out]) {
    if (!identifier || !cer || !name || !out) fail("profile <identifier> <certificate.cer> <name> <out.mobileprovision>");
    const b = await bundle(identifier, identifier);
    if (b.created && !dry) fail(`${identifier} was not registered`);
    const cert = await certificate(cer);
    const devices = (await call("GET", "/v1/devices?filter[status]=ENABLED&limit=200")).data.filter((d) =>
      ["IPHONE", "IPAD"].includes(d.attributes.deviceClass),
    );
    if (!devices.length) fail("no iPhone or iPad is registered");
    const old = await call("GET", `/v1/profiles?filter[name]=${encodeURIComponent(name)}&limit=10`);
    for (const p of old.data.filter((p) => p.attributes.name === name)) await call("DELETE", `/v1/profiles/${p.id}`);
    const made = await call("POST", "/v1/profiles", {
      type: "profiles",
      attributes: { name, profileType: "IOS_APP_DEVELOPMENT" },
      relationships: {
        bundleId: one({ type: "bundleIds", id: b.id }),
        certificates: { data: [{ type: "certificates", id: cert }] },
        devices: { data: devices.map((d) => ({ type: "devices", id: d.id })) },
      },
    });
    if (!dry) fs.writeFileSync(out, Buffer.from(made.data.attributes.profileContent, "base64"));
    console.log(`profile "${name}" for ${devices.length} device(s): ${devices.map((d) => d.attributes.name).join(", ")}`);
  },
  async show() {
    const certs = await call("GET", "/v1/certificates?limit=200");
    for (const c of certs.data) console.log(`certificate ${c.attributes.certificateType} "${c.attributes.displayName}" expires ${String(c.attributes.expirationDate).slice(0, 10)}`);
    const ids = await call("GET", "/v1/bundleIds?limit=200&include=bundleIdCapabilities");
    for (const b of ids.data) console.log(`bundle id ${b.attributes.identifier} (${b.attributes.platform})`);
    for (const c of (ids.included || []).filter((c) => c.type === "bundleIdCapabilities")) console.log(`capability ${c.attributes.capabilityType}`);
    const devices = await call("GET", "/v1/devices?limit=200");
    for (const d of devices.data) console.log(`device ${d.attributes.deviceClass} "${d.attributes.name}" ${d.attributes.status}`);
    const profiles = await call("GET", "/v1/profiles?limit=200");
    for (const p of profiles.data) console.log(`profile ${p.attributes.profileType} "${p.attributes.name}" ${p.attributes.profileState}`);
  },
};

const [command, ...args] = process.argv.slice(2);
if (!commands[command]) fail("bundle | certificate | distribution | device | profile | store-profile | next-build | show");
await commands[command](args);
