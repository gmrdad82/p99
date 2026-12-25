const SOFT = "cubic-bezier(0.45, 0, 0.55, 1)";
export function shapeCss(pills, rounds, at = "", { chips = [], icons = [] } = {}) {
  const each = (list, corner) => (list.length ? `${at}:where(${list.join(",")}){border-radius:${corner}!important}` : "");
  const tapped = [...pills, ...rounds, ...icons].join(",");
  return `${each(pills.filter((x) => !chips.includes(x)), "var(--d-r-control)")}${each(chips, "var(--d-r-chip)")}${each(icons, "var(--d-r-control)")}${each(rounds, "var(--d-round,50%)")}${at}:is(${pills.join(",")}){flex-shrink:0}${at}:is(${[...rounds, ...icons].join(",")}){aspect-ratio:1;flex-shrink:0;padding:0;min-height:0}@media (pointer:coarse){${at}:where(:is(${tapped}):is(button,a,[role=button])){position:relative}${at}:is(${tapped}):is(button,a,[role=button])::before{content:"";position:absolute;inset:min(0px,calc(50% - 22px));border-radius:inherit}}`;
}
export function squareCss(squares, at = "") {
  return `${at}:is(${squares.join(",")}){border-radius:var(--space-corner)!important;aspect-ratio:1;flex-shrink:0;padding:0}`;
}
export function selectCss(list, at = "", hair = "") {
  const sel = list.map((x) => at + x).join(",");
  return `${sel}{-webkit-appearance:none!important;appearance:none!important;--si:max(10*var(--u),calc(var(--sh,calc(32*var(--u))) / 2 - 5*var(--u)));background-image:var(--d-chev)!important;background-repeat:no-repeat!important;background-size:calc(10*var(--u)) calc(6*var(--u))!important;background-position:right var(--si) center!important;padding-left:var(--si)!important;padding-right:calc(var(--si) + 16*var(--u))!important}@media (pointer:coarse){${sel}{box-sizing:content-box!important;padding-block:0!important;--hit:max(calc(8*var(--u)),calc(22px - var(--sh,calc(32*var(--u))) / 2));border-block:var(--hit) solid transparent!important;border-inline:0!important;margin-block:calc(-1*var(--hit))!important;background-clip:padding-box!important;${hair ? `box-shadow:inset 0 0 0 1px ${hair}!important` : ""}}}`;
}
export function sizeCss(pills, rounds, tall, at) {
  const not = ":not(.p99-disc):not(.p99-copy)";
  return `${at}:is(${pills.join(",")}):not(:is(${tall.join(",")})):not(.p99-copy){height:calc(28*var(--u))!important;min-height:0!important;max-height:calc(28*var(--u));font-size:calc(13*var(--u))!important;line-height:1!important;padding-block:0!important}${at}:is(${rounds.join(",")})${not}{width:calc(28*var(--u))!important;height:calc(28*var(--u))!important;min-width:calc(28*var(--u))!important;min-height:calc(28*var(--u))!important;max-height:calc(28*var(--u));font-size:calc(16*var(--u))!important}${at}:is(${rounds.join(",")})${not} svg{width:calc(16*var(--u));height:calc(16*var(--u))}${at}:is(button[type=submit],.p99-save){height:calc(32*var(--u))!important;min-height:0!important;padding-block:0!important}${at}:is(${pills.join(",")}):not(:is(${tall.join(",")})):is(span,a,label,div,b){display:inline-flex!important;align-items:center}${at}input[type=file]::file-selector-button{height:calc(28*var(--u))!important;min-height:0!important;padding-block:0!important;font-size:calc(13*var(--u))!important}${at}.p99-fields>div:has(>.p99-field-handling){flex:1 1 100%;min-width:0;max-width:100%;align-items:flex-start!important}${at}.p99-fields>div:has(>.p99-field-handling)>dt{line-height:calc(28*var(--u))!important}${at}dd.p99-field-handling{flex:1 1 0;display:flex!important;flex-wrap:wrap;align-items:center;gap:calc(4*var(--u)) calc(6*var(--u));min-width:0;height:auto!important;min-height:calc(28*var(--u))!important;overflow:visible!important;white-space:normal!important}${at}dd.p99-field-handling>*{white-space:nowrap}${at}.p99-pill.p99-handling{height:calc(20*var(--u))!important;padding:0 calc(8*var(--u))!important;font-size:calc(12*var(--u))!important;font-weight:600;color:var(--w-blue);background:color-mix(in srgb,var(--w-blue) 12%,transparent)}${at}.p99-pill.p99-handling[data-handling=waiting]{color:var(--w-amber,#b45309);background:color-mix(in srgb,var(--w-amber,#b45309) 14%,transparent)}${at}span.p99-marks{gap:0!important;padding:0!important;margin-left:calc(6*var(--u))}${at}.p99-labels .p99-copy{box-sizing:content-box!important;width:calc(28*var(--u))!important;height:calc(28*var(--u))!important;min-width:calc(28*var(--u))!important;min-height:calc(28*var(--u))!important;padding:calc(8*var(--u))!important;margin:calc(-8*var(--u))!important;background-clip:content-box!important}${at}.p99-head .p99-x{font-size:calc(20*var(--u))!important}@media (pointer:coarse){${at}button[type=submit]{overflow:visible!important}}`;
}
export const SHEET_SELECTS = ["select", ".p99-field-owner .p99-combo>input"];
export const SHEET_PILLS = ["button:not(.p99-menu *):not([role=option]):not(.p99-title-field)", "select", "input:not([type=checkbox]):not([type=radio]):not([type=file])", ".p99-labels .p99-kind", ".p99-labels .p99-field-project", ".p99-labels .p99-field-space", ".p99-pill", ".p99-marks", ".p99-attach", ".p99-copy-said"];
export const SHEET_TALL = ["button[type=submit]", ".p99-save", "input:not([type=checkbox]):not([type=radio]):not([type=file])"];
export const SHEET_CHIPS = [".p99-labels .p99-kind", ".p99-labels .p99-field-project", ".p99-labels .p99-field-space", ".p99-pill", ".p99-copy-said", ".p99-react"];
export const SHEET_ICONS = [".p99-x", ".p99-copy", ".p99-more", ".p99-pencil", ".p99-marks button", ".p99-due-clear", ".p99-react-add"];
export const SHEET_ROUNDS = [".p99-disc"];
export function markDisc(mark, said) {
  const e = document.createElement("span");
  e.className = "p99-tick " + (mark || "none");
  e.textContent = mark === "check" ? "✓" : mark === "cross" ? "✕" : "";
  if (!said) {
    e.setAttribute("aria-hidden", "true");
    return e;
  }
  e.setAttribute("role", "img");
  e.setAttribute("aria-label", said);
  e.title = said;
  return e;
}
export function composed(disc, said, agent, mark) {
  const e = document.createElement("span");
  e.className = "p99-face";
  if (said) {
    e.setAttribute("role", "img");
    e.setAttribute("aria-label", said);
    e.title = said;
  }
  e.append(disc);
  if (!agent) return e;
  const badge = document.createElement("span");
  badge.className = "p99-badge";
  badge.setAttribute("aria-hidden", "true");
  badge.innerHTML = mark;
  e.dataset.agent = agent;
  e.append(badge);
  return e;
}

