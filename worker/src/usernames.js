export const RESERVED = ["admin", "p99", "root", "support", "manager", "system", "null", "me", "everyone", "here", "channel", "unknown", "johndoe"];
export const UNKNOWN = { email: "unknown@users.invalid", name: "John Doe", username: "johndoe" };
export const UNKNOWN_REFUSED = "John Doe is P99's placeholder for people an import couldn't name; it can't sign in";

export function usernameSql(email) {
  return `(CASE WHEN ${email} = '${UNKNOWN.email}' THEN '${UNKNOWN.username}' ELSE (SELECT username FROM people WHERE email = ${email}) END)`;
}

export function usernameColumnSql(email = "email", username = "username") {
  return `CASE WHEN ${email} = '${UNKNOWN.email}' THEN '${UNKNOWN.username}' ELSE ${username} END`;
}

export function nameShownSql(email, shown) {
  return `(CASE WHEN ${email} = '${UNKNOWN.email}' THEN '${UNKNOWN.name}' ELSE ${shown} END)`;
}

export function placeholder(email) {
  return typeof email === "string" && email.trim().toLowerCase().endsWith(".invalid");
}

export function knownOrUnknown(value, isEmail) {
  const email = typeof value === "string" ? value.trim() : "";
  return isEmail(email) ? email.toLowerCase() : UNKNOWN.email;
}
export const USERNAME = /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/;
export const USERNAME_RULE = "a username is 3 to 30 lowercase letters, digits, dots, dashes or underscores, starting and ending with a letter or digit";
export const MAX_NAME_CHARS = 80;
export const NAME_RULE = `a name has 1 to ${MAX_NAME_CHARS} characters`;

const LOOKALIKES = { 0: "o", 1: "l", i: "l", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b" };

export function skeleton(username) {
  return username
    .replace(/[._-]/g, "")
    .replace(/[01i34578]/g, (d) => LOOKALIKES[d])
    .replace(/rn/g, "m")
    .replace(/vv/g, "w");
}

export const RESERVED_SKELETONS = new Set(RESERVED.map(skeleton));

export function usernameProblem(raw) {
  const username = typeof raw === "string" ? raw.trim().replace(/^@/, "").toLowerCase() : "";
  if (!USERNAME.test(username)) return { problem: USERNAME_RULE };
  if (RESERVED_SKELETONS.has(skeleton(username))) return { problem: `@${username} is reserved` };
  return { username };
}

export function taken(username) {
  return `@${username} is taken, or too close to someone else's username`;
}
