// QS-4 Static server boots, and serves only the allowed folders with the CSP header.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, resolveFile, CSP } from "../../scripts/serve.js";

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

test("QS-4 static server serves the starter data from /data", async () => {
  const res = await fetch(`${base}/data/items/starter.json`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
});

test("QS-4 static server returns 404 for paths outside the allowed folders", async () => {
  for (const path of ["/package.json", "/../package.json", "/%2e%2e/package.json", "/nope.html"]) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 404, path);
  }
});

test("QS-4 path resolution never leaves its mount folder", () => {
  assert.equal(resolveFile("/../../etc/passwd"), null);
  assert.equal(resolveFile("/data/../client/index.html"), null);
});
