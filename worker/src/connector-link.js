import { K } from "./kit.js";

export function connectorCall() {
  return K.json(404, { error: "no such route" });
}
