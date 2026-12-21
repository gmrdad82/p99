import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const BYTES = /\.(webp|png|woff2)$/;
const TEXT = /\/src\/web\/.+\.(js|css|svg|json)$/;
let done = false;

export function webAsText() {
  if (done) return;
  done = true;
  registerHooks({
    load(url, context, next) {
      if (!url.startsWith("file:")) return next(url, context);
      const path = fileURLToPath(url);
      if (BYTES.test(path)) {
        const b64 = readFileSync(path).toString("base64");
        return { format: "module", shortCircuit: true, source: `export default Uint8Array.from(atob(${JSON.stringify(b64)}), (c) => c.charCodeAt(0)).buffer;` };
      }
      if (TEXT.test(path) && context.importAttributes?.type !== "json") {
        return { format: "module", shortCircuit: true, source: `export default ${JSON.stringify(readFileSync(path, "utf8"))};` };
      }
      return next(url, context);
    },
  });
}

export const doorModule = () => {
  webAsText();
  return import(pathToFileURL(fileURLToPath(new URL("../src/door.js", import.meta.url))).href);
};
