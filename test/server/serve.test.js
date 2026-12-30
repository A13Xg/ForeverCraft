// QS-4 Static server boots, and serves only the allowed folders with the CSP header.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, resolveFile, CSP } from "../../scripts/serve.js";
import { formatJson } from "../../scripts/content-files.js";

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

test("QS-4 the admin server saves decisions and refuses bad requests", async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), "forevercraft-"));
  cpSync(new URL("../../src/data", import.meta.url), dataDir, { recursive: true });
  const admin = createServer({ admin: true, dataDir });
  await new Promise((r) => admin.listen(0, "127.0.0.1", r));
  t.after(() => {
    admin.close();
    rmSync(dataDir, { recursive: true });
  });
  const url = `http://127.0.0.1:${admin.address().port}`;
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
