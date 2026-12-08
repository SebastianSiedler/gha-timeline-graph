import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { buildGeneratedAssets } from "../scripts/generate-assets.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("generated docs & OG assets", () => {
  it("matches committed SVGs and public/og.png", () => {
    const expected = buildGeneratedAssets();

    for (const [relPath, expectedSvg] of Object.entries(expected.svgs)) {
      const actual = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      assert.equal(
        actual,
        expectedSvg,
        `${relPath} is out of date. Run 'pnpm assets:generate' to regenerate.`,
      );
    }

    const actualOgPng = new Uint8Array(
      fs.readFileSync(path.join(ROOT, "public/og.png")),
    );
    assert.deepEqual(
      Array.from(actualOgPng.slice(0, 4)),
      [0x89, 0x50, 0x4e, 0x47],
      "public/og.png must be a valid PNG",
    );
    assert.ok(
      Buffer.compare(actualOgPng, expected.ogPng) === 0,
      "public/og.png is out of date. Run 'pnpm assets:generate' to regenerate.",
    );
  });
});