export const SHEET = `:host{color-scheme:light}:host .p99-panel .p99-x{color:var(--w-soft)}:host .p99-scrim{background:none}:host .p99-panel{box-sizing:border-box;width:min(100vw,var(--card-w,clamp(700*var(--u),37vw,1125*var(--u))));top:var(--card-y,calc(115*var(--u)));left:var(--card-x,auto);right:auto;bottom:auto;height:var(--card-h,calc(100dvh - 170*var(--u)));border-radius:var(--d-r-lane);box-shadow:0 22px 70px -12px color-mix(in srgb,var(--p99-edge) 24%,transparent),0 0 0 1px var(--p99-rule);overflow:hidden}:host .p99-panel:not([style*="--"]){right:auto}:host .p99-panel::after{box-shadow:none}:host .p99-head{border-bottom:0;padding:calc(32*var(--u)) calc(44*var(--u)) calc(8*var(--u))}:host .p99-scroll{padding-inline:var(--in)}:host .p99-foot{display:none}:host .p99-brand>picture,:host .p99-lockup,:host .p99-logo-name,:host .p99-panel .p99-board-open,:host [data-view=item] .p99-back,:host [data-view=item] .p99-item-top{display:none}:host [data-view=item] .p99-labels .p99-status[data-verb]{display:none}:host [data-view=item] .p99-labels .p99-kind{min-height:calc(38*var(--u));padding:0 calc(15*var(--u));border:1.5px solid var(--w-faint);border-radius:var(--d-r-chip);font:500 calc(16*var(--u))/calc(36*var(--u)) var(--p99-font-text)}:host [data-view=item] .p99-labels{display:flex;flex-wrap:wrap;align-items:center;gap:calc(20*var(--u));padding-right:calc(56*var(--u));font-size:calc(18*var(--u))}:host [data-view=item] h2{font:700 calc(36*var(--u))/1.15 var(--p99-font-text);text-transform:none;margin-block:calc(18*var(--u)) calc(10*var(--u))}:host .p99-disc-i>*{grid-area:1/1}.p99-disc-i>.p99-ball{width:100%;height:100%}.p99-disc-i{flex:none;display:inline-grid;place-items:center;width:calc(32*var(--u));height:calc(32*var(--u));border-radius:50%;container-type:size;color:#fff;font:700 calc(13*var(--u))/1 var(--p99-font-text);background:center/cover no-repeat;text-shadow:0 0 .12em rgba(0,0,0,.55),0 .06em .06em rgba(0,0,0,.35)}:host .p99-field-project{display:inline-block;min-height:calc(38*var(--u));padding:0 calc(15*var(--u));border-radius:var(--d-r-chip);background:var(--pg,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pt,var(--d-edge)) 45%,transparent);color:var(--pt,var(--d-soft));font:500 calc(16*var(--u))/calc(38*var(--u)) var(--p99-font-text);white-space:nowrap}:host .p99-field-space{padding:0 calc(10*var(--u));border-radius:var(--d-r-chip);background:light-dark(color-mix(in srgb,var(--tint,var(--w-blue)) 11%,transparent),color-mix(in srgb,var(--tint,var(--w-blue)) 20%,var(--w-white)));color:light-dark(var(--tint,var(--w-blue)),color-mix(in srgb,var(--tint,var(--w-blue)) 45%,#fff));font:600 calc(13*var(--u))/calc(22*var(--u)) var(--p99-font-text)}:host .p99-panel .p99-labels .p99-copy{position:relative;display:inline-grid;place-items:center;width:calc(38*var(--u));min-width:calc(38*var(--u));min-height:calc(38*var(--u));height:calc(38*var(--u));padding:0;border:0;border-radius:var(--d-r-chip);background:var(--w-hover);color:var(--w-soft);transition:color var(--p99-motion-base) var(--p99-ease-in-out),background var(--p99-motion-base) var(--p99-ease-in-out)}:host .p99-panel .p99-labels .p99-copy svg{width:calc(20*var(--u));height:calc(20*var(--u))}:host .p99-panel .p99-labels .p99-copy[data-copied]{color:var(--w-green)}:host .p99-copy-said{position:absolute;left:50%;bottom:calc(100% + 8*var(--u));padding:calc(4*var(--u)) calc(10*var(--u));border-radius:var(--d-r-chip);background:var(--w-ink);color:var(--w-white);font:600 calc(14*var(--u))/1.3 var(--p99-font-text);white-space:nowrap;pointer-events:none;opacity:0;translate:-50% calc(4*var(--u));transition:opacity var(--p99-motion-base) var(--p99-ease-in-out),translate var(--p99-motion-base) var(--p99-ease-enter)}:host .p99-copy[data-copied] .p99-copy-said{opacity:1;translate:-50% 0}@media (hover:hover){:host .p99-panel .p99-labels .p99-copy:not([data-copied]):hover{color:var(--w-blue)}}:host [data-view=item] .p99-comment{position:relative;padding:0;border:0;border-radius:var(--d-r-card);background:none}:host [data-view=item] .p99-comment .p99-meta .p99-disc-i{width:calc(28*var(--u));height:calc(28*var(--u));font-size:calc(11*var(--u))}:host [data-view=item] .p99-comment .p99-meta{display:flex;flex-wrap:wrap;align-items:center;gap:0 calc(10*var(--u));font-size:calc(15*var(--u))}:host [data-view=item] .p99-comment .p99-meta b{font-size:calc(17*var(--u));color:var(--w-ink)}:host [data-view=item] .p99-comment .p99-body{color:var(--w-soft);font-size:calc(17*var(--u))}:host [data-view=item] .p99-comment-form{display:flex;flex-wrap:wrap;align-items:center;gap:calc(10*var(--u)) calc(16*var(--u));border:0;padding-top:calc(4*var(--u))}:host .p99-comment-form>label.p99-field:first-of-type{flex:1 0 100%}:host .p99-comment-form>.p99-field>span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}:host .p99-panel .p99-comment-form textarea{min-height:calc(48*var(--u));height:calc(48*var(--u));padding:calc(14*var(--u)) calc(18*var(--u));border:0;border-radius:var(--d-r-card);background:var(--w-hover);font-size:calc(17*var(--u));transition:height var(--p99-motion-panel) var(--p99-ease-in-out)}:host .p99-panel .p99-comment-form textarea:focus,:host .p99-panel .p99-comment-form textarea:not(:placeholder-shown){height:calc(104*var(--u))}:host .p99-panel .p99-comment-form input[type=file]{width:calc(130*var(--u));color:transparent}:host .p99-comment-form>.p99-file-list:empty{display:none}:host .p99-comment-form>button[type=submit]{margin-left:auto}:host .p99-more-box{border-top:1.5px solid var(--w-line);padding-top:calc(6*var(--u))}:host .p99-more-box>summary{display:flex;align-items:center;gap:calc(12*var(--u));min-height:var(--touch);font:600 calc(18*var(--u)) var(--p99-font-text);cursor:pointer;list-style:none}:host .p99-more-box>summary::after{content:"";width:calc(7*var(--u));height:calc(7*var(--u));border:solid var(--w-muted);border-width:0 calc(2*var(--u)) calc(2*var(--u)) 0;transform:rotate(45deg);transition:transform var(--p99-motion-base) var(--p99-ease-in-out)}:host .p99-more-box[open]>summary::after{transform:rotate(225deg)}:host .p99-more-box{display:block}:host :is(.p99-field>span,.p99-check,.p99-kinds label,.p99-manage legend,fieldset.p99-verdicts label>span){font-size:calc(15*var(--u))}:host .p99-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(calc(130*var(--u)),1fr));gap:calc(16*var(--u)) calc(24*var(--u));margin:calc(6*var(--u)) 0 calc(8*var(--u))}:host .p99-fields div{min-width:0}:host .p99-fields dt{margin-bottom:calc(14*var(--u));color:var(--w-muted);font-size:calc(17*var(--u))}:host .p99-fields dd{display:flex;align-items:center;gap:calc(10*var(--u));margin:0;overflow:hidden;font:500 calc(18*var(--u)) var(--p99-font-text);white-space:nowrap;text-overflow:ellipsis}:host .p99-fields dd[data-none]{color:var(--w-muted)}:host .p99-field-status::before{content:"";flex:none;width:calc(18*var(--u));height:calc(18*var(--u));border-radius:50%;background:var(--w-blue)}:host .p99-field-status[data-lane=validating]::before{background:var(--w-red)}:host .p99-field-status[data-lane=done]::before{background:var(--w-green)}:host .p99-empty-body{margin:0;color:var(--w-muted);font-size:calc(18*var(--u))}@media (min-width:37.5em) and (min-height:31.25em){:host [data-view=item] .p99-view>.p99-body,:host [data-view=item]>.p99-body{font-size:calc(19*var(--u));line-height:1.55}}@media (min-width:37.5em) and (min-height:31.25em){:host .p99-head{position:absolute;top:calc(37*var(--u));right:calc(23*var(--u));z-index:3;min-height:0;padding:0;background:none}:host .p99-head .p99-by{position:fixed;left:calc(var(--card-x,0px) + 55*var(--u));top:calc(var(--card-y,0px) + 14*var(--u))}:host .p99-panel .p99-head .p99-x{width:calc(50*var(--u));height:calc(50*var(--u));min-height:calc(50*var(--u));font-size:calc(28*var(--u));color:var(--w-soft)}:host .p99-panel .p99-scroll{padding:calc(48*var(--u)) calc(55*var(--u)) calc(24*var(--u))}:host .p99-view{gap:0}:host .p99-body{max-width:none}:host [data-view=item] .p99-item-head{gap:0;padding:0}:host .p99-panel [data-view=item] .p99-labels{flex-wrap:wrap;gap:calc(12*var(--u)) calc(20*var(--u));min-height:calc(38*var(--u));margin:0;padding-right:calc(60*var(--u));color:var(--w-soft);font:500 calc(20*var(--u)) var(--p99-font-text)}:host [data-view=item] .p99-labels .p99-key{font:500 calc(20*var(--u)) var(--p99-font-text)}:host .p99-panel [data-view=item] .p99-labels .p99-copy,:host .p99-panel [data-view=item] .p99-labels .p99-kind{font:500 calc(17.5*var(--u))/calc(36*var(--u)) var(--p99-font-text)}:host .p99-field-project{font-size:calc(17.5*var(--u))}:host .p99-field-space{font-size:calc(14.5*var(--u));line-height:calc(26*var(--u))}:host .p99-panel [data-view=item] h2{margin:calc(24*var(--u)) 0 0;font:700 calc(41.25*var(--u))/1.16 var(--p99-font-text);letter-spacing:0}@media (max-width:101.5em),(max-aspect-ratio:6/5){:host .p99-panel [data-view=item] h2{font-size:calc(37.5*var(--u))}}:host .p99-panel .p99-fields{grid-template-columns:repeat(4,minmax(0,1fr));gap:0;margin:calc(30*var(--u)) 0 0}:host .p99-panel .p99-fields dt{margin:0 0 calc(12*var(--u));font:400 calc(17.5*var(--u))/calc(20*var(--u)) var(--p99-font-text)}:host .p99-panel .p99-fields dd{min-height:calc(40*var(--u));height:calc(40*var(--u));gap:calc(12*var(--u));font:500 calc(20*var(--u))/calc(40*var(--u)) var(--p99-font-text)}:host .p99-panel .p99-fields .p99-disc-i{width:calc(40*var(--u));height:calc(40*var(--u));font-size:calc(15*var(--u))}:host .p99-panel [data-view=item] h3{margin:calc(27*var(--u)) 0 0;font:600 calc(22.5*var(--u))/calc(28*var(--u)) var(--p99-font-text)}:host .p99-panel [data-view=item]>.p99-body,:host .p99-panel .p99-empty-body{margin:calc(18*var(--u)) 0 0;font:400 calc(17*var(--u))/1.55 var(--p99-font-text)}:host .p99-panel .p99-thread{margin:calc(16*var(--u)) 0 0;gap:calc(16*var(--u))}:host .p99-panel [data-view=item] .p99-comment{margin:0;padding:0}:host .p99-panel [data-view=item] .p99-comment .p99-meta .p99-disc-i{width:calc(26*var(--u));height:calc(26*var(--u));font-size:calc(11*var(--u))}:host .p99-panel [data-view=item] .p99-comment .p99-meta{margin:0;align-items:center;font-size:calc(15.5*var(--u));line-height:calc(26*var(--u))}:host .p99-panel [data-view=item] .p99-quote{margin-top:calc(6*var(--u));font-size:calc(14.5*var(--u))}:host .p99-panel .p99-event{padding:calc(10*var(--u)) calc(14*var(--u));font-size:calc(13.5*var(--u))}:host .p99-panel .p99-pill{font-size:calc(13.5*var(--u))}:host .p99-panel [data-view=item] .p99-comment .p99-meta b{font-size:calc(18*var(--u))}:host .p99-panel [data-view=item] .p99-comment .p99-body{margin:calc(4*var(--u)) 0 0;font-size:calc(17*var(--u));line-height:calc(25*var(--u))}:host .p99-panel [data-view=item] .p99-comment-form{margin-top:calc(20*var(--u))}:host .p99-panel .p99-comment-form textarea{font-size:calc(17*var(--u))}:host .p99-panel .p99-more-box{margin-top:calc(24*var(--u))}:host .p99-panel .p99-more-box>summary{font-size:calc(20*var(--u))}:host .p99-panel:has([data-view=item]){padding-bottom:calc(116*var(--u))}:host .p99-panel .p99-scroll::after{display:none}:host .p99-panel [data-view=item]{display:flex;flex-direction:column;min-height:100%}:host .p99-panel:has([data-view=item]) .p99-scroll{padding-bottom:0}:host .p99-panel [data-view=item]>.p99-comment-form{order:1;position:sticky;bottom:0;z-index:2;margin:auto calc(-55*var(--u)) 0;padding:calc(26*var(--u)) calc(55*var(--u)) calc(24*var(--u));background:var(--w-white)}:host .p99-panel [data-view=item]>.p99-comment-form::before{content:"";position:absolute;left:0;right:0;bottom:100%;height:calc(56*var(--u));background:linear-gradient(color-mix(in srgb,var(--w-white) 0%,transparent),var(--w-white));opacity:0;pointer-events:none;transition:opacity var(--p99-motion-base) var(--p99-ease-in-out)}:host .p99-panel .p99-scroll[data-trim]:not([data-end]) [data-view=item]>.p99-comment-form::before{opacity:1}:host .app-hints{position:absolute;left:calc(45*var(--u));right:calc(45*var(--u));bottom:calc(55*var(--u));z-index:3;display:none;align-items:center;flex-wrap:wrap;align-content:flex-start;box-sizing:border-box;column-gap:calc(8*var(--u));row-gap:calc(40*var(--u));height:calc(46*var(--u));padding:calc(12*var(--u)) calc(18*var(--u));overflow:hidden;white-space:nowrap;border-radius:var(--d-r-control);background:color-mix(in srgb,var(--w-hover) 55%,transparent);box-shadow:0 0 0 6px var(--w-white);color:var(--w-muted);font:400 calc(13*var(--u)) var(--p99-font-text)}:host .p99-panel:has([data-view=item])>.app-hints:not([hidden]){display:flex}}:host .p99-panel .p99-scroll[data-trim]::after{background:radial-gradient(farthest-side at 50% 100%,color-mix(in srgb,var(--w-ink) 16%,transparent),transparent) 50% 100%/100% calc(14*var(--u)) no-repeat}:host .p99-panel .p99-scroll[data-trim][data-end]::after{background:none}:host .app-hints span{display:inline-flex;align-items:center;gap:calc(5*var(--u))}:host .app-hints kbd{display:inline-grid;place-items:center;box-sizing:border-box;min-width:calc(22*var(--u));height:calc(22*var(--u));padding:0 calc(6*var(--u));border-radius:calc(6*var(--u));background:none;box-shadow:inset 0 0 0 1px var(--w-faint);color:var(--w-muted);font:600 calc(11*var(--u))/1 var(--p99-font-text)}@media (max-width:37.4375em),(max-height:31.1875em){:host .p99-panel{overflow-x:hidden}:host .p99-panel .p99-fields{grid-template-columns:minmax(0,1fr);gap:calc(4*var(--u));margin-top:calc(20*var(--u))}:host .p99-panel .p99-fields div{display:flex;align-items:center;justify-content:space-between;gap:calc(16*var(--u));min-height:var(--touch);border-bottom:1px solid var(--w-line)}:host .p99-panel .p99-fields div:last-child{border-bottom:0}:host .p99-panel .p99-fields dt{margin:0;flex:none}:host .p99-panel .p99-fields dd{justify-content:flex-end;min-width:0;text-align:right}:host .p99-fields dd{overflow-wrap:anywhere;white-space:normal}:host .p99-panel .p99-by{min-height:calc(40*var(--u));display:inline-flex;align-items:center}:host .p99-panel button,:host .p99-panel .p99-labels .p99-copy{min-height:calc(40*var(--u))}:host .p99-panel{top:auto;left:0;right:0;bottom:0;width:100vw;height:calc(100dvh - var(--p99-sheet-top,calc(96*var(--u))));max-height:calc(100dvh - var(--p99-sheet-top,calc(96*var(--u))));border-radius:var(--d-r-lane) var(--d-r-lane) 0 0;opacity:1;transform:translateY(calc(100% + 32*var(--u)));transition:transform 360ms ${SOFT}}:host .p99-panel.is-open:not(.is-dragging){transform:none;transition:transform 360ms ${SOFT}}:host .p99-scrim{-webkit-mask:linear-gradient(#000 0 0) 0 0/100% var(--p99-hole-top,0px) no-repeat,linear-gradient(#000 0 0) 0 100%/100% calc(100% - var(--p99-sheet-top,0px)) no-repeat;mask:linear-gradient(#000 0 0) 0 0/100% var(--p99-hole-top,0px) no-repeat,linear-gradient(#000 0 0) 0 100%/100% calc(100% - var(--p99-sheet-top,0px)) no-repeat;clip-path:polygon(0 0,100% 0,100% var(--p99-hole-top,0px),0 var(--p99-hole-top,0px),0 var(--p99-sheet-top,0px),100% var(--p99-sheet-top,0px),100% 100%,0 100%)}:host .app-hints{display:none}:host .p99-panel .p99-head{position:absolute;top:0;left:0;right:0;z-index:3;min-height:0;height:calc(22*var(--u));padding:0 0 0 calc(30*var(--u));background:none;pointer-events:none}:host .p99-panel .p99-head>*{pointer-events:auto}:host .p99-panel .p99-head .p99-x{position:absolute;top:calc(21*var(--u));right:calc(20*var(--u))}:host .p99-panel .p99-scroll{padding-top:calc(22*var(--u))}}:host :is([data-view=item],.p99-comment){container-type:inline-size}:host .p99-body{max-width:80ch}:host .p99-body>:is(pre,.p99-table){width:max-content;min-width:100%;max-width:100cqi}:host .p99-body :is(img,video){max-width:100cqi}:host .p99-files :is(img.p99-media,.p99-media img,video.p99-media){max-height:70vh}:host .p99-panel .p99-copy{min-height:calc(28*var(--u));font-size:var(--p99-text-xs)}:host .p99-copy-url{font:var(--p99-text-xs) var(--p99-font-mono);min-width:0;flex:1 1 16ch}@media (min-width:37.5em) and (min-height:31.25em){:host .p99-panel{opacity:1;transform:translate(var(--card-sx,100vw),var(--card-sy,0px));transition:transform 360ms ${SOFT} 120ms}:host .p99-panel.is-open{opacity:1;transform:none;transition:transform 360ms ${SOFT}}:host([data-wait]) .p99-panel.is-open{transform:translate(var(--card-sx,100vw),var(--card-sy,0px));transition:none}:host [data-view=item]{animation:none}:host .p99-panel .p99-comment-form input[type=file]{width:auto;height:calc(40*var(--u));min-height:calc(40*var(--u));font-size:0;line-height:calc(40*var(--u))}:host .p99-panel .p99-comment-form input[type=file]::file-selector-button{height:calc(40*var(--u));min-height:calc(40*var(--u));margin:0;padding:0 calc(20*var(--u));font:600 calc(17.5*var(--u))/1 var(--p99-font-text)}:host .p99-panel .p99-comment-form>button[type=submit]{height:calc(40*var(--u));min-height:calc(40*var(--u));padding:0 calc(22*var(--u));font:600 calc(17.5*var(--u))/1 var(--p99-font-text)}:host .p99-panel .p99-comment-form .p99-check{font:500 calc(17.5*var(--u))/1.3 var(--p99-font-text)}:host .p99-panel .p99-fields{column-gap:calc(20*var(--u))}:host .p99-panel .p99-scroll[data-trim]::after{background:none}:host .p99-panel .p99-fields dd>span:not(.p99-disc-i,.p99-face){min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}:host .p99-panel .p99-fields dd.p99-field-status{display:block;text-overflow:ellipsis}:host .p99-panel .p99-field-status::before{display:inline-block;margin-right:calc(12*var(--u));vertical-align:calc(-2*var(--u))}}:host .p99-panel .p99-by{display:none}:host .p99-panel .p99-scroll{-webkit-mask-image:linear-gradient(transparent calc(var(--top,0px) * .5),#000 var(--top,0px));mask-image:linear-gradient(transparent calc(var(--top,0px) * .5),#000 var(--top,0px))}:host :is([data-view=item],[data-view=peek]) .p99-labels .p99-kind{--k:var(--w-muted);border-color:color-mix(in srgb,var(--k) 40%,transparent);background:color-mix(in srgb,var(--k) 10%,transparent);color:light-dark(color-mix(in srgb,var(--k) 80%,#000),color-mix(in srgb,var(--k) 50%,#fff))}:host :is([data-view=item],[data-view=peek]) .p99-labels .p99-kind[data-kind=bug]{--k:var(--d-kind-bug)}:host :is([data-view=item],[data-view=peek]) .p99-labels .p99-kind[data-kind=question]{--k:var(--d-kind-question)}:host :is([data-view=item],[data-view=peek]) .p99-labels .p99-kind[data-kind=feature]{--k:var(--d-kind-feature)}:host :is([data-view=item],[data-view=peek]) .p99-labels .p99-kind[data-kind=improvement]{--k:var(--d-kind-improvement)}:host :is([data-view=item],[data-view=peek]) .p99-labels .p99-kind[data-kind=task]{--k:var(--d-kind-task)}:host :is([data-view=item],[data-view=peek]) .p99-labels .p99-kind[data-kind=video]{--k:var(--d-kind-video)}:host .p99-panel button[type=submit]{position:relative;isolation:isolate;overflow:hidden;border-color:transparent;background:var(--d-accent);color:var(--d-on-accent)}:host .p99-panel button[type=submit]::after{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;background:linear-gradient(105deg,transparent 30%,color-mix(in srgb,var(--d-on-accent) 26%,transparent) 50%,transparent 70%) 100% 0/250% 100% no-repeat;opacity:0;pointer-events:none;transition:opacity 420ms var(--p99-ease-in-out)}@media (hover:hover){:host .p99-panel button[type=submit]:not([disabled]):hover::after{opacity:.9;animation:p99-sheen-on var(--p99-sheen) var(--p99-ease-in-out) infinite}}:host .p99-panel button[type=submit]:not([disabled]):focus-visible::after{opacity:.9;animation:p99-sheen-on var(--p99-sheen) var(--p99-ease-in-out) infinite}:host .p99-panel button[type=submit]:not([disabled])[data-swept]::after{animation:p99-sheen-once .9s var(--p99-ease-in-out) both}:host .p99-panel button[type=submit][disabled]::after{animation:none;opacity:0}@media (hover:hover){:host .p99-panel button[type=submit]:not([disabled]):hover{border-color:transparent;background:var(--d-accent-hover);color:var(--d-on-accent)}}@keyframes p99-sheen-once{0%{opacity:0;background-position-x:100%}20%,80%{opacity:.9}100%{opacity:0;background-position-x:0%}}@media (min-width:37.5em) and (min-height:31.25em) and (max-height:56.1875em){:host .p99-panel:has([data-view=item]){padding-bottom:0}:host .p99-panel .p99-scroll{padding:calc(30*var(--u)) calc(55*var(--u)) calc(84*var(--u))}:host .p99-panel [data-view=item] .p99-labels{gap:calc(8*var(--u)) calc(16*var(--u))}:host .p99-panel [data-view=item] h2{margin-top:calc(12*var(--u));font-size:calc(32*var(--u))}:host .p99-panel .p99-fields{margin-top:calc(16*var(--u))}:host .p99-panel .p99-fields dt{margin-bottom:calc(4*var(--u))}:host .p99-panel [data-view=item] h3{margin-top:calc(18*var(--u))}:host .p99-panel [data-view=item]>.p99-body,:host .p99-panel .p99-empty-body{margin-top:calc(8*var(--u))}:host .p99-panel [data-view=item]>:is(.p99-discussion,.p99-thread){order:2}:host .p99-panel [data-view=item]>.p99-more-box{order:0}:host .p99-panel [data-view=item]>.p99-comment-form{order:1;position:static;margin:calc(18*var(--u)) 0 0;padding:0;max-height:calc(52*var(--u));overflow:hidden;background:none;transition:max-height var(--p99-motion-panel) var(--p99-ease-in-out)}:host .p99-panel [data-view=item]>.p99-comment-form:is(:focus-within,:has(textarea:not(:placeholder-shown)),:has(.p99-file-list li)){max-height:calc(420*var(--u))}:host .p99-panel [data-view=item]>.p99-comment-form::before{display:none}:host .app-hints{left:auto;right:calc(30*var(--u));bottom:calc(24*var(--u));height:auto;padding:calc(5*var(--u)) calc(10*var(--u));column-gap:0;font-size:calc(12*var(--u))}:host .app-hints>span:not([data-k="?"]){display:none}}@keyframes p99-sheen-on{from{background-position-x:100%}to{background-position-x:0%}}@media (min-width:37.5em) and (min-height:31.25em){:host .p99-panel [data-view=item][data-order=new]>.p99-discussion{order:0}:host .p99-panel [data-view=item][data-order=new]>.p99-comment-form{order:1;position:static;margin:calc(18*var(--u)) 0 0;padding:0;background:none}:host .p99-panel [data-view=item][data-order=new]>.p99-comment-form::before{display:none}:host .p99-panel [data-view=item][data-order=new]>.p99-thread{order:2}:host .p99-panel [data-view=item][data-order=new]>.p99-more-box{order:0}:host .p99-panel .p99-discussion .p99-order button{font-size:calc(14*var(--u))}}:host .p99-panel [data-view=item] .p99-labels{display:flex;flex-wrap:nowrap;align-items:center;gap:calc(10*var(--u));min-width:0;height:var(--touch);min-height:var(--touch);margin:0;padding-right:calc(52*var(--u));white-space:nowrap}:host .p99-panel [data-view=item] .p99-labels>*{flex:none}:host .p99-panel [data-view=item] .p99-labels .p99-key{font:600 calc(14*var(--u))/calc(24*var(--u)) var(--p99-font-text);color:var(--w-ink)}:host .p99-panel [data-view=item] .p99-labels :is(.p99-kind,.p99-field-project,.p99-field-space){box-sizing:border-box;display:inline-block;height:calc(24*var(--u));min-height:calc(24*var(--u));padding:0 calc(9*var(--u));border-radius:var(--d-r-chip);font:500 calc(11.5*var(--u))/calc(22*var(--u)) var(--p99-font-text)}:host .p99-panel [data-view=item] .p99-labels .p99-kind{border-width:1px}:host .p99-panel [data-view=item] .p99-labels :is(.p99-field-project,.p99-field-space){min-width:4ch;overflow:hidden;text-overflow:ellipsis}:host .p99-panel [data-view=item] .p99-labels .p99-copy{box-sizing:content-box;width:calc(24*var(--u));min-width:calc(24*var(--u));height:calc(24*var(--u));min-height:calc(24*var(--u));margin:calc(-10*var(--u)) calc(-6*var(--u));padding:calc(10*var(--u));background-clip:content-box}:host .p99-panel [data-view=item] .p99-labels .p99-copy svg{width:calc(18*var(--u));height:calc(18*var(--u))}@media (min-width:37.5em) and (min-height:31.25em){:host .p99-head{top:calc(45*var(--u));right:calc(45*var(--u))}:host .p99-panel .p99-fields{grid-template-columns:repeat(5,minmax(0,1fr))}}@media (min-width:37.5em) and (min-height:31.25em) and (max-height:56.1875em){:host .p99-head{top:calc(27*var(--u))}}@media (max-width:37.4375em),(max-height:31.1875em){:host .p99-panel .p99-head .p99-x{top:calc(24*var(--u))}:host .p99-panel [data-view=item] .p99-labels{gap:calc(8*var(--u));padding-right:calc(24*var(--u))}}:host .p99-panel .p99-where{display:flex;align-items:center;gap:calc(7*var(--u));box-sizing:border-box;min-width:0;height:calc(24*var(--u));margin:calc(10*var(--u)) 0 calc(-4*var(--u));padding-right:calc(56*var(--u));white-space:nowrap}:host .p99-panel .p99-where :is(.p99-field-project,.p99-field-space){flex:0 1 auto;display:block;min-width:3ch;height:auto;min-height:0;padding:0;border-radius:0;box-shadow:none;background:none;overflow:hidden;text-overflow:ellipsis;font:600 calc(11.5*var(--u))/calc(17*var(--u)) var(--p99-font-text)}:host .p99-where-dot{flex:none;width:calc(3*var(--u));height:calc(3*var(--u));border-radius:50%;background:color-mix(in srgb,var(--w-muted) 60%,transparent)}:host .p99-where-rule{flex:1 1 0;min-width:calc(16*var(--u));height:1px;background:var(--p99-rule)}:host .p99-panel .p99-fields dd.p99-field-owner{overflow:visible}:host .p99-field-owner .p99-picker{flex:1 1 auto;min-width:0}:host .p99-field-owner .p99-picker>label{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}:host .p99-panel .p99-field-owner .p99-combo>input{box-sizing:border-box;width:100%;height:calc(40*var(--u));min-height:calc(40*var(--u));padding:0 calc(30*var(--u)) 0 calc(12*var(--u));border:1px solid var(--w-line);border-radius:var(--d-r-card);background-color:transparent;color:var(--w-ink);font:inherit;text-overflow:ellipsis}:host .p99-field-owner .p99-listbox{min-width:calc(240*var(--u));right:auto}:host .p99-panel .p99-fields{display:flex;flex-wrap:wrap;align-items:center;gap:calc(4*var(--u)) calc(18*var(--u));margin:calc(12*var(--u)) 0 0}:host .p99-panel .p99-fields div{display:flex;align-items:center;justify-content:flex-start;gap:calc(6*var(--u));min-width:0;min-height:calc(25*var(--u));border:0}:host .p99-panel .p99-fields dt{flex:none;margin:0;color:var(--w-muted);font:500 calc(10.5*var(--u))/calc(15*var(--u)) var(--p99-font-text)}:host .p99-panel .p99-fields dd{display:flex;align-items:center;justify-content:flex-start;gap:calc(6*var(--u));min-width:0;height:auto;min-height:0;margin:0;overflow:visible;text-align:left;white-space:nowrap;font:500 calc(12.5*var(--u))/calc(18*var(--u)) var(--p99-font-text)}:host .p99-panel .p99-fields .p99-disc-i{width:calc(16*var(--u));height:calc(16*var(--u));font-size:calc(8*var(--u))}:host .p99-panel .p99-fields dd.p99-field-status{display:flex}:host .p99-panel .p99-fields .p99-field-status::before{display:block;width:calc(9*var(--u));height:calc(9*var(--u));margin:0}:host .p99-panel .p99-field-owner .p99-picker{flex:0 1 auto}:host .p99-panel .p99-field-owner .p99-combo>input{width:auto;min-width:8ch;max-width:24ch;field-sizing:content;height:calc(26*var(--u));min-height:calc(26*var(--u));padding:0 calc(24*var(--u)) 0 calc(8*var(--u));border-radius:var(--d-r-chip);background-position:calc(100% - 14*var(--u)) 50%,calc(100% - 9*var(--u)) 50%;font:500 calc(14*var(--u))/calc(24*var(--u)) var(--p99-font-text)}@media (max-width:37.4375em),(max-height:31.1875em){:host .p99-panel .p99-fields{gap:calc(2*var(--u)) calc(8*var(--u))}:host .p99-panel .p99-fields div{gap:calc(4*var(--u))}:host .p99-panel .p99-fields dt{font-size:calc(10*var(--u))}:host .p99-panel .p99-fields dd,:host .p99-panel .p99-fields :is(.p99-due-day,.p99-due-in){font-size:calc(12.5*var(--u))}:host .p99-panel .p99-fields .p99-due-day{padding-inline:calc(7*var(--u))}:host .p99-panel .p99-field-owner .p99-combo>input{max-width:15ch;padding:0 calc(20*var(--u)) 0 calc(6*var(--u));background-position:calc(100% - 12*var(--u)) 50%,calc(100% - 7*var(--u)) 50%;font-size:calc(12.5*var(--u))}}:host .p99-panel .p99-fields :is(.p99-due-day,.p99-due-in,.p99-due-clear){min-height:calc(24*var(--u));height:calc(24*var(--u));padding-block:0;font:500 calc(12.5*var(--u))/calc(22*var(--u)) var(--p99-font-text)}:host .p99-panel .p99-fields .p99-due-day{padding-inline:calc(10*var(--u))}:host .p99-panel .p99-fields .p99-due-day[disabled]{padding:0}:host .p99-panel .p99-fields .p99-due-clear{width:calc(24*var(--u));min-width:calc(24*var(--u));padding:0}:host .p99-panel{--in:calc(16*var(--u))}:host .p99-panel .p99-head .p99-x{top:var(--in);right:var(--in);width:var(--touch);height:var(--touch);min-height:var(--touch)}:host .p99-panel [data-view=item] .p99-item-head{position:sticky;top:0;z-index:2;margin:0 calc(var(--in) * -1);padding:0 var(--in) calc(8*var(--u));background:var(--w-white)}:host .p99-panel .p99-where{margin:0}:host .p99-panel [data-view=item] .p99-labels{gap:calc(6*var(--u));height:calc(32*var(--u));min-height:calc(32*var(--u))}:host .p99-panel [data-view=item] .p99-labels .p99-copy{margin:calc(-10*var(--u)) calc(-6*var(--u))}:host .p99-panel [data-view=item] .p99-labels .p99-kind-pick{width:auto;padding:0 calc(8*var(--u)) 0 calc(13*var(--u));gap:calc(4*var(--u));background-image:none;cursor:pointer}:host .p99-labels .p99-kind-pick .p99-dd-chev{color:currentColor;opacity:.7}:host .p99-panel [data-view=item] .p99-labels .p99-status{display:none}:host .p99-marks{display:inline-flex;gap:calc(2*var(--u));margin-left:calc(4*var(--u));padding:calc(2*var(--u));border-radius:var(--d-r-control);background:var(--w-hover)}:host .p99-panel .p99-marks button{display:grid;place-items:center;width:calc(24*var(--u));min-width:calc(24*var(--u));height:calc(24*var(--u));min-height:calc(24*var(--u));padding:0;border:0;border-radius:var(--d-r-chip);background:none}:host .p99-panel .p99-labels .p99-more{width:calc(28*var(--u));min-width:calc(28*var(--u));height:calc(28*var(--u));min-height:calc(28*var(--u));padding:0;border:0;border-radius:var(--d-r-chip);background:none;color:var(--w-soft);font:700 calc(16*var(--u))/1 var(--p99-font-text)}:host .p99-panel .p99-labels .p99-more[aria-expanded=true]{background:var(--w-hover)}:host .p99-why{display:flex;gap:calc(8*var(--u));margin:calc(6*var(--u)) 0 0}:host .p99-why[hidden]{display:none}:host .p99-why input{flex:1;min-width:0;height:calc(32*var(--u));min-height:calc(32*var(--u));font-size:calc(14*var(--u))}:host .p99-panel .p99-why button{height:calc(32*var(--u));min-height:calc(32*var(--u));padding:0 calc(14*var(--u));font:600 calc(14*var(--u))/1 var(--p99-font-text)}:host .p99-panel [data-view=item] h2#p99-title{position:relative;margin:calc(4*var(--u)) 0 0;padding-right:calc(32*var(--u));font:700 calc(28*var(--u))/1.16 var(--p99-font-text)}:host .p99-panel #p99-title .p99-title-field{box-sizing:border-box;display:block;width:100%;min-height:0;margin:0;padding:0;border:0;border-radius:0;outline:0;box-shadow:inset 0 -2px 0 var(--w-blue);background:none;color:inherit;font:inherit;letter-spacing:inherit;resize:none;field-sizing:content;overflow:hidden}:host .p99-pencil{display:inline-grid;place-items:center;width:calc(24*var(--u));min-width:calc(24*var(--u));height:calc(24*var(--u));min-height:calc(24*var(--u));padding:0;border:0;border-radius:var(--d-r-chip);background:none;color:var(--w-muted);vertical-align:middle}:host .p99-pencil svg{width:calc(15*var(--u));height:calc(15*var(--u))}:host .p99-panel .p99-labels .p99-more{display:inline-grid;place-items:center}:host .p99-more svg{width:calc(20*var(--u));height:calc(20*var(--u))}:host .p99-pencil:hover{color:var(--w-blue);background:var(--w-hover)}:host .p99-panel .p99-title-edit{position:absolute;right:0;bottom:calc(4*var(--u));opacity:0;transition:opacity var(--p99-motion-base) var(--p99-ease-in-out)}:host #p99-title:hover .p99-title-edit,:host .p99-title-edit:focus-visible{opacity:1}@media (hover:none){:host .p99-panel .p99-title-edit{opacity:1}}:host .p99-menu{position:absolute;left:var(--in);top:calc(var(--in) + 70*var(--u));z-index:4;display:grid;gap:calc(14*var(--u));box-sizing:border-box;width:min(420*var(--u),calc(100% - 2 * var(--in)));max-height:60vh;overflow:auto;padding:calc(16*var(--u));border-radius:var(--d-r-menu);background:var(--w-white);box-shadow:0 18px 50px -10px color-mix(in srgb,var(--w-ink) 30%,transparent),0 0 0 1px var(--w-line)}:host .p99-menu[hidden]{display:none}:host .p99-menu h3{margin:0;font:600 calc(14*var(--u))/calc(20*var(--u)) var(--p99-font-text)}:host .p99-menu :is(.p99-links,.p99-dup){margin:0;padding:0;border:0}:host .p99-menu .p99-delete{margin:0;padding:calc(14*var(--u)) calc(16*var(--u)) calc(16*var(--u));border-radius:var(--d-r-menu);overflow-wrap:anywhere}:host .p99-menu .p99-delete>*{min-width:0;max-width:100%}:host .p99-panel .p99-menu .p99-delete h3{margin:0!important}:host .p99-panel .p99-menu .p99-delete .p99-danger{margin-top:calc(4*var(--u))!important}:host .p99-panel .p99-menu input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]){box-sizing:border-box;width:100%;height:calc(32*var(--u))!important;min-height:0!important;padding:0 calc(14*var(--u))!important;border:1px solid var(--w-line)!important;border-radius:var(--d-r-control)!important;background-color:transparent;font-size:calc(14*var(--u))!important}:host .p99-panel .p99-menu input[role=combobox]:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]){padding-right:calc(34*var(--u))!important}:host .p99-panel .p99-menu input:focus{border-color:var(--w-blue)!important}:host .p99-fold{position:absolute;left:var(--in);right:var(--in);top:100%;display:flex;align-items:center;gap:calc(10*var(--u));box-sizing:border-box;height:calc(34*var(--u));min-height:calc(34*var(--u));margin:0;padding:0 calc(12*var(--u));border:0;border-radius:var(--d-r-control);background:var(--w-white);box-shadow:inset 0 0 0 1px var(--w-line),0 6px 0 var(--w-white);color:var(--w-soft);font:500 calc(13*var(--u))/1 var(--p99-font-text);text-align:left;cursor:pointer;animation:p99-fold-in 220ms var(--p99-ease-in-out)}:host .p99-fold[hidden]{display:none}:host .p99-fold b{flex:none;color:var(--w-ink);font-weight:600}:host .p99-fold span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}:host .p99-fold kbd{flex:none;display:grid;place-items:center;min-width:calc(20*var(--u));height:calc(20*var(--u));border-radius:calc(5*var(--u));box-shadow:inset 0 0 0 1px var(--w-faint);font:600 calc(11*var(--u))/1 var(--p99-font-text)}@keyframes p99-fold-in{from{opacity:0;translate:0 calc(-6*var(--u))}to{opacity:1;translate:0 0}}:host .p99-panel .p99-fields{margin:calc(6*var(--u)) 0 0}:host .p99-panel [data-view=item] h3{display:flex;align-items:center;gap:calc(8*var(--u));margin:calc(16*var(--u)) 0 0;font:600 calc(14.5*var(--u))/calc(20*var(--u)) var(--p99-font-text)}:host .p99-panel [data-view=item] h3 .p99-count{color:var(--w-muted);font:500 calc(12*var(--u))/calc(20*var(--u)) var(--p99-font-text)}:host .p99-panel [data-view=item] .p99-discussion .p99-count{flex:1}:host .p99-panel [data-view=item]>.p99-body,:host .p99-panel .p99-empty-body{margin-top:calc(8*var(--u))}:host .p99-panel .p99-discussion .p99-order button{min-height:calc(20*var(--u));height:calc(20*var(--u));padding:0 calc(9*var(--u));font-size:calc(11*var(--u))}:host .p99-panel .p99-link-list{margin:calc(10*var(--u)) 0 0;padding:0;list-style:none;font-size:calc(14*var(--u))}:host .p99-details-attach{display:flex;align-items:center;gap:calc(12*var(--u));margin:calc(10*var(--u)) 0 0}:host .p99-attach{position:relative;display:inline-flex;align-items:center;gap:calc(6*var(--u));height:calc(28*var(--u));padding:0 calc(14*var(--u));border-radius:var(--d-r-control);box-shadow:inset 0 0 0 1px var(--w-line);color:var(--w-soft);font:500 calc(12*var(--u))/1 var(--p99-font-text);cursor:pointer}:host .p99-attach::before{content:"+";font-weight:700}:host .p99-attach:hover{color:var(--w-blue)}:host .p99-attach input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}:host .p99-body-edit{display:grid;gap:calc(8*var(--u));margin:calc(10*var(--u)) 0 0}:host .p99-body-edit textarea{min-height:calc(18em + 28*var(--u));font:400 calc(16*var(--u))/1.5 var(--p99-font-text)}:host .p99-body-edit-do{display:flex;justify-content:flex-end;gap:calc(8*var(--u));margin:0}:host .p99-panel .p99-event{display:flex;flex-wrap:wrap;align-items:center;gap:calc(4*var(--u)) calc(10*var(--u));padding:calc(6*var(--u)) calc(12*var(--u))}:host .p99-panel .p99-event :is(.p99-event-head,.p99-pills){margin:0}@media (min-width:37.5em) and (min-height:31.25em){:host .p99-panel{--in:calc(28*var(--u));border-radius:var(--d-r-lane) var(--d-r-lane) 0 0}:host .p99-head{top:var(--in);right:var(--in)}:host .p99-panel .p99-head .p99-x{width:var(--touch);height:var(--touch);min-height:var(--touch);font-size:calc(24*var(--u))}:host .p99-panel .p99-scroll,:host .p99-panel:has([data-view=item]) .p99-scroll{padding:0 var(--in);-webkit-mask-image:none;mask-image:none}:host .p99-panel [data-view=item] .p99-item-head{padding-top:calc(var(--in) + 10*var(--u))}:host .p99-panel:has([data-view=item]){padding-bottom:calc(var(--in) + 44*var(--u))}:host .p99-panel [data-view=item]>.p99-comment-form{margin:auto calc(var(--in) * -1) 0;padding:calc(16*var(--u)) var(--in) calc(12*var(--u))}:host .app-hints{left:var(--in);right:var(--in);bottom:var(--in);height:calc(34*var(--u));padding:calc(6*var(--u)) calc(14*var(--u))}:host .p99-panel [data-view=item] .p99-labels{padding-right:0}}@media (min-width:37.5em) and (min-height:31.25em) and (max-height:56.1875em){:host .p99-head{top:var(--in)}:host .p99-panel:has([data-view=item]){padding-bottom:0}:host .p99-panel .p99-scroll,:host .p99-panel:has([data-view=item]) .p99-scroll{padding:0 var(--in) calc(var(--in) + 40*var(--u))}:host .p99-panel [data-view=item] h2#p99-title{font-size:calc(24.5*var(--u))}:host .p99-panel [data-view=item]>.p99-comment-form{margin:calc(16*var(--u)) 0 0;padding:0}:host .app-hints{left:auto;right:var(--in);bottom:var(--in);height:auto}}@media (max-width:37.4375em),(max-height:31.1875em){:host .p99-panel [data-view=item] .p99-item-head{padding-top:calc(4*var(--u))}:host .p99-panel [data-view=item] h2#p99-title{font-size:calc(24*var(--u))}:host .p99-panel [data-view=item] .p99-labels{padding-right:calc(44*var(--u))}}@media (max-width:19em){:host .p99-panel [data-view=item] .p99-labels{flex-wrap:wrap;height:auto;padding-right:0}}@media (max-width:21.8em){:host .p99-panel [data-view=item] .p99-discussion{flex-wrap:wrap}:host .p99-panel [data-view=item] .p99-discussion>span{flex:none}:host .p99-panel [data-view=item] :is(.p99-facts,.p99-due,.p99-facts>*){flex-wrap:wrap;max-width:100%}}`;
export const DRAWER = `:host .p99-panel.p99-panel{position:fixed;inset:0 0 0 auto;top:0;right:0;bottom:0;left:auto;width:min(100vw,480*var(--u));height:100vh;height:100dvh;max-height:none;margin:0;border-radius:0;opacity:1;background:var(--d-panel,var(--w-white));box-shadow:-18px 0 48px -20px rgba(0,0,0,.35),-1px 0 0 var(--d-hair,var(--p99-rule));overflow:hidden;--in:calc(24*var(--u));padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right);transform:translateX(calc(100% + 32*var(--u)));transition:transform 240ms cubic-bezier(.22,.61,.36,1);will-change:transform}
:host .p99-panel.p99-panel.is-open,:host([data-wait]) .p99-panel.p99-panel.is-open{transform:none;transition:transform 240ms cubic-bezier(.22,.61,.36,1)}
:host .p99-panel.p99-panel::before{content:"";position:absolute;left:0;right:0;top:0;height:calc(4*var(--u));background:var(--card-tint,transparent);z-index:3}
:host .p99-panel.p99-panel .p99-head{padding:calc(16*var(--u)) var(--in) calc(4*var(--u))}
:host .p99-panel.p99-panel .p99-scroll{padding-inline:var(--in);padding-bottom:calc(16*var(--u) + env(safe-area-inset-bottom))}
:host .p99-panel.p99-panel [data-view=item] h2#p99-title,:host .p99-panel.p99-panel [data-view=item] h2{font:700 calc(22*var(--u))/1.22 var(--p99-font-text);margin-top:calc(6*var(--u));overflow-wrap:anywhere}
:host .p99-panel.p99-panel [data-view=item]>.p99-body,:host .p99-panel.p99-panel [data-view=item] .p99-view>.p99-body,:host .p99-panel.p99-panel .p99-empty-body{font:400 calc(14.5*var(--u))/1.55 var(--p99-font-text)}
:host .p99-panel.p99-panel [data-view=item] .p99-comment .p99-meta b{font-size:calc(14*var(--u))}
:host .p99-panel.p99-panel [data-view=item] .p99-comment .p99-meta{font-size:calc(12.5*var(--u));gap:calc(8*var(--u))}
:host .p99-panel.p99-panel [data-view=item] .p99-comment .p99-body{font-size:calc(14.5*var(--u));line-height:1.5}
:host .p99-panel.p99-panel .p99-comment-form textarea{font-size:calc(16*var(--u));min-height:var(--touch);height:var(--touch);padding:calc(11*var(--u)) calc(14*var(--u));border-radius:var(--d-r-card)}
:host .p99-panel.p99-panel .p99-comment-form textarea:is(:focus,:not(:placeholder-shown)){height:calc(96*var(--u))}
@media (hover:hover) and (pointer:fine){:host .p99-panel.p99-panel .p99-comment-form .p99-send>textarea:is(:focus,:not(:placeholder-shown)){padding-bottom:calc(32*var(--u))}:host .p99-panel.p99-panel .p99-comment-form .p99-send:not(:has(>textarea:is(:focus,:not(:placeholder-shown))))>.p99-send-hint{opacity:0}}
:host .p99-panel.p99-panel .p99-comment-form input[type=file]::file-selector-button,:host .p99-panel.p99-panel .p99-comment-form>button[type=submit]{height:calc(36*var(--u));min-height:calc(36*var(--u));padding:0 calc(14*var(--u));font:600 calc(13.5*var(--u))/1 var(--p99-font-text)}
:host .p99-panel.p99-panel .p99-comment-form input[type=file]{height:calc(36*var(--u));min-height:calc(36*var(--u))}
:host .p99-panel.p99-panel .p99-comment-form .p99-check{font:500 calc(13*var(--u))/1.3 var(--p99-font-text)}
:host .p99-panel.p99-panel .p99-comment-form{gap:calc(8*var(--u)) calc(10*var(--u));max-height:none}
:host .p99-panel.p99-panel .p99-more-box>summary{font-size:calc(15*var(--u))}
:host .p99-panel.p99-panel:has([data-view=item])>.app-hints{display:none}
:host .p99-person-name{margin-left:calc(6*var(--u));color:var(--w-muted);font-weight:400}
:host .p99-scrim{position:fixed;inset:0;background:var(--d-scrim,rgba(0,0,0,.35));opacity:0;transition:opacity 200ms cubic-bezier(.22,.61,.36,1);pointer-events:none}
@media (min-width:43.75em) and (max-width:74.9988em){:host .p99-panel.p99-panel{width:max(420*var(--u),60vw)}:host .p99-scrim:not([hidden]){opacity:1;pointer-events:auto}}
@media (max-width:43.7488em){:host .p99-panel.p99-panel{width:100vw;box-shadow:none;--in:calc(16*var(--u));padding-left:env(safe-area-inset-left)}:host .p99-panel.p99-panel{height:calc(100dvh - var(--kb,0px))}}
:host(.front-host) .p99-panel.p99-panel.p99-panel{top:var(--ribbon-at,0px);height:calc(100dvh - var(--ribbon-at,0px) - var(--kb,0px))}
@media (pointer:coarse){:host .p99-panel.p99-panel :is(button,summary,[role=button]){min-height:var(--touch)}:host .p99-panel.p99-panel .p99-head .p99-x{min-width:var(--touch)}}
`;
export function digits(input, done) {
  const box = document.createElement("span");
  box.className = "app-digits";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "code, six digits");
  if (input.parentNode) input.parentNode.insertBefore(box, input);
  const cells = Array.from({ length: 6 }, (_, i) => {
    const cell = document.createElement("input");
    cell.className = "app-digit";
    cell.inputMode = "numeric";
    cell.autocomplete = i === 0 ? "one-time-code" : "off";
    cell.setAttribute("aria-label", `digit ${i + 1} of 6`);
    cell.setAttribute("enterkeyhint", "go");
    cell.spellcheck = false;
    return cell;
  });
  box.append(...cells, input);
  input.removeAttribute("maxlength");
  input.removeAttribute("pattern");
  input.removeAttribute("required");
  input.setAttribute("inputmode", "numeric");
  input.setAttribute("autocomplete", "one-time-code");
  input.setAttribute("tabindex", "-1");
  input.setAttribute("aria-hidden", "true");
  input.classList.add("app-digits-real");
  let quiet = false, sent = "";
  const value = () => cells.map((c) => c.value).join("");
  const at = (i) => cells[Math.max(0, Math.min(5, i))];
  const publish = () => {
    const v = value();
    if (input.value !== v) {
      input.value = v;
      quiet = true;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      quiet = false;
    }
    box.classList.toggle("full", v.length === 6);
    if (v.length === 6 && /^\d{6}$/.test(v) && v !== sent) {
      sent = v;
      if (done) done();
    }
    if (v.length < 6) sent = "";
  };
  const fill = (from, text) => {
    const got = String(text || "").replace(/\D/g, "");
    if (!got) return false;
    const start = got.length >= 6 ? 0 : from;
    const take = got.slice(0, 6 - start);
    for (let k = 0; k < take.length; k++) cells[start + k].value = take[k];
    if (got.length >= 6) for (let k = take.length; k < 6; k++) cells[k].value = "";
    if (input.getAttribute("aria-invalid") === "true") input.removeAttribute("aria-invalid");
    at(start + take.length).focus({ preventScroll: true });
    publish();
    return true;
  };
  const clear = () => {
    cells.forEach((c) => { c.value = ""; });
    sent = "";
    publish();
  };
  const sync = () => {
    const v = String(input.value || "").replace(/\D/g, "").slice(0, 6);
    if (v === value()) return;
    cells.forEach((c, k) => { c.value = v[k] || ""; });
    publish();
  };
  cells.forEach((cell, i) => {
    cell.addEventListener("focus", () => { box.classList.add("on"); requestAnimationFrame(() => { try { cell.select(); } catch (x) {} }); });
    cell.addEventListener("blur", () => box.classList.remove("on"));
    cell.addEventListener("beforeinput", (e) => {
      if (e.inputType === "insertText" && e.data && e.data.length === 1) {
        e.preventDefault();
        if (!/\d/.test(e.data)) return;
        cell.value = e.data;
        if (input.getAttribute("aria-invalid") === "true") input.removeAttribute("aria-invalid");
        if (i < 5) cells[i + 1].focus({ preventScroll: true });
        publish();
      }
    });
    cell.addEventListener("input", () => {
      const raw = cell.value;
      if (raw.length > 1 || /\D/.test(raw)) {
        cell.value = "";
        if (!fill(i, raw)) publish();
        return;
      }
      if (raw && i < 5) cells[i + 1].focus({ preventScroll: true });
      publish();
    });
    cell.addEventListener("paste", (e) => {
      const text = e.clipboardData ? e.clipboardData.getData("text") : "";
      e.preventDefault();
      fill(i, text);
    });
    cell.addEventListener("keydown", (e) => {
      if (e.key === "Backspace" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (cell.value) cell.value = "";
        else if (i > 0) { cells[i - 1].value = ""; cells[i - 1].focus({ preventScroll: true }); }
        publish();
      } else if (e.key === "Delete") {
        e.preventDefault();
        cell.value = "";
        publish();
      } else if (e.key === "ArrowLeft" && i > 0) {
        e.preventDefault();
        cells[i - 1].focus({ preventScroll: true });
      } else if (e.key === "ArrowRight" && i < 5) {
        e.preventDefault();
        cells[i + 1].focus({ preventScroll: true });
      } else if (e.key === "Home") {
        e.preventDefault();
        cells[0].focus({ preventScroll: true });
      } else if (e.key === "End") {
        e.preventDefault();
        cells[5].focus({ preventScroll: true });
      }
    });
  });
  input.addEventListener("input", () => { if (!quiet && !fill(0, input.value)) sync(); });
  input.addEventListener("focus", () => {
    sync();
    const v = value();
    at(v.length).focus({ preventScroll: true });
  });
  new MutationObserver(() => {
    const bad = input.getAttribute("aria-invalid") === "true";
    box.toggleAttribute("data-invalid", bad);
    if (!bad) return;
    box.classList.remove("shake");
    void box.offsetWidth;
    box.classList.add("shake");
    clear();
    cells[0].focus({ preventScroll: true });
  }).observe(input, { attributes: true, attributeFilter: ["aria-invalid"] });
  box.addEventListener("animationend", () => box.classList.remove("shake"));
  box.clear = () => { input.value = ""; clear(); };
  box.clear();
  return box;
}
export function wipe() {
  for (const b of document.querySelectorAll(".app-secret")) if (b.forget) b.forget();
  for (const b of document.querySelectorAll(".app-digits")) if (b.clear) b.clear();
}
export function stillIn(field) {
  return field.getRootNode().activeElement === field;
}
const DRAFTS = "p99:drafts";
const drafted = new Map();
try { for (const [id, d] of Object.entries(JSON.parse(sessionStorage.getItem(DRAFTS) || "{}"))) if (d && typeof d === "object") drafted.set(id, d); } catch (x) {}
export const drafts = {
  get: (id) => drafted.get(id) || {},
  put(id, change) {
    const d = Object.assign({}, drafted.get(id), change);
    for (const k of Object.keys(d)) if (d[k] === undefined) delete d[k];
    if (Object.keys(d).length) drafted.set(id, d);
    else drafted.delete(id);
    try {
      if (drafted.size) sessionStorage.setItem(DRAFTS, JSON.stringify(Object.fromEntries(drafted), (k, v) => (k === "files" ? undefined : v)));
      else sessionStorage.removeItem(DRAFTS);
    } catch (x) {}
  },
  drop() {
    drafted.clear();
    try { sessionStorage.removeItem(DRAFTS); } catch (x) {}
  },
};
const EYE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.9 5.2A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-2.6 3.6M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.9 0 3.6-.6 5-1.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';
export function secret(input, what) {
  const name = what || "code";
  const box = document.createElement("span");
  box.className = "app-secret";
  if (input.parentNode) input.parentNode.insertBefore(box, input);
  input.type = "password";
  if (!input.getAttribute("autocomplete")) input.setAttribute("autocomplete", "current-password");
  input.setAttribute("spellcheck", "false");
  input.setAttribute("autocapitalize", "off");
  input.setAttribute("autocorrect", "off");
  const eye = document.createElement("button");
  eye.type = "button";
  eye.className = "app-eye";
  const paint = () => {
    const shown = input.type === "text";
    eye.innerHTML = shown ? EYE_OFF : EYE;
    eye.setAttribute("aria-label", (shown ? "Hide " : "Show ") + name);
    eye.setAttribute("aria-pressed", String(shown));
    box.classList.toggle("shown", shown);
  };
  eye.addEventListener("pointerdown", (e) => e.preventDefault());
  eye.addEventListener("click", () => {
    const at = [input.selectionStart, input.selectionEnd];
    input.type = input.type === "password" ? "text" : "password";
    paint();
    input.focus({ preventScroll: true });
    try { input.setSelectionRange(at[0], at[1]); } catch (x) {}
  });
  box.append(input, eye);
  box.hide = () => { input.type = "password"; paint(); };
  box.forget = () => { input.value = ""; box.hide(); };
  box.forget();
  return box;
}
const SWEEP = 2400;
const APP_M = "p99:app-m";
let busyOn = false, busyWait = 0, busyEnd = 0, busyAt = 0, held = false, flying = 0, heard = 0;
export function busy(on) {
  held = !!on;
  glow(held || flying > 0);
}
export function flight(p) {
  flying++;
  glow(true);
  const end = () => { flying--; glow(held || flying > 0); };
  Promise.resolve(p).then(end, end);
  return p;
}
export function tracked(to) {
  const settle = () => requestAnimationFrame(() => { if (!--heard) { flying--; glow(held || flying > 0); } });
  return Object.assign({}, to, { event: (ev) => {
    if (!heard++) { flying++; glow(true); }
    const r = to.event(ev);
    Promise.resolve(r).then(settle, settle);
    return r;
  } });
}
export const PRESS_SHOW = 150;
export const PRESS_HOLD = 300;
export const PRESS_LIMIT = 30000;
export const PRESS_CSS = `[data-busy]{cursor:progress!important;opacity:1!important;pointer-events:none}
[data-busy=on] .p99-press-t{background:linear-gradient(90deg,color-mix(in srgb,currentColor 55%,transparent) 0 38%,currentColor 50%,color-mix(in srgb,currentColor 55%,transparent) 62% 100%) 100% 0/300% 100% no-repeat;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;animation:p99-press 1.2s cubic-bezier(.45,0,.55,1) infinite}
[data-busy=on] .p99-press-t{position:relative}
[data-busy=on] .p99-press-t::after{content:"";position:absolute;left:0;top:calc(100% + 2*var(--u));width:max(10*var(--u),30%);height:calc(2*var(--u));border-radius:1px;background:currentColor;opacity:.85;-webkit-text-fill-color:currentColor;animation:p99-press-bar .6s ease-in-out infinite alternate}
@keyframes p99-press-bar{from{left:0}to{left:calc(100% - max(10*var(--u),30%))}}
[data-busy=on] :is(svg,img,canvas,.p99-press-i){animation:p99-breathe .6s cubic-bezier(.45,0,.55,1) infinite alternate}
@keyframes p99-press{from{background-position:100% 0}to{background-position:0 0}}
@keyframes p99-breathe{from{opacity:1}to{opacity:.4}}
@media (prefers-reduced-motion:reduce){[data-busy=on] .p99-press-t{background:none;-webkit-text-fill-color:currentColor;opacity:.7;animation:none}[data-busy=on] .p99-press-t::after{width:100%;animation:none}[data-busy=on] :is(svg,img,canvas,.p99-press-i){opacity:.5;animation:none}}`;
const PRESS_SHEETS = new WeakSet();
let pressSheet = null;
function pressStyle(root) {
  if (!root || PRESS_SHEETS.has(root) || !("adoptedStyleSheets" in root)) return;
  PRESS_SHEETS.add(root);
  try {
    if (!pressSheet) {
      pressSheet = new CSSStyleSheet();
      pressSheet.replaceSync(PRESS_CSS);
    }
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, pressSheet];
  } catch (e) {}
}
function pressLabel(el) {
  const made = [], marked = [];
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType === 3 && n.data.trim()) {
      const s = document.createElement("span");
      s.className = "p99-press-t";
      n.replaceWith(s);
      s.append(n);
      made.push(s);
    } else if (n.nodeType === 1 && !n.matches("svg,img,canvas,input") && n.textContent.trim()) {
      n.classList.add("p99-press-t");
      marked.push(n);
    }
  }
  return () => {
    for (const s of made) if (s.parentNode === el) s.replaceWith(...s.childNodes);
    for (const n of marked) n.classList.remove("p99-press-t");
  };
}
export function pressed(el) {
  return !!(el && el.p99Pressing);
}
export function pressing(el, run, limit = PRESS_LIMIT) {
  if (!el) return Promise.resolve().then(run);
  const control = el.tagName === "LABEL" && el.control ? el.control : el;
  const native = "disabled" in control;
  if (el.p99Pressing || (native ? control.disabled : el.getAttribute("aria-disabled") === "true")) return null;
  el.p99Pressing = true;
  pressStyle(el.getRootNode ? el.getRootNode() : null);
  const was = { disabled: control.disabled, width: el.style.width };
  const w = el.getBoundingClientRect ? el.getBoundingClientRect().width : 0;
  if (w) el.style.width = w + "px";
  if (native) control.disabled = true;
  if (control !== el || !native) el.setAttribute("aria-disabled", "true");
  el.setAttribute("aria-busy", "true");
  el.setAttribute("data-busy", "");
  const unlabel = pressLabel(el);
  let shownAt = 0, ended = false;
  const show = setTimeout(() => {
    if (ended) return;
    el.setAttribute("data-busy", "on");
    shownAt = performance.now();
  }, PRESS_SHOW);
  const restore = () => {
    unlabel();
    el.style.width = was.width;
    if (native) control.disabled = was.disabled;
    if (control !== el || !native) el.removeAttribute("aria-disabled");
    el.removeAttribute("aria-busy");
    el.removeAttribute("data-busy");
    el.p99Pressing = false;
  };
  let cap = 0;
  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(show);
    clearTimeout(cap);
    const left = shownAt ? PRESS_HOLD - (performance.now() - shownAt) : 0;
    if (left > 0) setTimeout(restore, left);
    else restore();
  };
  if (limit > 0 && limit < Infinity) cap = setTimeout(end, limit);
  let p;
  try { p = Promise.resolve(run()); } catch (e) { p = Promise.reject(e); }
  p.then(end, end);
  return p;
}
function glow(on) {
  const c = document.documentElement.classList;
  if (on) {
    if (busyOn) return;
    busyOn = true;
    clearTimeout(busyEnd);
    if (c.contains("p99-busy")) return;
    busyWait = setTimeout(() => { c.remove("p99-busy-out"); c.add("p99-busy"); busyAt = performance.now(); }, 150);
    return;
  }
  if (!busyOn) return;
  busyOn = false;
  clearTimeout(busyWait);
  if (!c.contains("p99-busy")) {
    if (c.contains("p99-busy-out")) busyEnd = setTimeout(() => c.remove("p99-busy-out"), 420);
    return;
  }
  busyEnd = setTimeout(() => {
    c.replace("p99-busy", "p99-busy-out");
    busyEnd = setTimeout(() => c.remove("p99-busy-out"), 420);
  }, SWEEP - ((performance.now() - busyAt) % SWEEP));
}
const pills = new Map();
let pillSoon = false, pillFrame = 0;
function pill(seg, still, after) {
  const was = pills.get(seg);
  pills.set(seg, { still: still || (!!was && was.still), after });
  if (seg.hasAttribute("data-pill")) {
    if (!pillSoon) { pillSoon = true; queueMicrotask(pillAll); }
  } else if (!pillFrame) pillFrame = requestAnimationFrame(pillAll);
}
const PILL = ["--gx", "--gy", "--gw", "--gh"];
function pillAll() {
  pillSoon = false;
  if (pillFrame) cancelAnimationFrame(pillFrame);
  pillFrame = 0;
  const list = [];
  for (const [seg, o] of pills) {
    const on = seg.querySelector(":scope>[aria-pressed=true]");
    if (on && seg.offsetWidth) list.push({ seg, o, still: o.still || !seg.hasAttribute("data-pill"), at: [on.offsetLeft, on.offsetTop, on.offsetWidth, on.offsetHeight] });
  }
  pills.clear();
  const moved = list.filter(({ seg, at }) => !seg.hasAttribute("data-pill") || PILL.some((k, n) => seg.style.getPropertyValue(k) !== at[n] + "px"));
  for (const { seg, still, at } of moved) {
    if (still) seg.setAttribute("data-still", "");
    PILL.forEach((k, n) => seg.style.setProperty(k, at[n] + "px"));
    seg.setAttribute("data-pill", "");
  }
  for (const { seg, still } of moved) if (still) getComputedStyle(seg, "::before").transform;
  for (const { seg, still } of moved) if (still) seg.removeAttribute("data-still");
  for (const { o } of list) if (o.after) o.after();
}
export function pillsNow(segs) {
  for (const seg of segs) {
    const was = pills.get(seg);
    pills.set(seg, { still: true, after: was && was.after });
  }
  pillAll();
}
export function slides(seg, after) {
  new MutationObserver(() => pill(seg, false, after)).observe(seg, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
  if (typeof ResizeObserver === "function") new ResizeObserver(() => pill(seg, true, after)).observe(seg);
  pill(seg, true, after);
  return seg;
}
const RISE = "cubic-bezier(0.3, 0.7, 0.6, 1)";
const reached = (c) => 1 - (1 - Math.min(1, c)) ** 0.25;
const PICTURE = 256;
export const PICTURE_BYTES = 256 * 1024;
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c);
  return e;
}
export const FAN_OPEN_MS = 200;
export function spaceFan(spaces, o = {}) {
  const size = o.size || 32;
  const most = o.most || 3;
  const list = spaces.slice(0, most);
  const n = list.length;
  const more = Math.max(0, spaces.length - most);
  const chip = n > 1 ? Math.round(size * (o.chip || (most > 3 ? 0.72 : 0.62))) : size;
  const step = n > 1 ? (most > 3 ? Math.round(chip * (o.step || 0.3)) : (size - chip) / (n - 1)) : 0;
  const ring = Math.max(1, Math.round(size / 18));
  const nub = Math.max(10, Math.round(size * 0.36));
  const css = (o) => Object.entries(o).map(([k, v]) => k + ":" + v).join(";");
  return h("span", { class: "sfan" + (o.open ? " opening" : ""), "data-count": String(spaces.length), "data-shown": String(n), "data-more": more ? String(more) : null, "aria-hidden": "true",
    style: css({ ...(o.open && o.past > 0 ? { "--past": "-" + Math.round(o.past) + "ms" } : {}), "--w": len(n > 1 ? chip + step * (n - 1) : size), "--h": len(size), "--c": len(chip), "--step": len(step), "--rw": len(ring), "--n": n, "--cf": len(Math.max(9, Math.round(chip * 0.3))), "--nh": len(nub), "--nf": len(Math.max(8, Math.round(size * 0.26))) }) },
    list.map((x, i) => h("i", { "data-space": x.handle, style: css({ "--i": i, "--a": i - (n - 1) / 2, "--sa": x.colour, "z-index": n - i }) }, i === 0 || n === 1 ? (o.letters ? o.letters(x.initials) : x.initials) : null)),
    more ? h("b", { text: "+" + more }) : null);
}

