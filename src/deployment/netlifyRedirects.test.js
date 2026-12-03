import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const redirects = readFileSync(
  new URL("../../public/_redirects", import.meta.url),
  "utf8",
);

const rules = redirects
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split(/\s+/));

test("Netlify serves index.html for client-side routes", () => {
  assert.deepEqual(rules.at(-1), ["/*", "/index.html", "200"]);
});

test("the SPA fallback is a rewrite, not a forced redirect", () => {
  for (const rule of rules) {
    assert.ok(!rule.some((part) => part.endsWith("!")), rule.join(" "));
  }
});
