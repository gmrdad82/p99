import assert from "node:assert/strict";
import { modern } from "./connector-client.mjs";
import { reach, reachBoard } from "./connector-stage.mjs";
import { launch } from "./sheet-stage.mjs";

const ok = (text) => console.log(`ok - ${text}`);

async function inBrowser({ board, mails }, spaces, who) {
  const { visit, origin } = reachBoard(board);
  const v = visit({ client: "claude-code" });
  await v.register();
  const browser = await launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
    const errors = [];
    let to = null;
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("console", (line) => { if (/Content Security|Refused to|CORS/i.test(line.text())) errors.push(line.text()); });
    await page.route(`${v.address}**`, (route) => {
      to = new URL(route.request().url());
      return route.fulfill({ status: 200, contentType: "text/html", body: "<title>There</title>" });
    });
    const at = (screen) => page.waitForSelector(`#connect[data-screen="${screen}"]`);
    await page.goto(`${origin}/connect/authorize?${v.query()}`);
    await at("signin");
    await page.keyboard.type(`${who}@example.com`);
    await page.keyboard.press("Enter");
    await at("code");
    for (let i = 0; i < 100 && !mails.has(`${who}@example.com`); i++) await new Promise((resolve) => setTimeout(resolve, 100));
    await page.keyboard.type(mails.get(`${who}@example.com`));
    await at("choose");
    for (const space of spaces) {
      const row = page.locator(`.way-space[data-handle="${space.handle}"]`);
      await row.getByRole("button", { name: "Enter its code" }).click();
      await row.locator("input[name=code]").fill(space.people[who].code);
      await row.getByRole("button", { name: `Open ${space.name}` }).click();
      await row.locator(".app-digit").first().waitFor();
      await page.keyboard.type(await reach(space).digits(who));
      await row.locator("input[type=checkbox]:checked").waitFor();
    }
    await page.getByRole("button", { name: "Allow" }).click();
    await page.waitForURL(`${v.address}?**`).catch(async (error) => { throw new Error(`Allow led nowhere: ${await page.locator("body").innerText()} ${errors.join(" ")}`, { cause: error }); });
    assert.deepEqual(errors, []);
    assert.deepEqual([to.searchParams.get("iss"), to.searchParams.get("state")], [origin, "a-state"]);
    v.code = to.searchParams.get("code");
  } finally {
    await browser.close();
  }
  assert.equal((await v.exchange()).status, 200);
  return v;
}

const live = async (space) => (await reach(space).signed("GET", "/connections")).json.connections.filter((one) => !one.ended_at).length;

