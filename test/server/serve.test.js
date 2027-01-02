// QS-4 Static server boots, and serves only the allowed folders with the CSP header.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, resolveFile, CSP } from "../../scripts/serve.js";
import { formatJson, parseTexts, readTexts } from "../../scripts/content-files.js";
import { exportReview } from "../../src/core/review.js";

let server;
let base;

before(async () => {
  server = createServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((r) => server.close(r)));

test("QS-4 static server returns the client page with the CSP header", async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-security-policy"), CSP);
  assert.match(await res.text(), /<html/i);
});

test("QS-4 the root redirects to index.html, so relative paths work behind a proxy", async () => {
  const res = await fetch(`${base}/?a=1`, { redirect: "manual" });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/index.html?a=1");
});

test("QS-4 static server serves the starter data from /data", async () => {
  const res = await fetch(`${base}/data/items/starter.json`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
});

test("QS-4 static server returns 404 for paths outside the allowed folders", async () => {
  for (const path of [
    "/package.json",
    "/../package.json",
    "/%2e%2e/package.json",
    "/nope.html",
    "/%E0%A4%A",
  ]) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 404, path);
  }
});

test("QS-4 path resolution never leaves its mount folder", () => {
  assert.equal(resolveFile("/../../etc/passwd"), null);
  assert.equal(resolveFile("/data/../client/index.html"), null);
});

const review = (url, body, type = "application/json", path = "review") =>
  fetch(`${url}/admin/${path}`, { method: "POST", headers: { "Content-Type": type }, body });

test("QS-4 the review endpoint is off unless the server runs as admin", async () => {
  assert.deepEqual(await (await fetch(`${base}/admin/status`)).json(), { admin: false });
  assert.equal((await review(base, "{}")).status, 405);
});

test("QS-4 saving a review keeps the files' formatting", () => {
  const files = [
    "items/starter",
    "recipes/starter",
    "review/clashes",
    "review/no-result",
    "review/suggestions",
  ];
  for (const file of files) {
    const url = new URL(`../../src/data/${file}.json`, import.meta.url);
    const text = readFileSync(url, "utf8");
    assert.equal(formatJson(JSON.parse(text)), text);
  }
});

// A server with its own copy of the data. It stops, and the copy goes, when the test ends.
async function startServer(t, options) {
  const dataDir = mkdtempSync(join(tmpdir(), "forevercraft-"));
  cpSync(new URL("../../src/data", import.meta.url), dataDir, { recursive: true });
  const own = createServer({ dataDir, log: () => {}, ...options });
  await new Promise((r) => own.listen(0, "127.0.0.1", r));
  t.after(() => {
    own.close();
    rmSync(dataDir, { recursive: true });
  });
  return { dataDir, url: `http://127.0.0.1:${own.address().port}` };
}

test("QS-4 the helper asks the picked model about waiting recipes, and saves nothing", async (t) => {
  const asked = [];
  let reply = ({ question }) => {
    const ids = question.split("\n").map((line) => line.split(":")[0]);
    return { recipes: ids.map((id) => ({ id, decision: "approve", reason: "Fits" })) };
  };
  const api = {
    buildTextRequest: (question, { models }) => (asked.push(models), question),
    send: async (request) => ({
      response: reply(request),
      usage: { input: 10, cached: 2, written: 0, output: 5 },
    }),
    parseResponse: (response) => response,
  };
  const health = { getUsable: async () => [{ name: "openai", models: ["one", "two"], api }] };
  const { dataDir, url } = await startServer(t, { admin: true, health });
  const file = join(dataDir, "recipes/starter.json");
  const before = readFileSync(file, "utf8");
  const ids = exportReview(parseTexts(readTexts(dataDir)), { most: 2 }).recipes.map((r) => r.id);
  const ask = async (body) => {
    const res = await review(url, JSON.stringify(body), undefined, "helper");
    return [res.status, await res.json()];
  };

  const { models } = await (await fetch(`${url}/admin/helper`)).json();
  assert.deepEqual(models, ["openai/one", "openai/two"]);
  const [status, { list, tokens }] = await ask({ model: "openai/two", ids });
  assert.equal(status, 200);
  assert.deepEqual(
    list.recipes.map(({ id, decision }) => [id, decision]),
    ids.map((id) => [id, "approve"]),
  );
  assert.deepEqual([tokens, asked], [{ input: 12, output: 5 }, [["two"]]]);

  assert.equal((await ask({ model: "openai/three", ids }))[0], 400);
  assert.equal((await ask({ model: "openai/two", ids: ["nope"] }))[0], 400);
  assert.equal((await ask({ model: "openai/two", ids: Array(51).fill(ids[0]) }))[0], 400);
  reply = () => {
    throw Object.assign(new Error("secret detail"), { status: 429 });
  };
  assert.deepEqual(await ask({ model: "openai/two", ids }), [
    502,
    { error: "it is at its limit, or busy" },
  ]);
  assert.equal(readFileSync(file, "utf8"), before);
  assert.equal((await review(base, "{}", undefined, "helper")).status, 405, "only for the admin");
});

