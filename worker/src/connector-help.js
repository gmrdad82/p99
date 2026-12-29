const SPACE_STEP = "This space's sign-in page opens. Enter your e-mail and the 6-digit code from your authenticator, then choose Allow.";
const SHARED_STEP = "P99's page opens. Sign in with the code it mails you, tick the spaces it may use, then choose Allow.";

export function connectHelp(at) {
  if (!at) return null;
  const local = at.shared ? "p99" : `p99-${at.handle}`;
  const step = at.shared ? SHARED_STEP : SPACE_STEP;
  return {
    name: at.title,
    address: at.resource,
    ...(at.shared ? { shared: true } : {}),
    ways: [
      {
        client: "Claude",
        via: null,
        note: "Add it in Claude on the web or in the desktop app; it then works on your phone too. On a Team plan an owner adds it first. The Free plan holds one custom connector.",
        steps: ["In Claude open Settings, then Connectors, and choose Add custom connector.", `Name it ${at.title}, paste the address and choose Add.`, `Choose Connect. ${step}`],
      },
      {
        client: "Claude Code",
        via: null,
        note: null,
        command: `claude mcp add --transport http ${local} ${at.resource}`,
        steps: ["Run this command in a terminal.", `In Claude Code type /mcp, pick ${local} and sign in. ${step}`],
      },
      {
        client: "ChatGPT",
        via: "chatgpt",
        note: "Use ChatGPT on the web. OpenAI's help page names the Business, Enterprise and Edu plans. An admin of your workspace may have to allow custom connectors first.",
        steps: ["In ChatGPT open Settings, find the connectors and create one.", `Name it ${at.title}, paste the address and choose OAuth for the sign-in.`, `Connect it. ${step}`],
      },
      {
        client: "Codex",
        via: "codex",
        note: null,
        command: `codex mcp add ${local} --url ${at.resource}`,
        steps: ["Run this command in a terminal.", `Codex opens the sign-in; if it doesn't, run codex mcp login ${local}. ${step}`],
      },
    ],
  };
}

export function sharedAt(origin) {
  return { shared: true, title: "P99", resource: `${origin}/mcp` };
}
