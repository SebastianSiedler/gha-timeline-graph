import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildRenderQuery,
  DEFAULT_RENDER_OPTIONS,
  parseRenderOptions,
  shouldIgnorePostStep,
  shouldIgnoreStep,
} from "./options.ts";

describe("RenderOptions helpers", () => {
  it("parses defaults and overrides cleanly", () => {
    assert.deepEqual(
      parseRenderOptions(new URLSearchParams()),
      DEFAULT_RENDER_OPTIONS,
    );

    assert.deepEqual(
      parseRenderOptions(
        new URLSearchParams(
          "theme=light&mode=compact&show-waits=false&show-setup=true&critical-only=true",
        ),
      ),
      {
        theme: "light",
        mode: "compact",
        showWaits: false,
        showSetup: true,
        criticalOnly: true,
      },
    );

    assert.deepEqual(
      parseRenderOptions(new URLSearchParams("show-waits=0"), {
        showWaits: true,
      }),
      {
        theme: "dark",
        mode: "timeline",
        showWaits: false,
        showSetup: false,
        criticalOnly: false,
      },
    );

    assert.deepEqual(
      parseRenderOptions(new URLSearchParams(), { showWaits: false }),
      {
        theme: "dark",
        mode: "timeline",
        showWaits: false,
        showSetup: false,
        criticalOnly: false,
      },
    );
  });

  it("serializes render queries with and without defaults", () => {
    assert.equal(buildRenderQuery(DEFAULT_RENDER_OPTIONS), "");
    assert.equal(
      buildRenderQuery({
        theme: "dark",
        mode: "compact",
        showWaits: false,
        showSetup: true,
        criticalOnly: true,
      }),
      "?mode=compact&show-waits=false&show-setup=true&critical-only=true",
    );
    assert.equal(
      buildRenderQuery(DEFAULT_RENDER_OPTIONS, {
        d: "abc",
        includeDefaults: true,
      }),
      "?d=abc&theme=dark&mode=timeline&show-waits=true&show-setup=false&critical-only=false",
    );
  });

  it("filters ignored and short Post steps consistently", () => {
    assert.equal(
      shouldIgnoreStep({
        name: "Set up job",
        status: "completed",
        conclusion: "success",
        started_at: "2026-01-01T00:00:00Z",
      }),
      true,
    );
    assert.equal(
      shouldIgnoreStep(
        {
          name: "Set up job",
          status: "completed",
          conclusion: "success",
          started_at: "2026-01-01T00:00:00Z",
        },
        { showSetup: true },
      ),
      false,
    );
    assert.equal(
      shouldIgnoreStep({
        name: "Run tests",
        status: "completed",
        conclusion: "skipped",
        started_at: "2026-01-01T00:00:00Z",
      }),
      true,
    );
    assert.equal(
      shouldIgnoreStep({
        name: "Run tests",
        status: "completed",
        conclusion: "success",
        started_at: "2026-01-01T00:00:00Z",
      }),
      false,
    );

    assert.equal(shouldIgnorePostStep("Post actions/checkout", 1), true);
    assert.equal(shouldIgnorePostStep("Post Cache", 3), false);
    assert.equal(shouldIgnorePostStep("Build", 0), false);
  });
});
