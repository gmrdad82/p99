import { createPrivateKey, generateKeyPairSync, sign } from "node:crypto";
import { memberMessage } from "../src/bytes.js";

export const STORE_PEPPER = "store-pepper-for-tests";

export function signKeys() {
  const jwk = generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" });
  return { SIGN_KEY: JSON.stringify(jwk), PROFILES_SIGN_PUBLIC: jwk.x };
}

export function signedCheck(keys, url, body, time = Math.floor(Date.now() / 1000)) {
  const text = JSON.stringify(body);
  const key = createPrivateKey({ key: JSON.parse(keys.SIGN_KEY), format: "jwk" });
  const signature = sign(null, memberMessage(time, text), key).toString("base64url");
  return new Request(url, { method: "POST", headers: { "content-type": "application/json", "x-p99-time": String(time), "x-p99-sign": signature }, body: text });
}
