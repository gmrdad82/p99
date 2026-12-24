import { K } from "./kit.js";

export const REVOKE_FIRST = "revoke it first";

const REVOKED = "EXISTS (SELECT 1 FROM codes WHERE id = ?1 AND revoked_at IS NOT NULL)";

export async function deleteCode(c, rawId) {
  K.requireEmptyBody(c);
  const id = Number(rawId);
  const { DB } = c.env;
  const row = await DB.prepare("SELECT id, revoked_at FROM codes WHERE id = ?1").bind(id).first();
  if (!row) K.fail(404, "no such code");
  if (!row.revoked_at) K.fail(409, REVOKE_FIRST);
  const results = await DB.batch([
    DB.prepare(`DELETE FROM code_devices WHERE code_id = ?1 AND ${REVOKED}`).bind(id),
    DB.prepare(`DELETE FROM app_sessions WHERE code_id = ?1 AND ${REVOKED}`).bind(id),
    DB.prepare(`DELETE FROM connections WHERE code_id = ?1 AND ${REVOKED}`).bind(id),
    DB.prepare("DELETE FROM codes WHERE id = ?1 AND revoked_at IS NOT NULL RETURNING id").bind(id),
  ]);
  K.forgetCodes();
  if ((results.at(-1).results ?? []).length === 0) K.fail(404, "no such code");
  return K.json(200, { id, deleted: true });
}
