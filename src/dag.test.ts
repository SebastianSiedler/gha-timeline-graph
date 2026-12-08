import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDag, renderDagSvg } from "./dag.ts";
import { EXAMPLE_PAYLOAD } from "./example.ts";
import { compactPayloadToJobs } from "./payload.ts";
import { renderSvg } from "./svg.ts";
import { buildTimeline } from "./timeline.ts";

describe("Jenkins-style DAG layout", () => {
  it("groups parallel steps into stages and connects cross-job critical links left-to-right", () => {
    const jobs = compactPayloadToJobs(EXAMPLE_PAYLOAD);
    const model = buildTimeline(jobs, { showWaits: false });
    const dag = buildDag(model);

    // Every edge must advance strictly left-to-right
    const stageById = new Map(dag.stages.map((s) => [s.id, s]));
    for (const edge of dag.edges) {
      const from = stageById.get(edge.fromStageId);
      const to = stageById.get(edge.toStageId);
      assert.ok(from && to);
      assert.ok(
        to.col > from.col,
        `Expected ${from.id} (col ${from.col}) -> ${to.id} (col ${to.col}) to go left-to-right`,
      );
    }

    // Parallel steps in Test (Lint, Type check, Run tests & coverage) share one stage
    const testParallel = dag.stages.find((s) =>
      s.steps.some((st) => st.name === "Run tests & coverage"),
    );
    assert.ok(testParallel);
    assert.equal(testParallel.steps.length, 3);

    // Cross-job critical edge connects Test -> Deploy
    assert.ok(dag.edges.some((e) => e.crossJob && e.isCritical));
  });

  it("renders valid DAG SVGs across themes without NaN or undefined", () => {
    const jobs = compactPayloadToJobs(EXAMPLE_PAYLOAD);
    for (const theme of ["dark", "light"] as const) {
      const model = buildTimeline(jobs, { showWaits: false });
      const svg = renderSvg(model, { theme, mode: "dag" });
      assert.ok(svg.startsWith("<svg "));
      assert.ok(svg.endsWith("</svg>"));
      assert.ok(svg.includes("Pipeline DAG"));
      assert.ok(!svg.includes("NaN"));
      assert.ok(!svg.includes("undefined"));
      assert.ok(!svg.includes("Wait for "));
    }
  });

  it("does not group a 1-second sequential step with the next step that starts when it finishes", () => {
    const base = Date.UTC(2026, 0, 1, 12, 0, 0);
    const iso = (s: number) => new Date(base + s * 1000).toISOString();
    const model = buildTimeline([
      {
        id: 1,
        name: "Deploy",
        workflow_name: "CI & Deploy",
        status: "completed",
        conclusion: "success",
        started_at: iso(0),
        completed_at: iso(23),
        steps: [
          {
            name: "Setup Node",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(0),
            completed_at: iso(12),
          },
          {
            name: "Install dependencies",
            status: "completed",
            conclusion: "success",
            number: 2,
            started_at: iso(12),
            completed_at: iso(13),
          },
          {
            name: "Deploy Worker (Alchemy)",
            status: "completed",
            conclusion: "success",
            number: 3,
            started_at: iso(13),
            completed_at: iso(23),
          },
        ],
      },
    ]);

    const dag = buildDag(model);
    assert.equal(dag.stages.length, 3);
    assert.deepEqual(
      dag.stages.map((st) => st.steps.map((s) => s.name)),
      [["Setup Node"], ["Install dependencies"], ["Deploy Worker (Alchemy)"]],
    );
  });

  it("handles empty timelines cleanly", () => {
    const model = buildTimeline([]);
    const svg = renderDagSvg(model);
    assert.ok(svg.includes("No completed"));
  });

  it("keeps symmetric left/right rail clearance around outer columns and dims non-critical nodes in criticalOnly mode", () => {
    const jobs = compactPayloadToJobs(EXAMPLE_PAYLOAD);
    const model = buildTimeline(jobs, { showWaits: false });
    const svg = renderSvg(model, {
      theme: "dark",
      mode: "dag",
      criticalOnly: true,
    });

    assert.ok(svg.includes('opacity="0.22"'));
    assert.ok(svg.includes('stroke-opacity="0.22"'));

    // Extract start/end terminal circles and verify symmetric spacing to outer node centers
    const terminalMatches = [
      ...svg.matchAll(/<circle cx="(\d+(?:\.\d+)?)" cy="[\d.]+" r="5"/g),
    ].map((m) => Number(m[1]));
    assert.equal(terminalMatches.length, 2);
    const [startX, endX] = terminalMatches;

    const nodeXs = [
      ...svg.matchAll(/<circle cx="(\d+(?:\.\d+)?)" cy="[\d.]+" r="11"/g),
    ].map((m) => Number(m[1]));
    const minNodeX = Math.min(...nodeXs);
    const maxNodeX = Math.max(...nodeXs);

    // Both Start->firstCol and lastCol->End must be equal (110px = BOX_HALF 76 + STEM 34)
    assert.equal(minNodeX - startX, endX - maxNodeX);
    assert.ok(minNodeX - startX >= 100);
  });
});