test("QS-4 the admin server saves decisions and refuses bad requests", async (t) => {
  const { dataDir, url } = await startServer(t, { admin: true });
  const file = join(dataDir, "recipes/starter.json");
  const before = readFileSync(file, "utf8");
  assert.equal((await review(url, "{}", "text/plain")).status, 415);
  assert.equal((await review(url, "{broken")).status, 400);
  assert.equal((await review(url, JSON.stringify({ deny: ["nope"] }))).status, 400);
  assert.equal(readFileSync(file, "utf8"), before);

  const undo = () => review(url, "{}", undefined, "undo");
  const dust = JSON.parse(before).find((r) => r.output === "dust").id;
  assert.equal((await review(url, JSON.stringify({ deny: [dust] }))).status, 200);
  const served = await (await fetch(`${url}/data/recipes/starter.json`)).json();
  assert.equal(
    served.some((r) => r.id === dust),
    false,
  );
  assert.equal((await undo()).status, 200);
  assert.equal(readFileSync(file, "utf8"), before);
  assert.equal((await undo()).status, 400, "nothing left to undo");

  await review(url, JSON.stringify({ deny: [dust] }));
  writeFileSync(file, before);
  assert.equal((await undo()).status, 400, "undo never overwrites a later edit");
});

const ZORB = { kind: "new", name: "Zorb", also_called: [], emoji: "🗿", tags: ["fun"] };
const PAIR = ["earth", "robot"];
const post = (url, inputs, type = "application/json") =>
  fetch(`${url}/judge`, {
    method: "POST",
    headers: { "Content-Type": type },
    body: JSON.stringify({ inputs }),
  });

test("QS-4 the game has no judge without an AI key", async () => {
  assert.deepEqual(await (await fetch(`${base}/judge/status`)).json(), {
    judge: false,
    state: "off",
  });
  assert.equal((await post(base, PAIR)).status, 405);
});

test("QS-4 the judge saves what it finds, and asks once for one pair", async (t) => {
  let asked = 0;
  const ask = async () => {
    asked++;
    await new Promise((r) => setTimeout(r, 30));
    return { reason: "Because.", result: ZORB };
  };
  const { dataDir, url } = await startServer(t, { ask });
  const status = await (await fetch(`${url}/judge/status`)).json();
  assert.deepEqual([status.judge, status.state], [true, "ready"]);
  assert.equal((await post(url, PAIR, "text/plain")).status, 415);
  for (const inputs of [undefined, "earth", ["earth"], ["earth", "nope"]]) {
    assert.equal((await post(url, inputs)).status, 400, String(inputs));
  }
  assert.equal(asked, 0);

  const replies = await Promise.all([post(url, PAIR), post(url, [...PAIR].reverse())]);
  const [one, two] = await Promise.all(replies.map((r) => r.json()));
  assert.deepEqual(one, two);
  assert.deepEqual([one.kind, one.output, one.item.origin], ["new", "zorb", "generated"]);
  assert.deepEqual([one.recipe.inputs, one.recipe.reviewed], [PAIR, false]);
  const saved = JSON.parse(readFileSync(join(dataDir, "recipes/starter.json"), "utf8"));
  assert.deepEqual(saved.at(-1), one.recipe);
  assert.equal((await (await post(url, PAIR)).json()).kind, "known");
  assert.equal(asked, 1);
});

test("QS-4 every idea for a pair is logged, with the one that was picked", async (t) => {
  const idea = (name, listed, fit) => ({ name, listed, fit, link: `${name}.` });
  const ask = async (content, inputs, notes, onServed) => {
    onServed("openai/one");
    const ideas = [idea("Fire", "fire", "strong"), idea("Zorb", "no-such-id", "strong"), null];
    return { ideas, reason: "Because.", result: { kind: "existing", id: "fire" } };
  };
  const { dataDir, url } = await startServer(t, { ask, log: () => {} });
  const file = join(dataDir, "review/ideas.jsonl");
  rmSync(file, { force: true });
  for (let i = 0; i < 2; i++) await post(url, PAIR); // the second time it is known, so nothing is added
  const lines = readFileSync(file, "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(lines.length, 1);
  const { at, ...entry } = lines[0];
  assert.ok(Date.parse(at));
  assert.deepEqual(entry, {
    inputs: [...PAIR].sort(),
    kind: "existing",
    output: "fire",
    reason: "Because.",
    model: "openai/one",
    ideas: [
      { name: "Fire", listed: "fire", fit: "strong", link: "Fire." },
      { name: "Zorb", listed: null, fit: "strong", link: "Zorb." },
    ],
  });
});

test("QS-4 a pair that makes nothing is saved as such, and trouble stays in the log", async (t) => {
  const logged = [];
  let reply = async () => ({ reason: "No link.", result: { kind: "nothing" } });
  let asked = 0;
  const ask = (...args) => (asked++, reply(...args));
  const options = { ask, dailyLimit: 3, log: (line) => logged.push(line) };
  const { dataDir, url } = await startServer(t, options);
  const readAll = () =>
    ["items/starter", "recipes/starter", "review/no-result"].map((file) =>
      JSON.parse(readFileSync(join(dataDir, `${file}.json`), "utf8")),
    );
  const [items, recipes, none] = readAll();
  for (let i = 0; i < 2; i++) assert.equal((await (await post(url, PAIR)).json()).output, null);
  assert.equal(asked, 1);

  reply = () => Promise.reject(new Error("secret detail"));
  for (let i = 0; i < 2; i++) {
    const failed = await post(url, ["fire", "robot"]);
    assert.deepEqual([failed.status, await failed.json()], [502, { error: "no answer" }]);
  }
  assert.match(logged.join(), /secret detail/);
  const limited = await post(url, ["fire", "robot"]);
  assert.deepEqual([limited.status, await limited.json()], [429, { error: "limit" }]);
  assert.equal(asked, 3);
  const status = await (await fetch(`${url}/judge/status`)).json();
  assert.deepEqual([status.judge, status.state], [false, "limit"]); // so the game stops asking
  assert.ok(status.retryAt > Date.now() && status.retryAt <= Date.now() + 24 * 3600_000);
  assert.deepEqual(readAll(), [items, recipes, [...none, [...PAIR].sort().join("+")].sort()]);
});