export const FAN_CSS = (ease) => `.sfan{--sp:1;position:relative;flex:none;display:inline-block;width:var(--w);height:var(--h)}
.sfan i{position:absolute;left:0;top:calc((var(--h) - var(--c)) / 2);width:var(--c);height:var(--c);display:grid;place-items:center;box-sizing:border-box;border-radius:var(--space-corner);background:var(--sa);color:#fff;font-style:normal;font-weight:700;font-size:var(--cf);line-height:1;letter-spacing:0;box-shadow:0 0 0 var(--rw) var(--fan-ring,var(--d-panel));transform:translate(calc(var(--i) * var(--step) * var(--sp)),calc((1 - cos(var(--a) * 5deg * var(--sp))) * var(--c) * 1.6)) rotate(calc(var(--a) * 5deg * var(--sp)));transition:transform .2s ${ease}}
.sfan[data-shown="1"] i{box-shadow:none}
.sfan b{position:absolute;z-index:9;right:calc(var(--rw) * -1);bottom:calc(var(--rw) * -1);box-sizing:border-box;height:var(--nh);min-width:var(--nh);padding:0 calc(var(--nh) * .25);display:grid;place-items:center;border-radius:999px;background:var(--d-lifted);color:var(--d-ink);font-size:var(--nf);font-weight:700;line-height:1;box-shadow:0 0 0 var(--rw) var(--fan-ring,var(--d-panel));transform:translateX(calc((var(--n) - 1) * var(--step) * (var(--sp) - 1)));transition:transform .2s ${ease}}
:hover>.sfan,.sfan:hover{--sp:1.3}
.sfan.opening i,.sfan.opening b{animation:sfan-open ${FAN_OPEN_MS}ms ${ease} var(--past,0s) both}
@keyframes sfan-open{from{transform:none}}
`;

