import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

// Every Vue single-file component must be plain SFC markup. A stray Markdown
// code fence (```vue … ```) pasted around a component is top-level text the
// compiler happens to tolerate today; it must not come back.
const srcDir = new URL("../", import.meta.url);

const components = readdirSync(fileURLToPath(srcDir), { recursive: true })
  .map((file) => String(file).replaceAll("\\", "/"))
  .filter((file) => file.endsWith(".vue"))
  .sort();

// Known problems found by this scan, outside the clean-up already done. They
// run as "todo" tests: reported on every run, but not failing the suite,
// until they are fixed separately. Remove an entry once its file is fixed.
const KNOWN_ISSUES = new Map([
  ["pages/Orders.vue", "empty file, not imported by the router"],
]);

describe("Vue component source", () => {
  it("finds the components to check", () => {
    for (const expected of [
      "components/ProductDetails.vue",
      "components/StyleStoriesSection.vue",
      "pages/Dresses.vue",
    ]) {
      assert.ok(components.includes(expected), `${expected} was not scanned`);
    }
  });

  it("lists only known issues for files that exist", () => {
    for (const file of KNOWN_ISSUES.keys()) {
      assert.ok(components.includes(file), `${file} no longer exists`);
    }
  });

  for (const file of components) {
    const todo = KNOWN_ISSUES.get(file);
    it(`${file} has no Markdown code-fence lines`, todo ? { todo } : {}, () => {
      const source = readFileSync(new URL(file, srcDir), "utf8");
      const fenceLines = source
        .split(/\r?\n/)
        .map((line, index) => ({ line, number: index + 1 }))
        .filter(({ line }) => /^\s*```/.test(line));

      assert.deepEqual(fenceLines, []);
      // An SFC starts and ends with a block tag, not with stray text.
      assert.match(source, /^\uFEFF?\s*</, "must start with a block tag");
      assert.match(source, /<\/(template|script|style)>\s*$/);
    });
  }
});
