import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { FEATURES, isFeatureEnabled } from "./features.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("virtual try-on availability", () => {
  it("is switched off while the backend try-on endpoint is unavailable", () => {
    assert.equal(FEATURES.virtualTryOn, false);
    assert.equal(isFeatureEnabled("virtualTryOn"), false);
    assert.equal(isFeatureEnabled("unknown"), false);
    assert.throws(() => {
      FEATURES.virtualTryOn = true;
    });
  });

  it("gates every try-on entry point and the /tryon call behind the flag", () => {
    const page = read("../pages/CustomisedDresses.vue");
    assert.match(page, /const tryOnEnabled = isFeatureEnabled\("virtualTryOn"\)/);
    assert.match(page, /v-if="tryOnEnabled"\s+type="button"[\s\S]{0,400}Try On/);
    assert.match(page, /v-if="tryOnEnabled && showTryOn"/);
    assert.match(page, /async function generateTryOn\(\) \{[\s\S]{0,200}if \(!tryOnEnabled\) return;/);
    assert.match(page, /function selectProduct\(item\) \{\s+if \(!tryOnEnabled\) return;/);
    assert.doesNotMatch(page, /virtual try-on photo is not attached/);

    const navbar = read("../components/Navbar.vue");
    assert.match(navbar, /v-if="tryOnEnabled && shown\('customised-dresses'\)"[\s\S]{0,200}AI Try-On/);
  });
});