export function gear() {
  const SVG = "http://www.w3.org/2000/svg";
  const box = document.createElementNS(SVG, "svg");
  box.setAttribute("viewBox", "0 0 26 26");
  box.setAttribute("class", "app-gear");
  box.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("fill-rule", "evenodd");
  path.setAttribute("d", "M21.4 11.0L25.3 11.3L25.3 14.7L21.4 15.0L20.3 17.5L22.9 20.5L20.5 22.9L17.5 20.3L15.0 21.4L14.7 25.3L11.3 25.3L11.0 21.4L8.5 20.3L5.5 22.9L3.1 20.5L5.7 17.5L4.6 15.0L0.7 14.7L0.7 11.3L4.6 11.0L5.7 8.5L3.1 5.5L5.5 3.1L8.5 5.7L11.0 4.6L11.3 0.7L14.7 0.7L15.0 4.6L17.5 5.7L20.5 3.1L22.9 5.5L20.3 8.5ZM13 9a4 4 0 1 0 0 8a4 4 0 1 0 0-8Z");
  box.append(path);
  return box;
}
const GEAR_D = "M21.4 11.0L25.3 11.3L25.3 14.7L21.4 15.0L20.3 17.5L22.9 20.5L20.5 22.9L17.5 20.3L15.0 21.4L14.7 25.3L11.3 25.3L11.0 21.4L8.5 20.3L5.5 22.9L3.1 20.5L5.7 17.5L4.6 15.0L0.7 14.7L0.7 11.3L4.6 11.0L5.7 8.5L3.1 5.5L5.5 3.1L8.5 5.7L11.0 4.6L11.3 0.7L14.7 0.7L15.0 4.6L17.5 5.7L20.5 3.1L22.9 5.5L20.3 8.5ZM13 9a4 4 0 1 0 0 8a4 4 0 1 0 0-8Z";
export const PEN_D = "M3.39 17.3Q2.46 17.54 2.7 16.61L3.83 12.05Q3.96 11.54 4.34 11.91L8.09 15.66Q8.46 16.04 7.95 16.17ZM5.31 10.94Q4.94 10.57 5.31 10.19L9.43 6.08Q9.8 5.7 10.18 6.08L13.92 9.82Q14.3 10.2 13.92 10.57L9.81 14.69Q9.43 15.06 9.06 14.69ZM15.65 8.85Q15.27 9.22 14.9 8.85L11.15 5.1Q10.78 4.73 11.15 4.35L12.06 3.44A3.18 3.18 0 0 1 16.56 7.94Z";
export const CHAIN_D = "M11.09 9.44A3.65 3.65 0 0 1 10.84 14.32L9.82 15.34A3.65 3.65 0 0 1 4.66 10.18L5.18 9.66M8.91 10.56A3.65 3.65 0 0 1 9.16 5.68L10.18 4.66A3.65 3.65 0 0 1 15.34 9.82L14.82 10.34";
export const RAIL_FOLD_D = "M5.2 3.4H14.8A3 3 0 0 1 17.8 6.4V13.6A3 3 0 0 1 14.8 16.6H5.2A3 3 0 0 1 2.2 13.6V6.4A3 3 0 0 1 5.2 3.4ZM7.4 3.4V16.6M13.8 7.6L11.4 10L13.8 12.4";
export const RAIL_OPEN_D = "M5.2 3.4H14.8A3 3 0 0 1 17.8 6.4V13.6A3 3 0 0 1 14.8 16.6H5.2A3 3 0 0 1 2.2 13.6V6.4A3 3 0 0 1 5.2 3.4ZM7.4 3.4V16.6M11.4 7.6L13.8 10L11.4 12.4";
const railSvg = (d) => `<path fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
export const RAIL_FOLD_SVG = railSvg(RAIL_FOLD_D);
export const RAIL_OPEN_SVG = railSvg(RAIL_OPEN_D);
export const PEN_SVG = `<path fill="currentColor" stroke="none" d="${PEN_D}"/>`;
export const CHAIN_SVG = `<path fill="none" stroke="currentColor" stroke-width="2.81" stroke-linecap="round" stroke-linejoin="round" d="${CHAIN_D}"/>`;
export const P99_LETTERS_D = "M23.5 0L20.9 8L27.9 14L0 100L28 100L40.4 62L53 62L49.3 52.6L68.1 62L76.3 62L82.2 57.6L77.6 50.9L92.1 6.3L97.9 2L96.5 0ZM69.7 27L65.5 40L47.5 40L53.3 22L66.3 22ZM164.5 0L110.5 0L97.2 10L84.2 50L91 60L120.2 60L117.3 52.6L151.8 69.9L153.9 63.2L145.6 50.9L160.1 6.3L165.9 2ZM139.3 22L133.5 40L115.5 40L120 26L125.3 22ZM120.5 80L90.5 80L60.5 64.9L74 100L132 100L134.8 97.9L123.9 69.6ZM178.5 0L232.5 0L239.2 10L213.2 90L200 100L142 100L128.5 64.9L158.5 80L188.5 80L195 60L159 60L152.2 50L165.2 10ZM193.3 22L207.3 22L201.5 40L183.5 40L188 26Z";
export const GLYPHS = {
  sun: '<circle cx="10" cy="10" r="3.4"/><path d="M10 2v1.8M10 16.2V18M2 10h1.8M16.2 10H18M4.3 4.3l1.3 1.3M14.4 14.4l1.3 1.3M4.3 15.7l1.3-1.3M14.4 5.6l1.3-1.3"/>',
  moon: '<path d="M16.5 12.5A7 7 0 0 1 7.5 3.5a7 7 0 1 0 9 9z"/>',
  display: '<rect x="2.5" y="3.5" width="15" height="10" rx="1.8"/><path d="M7 17h6M10 13.5V17"/>',
  handset: '<rect x="5.25" y="2.5" width="9.5" height="15" rx="2"/><path d="M9 5h2"/>',
  cog: '<path transform="translate(1.5 1.5) scale(.654)" fill="currentColor" stroke="none" fill-rule="evenodd" d="' + GEAR_D + '"/>',
  grip: '<path stroke-width="2.6" d="M7.5 5h.01M12.5 5h.01M7.5 10h.01M12.5 10h.01M7.5 15h.01M12.5 15h.01"/>',
  pencil: PEN_SVG,
  link: CHAIN_SVG,
};
export function glyph(name, size = 20) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 20 20");
  s.setAttribute("class", "i p99-glyph");
  s.setAttribute("aria-hidden", "true");
  s.setAttribute("width", size);
  s.setAttribute("height", size);
  s.style.setProperty("--g", len(size));
  s.innerHTML = GLYPHS[name];
  return s;
}
try { CSS.registerProperty({ name: "--u", syntax: "<length>", inherits: true, initialValue: "1px" }); } catch (e) {}
export const len = (n) => "calc(" + n + "*var(--u,1px))";
export const unit = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--u")) || 1;
export function onUnit(run) {
  const probe = document.createElement("i");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;left:0;top:0;width:calc(100*var(--u));height:0;visibility:hidden;pointer-events:none";
  document.documentElement.append(probe);
  let was = probe.offsetWidth;
  new ResizeObserver(() => {
    if (probe.offsetWidth === was) return;
    was = probe.offsetWidth;
    run();
  }).observe(probe);
}
const CALM = "(prefers-reduced-motion: reduce)";
export const calmMotion = () => typeof matchMedia === "function" && matchMedia(CALM).matches;
export const scrolling = () => (calmMotion() ? "instant" : "smooth");
export const motion = (e, frames, o) => e.animate(frames, calmMotion() ? { ...o, duration: 1, delay: 0 } : o);
const pref = (key, name, kept, base) => ({
  now() {
    try {
      const v = localStorage.getItem(key);
      return kept.includes(v) ? v : base;
    } catch (x) { return base; }
  },
  set(v) {
    try {
      if (v === base) localStorage.removeItem(key);
      else localStorage.setItem(key, v);
    } catch (x) {}
    document.documentElement.dataset[name] = v;
  },
});
export const lookPref = pref("p99:look", "look", ["light", "dark"], "auto");
export const fontPref = pref("p99:font", "font", ["system"], "default");
export const codeFontPref = pref("p99:code-font", "codeFont", ["system"], "jetbrains-mono");
const ROOMY = "(min-width: 37.5em) and (min-height: 31.25em)";
const LOOK_GLYPH = { light: "sun", dark: "moon", auto: "display" };
export function lookRadios(o) {
  const attr = o.attr || "data-look";
  const box = h("div", { class: o.cls || "p99-looks", role: "radiogroup", "aria-label": o.words.group });
  const pick = (b, focus) => {
    for (const x of box.children) {
      const on = x === b;
      x.setAttribute("aria-checked", String(on));
      x.tabIndex = on ? 0 : -1;
    }
    if (focus) b.focus();
    o.set(b.getAttribute(attr));
  };
  for (const v of o.values || ["light", "dark", "auto"]) {
    const on = o.now === v;
    const b = h("button", { type: "button", role: "radio", [attr]: v, "aria-checked": String(on), tabindex: on ? "0" : "-1", "aria-label": o.words[v], title: o.values ? null : o.words[v] }, o.values ? o.words[v] : glyph(LOOK_GLYPH[v], 18));
    b.addEventListener("click", () => { if (b.getAttribute("aria-checked") !== "true") pick(b); });
    box.append(b);
  }
  box.addEventListener("keydown", (e) => {
    const all = Array.from(box.children);
    const at = all.indexOf(e.target);
    if (at < 0) return;
    const to = { ArrowLeft: at - 1, ArrowUp: at - 1, ArrowRight: at + 1, ArrowDown: at + 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    pick(all[(to + all.length) % all.length], true);
  });
  return box;
}
export function faceMenu(o) {
  const w = o.words;
  const file = h("input", { type: "file", name: "picture", accept: "image/png,image/jpeg,image/webp", hidden: true, tabindex: "-1" });
  const btn = h("button", { type: "button", class: "p99-face-btn", "aria-haspopup": "menu", "aria-expanded": "false", "aria-label": w.edit, title: w.edit },
    o.face, h("span", { class: "p99-face-edit", "aria-hidden": "true" }, glyph("pencil", 16)));
  const menu = h("div", { class: "p99-face-menu", role: "menu", "aria-label": w.edit, hidden: true });
  const box = h("div", { class: "p99-face-ctl" + (o.cls ? " " + o.cls : "") }, btn, menu, file);
  const items = () => Array.from(menu.querySelectorAll("[role=menuitem]"));
  const away = (e) => { if (!box.contains(e.target)) shut(); };
  const shut = (back) => {
    if (menu.hidden) return;
    menu.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    removeEventListener("pointerdown", away, true);
    if (back) btn.focus();
  };
  const item = (text, act) => h("button", { type: "button", role: "menuitem", tabindex: "-1", text, onclick: () => { shut(true); act(); } });
  const open = (first) => {
    menu.replaceChildren(
      item(w.choose, () => file.click()),
      o.has() ? item(w.remove, () => o.remove()) : null,
      w.note ? h("p", { class: "p99-face-note", role: "none", text: w.note }) : null);
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    addEventListener("pointerdown", away, true);
    const list = items();
    if (list.length) list[first === "last" ? list.length - 1 : 0].focus();
  };
  btn.addEventListener("click", () => (menu.hidden ? open() : shut()));
  btn.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(e.key === "ArrowUp" ? "last" : "first"); }
  });
  menu.addEventListener("keydown", (e) => {
    const list = items();
    const at = list.indexOf(e.target);
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); shut(true); return; }
    if (e.key === "Tab") { shut(); return; }
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined || !list.length) return;
    e.preventDefault();
    list[(to + list.length) % list.length].focus();
  });
  file.addEventListener("change", () => {
    const f = file.files && file.files[0];
    file.value = "";
    if (f) o.take(f);
  });
  const over = (on) => (e) => { e.preventDefault(); btn.classList.toggle("is-over", on); };
  btn.addEventListener("dragenter", over(true));
  btn.addEventListener("dragover", over(true));
  btn.addEventListener("dragleave", over(false));
  btn.addEventListener("drop", (e) => {
    over(false)(e);
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) o.take(f);
  });
  return { el: box, button: btn, file, shut };
}
const GLIDE = "cubic-bezier(.22,.61,.36,1)";
export function sortable(list, o) {
  const rows = () => Array.from(list.querySelectorAll(o.rows));
  const glide = (fn) => {
    const was = new Map(rows().map((r) => [r, r.getBoundingClientRect().top]));
    fn();
    for (const [r, top] of was) {
      const dy = top - r.getBoundingClientRect().top;
      if (dy && !r.classList.contains("sorting")) motion(r, [{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 180, easing: GLIDE });
    }
  };
  const held = o.hold || 0;
  list.addEventListener("pointerdown", (e) => {
    const row = e.target.closest(o.rows);
    if (!row || !list.contains(row) || e.button !== 0) return;
    const grip = !!e.target.closest(".p99-drag-grip");
    const touch = e.pointerType !== "mouse";
    if (touch && !grip && !held) return;
    const y = e.clientY, id = e.pointerId;
    let up = false, ready = !touch || grip, lift = 0;
    const hold = touch && !grip ? setTimeout(() => { ready = true; }, held) : 0;
    if (grip) e.preventDefault();
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      if (!up) {
        if (Math.abs(ev.clientY - y) < 6) return;
        if (!ready) return end();
        up = true;
        lift = y;
        row.classList.add("sorting");
      }
      ev.preventDefault();
      row.style.transform = `translateY(${ev.clientY - lift}px)`;
      for (const r of rows()) {
        if (r === row) continue;
        const b = r.getBoundingClientRect();
        const before = r.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING;
        if (ev.clientY < b.top + b.height / 2 && before) {
          const at = row.getBoundingClientRect().top;
          glide(() => r.before(row));
          lift += row.getBoundingClientRect().top - at;
          row.style.transform = `translateY(${ev.clientY - lift}px)`;
          break;
        }
        if (ev.clientY > b.top + b.height / 2 && !before) {
          const at = row.getBoundingClientRect().top;
          glide(() => r.after(row));
          lift += row.getBoundingClientRect().top - at;
          row.style.transform = `translateY(${ev.clientY - lift}px)`;
        }
      }
    };
    const fin = (ev) => {
      if (ev.pointerId !== id) return;
      if (up) {
        const dy = parseFloat((row.style.transform.match(/-?[\d.]+/) || [0])[0]) || 0;
        row.style.transform = "";
        row.classList.remove("sorting");
        if (dy) motion(row, [{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 160, easing: GLIDE });
        const swallow = (c) => { c.stopPropagation(); c.preventDefault(); };
        row.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => row.removeEventListener("click", swallow, true), 0);
        o.done(row);
      }
      end();
    };
    const end = () => {
      clearTimeout(hold);
      removeEventListener("pointermove", move, true);
      removeEventListener("pointerup", fin, true);
      removeEventListener("pointercancel", fin, true);
    };
    addEventListener("pointermove", move, true);
    addEventListener("pointerup", fin, true);
    addEventListener("pointercancel", fin, true);
  });
  list.addEventListener("touchmove", (e) => { if (list.querySelector(".sorting")) e.preventDefault(); }, { passive: false });
  list.addEventListener("keydown", (e) => {
    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    const row = e.target.closest(o.rows);
    if (!row || !list.contains(row)) return;
    const all = rows();
    const at = all.indexOf(row);
    const next = all[at + (e.key === "ArrowUp" ? -1 : 1)];
    e.preventDefault();
    e.stopPropagation();
    if (!next) return;
    const focus = list.getRootNode().activeElement;
    glide(() => (e.key === "ArrowUp" ? next.before(row) : next.after(row)));
    if (focus && focus.focus) focus.focus({ preventScroll: true });
    o.done(row);
  });
}
export function square(file) {
  if (typeof createImageBitmap !== "function") return Promise.reject(new Error("picture"));
  return createImageBitmap(file).then((bmp) => {
    const side = Math.min(bmp.width, bmp.height);
    if (!side) throw new Error("picture");
    const c = document.createElement("canvas");
    c.width = c.height = PICTURE;
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, PICTURE, PICTURE);
    if (bmp.close) bmp.close();
    const as = (type, q) => new Promise((r) => c.toBlob(r, type, q));
    return as("image/webp", 0.86).then((b) => (b && b.type === "image/webp" ? b : as("image/jpeg", 0.86))).then((b) => {
      c.width = c.height = 0;
      if (!b) throw new Error("picture");
      return b;
    });
  });
}
export function seg(cls, label, attr, values, now, text, pick) {
  const box = slides(h("div", { class: cls, role: "group", "aria-label": label }, values.map((v) =>
    h("button", { type: "button", [attr]: v, "aria-pressed": String(now === v), text: text(v), onclick: (e) => {
      if (e.currentTarget.getAttribute("aria-pressed") === "true") return;
      for (const b of box.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
      pick(v);
    } }))));
  return box;
}
export function pages(o) {
  const S = o.S;
  const V = o.version;
  const px = (n) => Math.round(n * 10) / 10 + "px";
  const ends = new WeakMap();
  const here = () => location.pathname + location.search;
  const viewSearch = () => {
    const p = o.project();
    return S.bm ? S.bm.search(p) : p ? "?project=" + encodeURIComponent(p).replace(/%2F/gi, "/").replace(/%3A/gi, ":").replace(/%40/g, "@").replace(/%2C/gi, ",").replace(/%20/g, "+") : "";
  };
  function go(path, push, state, seen) {
    const to = path + viewSearch();
    if (to !== here() + location.hash) {
      if (push && seen !== undefined) history.replaceState(Object.assign({}, history.state, { scroll: seen || null }), "", here());
      if (push) history.pushState(state === undefined ? null : state, "", to);
      else history.replaceState(state === undefined ? history.state : state, "", to);
    }
    S.path = here();
  }
  const load = (key, file) => {
    if (!S[key]) S[key] = import("/_p99/" + file + "?v=" + V + (S[key + "Tries"] ? "&try=" + S[key + "Tries"] : "")).catch((e) => { S[key] = null; S[key + "Tries"] = (S[key + "Tries"] || 0) + 1; throw e; });
    return S[key];
  };
  const boardModule = () => load("boardMod", "board.js");
  const panelModule = () => load("panel", "panel.js");
  function avatarModule() {
    if (!S.avatar) S.avatar = import("/_p99/avatar.js?v=" + V).catch(() => null);
    return S.avatar;
  }
  function sheets() {
    if (!S.css) S.css = fetch("/_p99/p99.css?v=" + V).then((r) => (r.ok ? r.text() : "")).catch(() => "");
    return S.css.then((text) => {
      const base = new CSSStyleSheet();
      base.replaceSync(text);
      const own = new CSSStyleSheet();
      own.replaceSync(o.board);
      return [base, own];
    });
  }
  function readView() {
    return boardModule().then((m) => {
      S.bm = m;
      m.setView(new URLSearchParams(location.search));
      return m;
    });
  }
  function tell(text, bad, box) {
    const bar = S.head;
    if (S.board && S.board.isConnected && (!bar || !bar.isConnected || !bar.getClientRects().length)) return boardModule().then((m) => { if (typeof m.note === "function") m.note(String(text), bad); }, () => {});
    if (!bar || !bar.isConnected) return Promise.resolve();
    return avatarModule().then((m) => {
      if (!m || typeof m.toast !== "function" || !bar.isConnected) return;
      const parts = [".app-mark", ".app-me", ".app-where"].map((c) => bar.querySelector(c)).filter(Boolean);
      const before = (e) => {
        const r = e.getBoundingClientRect();
        return r.left + r.width / 2 < innerWidth / 2;
      };
      S.toast = m.toast(bar, text, { bad, box, close: o.dismiss, left: parts.filter(before), right: parts.filter((e) => !before(e)) });
    });
  }
  function untell() {
    if (S.toast && S.toast.bad) S.toast.hide();
    S.toast = null;
  }
  function drawer(on) {
    if (S.board) boardModule().then((m) => m.drawer(on), () => {});
  }
  function closeSheet() {
    if (!S.sheet || !S.sheet.open) return;
    S.sheet.open = false;
    globalThis.p99Card = null;
    drawer(false);
    panelModule().then((m) => { if (typeof m.shut === "function") m.shut(); }, () => {});
  }
  function leaveBoard() {
    if (!S.board) return;
    S.board = null;
    boardModule().then((m) => m.close(), () => {});
  }
  function forget() {
    drafts.drop();
    if (S.panel) S.panel.then((m) => m.forget(), () => {});
  }
  function shutCard() {
    if (!S.sheet || !S.sheet.open) return;
    closeSheet();
    closedCard();
  }
  function closedCard() {
    if (history.state && history.state.p99new) return history.back();
    if (!o.card()) return;
    if (history.state && history.state.p99back) return history.back();
    go(o.home(), false, null);
  }
  function fit(s, sc) {
    const full = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--card-h"));
    const panel = sc.parentNode;
    const kids = Array.from(sc.children);
    if (!s.open || !full || !panel || !kids.length) return;
    const st = getComputedStyle(sc);
    const top = sc.getBoundingClientRect().top - sc.scrollTop;
    const low = Math.max(...kids.map((e) => e.getBoundingClientRect().bottom)) - top;
    const need = low + parseFloat(st.paddingBottom) + (parseFloat(getComputedStyle(sc, "::after").height) || 0);
    const chrome = panel.clientHeight - sc.offsetHeight;
    const over = need + chrome > full + 1;
    sc.toggleAttribute("data-trim", over);
    sc.toggleAttribute("data-end", !over || sc.scrollTop + (full - chrome) >= sc.scrollHeight - 1);
  }
  function trim() {
    const s = S.sheet;
    const sc = s && s.open && s.shadow.querySelector(".p99-panel.is-open .p99-scroll");
    if (!sc || !matchMedia(ROOMY).matches || !sc.querySelector("[data-view=item]")) {
      if (sc) {
        delete sc.dataset.trim;
        sc.removeAttribute("data-end");
      }
      return;
    }
    let watch = ends.get(sc);
    if (!watch) {
      watch = new ResizeObserver(() => fit(s, sc));
      ends.set(sc, watch);
      sc.addEventListener("scroll", () => sc.toggleAttribute("data-end", sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 1), { passive: true });
    }
    watch.disconnect();
    for (const e of sc.children) watch.observe(e);
    fit(s, sc);
  }
  function release(s) {
    if (!s.el.hasAttribute("data-wait")) return;
    clearTimeout(s.wait);
    const panel = s.shadow.querySelector(".p99-panel");
    if (panel) getComputedStyle(panel).transform;
    const late = s.clicked ? performance.now() - s.clicked - 120 : 0;
    if (panel && late > 0) {
      panel.style.transitionDelay = -Math.min(late, 360) + "ms";
      const done = () => { clearTimeout(s.lag); panel.style.transitionDelay = ""; };
      s.lag = setTimeout(done, 400);
      panel.addEventListener("transitionend", done, { once: true });
    }
    s.el.removeAttribute("data-wait");
  }
  function rise(s) {
    const since = s.since;
    s.since = null;
    return since && null;
    if (!since || !matchMedia(ROOMY).matches) return;
    const view = s.shadow.querySelector(".p99-panel.is-open [data-view=item]");
    if (!view) return;
    const top = view.querySelector(":scope > .p99-item-head");
    const parts = [...(top ? top.children : []), ...Array.from(view.children).filter((e) => e !== top)];
    const [reveal, pace] = since.first ? [480, 800] : [120, 1300];
    const wait = since.at + reveal - performance.now();
    if (since.first) for (const e of [view, ...s.shadow.querySelectorAll(".p99-panel.is-open :is(.p99-head .p99-x,.app-hints)")]) motion(e, [{ opacity: 0 }, { opacity: 1 }], { duration: 140, delay: wait + 17, easing: SOFT, fill: "backwards" });
    parts.forEach((e, n) => {
      const from = reached(n * 0.04), to = reached(n * 0.04 + 0.4);
      const lift = e.matches(".p99-comment-form") ? "0 0" : "0 27.5px";
      motion(e, [{ opacity: 0, translate: lift }, { opacity: 1, translate: "0 0" }], { duration: pace * (to - from), delay: wait + pace * from, easing: RISE, fill: "backwards" });
    });
  }
  function laid(at) {
    const bar = S.head;
    if (!bar || !at.tools) return;
    const style = document.documentElement.style;
    const m = px(at.m);
    if (style.getPropertyValue("--app-m") !== m) {
      style.setProperty("--app-m", m);
      try { localStorage.setItem(APP_M, innerWidth + "x" + innerHeight + " " + m); } catch (x) {}
    }
    const card = at.card;
    if (card) {
      if (S.sheet && S.sheet.el.hasAttribute("data-wait")) requestAnimationFrame(() => release(S.sheet));
      const put = (name, v) => style.setProperty(name, px(v));
      put("--card-x", card.x);
      put("--card-y", card.y);
      put("--card-w", card.w);
      put("--card-h", card.h);
      put("--card-sx", 0);
      put("--card-sy", at.height - card.y + 80);
    }
    if (at.phone) {
      for (const n of ["--p99-left", "--p99-right", "--tail"]) at.tools.style.removeProperty(n);
      return;
    }
    const edge = (q) => bar.querySelector(q).getBoundingClientRect();
    const [me, where] = (at.sizeOf || ((k, read) => read()))("app", () => [edge(".app-me").right, edge(".app-where").left]);
    at.tools.style.setProperty("--p99-left", px(me + 25));
    at.tools.style.setProperty("--p99-right", px(at.width - where + (at.stacked ? 30 : 35)));
    trim();
  }
  function showBoard(cls, put, ctx) {
    try {
      const [at, m] = (localStorage.getItem(APP_M) || "").split(" ");
      if (m && at === innerWidth + "x" + innerHeight) document.documentElement.style.setProperty("--app-m", m);
    } catch (x) {}
    const el = h("p99-root", { class: cls });
    const shadow = el.attachShadow({ mode: "closed" });
    shadow.addEventListener("pointerdown", swept, { capture: true, passive: true });
    S.board = el;
    put(el);
    const base = {
      root: shadow, h, host: null, stay: true, pickWord: "", laid,
      viewed: (push, seen, into) => go(location.pathname, push, into ? { p99in: 1 } : undefined, seen),
      retreat: () => {
        if (!history.state || !history.state.p99in) return false;
        history.back();
        return true;
      },
      painted: () => busy(false),
      panelOpen: () => !!(S.sheet && S.sheet.open),
      shut: shutCard,
      copy: () => { const b = S.sheet && S.sheet.shadow.querySelector(".p99-copy"); if (b) b.click(); },
      leap: () => panelModule().then((m) => { if (typeof m.leap === "function") m.leap(); }, () => {}),
      comment: (key, at) => panelModule().then((m) => { if (typeof m.aim === "function") m.aim(key, at); }, () => {}),
      due: (key) => panelModule().then((m) => { if (typeof m.aim === "function") m.aim(key, "due"); }, () => {}),
      tool: (name) => panelModule().then((m) => { if (typeof m.tool === "function") m.tool(name); }, () => {}),
    };
    for (const k in base) if (!(k in ctx)) ctx[k] = base[k];
    S.ctx = ctx;
    return Promise.all([readView(), sheets()]).then(([m, list]) => {
      if (S.board !== el) return;
      shadow.adoptedStyleSheets = list;
      if (!location.search && !(o.keeps && o.keeps(location.hash))) go(location.pathname, false);
      return m.open(ctx);
    }).catch((e) => {
      if (S.board !== el) return;
      S.board = null;
      throw e;
    });
  }
  const early = new Map();
  function ahead(id, get) {
    panelModule().catch(() => {});
    const was = early.get(id);
    if (was && performance.now() - was.at < 20000) return;
    const p = get();
    p.catch(() => early.delete(id));
    early.set(id, { at: performance.now(), p });
    if (early.size > 24) early.delete(early.keys().next().value);
  }
  function taken(id) {
    return (key) => {
      const was = early.get(id);
      if (!was || !key || !id.toUpperCase().endsWith(String(key).toUpperCase()) || performance.now() - was.at > 20000) return null;
      early.delete(id);
      return was.p;
    };
  }
  function card(cls, key, show, args, fail) {
    if (!S.sheet) {
      const el = h("p99-root", { class: cls });
      const shadow = el.attachShadow({ mode: "closed" });
      shadow.addEventListener("pointerdown", swept, { capture: true, passive: true });
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(SHEET + DRAWER + (o.shared || "") + shapeCss(SHEET_PILLS, SHEET_ROUNDS, ":host .p99-panel ", { chips: SHEET_CHIPS, icons: SHEET_ICONS }) + selectCss(SHEET_SELECTS, ":host .p99-panel ") + sizeCss(SHEET_PILLS, [...SHEET_ICONS, ...SHEET_ROUNDS], SHEET_TALL, ":host .p99-panel.p99-panel "));
      shadow.adoptedStyleSheets = [sheet];
      document.body.append(el);
      const hints = h("div", { class: "app-hints", "aria-hidden": "true" }, o.hints().map(([shown, does]) => h("span", { "data-k": String(shown) }, String(shown).split(/\s+/).map((k) => h("kbd", { text: k })), does)));
      S.sheet = { el, shadow, open: false, hints };
      addEventListener("resize", trim);
    }
    const s = S.sheet;
    s.since = { at: performance.now(), first: !s.open };
    s.clicked = s.since.at;
    s.key = key;
    if (!key && !(history.state && history.state.p99new)) history.pushState({ p99back: 1, p99new: 1 }, "", here() + location.hash);
    if (!s.open) {
      s.el.toggleAttribute("data-wait", true);
      clearTimeout(s.wait);
      s.wait = setTimeout(() => release(s), 400);
    }
    s.open = true;
    drawer(true);
    if (key) show(key);
    Promise.all([panelModule(), args]).then(([m, x]) => m.open(Object.assign({
      root: s.shadow,
      code: null,
      ring: [],
      forget: () => {},
      flight,
      heard: tracked,
      closed: () => {
        s.open = false;
        drawer(false);
        closedCard();
      },
      shown: (k) => { if (s.open) { s.key = k; show(k); trim(); rise(s); } },
    }, x))).then(() => {
      s.hints.hidden = !s.open;
      const panel = s.shadow.querySelector(".p99-panel");
      if (panel && s.hints.parentNode !== panel) panel.append(s.hints);
    }).catch((e) => {
      s.open = false;
      drawer(false);
      fail(e);
    });
  }
  addEventListener("popstate", () => {
    if (S.sheet && S.sheet.open && !S.sheet.key && !(history.state && history.state.p99new)) closeSheet();
  });
  return { here, go, boardModule, panelModule, avatarModule, readView, tell, untell, drawer, closeSheet, leaveBoard, forget, shutCard, showBoard, card, ahead, taken };
}
export function watchBack(shut) {
  if (typeof CloseWatcher !== "function") return () => {};
  const w = new CloseWatcher();
  w.onclose = shut;
  return () => { w.onclose = null; w.destroy(); };
}
const SWEPT = ".p99-board-new, .p99-panel button[type=submit]";
function swept(e) {
  if (e.pointerType === "mouse") return;
  const b = e.composedPath().find((x) => x instanceof Element && x.matches(SWEPT));
  if (!b) return;
  clearTimeout(b.p99Swept);
  b.removeAttribute("data-swept");
  void b.offsetWidth;
  b.setAttribute("data-swept", "");
  b.p99Swept = setTimeout(() => b.removeAttribute("data-swept"), 900);
}
export function tintAt(key, n) {
  let x = 0x811c9dc5;
  for (const b of new TextEncoder().encode(String(key == null ? "" : key).trim().toLowerCase())) x = Math.imul(x ^ b, 0x01000193) >>> 0;
  return n > 0 ? x % n : 0;
}
export function tintOf(key, tints) {
  return tints[tintAt(key, tints.length)];
}
export function projectTint(n, list) {
  return list.length ? list[(Number(n) || 0) % list.length] : null;
}
export function figures(cards, { lane, closed, chip }) {
  const lanes = new Map(), chips = new Map();
  let done = 0;
  for (const c of cards) {
    const l = lane(c);
    if (l == null) continue;
    lanes.set(l, (lanes.get(l) || 0) + 1);
    if (closed(c)) done++;
    else {
      const k = chip(c);
      if (k) chips.set(k, (chips.get(k) || 0) + 1);
    }
  }
  let all = 0;
  for (const n of lanes.values()) all += n;
  return { all, done, open: all - done, lanes, chips };
}
export const PAUSE = "This space reached its Cloudflare daily limit. It comes back at the daily reset, or once the Cloudflare plan is upgraded. Your cards are safe.";
export function overOf(e) {
  return e && e.code === "limit" && e.body && e.body.limit ? PAUSE : null;
}

export const numOf = (key) => Number(String(key).split("-").pop()) || 0;
export const laneOrder = (a, b) => (a.order != null) - (b.order != null) || (a.order === b.order ? 0 : a.order < b.order ? -1 : 1) || numOf(b.key) - numOf(a.key);
export const doneAt = (x) => Date.parse(x.done_at || x.changed_at);
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const PERIODS = ["week", "month", "year"];
export function dayOf(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5;
}
export function civilOf(day) {
  const d = new Date(day * 864e5);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
}
export const dayAt = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5;
export const weekStart = (day) => day - ((((day + 3) % 7) + 7) % 7);
export function periodFrom(k, today) {
  const [y, m] = civilOf(today);
  return k === "week" ? weekStart(today) : k === "month" ? dayAt(y, m, 1) : dayAt(y, 1, 1);
}
export function shortNum(n) {
  if (n < 1000) return String(n);
  let digits = String(n).length;
  const scale = 10 ** (digits - 3);
  let kept = Math.floor((n + Math.floor(scale / 2)) / scale);
  if (kept >= 1000) { kept = Math.floor(kept / 10); digits++; }
  const [power, unit] = digits <= 6 ? [3, "K"] : digits <= 9 ? [6, "M"] : [9, "B"];
  const whole = digits - power;
  let text = String(kept);
  if (whole >= 3) text += "0".repeat(whole - 3);
  else text = (text.slice(0, whole) + "." + text.slice(whole)).replace(/0+$/, "").replace(/\.$/, "");
  return text + unit;
}
export function rangeSaid(a, b, today) {
  const from = Math.min(a, b), to = Math.max(a, b);
  const now = civilOf(today)[0];
  const [fy, fm, fd] = civilOf(from), [ty, tm, td] = civilOf(to);
  const year = (y) => (y === now ? "" : " " + y);
  const month = (m) => MONTHS[m - 1];
  if (from === to) return `${fd} ${month(fm)}${year(fy)}`;
  if (fy === ty && fm === tm) return `${fd}–${td} ${month(tm)}${year(ty)}`;
  if (fy === ty) return `${fd} ${month(fm)} – ${td} ${month(tm)}${year(ty)}`;
  return `${fd} ${month(fm)}${year(fy)} – ${td} ${month(tm)}${year(ty)}`;
}
export function calPick(cal, day) {
  cal.picked = true;
  if (cal.start != null && cal.end != null && day === cal.end) return true;
  if (cal.start != null && cal.end == null) {
    const s = cal.start;
    cal.start = Math.min(s, day);
    cal.end = Math.max(s, day);
  } else {
    cal.start = day;
    cal.end = null;
  }
  cal.cursor = day;
  return false;
}
export function calMonth(cal, by) {
  const [y, m, d] = civilOf(cal.cursor);
  const at = y * 12 + m - 1 + by;
  const year = Math.floor(at / 12), month = (((at % 12) + 12) % 12) + 1;
  const first = dayAt(year, month, 1), next = dayAt(year, month + 1, 1);
  cal.cursor = first + Math.min(d - 1, next - first - 1);
}
export function calSaid(cal) {
  return cal.start == null ? "Pick the first day" : cal.end == null ? "Pick the last day" : "Enter or the last day again applies";
}
export function doneOrder(a, b) {
  const x = doneAt(a), y = doneAt(b);
  if (x !== y && !(Number.isNaN(x) && Number.isNaN(y))) return Number.isNaN(x) ? 1 : Number.isNaN(y) ? -1 : y - x;
  return a.key < b.key ? 1 : a.key > b.key ? -1 : 0;
}

export const SCRAMBLE_MS = 330;
const SCRAMBLE_POOLS = ["ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", "0123456789"];
export function scrambled(from, to, t, seed) {
  if (t >= 1 || from === to) return to;
  if (t <= 0) return from;
  const was = Array.from(from), will = Array.from(to), p = 1 - (1 - t) ** 3;
  const long = Math.round(was.length + (will.length - was.length) * p), settled = Math.floor(p * will.length), tick = Math.floor((t * SCRAMBLE_MS * 60) / 1000);
  let out = "";
  for (let at = 0; at < long; at++) {
    const old = was[at], neu = will[at];
    if (neu !== undefined && at < settled) out += neu;
    else if ((old ?? " ") === " " && (neu ?? " ") === " ") out += " ";
    else {
      const pool = SCRAMBLE_POOLS[/\d/.test(neu ?? old) ? 1 : 0];
      let x = Math.imul(seed ^ Math.imul(at + 1, 0x9e3779b1) ^ Math.imul(tick + 1, 0x85ebca6b), 0xc2b2ae35);
      x ^= x >>> 15;
      out += pool[(x >>> 0) % pool.length];
    }
  }
  return out;
}

export function smart(list, on = true) {
  if (!on) return { front: list, forgotten: [] };
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  const all = list.map((p, i) => ({ p, i, at: typeof p.at === "string" ? p.at : "", n: p.open == null ? -1 : Number(p.open) || 0 }));
  const unknown = (x) => !x.at && x.n < 0;
  const fresh = all.filter((x) => x.at >= since).sort((a, b) => (a.at === b.at ? a.i - b.i : a.at < b.at ? 1 : -1));
  const named = (x) => String(x.p.label || x.p.name || "");
  const forgotten = all.filter((x) => x.at < since && !unknown(x)).sort((a, b) => b.n - a.n || named(a).localeCompare(named(b)) || a.i - b.i);
  return { front: fresh.concat(all.filter(unknown)).map((x) => x.p), forgotten: forgotten.map((x) => x.p) };
}
export function withArchive(list, on = true) {
  return { ...smart(list.filter((p) => !p.archived), on), archived: list.filter((p) => p.archived) };
}
const GLINTS = new Set(["p99-glint-on", "p99-glint-gear"]);
const glinting = (el) => el.getAnimations({ subtree: true }).filter((a) => GLINTS.has(a.animationName));
export function glints(root, sel) {
  const at = (e) => {
    const el = e.target.closest?.(sel);
    return el && !(e.relatedTarget && el.contains(e.relatedTarget)) ? el : null;
  };
  root.addEventListener("pointerover", (e) => {
    const el = e.pointerType === "mouse" && at(e);
    if (!el) return;
    el.dataset.glint = "";
    for (const a of glinting(el)) a.effect.updateTiming({ iterations: Infinity });
  });
  root.addEventListener("pointerout", (e) => {
    const el = at(e);
    if (!el || !("glint" in el.dataset)) return;
    const runs = glinting(el);
    const done = () => { if (!el.matches(":hover")) delete el.dataset.glint; };
    for (const a of runs) a.effect.updateTiming({ iterations: Math.floor(a.effect.getComputedTiming().currentIteration || 0) + 1 });
    Promise.all(runs.map((a) => a.finished)).then(done, done);
  });
}

let DOT = null;
export function liveDot() {
  return DOT || (DOT = h("span", { class: "app-live", role: "status", "data-tip-side": "left", hidden: true }));
}

export function liveSay(dot, s, said) {
  dot.dataset.state = s;
  dot.setAttribute("aria-label", said);
  dot.setAttribute("data-tip", said);
}

export function liveTell(s, said) {
  const dot = liveDot();
  dot.hidden = false;
  liveSay(dot, s, said);
}
export const DROP_CSS = `.p99-dd{position:relative;display:inline-flex;min-width:0;max-width:100%;vertical-align:middle}
.p99-dd>select{position:absolute!important;inset:0;width:100%!important;height:100%!important;opacity:0!important;pointer-events:none!important;margin:0!important}
.p99-dd-btn{appearance:none;display:inline-flex;align-items:center;gap:calc(8*var(--u));min-width:0;max-width:100%;height:var(--ddh,calc(32*var(--u)));padding:0 calc(10*var(--u)) 0 calc(14*var(--u));border:1px solid var(--p99-dd-edge);border-radius:var(--d-r-control,10px);background:var(--p99-dd-raised);color:var(--p99-dd-ink);font:inherit;font-size:calc(13*var(--u));font-weight:600;cursor:pointer;transition:background-color .14s cubic-bezier(.33,1,.68,1),border-color .14s cubic-bezier(.33,1,.68,1)}
@media (pointer:coarse){.p99-dd-btn{height:var(--ddh-touch,var(--touch))}}
.p99-dd-btn:hover,.p99-dd-btn[aria-expanded=true]{background:var(--p99-dd-lifted)}
.p99-dd-btn:focus-visible{background:var(--p99-dd-lifted);border-color:var(--p99-dd-accent)}
.p99-dd-btn:disabled{opacity:.55;cursor:default}
.p99-dd-btn>.p99-dd-lab{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left}
.p99-dd-chev{flex:none;width:calc(14*var(--u));height:calc(14*var(--u));color:var(--p99-dd-faint);transition:transform .14s cubic-bezier(.33,1,.68,1)}
.p99-dd-btn[aria-expanded=true] .p99-dd-chev{transform:rotate(180deg)}
.p99-dd-mark{flex:none;display:inline-grid;place-items:center;width:calc(10*var(--u));height:calc(10*var(--u));border-radius:50%;background:var(--m);color:var(--p99-dd-on-mark);font-size:calc(9*var(--u));font-weight:700;line-height:1}
.p99-dd-mark[data-letter]{width:calc(16*var(--u));height:calc(16*var(--u))}
.p99-dd-list{position:fixed;inset:auto;margin:0;box-sizing:border-box;min-width:min(calc(200*var(--u)),calc(100vw - 16px));max-width:calc(100vw - 16px);max-height:min(60vh,360*var(--u));overflow-y:auto;padding:calc(6*var(--u));border:1px solid var(--p99-dd-hair);border-radius:var(--d-r-menu,12px);background:var(--p99-dd-panel);color:var(--p99-dd-ink);box-shadow:0 12px 32px -8px var(--p99-dd-shadow),0 2px 6px var(--p99-dd-shadow);list-style:none;opacity:0;transform:translateY(calc(-4*var(--u))) scale(.98);transform-origin:top center;transition:opacity .14s cubic-bezier(.33,1,.68,1),transform .14s cubic-bezier(.33,1,.68,1),display .14s allow-discrete,overlay .14s allow-discrete}
.p99-dd-list:popover-open{opacity:1;transform:none}
@starting-style{.p99-dd-list:popover-open{opacity:0;transform:translateY(calc(-4*var(--u))) scale(.98)}}
.p99-dd-opt{display:flex;align-items:center;gap:calc(10*var(--u));min-height:calc(34*var(--u));padding:0 calc(10*var(--u)) 0 calc(12*var(--u));border-radius:calc(6*var(--u));font-size:calc(14*var(--u));cursor:pointer;outline:none;margin:0 0 calc(2*var(--u))}
@media (pointer:coarse){.p99-dd-opt{min-height:var(--touch);font-size:calc(15*var(--u))}}
.p99-dd-opt:last-child{margin-bottom:0}
.p99-dd-opt>.p99-dd-lab{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.p99-dd-opt[data-cursor],.p99-dd-opt:hover{background:var(--p99-dd-raised)}
.p99-dd-opt[aria-selected=true]{font-weight:600}
.p99-dd-opt[aria-disabled=true]{opacity:.45;cursor:default}
.p99-dd-tick{flex:none;width:calc(16*var(--u));height:calc(16*var(--u));color:var(--p99-dd-accent);visibility:hidden}
.p99-dd-opt[aria-selected=true] .p99-dd-tick{visibility:visible}
.p99-dd-icon{flex:none;display:grid;place-items:center;width:calc(34*var(--u));height:calc(18*var(--u));color:var(--p99-dd-ink)}
.p99-dd-icon[data-icon=p99]>svg{display:block;width:calc(32*var(--u));height:auto}
.p99-dd:has(>.p99-dd-row){display:flex}
.p99-dd-btn.p99-dd-row{width:100%;height:auto;min-height:calc(60*var(--u));padding:calc(9*var(--u)) calc(16*var(--u));border:0;border-radius:0;background:transparent;font-size:calc(14*var(--u));font-weight:400}
.p99-dd-btn.p99-dd-row:hover,.p99-dd-btn.p99-dd-row[aria-expanded=true]{background:color-mix(in srgb,var(--p99-dd-raised) 45%,transparent)}
.p99-dd-btn.p99-dd-row:focus-visible{background:var(--p99-dd-lifted)}
.p99-dd-words{flex:1;min-width:0;display:grid;gap:calc(2*var(--u));text-align:left;line-height:1.35}
.p99-dd-words>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.p99-dd-words>.p99-dd-lab{color:var(--p99-dd-faint);font-size:calc(13*var(--u))}
:host,:root{--p99-dd-panel:var(--d-panel);--p99-dd-raised:var(--d-raised);--p99-dd-lifted:var(--d-lifted);--p99-dd-hair:var(--d-hair);--p99-dd-edge:var(--d-edge);--p99-dd-ink:var(--d-ink);--p99-dd-faint:var(--d-faint);--p99-dd-accent:var(--d-accent);--p99-dd-shadow:var(--d-shadow,rgba(0,0,0,.2));--p99-dd-on-mark:var(--d-on-accent)}`;
const DD_SHEETS = new WeakSet();
let ddSheet = null;
let ddSeq = 0;
export function dropStyle(root) {
  if (!root || DD_SHEETS.has(root) || !("adoptedStyleSheets" in root)) return;
  DD_SHEETS.add(root);
  try {
    if (!ddSheet) {
      ddSheet = new CSSStyleSheet();
      ddSheet.replaceSync(DROP_CSS);
    }
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, ddSheet];
  } catch (e) {}
}
const DD_CHEV = '<svg class="p99-dd-chev" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const DD_TICK = '<svg class="p99-dd-tick" viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export function dropdown(sel, opts = {}) {
  if (sel.p99Drop) return sel.p99Drop;
  const id = "p99-dd-" + ++ddSeq;
  const lab = document.createElement("span");
  lab.className = "p99-dd-lab";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "p99-dd-btn" + (opts.cls ? " " + opts.cls : "");
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-controls", id);
  btn.innerHTML = DD_CHEV;
  btn.prepend(lab);
  if (opts.title) {
    const words = document.createElement("span");
    const title = document.createElement("span");
    title.className = "p99-dd-title";
    title.textContent = opts.title;
    words.className = "p99-dd-words";
    words.append(title, lab);
    btn.classList.add("p99-dd-row");
    btn.prepend(words);
  }
  const list = document.createElement("ul");
  list.className = "p99-dd-list";
  list.id = id;
  list.setAttribute("role", "listbox");
  list.setAttribute("popover", "auto");
  if (opts.title) list.setAttribute("aria-label", opts.title);
  const box = document.createElement("span");
  box.className = "p99-dd";
  box.append(btn, list);
  if (sel.parentNode) sel.parentNode.insertBefore(box, sel);
  box.append(sel);
  sel.tabIndex = -1;
  sel.setAttribute("aria-hidden", "true");
  const name = sel.getAttribute("aria-label");
  if (name) btn.setAttribute("aria-label", name);
  const iconOf = (o) => {
    const name = opts.icon ? opts.icon(o.value) : null;
    if (!name) return null;
    const s = document.createElement("span");
    s.className = "p99-dd-icon";
    s.setAttribute("aria-hidden", "true");
    s.dataset.icon = name;
    if (name === "p99") s.innerHTML = `<svg viewBox="0 0 239.2 100"><path fill="currentColor" fill-rule="evenodd" d="${P99_LETTERS_D}"/></svg>`;
    else s.append(glyph(name, 18));
    return s;
  };
  const markOf = (o) => {
    const m = opts.mark ? opts.mark(o.value, o) : null;
    if (!m) return null;
    const s = document.createElement("span");
    s.className = "p99-dd-mark";
    s.setAttribute("aria-hidden", "true");
    s.style.setProperty("--m", m.colour || m);
    if (m.letter) { s.dataset.letter = ""; s.textContent = m.letter; }
    return s;
  };
  const current = () => sel.selectedOptions && sel.selectedOptions[0] ? sel.selectedOptions[0] : null;
  const paint = () => {
    const o = current();
    lab.textContent = o ? o.textContent : "";
    for (const m of btn.querySelectorAll(".p99-dd-mark")) m.remove();
    const m = o && !opts.plain ? markOf(o) : null;
    if (m) btn.prepend(m);
    btn.disabled = sel.disabled;
    if (box.isConnected) dropStyle(box.getRootNode());
    if (opts.paint) opts.paint(btn, o);
  };
  let rows = [];
  let at = -1;
  let typed = "";
  let typedAt = 0;
  const point = (n) => {
    const live = rows.filter((r) => r.getAttribute("aria-disabled") !== "true");
    if (!live.length) return;
    const r = rows[n] && rows[n].getAttribute("aria-disabled") !== "true" ? rows[n] : live[0];
    at = rows.indexOf(r);
    for (const x of rows) x.toggleAttribute("data-cursor", x === r);
    r.focus({ preventScroll: true });
    r.scrollIntoView({ block: "nearest" });
  };
  const step = (d) => {
    if (!rows.length) return;
    let n = at;
    for (let k = 0; k < rows.length; k++) {
      n = (n + d + rows.length) % rows.length;
      if (rows[n].getAttribute("aria-disabled") !== "true") return point(n);
    }
  };
  const choose = (n) => {
    const o = sel.options[n];
    if (!o || o.disabled) return;
    shut(true);
    if (sel.selectedIndex === n) return;
    sel.selectedIndex = n;
    paint();
    sel.dispatchEvent(new Event("input", { bubbles: true }));
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const build = () => {
    rows = [...sel.options].map((o, n) => {
      const r = document.createElement("li");
      r.className = "p99-dd-opt";
      r.id = id + "-" + n;
      r.setAttribute("role", "option");
      r.tabIndex = -1;
      r.setAttribute("aria-selected", String(n === sel.selectedIndex));
      if (o.disabled) r.setAttribute("aria-disabled", "true");
      const t = document.createElement("span");
      t.className = "p99-dd-lab";
      t.textContent = o.textContent;
      const face = opts.face ? opts.face(o.value) : null;
      if (face) t.style.fontFamily = face;
      r.append(...[iconOf(o), markOf(o)].filter(Boolean), t);
      r.insertAdjacentHTML("beforeend", DD_TICK);
      r.addEventListener("click", () => choose(n));
      r.addEventListener("pointermove", () => { if (at !== n) point(n); });
      return r;
    });
    list.replaceChildren(...rows);
  };
  const place = () => {
    const b = btn.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    const inset = opts.title ? parseFloat(getComputedStyle(btn).paddingLeft) - 6 : 0;
    if (!opts.title) list.style.minWidth = Math.max(b.width, 200) + "px";
    list.style.left = Math.max(8, Math.min(b.left + inset, vw - list.offsetWidth - 8)) + "px";
    const below = vh - b.bottom - 8;
    const h = list.offsetHeight;
    list.style.top = Math.max(8, Math.min(vh - h - 8, h + 4 > below && b.top > below ? b.top - 4 - h : b.bottom + 4)) + "px";
  };
  const open = () => {
    if (btn.disabled) return;
    dropStyle(box.getRootNode());
    build();
    try { list.showPopover(); } catch (e) { return; }
    place();
    btn.setAttribute("aria-expanded", "true");
    point(Math.max(0, sel.selectedIndex));
  };
  const shut = (back) => {
    try { if (list.matches(":popover-open")) list.hidePopover(); } catch (e) {}
    btn.setAttribute("aria-expanded", "false");
    if (back) btn.focus({ preventScroll: true });
  };
  list.addEventListener("toggle", (e) => { if (e.newState === "closed") { btn.setAttribute("aria-expanded", "false"); at = -1; } });
  btn.addEventListener("click", () => (btn.getAttribute("aria-expanded") === "true" ? shut(true) : open()));
  btn.addEventListener("keydown", (e) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); open(); }
  });
  list.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); step(-1); }
    else if (e.key === "Home") { e.preventDefault(); point(0); }
    else if (e.key === "End") { e.preventDefault(); point(rows.length - 1); step(-1); step(1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(at); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); shut(true); }
    else if (e.key === "Tab") shut(false);
    else if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed = (now - typedAt > 700 ? "" : typed) + e.key.toLowerCase();
      typedAt = now;
      const said = (r) => r.querySelector(".p99-dd-lab").textContent.trim().toLowerCase();
      const live = (r) => r.getAttribute("aria-disabled") !== "true";
      const n = rows.findIndex((r, k) => k > at && live(r) && said(r).startsWith(typed));
      const m = n >= 0 ? n : rows.findIndex((r) => live(r) && said(r).startsWith(typed));
      if (m >= 0) point(m);
    }
  });
  const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  Object.defineProperty(sel, "value", { configurable: true, get() { return proto.get.call(this); }, set(v) { proto.set.call(this, v); paint(); } });
  const protoIndex = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "selectedIndex");
  Object.defineProperty(sel, "selectedIndex", { configurable: true, get() { return protoIndex.get.call(this); }, set(v) { protoIndex.set.call(this, v); paint(); } });
  sel.addEventListener("change", paint);
  new MutationObserver(paint).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ["selected", "disabled", "label"] });
  sel.p99Drop = box;
  box.p99Open = open;
  box.p99Shut = shut;
  box.p99Button = btn;
  paint();
  requestAnimationFrame(() => dropStyle(box.getRootNode()));
  return box;
}
export const DESKTOP_FIRST = "Set up P99 on your computer first, then sign in here.";
export const DESKTOP_GET = [
  { system: "macOS", url: "https://releases.pitomd.com/dl/p99-app/mac" },
  { system: "Linux", url: "https://releases.pitomd.com/p99/install.sh" },
];
export function isDesktopFirst(e) {
  return !!e && e.status === 403 && (e.code === "desktop_first" || (!!e.body && e.body.code === "desktop_first"));
}
export function desktopFirst() {
  return h("div", { class: "app-desktop-first", role: "status" },
    h("p", { class: "app-desktop-say", text: DESKTOP_FIRST }),
    h("ul", { class: "app-desktop-get" }, ...DESKTOP_GET.map((d) => h("li", null, h("span", { text: d.system }), h("a", { href: d.url, target: "_blank", rel: "noopener", text: d.url.replace(/^https:\/\//, "") })))));
}