export async function walk(estate) {
  const { board, spaces } = estate;
  const [example, shop, other] = spaces;
  const door = reachBoard(board);
  const first = await door.send("/mcp", { method: "POST", body: "{}" });
  assert.equal(first.status, 401);
  const resource = await door.send(new URL(/resource_metadata="([^"]+)"/.exec(first.headers.get("www-authenticate"))[1]).pathname);
  assert.deepEqual([resource.json.resource, resource.json.authorization_servers], [`${door.origin}/mcp`, [door.origin]]);
  assert.equal((await door.send("/.well-known/oauth-authorization-server")).json.issuer, door.origin);
  ok("the shared board's two documents lead a client to its sign-in");

  const v = await inBrowser(estate, [example, shop], "ada");
  ok("in a browser of 360 pixels someone signed in with a mailed code, opened two spaces with their codes and authenticators, and allowed both");
  const [message, how] = modern("tools/list");
  assert.equal((await v.rpc(message, how)).json.result.tools.length, 11);
  const all = (await v.use("list_cards", {})).value;
  assert.deepEqual([all.spaces.map((one) => one.space).sort(), all.away], [["example", "shop"], undefined]);
  assert.ok(all.spaces.every((one) => one.cards.length > 0 && one.cards.every((card) => card.key.startsWith(`${one.space}/`))));
  ok("one read answered from both spaces");

  const card = (handle) => all.spaces.find((one) => one.space === handle).cards[0].key;
  const read = async (key) => (await v.use("read_card", { key })).value;
  assert.equal((await v.use("move_card", { key: card("example"), lane: "planned", comment: "Next." })).isError, false);
  const changed = await read(card("example"));
  assert.deepEqual([changed.card.lane, changed.comments.map((one) => [one.text, one.by.username, one.by.through])], ["planned", [["Next.", "ada", "Claude"]]]);
  const refused = await v.use("move_card", { key: card("shop"), lane: "planned" });
  assert.deepEqual([refused.isError, refused.value.space], [true, "shop"]);
  assert.match(refused.value.said, /^You can read cards and comment on them/);
  assert.equal((await read(card("shop"))).card.lane, "new");
  ok("an Owner in one space and a Viewer in the other moved a card in the first and was refused in the second");

  shop.pause();
  const from = Date.now();
  const slow = (await v.use("list_projects", {})).value;
  const took = Date.now() - from;
  shop.resume();
  assert.deepEqual([slow.spaces.map((one) => one.space), slow.away], [["example"], [{ space: "shop", name: "Shop", why: "It did not answer." }]]);
  assert.ok(took > 9000 && took < 13000, `${took} ms`);
  assert.equal((await v.use("list_projects", {})).value.spaces.length, 2);
  ok("a space that hangs is named after 10 seconds, the other answered, and it is back when it answers again");

  assert.equal((await v.renew()).status, 200);
  const [held] = (await door.api("GET", "/connections")).json.connections;
  assert.deepEqual([held.client, held.spaces.map((one) => one.space).sort()], ["Claude Code", ["example", "shop"]]);
  assert.deepEqual([await live(example), await live(shop)], [1, 1]);
  assert.equal((await door.api("POST", `/connections/${held.id}/spaces/shop/end`)).json.left, 1);
  assert.deepEqual((await v.use("list_cards", {})).value.spaces.map((one) => one.space), ["example"]);
  assert.match((await v.use("read_card", { key: card("shop") })).text, /may not use the space/);
  assert.deepEqual([await live(example), await live(shop)], [1, 0]);
  const grant = async (space, who) => ({ space: space.handle, grant: (await reach(space).signed("POST", "/connections/grant", { client: "claude-code" }, who)).json.grant });
  assert.equal((await door.api("POST", `/connections/${held.id}/spaces`, "ada", await grant(shop, "ada"))).json.added, true);
  assert.equal((await v.use("list_cards", {})).value.spaces.length, 2);
  ok("a space was taken off and added again, with no new sign-in at the assistant");
  assert.equal((await door.api("POST", `/connections/${held.id}/end`)).json.ended, true);
  assert.deepEqual([(await v.call()).status, (await v.renew()).json.error, await live(example), await live(shop)], [401, "invalid_grant", 0, 0]);
  ok("ending it ended it at the shared board and in both spaces");

  const old = reach(example).visit();
  await old.register();
  assert.equal((await old.open()).status, 410);
  const own = await reach(other).visit().connect("niklaus@example.com", await reach(other).digits("niklaus"));
  assert.equal((await own.call()).status, 200);
  assert.equal((await door.visit().call("list_projects", {}, { token: own.pair.access })).status, 401);
  assert.equal((await reach(other).signed("POST", "/connections/grant", { client: "claude" }, "niklaus")).status, 404);
  ok("a linked space's own address takes no new connection, and a space of its own keeps its connector");

  const g = await door.visit({ client: "claude-code" }).connect("grace", [await grant(example, "grace"), await grant(shop, "grace")]);
  await shop.stop();
  const down = (await g.use("list_projects", {})).value;
  assert.deepEqual([down.spaces.map((one) => one.space), down.away.map((one) => one.space)], [["example"], ["shop"]]);
  assert.match((await g.use("comment_on_card", { key: card("shop"), text: "Hello." })).text, /^Shop did not answer\. The change may have been made/);
  ok("with one space down the other answers, and a change that got no answer says so");
}
