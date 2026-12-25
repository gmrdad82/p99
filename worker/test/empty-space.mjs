import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const kept = join(root, ".wrangler", "empty");
const wrangler = join(root, "node_modules", ".bin", "wrangler");
const version = () => JSON.parse(readFileSync(join(root, "node_modules", "wrangler", "package.json"), "utf8")).version;

function once(kind, parts, args, config) {
  const key = `${kind}-${createHash("sha256").update(JSON.stringify([version(), config, ...parts])).digest("hex").slice(0, 16)}`;
  const at = join(kept, key);
  if (existsSync(at)) return at;
  const making = join(kept, `making-${process.pid}-${key}`);
  mkdirSync(join(making, "state"), { recursive: true });
  writeFileSync(join(making, "wrangler.toml"), config);
  if (kind === "space") cpSync(join(root, "migrations"), join(making, "migrations"), { recursive: true });
  const env = { ...process.env, CI: "1", XDG_CONFIG_HOME: join(making, "config"), WRANGLER_LOG_PATH: join(making, "logs"), WRANGLER_REGISTRY_PATH: join(making, "registry"), WRANGLER_SEND_METRICS: "false" };
  const made = spawnSync(wrangler, ["d1", ...args, "--local", "--persist-to", join(making, "state")], { cwd: making, env, encoding: "utf8" });
  if (made.status !== 0) {
    rmSync(making, { recursive: true, force: true });
    throw new Error(`the empty ${kind} was not made:\n${made.stdout}\n${made.stderr}`);
  }
  for (const name of readdirSync(kept)) if (name.startsWith(`${kind}-`) && name !== key) rmSync(join(kept, name), { recursive: true, force: true });
  try {
    renameSync(join(making, "state"), at);
  } catch (error) {
    if (!existsSync(at)) throw error;
  }
  rmSync(making, { recursive: true, force: true });
  return at;
}

export function emptySpace(into) {
  const from = join(root, "migrations");
  const files = readdirSync(from).sort().map((name) => [name, readFileSync(join(from, name), "utf8")]);
  cpSync(once("space", files, ["migrations", "apply", "DB"], readFileSync(join(root, "wrangler.toml"), "utf8")), into, { recursive: true });
}

export function emptyDoor(into, id) {
  const sheet = join(root, "profiles.sql");
  const config = `name = "p99-empty-door"\ncompatibility_date = "2026-09-15"\n\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "p99-empty-door"\ndatabase_id = "${id}"\n`;
  cpSync(once(`door${id.slice(-1)}`, [readFileSync(sheet, "utf8")], ["execute", "DB", "--file", sheet, "--yes"], config), into, { recursive: true });
}
