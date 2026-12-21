import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildProductPayload } from "./adminProducts.js";

const form = {
  name: "Silk Saree",
  teluguName: "",
  description: "",
  category: "Sarees",
  subCategory: "",
  price: 2499,
  stock: 4,
  status: "Active",
  images: [{ url: "https://res.cloudinary.com/demo/image/upload/sample.jpg" }],
};

describe("admin product Telugu name", () => {
  it("sends a Telugu name written in Telugu script", () => {
    const payload = buildProductPayload({ ...form, teluguName: " పట్టు చీర " });
    assert.equal(payload.teluguName, "పట్టు చీర");
  });

  it("sends null to clear an empty Telugu name", () => {
    assert.equal(buildProductPayload(form).teluguName, null);
  });

  it("refuses a Telugu name that is not in Telugu script", () => {
    assert.throws(
      () => buildProductPayload({ ...form, teluguName: "Pattu Cheera" }),
      /Telugu script/,
    );
  });

  it("never sends stock when editing", () => {
    const payload = buildProductPayload(form, { includeStock: false });
    assert.equal("stock" in payload, false);
  });
});
