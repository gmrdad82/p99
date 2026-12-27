import { darkCss, lookCss, lookModule } from "./look.js";
import panelSource from "./web/panel.js";
import sheetSource from "./web/sheet.js";
import boardSource from "./web/board.js";
import boardKitSource from "./web/board-kit.js";
import boardFrameSource from "./web/board-frame.js";
import avatarSource from "./web/avatar.js";
import markdownSource from "./web/markdown.js";
import htmlSource from "./web/html.js";
import liveSource from "./web/live.js";
import tipSource from "./web/tip.js";
import shelfSource from "./web/shelf.js";
import voiceSource from "./web/voice.js";
import agentsSource from "./web/agents.js";
import stillSource from "./web/still.js";
import cssSource from "./web/p99.css";
import lookSource from "./web/look.json";
import concreteWebp from "./web/art/concrete.webp";
import concrete2xWebp from "./web/art/concrete-2x.webp";
import concreteDarkWebp from "./web/art/concrete-dark.webp";
import concreteDark2xWebp from "./web/art/concrete-dark-2x.webp";
import markSource from "./web/art/p99.svg";
import markDarkSource from "./web/art/p99-dark.svg";
import icon32Png from "./web/art/p99-32.png";
import icon64Png from "./web/art/p99-64.png";
import claudePng from "./web/art/claude-code-64.png";
import openaiPng from "./web/art/openai-64.png";
import fontSans from "./web/art/sans.woff2";
import fontSansMedium from "./web/art/sans-medium.woff2";
import fontSansSemi from "./web/art/sans-semi.woff2";
import fontSansBold from "./web/art/sans-bold.woff2";
import fontVerb from "./web/art/verb.woff2";
import fontMono from "./web/art/mono.woff2";

export const JS_TYPE = "text/javascript; charset=utf-8";
export const CSS_TYPE = "text/css; charset=utf-8";
export const P99_CSS = lookCss(lookSource) + cssSource;
export const TOKENS = P99_CSS.slice(0, P99_CSS.indexOf("[hidden]")).split(":host").join(":root");

export const DARK_CSS = darkCss(lookSource);

export const SHARED_FILES = {
  "panel.js": { source: panelSource, type: JS_TYPE },
  "sheet.js": { source: sheetSource, type: JS_TYPE },
  "board.js": { source: boardSource, type: JS_TYPE },
  "board-kit.js": { source: boardKitSource, type: JS_TYPE },
  "board-frame.js": { source: boardFrameSource, type: JS_TYPE },
  "avatar.js": { source: avatarSource, type: JS_TYPE },
  "markdown.js": { source: markdownSource, type: JS_TYPE },
  "html.js": { source: htmlSource, type: JS_TYPE },
  "live.js": { source: liveSource, type: JS_TYPE },
  "tip.js": { source: tipSource, type: JS_TYPE },
  "shelf.js": { source: shelfSource, type: JS_TYPE },
  "voice.js": { source: voiceSource, type: JS_TYPE },
  "agents.js": { source: agentsSource, type: JS_TYPE },
  "still.js": { source: stillSource, type: JS_TYPE },
  "look.js": { source: lookModule(lookSource), type: JS_TYPE },
  "p99.css": { source: P99_CSS, type: CSS_TYPE },
  "art/concrete.webp": { bytes: concreteWebp, type: "image/webp" },
  "art/concrete-2x.webp": { bytes: concrete2xWebp, type: "image/webp" },
  "art/concrete-dark.webp": { bytes: concreteDarkWebp, type: "image/webp" },
  "art/concrete-dark-2x.webp": { bytes: concreteDark2xWebp, type: "image/webp" },
  "art/p99.svg": { source: markSource, type: "image/svg+xml; charset=utf-8" },
  "art/p99-dark.svg": { source: markDarkSource, type: "image/svg+xml; charset=utf-8" },
  "art/p99-32.png": { bytes: icon32Png, type: "image/png" },
  "art/p99-64.png": { bytes: icon64Png, type: "image/png" },
  "art/claude-code-64.png": { bytes: claudePng, type: "image/png" },
  "art/openai-64.png": { bytes: openaiPng, type: "image/png" },
  "art/sans.woff2": { bytes: fontSans, type: "font/woff2" },
  "art/sans-medium.woff2": { bytes: fontSansMedium, type: "font/woff2" },
  "art/sans-semi.woff2": { bytes: fontSansSemi, type: "font/woff2" },
  "art/sans-bold.woff2": { bytes: fontSansBold, type: "font/woff2" },
  "art/verb.woff2": { bytes: fontVerb, type: "font/woff2" },
  "art/mono.woff2": { bytes: fontMono, type: "font/woff2" },
};

export function stampOf(env) {
  return env.BUNDLE ? `${env.VERSION || "dev"}-${env.BUNDLE}` : env.VERSION || "dev";
}

export function stamped(file, env) {
  return file.bytes || file.source.split("__P99_VERSION__").join(stampOf(env));
}

export function fileResponse(file, env, method, url) {
  return new Response(method === "HEAD" ? null : stamped(file, env), {
    status: 200,
    headers: {
      "content-type": file.type,
      "x-content-type-options": "nosniff",
      "cache-control": url.searchParams.has("v") ? "public, max-age=31536000, immutable" : "public, max-age=300",
    },
  });
}
