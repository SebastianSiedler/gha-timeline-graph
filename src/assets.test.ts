import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { buildGeneratedAssets } from "../scripts/generate-assets.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("generated docs & OG assets", () => {
  it("matches committed SVGs, docs/og.png, and src/og-image.ts", () => {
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
      fs.readFileSync(path.join(ROOT, "docs/og.png")),
    );
    assert.ok(
      Buffer.compare(actualOgPng, expected.ogPng) === 0,
      "docs/og.png is out of date. Run 'pnpm assets:generate' to regenerate.",
    );

    const actualOgTs = fs.readFileSync(
      path.join(ROOT, "src/og-image.ts"),
      "utf8",
    );
    assert.equal(
      actualOgTs,
      expected.ogImageTs,
      "src/og-image.ts is out of date. Run 'pnpm assets:generate' to regenerate.",
    );
  });
});
