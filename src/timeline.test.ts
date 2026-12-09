import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EXAMPLE_PAYLOAD } from "./example.ts";
import {
  compactJobs,
  compactPayloadToJobs,
  decodeCompactPayload,
  encodeCompactPayload,
} from "./payload.ts";
import { renderSvg, renderTimelineSvg } from "./svg.ts";
import {
  buildTimeline,
  formatDuration,
  formatTick,
  type GitHubJob,
} from "./timeline.ts";

function iso(offsetSec: number): string {
  return new Date(
    Date.UTC(2026, 0, 1, 12, 0, 0) + offsetSec * 1000,
  ).toISOString();
}

describe("formatters", () => {
  it("formats durations and axis ticks", () => {
    assert.equal(formatDuration(0), "<1s");
    assert.equal(formatDuration(42), "42s");
    assert.equal(formatDuration(60), "1m");
    assert.equal(formatDuration(124), "2m 4s");
    assert.equal(formatTick(0), "0:00");
    assert.equal(formatTick(85), "1:25");
  });
});

describe("buildTimeline & renderTimelineSvg", () => {
  it("traces critical path across concurrent jobs with an explicit Wait for Test job step", () => {
    const jobs: GitHubJob[] = [
      {
        id: 1,
        name: "Test",
        workflow_name: "CI",
        status: "completed",
        conclusion: "success",
        started_at: iso(0),
        completed_at: iso(50),
        steps: [
          {
            name: "Set up job",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(0),
            completed_at: iso(1),
          },
          {
            name: "Checkout",
            status: "completed",
            conclusion: "success",
            number: 2,
            started_at: iso(1),
            completed_at: iso(4),
          },
          {
            name: "Setup pnpm",
            status: "completed",
            conclusion: "success",
            number: 3,
            started_at: iso(1),
            completed_at: iso(6),
          },
          {
            name: "Parallel group",
            status: "completed",
            conclusion: "success",
            number: 4,
            started_at: iso(1),
            completed_at: iso(6),
          },
          {
            name: "Lint",
            status: "completed",
            conclusion: "success",
            number: 5,
            started_at: iso(6),
            completed_at: iso(20),
          },
          {
            name: "Run tests",
            status: "completed",
            conclusion: "success",
            number: 6,
            started_at: iso(6),
            completed_at: iso(49),
          },
          {
            name: "Parallel group",
            status: "completed",
            conclusion: "success",
            number: 7,
            started_at: iso(6),
            completed_at: iso(49),
          },
        ],
      },
      {
        id: 2,
        name: "Deploy",
        workflow_name: "CI",
        status: "completed",
        conclusion: "success",
        started_at: iso(0),
        completed_at: iso(80),
        steps: [
          {
            name: "Install deps",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(2),
            completed_at: iso(12),
          },
          {
            name: "Build",
            status: "completed",
            conclusion: "success",
            number: 2,
            started_at: iso(12),
            completed_at: iso(22),
          },
          {
            name: "Restore cache",
            status: "completed",
            conclusion: "success",
            number: 3,
            started_at: iso(12),
            completed_at: iso(13),
          },
          {
            name: "Wait for Test job before deploy",
            status: "completed",
            conclusion: "success",
            number: 4,
            started_at: iso(13),
            completed_at: iso(51),
          },
          {
            name: "Deploy web",
            status: "completed",
            conclusion: "success",
            number: 5,
            started_at: iso(51),
            completed_at: iso(78),
          },
          {
            name: "Deploy docs",
            status: "completed",
            conclusion: "success",
            number: 6,
            started_at: iso(51),
            completed_at: iso(70),
          },
          {
            name: "Verify live",
            status: "completed",
            conclusion: "success",
            number: 7,
            started_at: iso(78),
            completed_at: iso(80),
          },
        ],
      },
    ];

    const model = buildTimeline(jobs);
    assert.equal(model.isCompleted, true);
    assert.deepEqual(
      model.criticalSteps.map((s) => `${s.jobName}:${s.name}`),
      [
        "Test:Setup pnpm",
        "Test:Run tests",
        "Deploy:Deploy web",
        "Deploy:Verify live",
      ],
    );
    assert.equal(
      model.criticalLinks.some((l) => l.crossJob),
      true,
    );

    const svg = renderTimelineSvg(model, { theme: "dark" });
    assert.ok(svg.startsWith("<svg "));
    assert.ok(svg.includes("Test"));
    assert.ok(svg.includes("Deploy"));
    assert.ok(!svg.includes("Parallel group"));
    assert.ok(svg.includes('data-kind="crit"'));
    assert.ok(svg.includes('data-kind="wait"'));
  });

  it("traces critical path across standard needs: sequential jobs", () => {
    const jobs: GitHubJob[] = [
      {
        id: 10,
        name: "Build",
        workflow_name: "Release",
        status: "completed",
        conclusion: "success",
        started_at: iso(0),
        completed_at: iso(30),
        steps: [
          {
            name: "Compile",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(2),
            completed_at: iso(29),
          },
        ],
      },
      {
        id: 11,
        name: "Publish",
        workflow_name: "Release",
        status: "completed",
        conclusion: "success",
        started_at: iso(33),
        completed_at: iso(50),
        steps: [
          {
            name: "Upload package",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(34),
            completed_at: iso(49),
          },
        ],
      },
    ];

    const model = buildTimeline(jobs);
    assert.deepEqual(
      model.criticalSteps.map((s) => `${s.jobName}:${s.name}`),
      ["Build:Compile", "Publish:Upload package"],
    );
    assert.equal(model.criticalLinks.length, 1);
    assert.equal(model.criticalLinks[0].crossJob, true);
  });

  it("escapes XML special characters in SVG output", () => {
    const jobs: GitHubJob[] = [
      {
        id: 1,
        name: "Test <script>&\"'",
        workflow_name: "CI",
        status: "completed",
        conclusion: "success",
        started_at: iso(0),
        completed_at: iso(10),
        steps: [
          {
            name: "Run <img onerror=alert(1)>",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(1),
            completed_at: iso(9),
          },
        ],
      },
    ];

    const svg = renderTimelineSvg(buildTimeline(jobs), { theme: "light" });
    assert.ok(!svg.includes("<script>"));
    assert.ok(!svg.includes("<img "));
    assert.ok(svg.includes("&lt;script&gt;"));
  });

  it("round-trips compact deflate-raw payloads for private repositories", async () => {
    const jobs: GitHubJob[] = [
      {
        id: 1,
        name: "Test",
        workflow_name: "Deploy",
        status: "completed",
        conclusion: "success",
        started_at: iso(0),
        completed_at: iso(30),
        steps: [
          {
            name: "Install",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(0),
            completed_at: iso(10),
          },
          {
            name: "Test",
            status: "completed",
            conclusion: "success",
            number: 2,
            started_at: iso(10),
            completed_at: iso(30),
          },
        ],
      },
    ];

    const compact = compactJobs(jobs);
    const encoded = await encodeCompactPayload(compact);
    assert.ok(encoded.length < 200);

    const decoded = await decodeCompactPayload(encoded);
    const model = buildTimeline(decoded);
    assert.equal(model.workflowName, "Deploy");
    assert.equal(model.totalWallSec, 30);
    assert.deepEqual(
      model.criticalSteps.map((s) => s.name),
      ["Install", "Test"],
    );
  });

  it("adds a Queued wait bar when an independent job starts late", () => {
    const jobs: GitHubJob[] = [
      {
        id: 1,
        name: "Test",
        workflow_name: "Deploy",
        status: "completed",
        conclusion: "success",
        started_at: iso(0),
        completed_at: iso(86),
        steps: [
          {
            name: "Run tests",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(2),
            completed_at: iso(85),
          },
        ],
      },
      {
        id: 2,
        name: "Deploy to staging",
        workflow_name: "Deploy",
        status: "completed",
        conclusion: "success",
        started_at: iso(71),
        completed_at: iso(155),
        steps: [
          {
            name: "Deploy",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(73),
            completed_at: iso(154),
          },
        ],
      },
    ];

    const model = buildTimeline(jobs);
    const deployJob = model.jobs.find((j) => j.name === "Deploy to staging");
    assert.ok(deployJob);
    assert.equal(deployJob.steps[0].name, "Queued (runner / concurrency)");
    assert.equal(deployJob.steps[0].durationSec, 71);
    assert.equal(deployJob.steps[0].kind, "wait");
    // Active critical path still only counts real work, not queue time
    assert.deepEqual(
      model.criticalSteps.map((s) => s.name),
      ["Deploy"],
    );
  });

  it("preserves elapsed duration for in_progress steps in compact payloads", async () => {
    const baseMs = Date.UTC(2026, 0, 1, 12, 0, 0);
    const nowSec = Math.floor(baseMs / 1000) + 50;
    const jobs: GitHubJob[] = [
      {
        id: 1,
        name: "Test",
        workflow_name: "Deploy",
        status: "in_progress",
        conclusion: null,
        started_at: iso(0),
        completed_at: null,
        steps: [
          {
            name: "Install",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(0),
            completed_at: iso(10),
          },
          {
            name: "Run tests",
            status: "in_progress",
            conclusion: null,
            number: 2,
            started_at: iso(10),
            completed_at: null,
          },
        ],
      },
    ];

    const compact = compactJobs(jobs, undefined, nowSec);
    const encoded = await encodeCompactPayload(compact);
    const decoded = await decodeCompactPayload(encoded);
    const model = buildTimeline(decoded);

    const runTests = model.jobs[0].steps.find((s) => s.name === "Run tests");
    assert.ok(runTests);
    assert.equal(runTests.kind, "in_progress");
    assert.equal(runTests.durationSec, 40);
  });

  it("hides 'Wait for ...' steps when showWaits is false while preserving cross-job critical path", () => {
    const jobs: GitHubJob[] = [
      {
        id: 1,
        name: "Test",
        workflow_name: "Deploy",
        status: "completed",
        conclusion: "success",
        started_at: iso(0),
        completed_at: iso(50),
        steps: [
          {
            name: "Run tests",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(0),
            completed_at: iso(50),
          },
        ],
      },
      {
        id: 2,
        name: "Deploy",
        workflow_name: "Deploy",
        status: "completed",
        conclusion: "success",
        started_at: iso(0),
        completed_at: iso(70),
        steps: [
          {
            name: "Build",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(0),
            completed_at: iso(20),
          },
          {
            name: "Wait for Build",
            status: "completed",
            conclusion: "success",
            number: 2,
            started_at: iso(10),
            completed_at: iso(20),
          },
          {
            name: "Wait for Test job before deploy",
            status: "completed",
            conclusion: "success",
            number: 3,
            started_at: iso(20),
            completed_at: iso(50),
          },
          {
            name: "Deploy Worker",
            status: "completed",
            conclusion: "success",
            number: 4,
            started_at: iso(50),
            completed_at: iso(70),
          },
        ],
      },
    ];

    const model = buildTimeline(jobs, { showWaits: false });
    const deployJob = model.jobs.find((j) => j.name === "Deploy");
    assert.ok(deployJob);
    assert.deepEqual(
      deployJob.steps.map((s) => s.name),
      ["Build", "Deploy Worker"],
    );
    assert.deepEqual(
      model.criticalSteps.map((s) => `${s.jobName}:${s.name}`),
      ["Test:Run tests", "Deploy:Deploy Worker"],
    );
    assert.equal(model.criticalLinks.length, 1);
    assert.equal(model.criticalLinks[0].crossJob, true);
  });

  it("handles empty or all-skipped jobs cleanly in both SVG modes", () => {
    const model = buildTimeline([
      {
        id: 1,
        name: "Skipped job",
        workflow_name: "CI",
        status: "completed",
        conclusion: "skipped",
        started_at: iso(0),
        completed_at: iso(0),
        steps: [],
      },
    ]);
    assert.equal(model.jobs.length, 0);
    assert.ok(renderSvg(model, { mode: "timeline" }).includes("No completed"));
    assert.ok(renderSvg(model, { mode: "compact" }).includes("No critical"));
  });

  it("marks failed steps and detects background steps", () => {
    const model = buildTimeline([
      {
        id: 1,
        name: "Deploy",
        workflow_name: "CI",
        status: "completed",
        conclusion: "failure",
        started_at: iso(0),
        completed_at: iso(30),
        steps: [
          {
            name: "Build",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(0),
            completed_at: iso(20),
          },
          {
            name: "Fetch cache",
            status: "completed",
            conclusion: "success",
            number: 2,
            started_at: iso(0),
            completed_at: iso(5),
          },
          {
            name: "Check secrets",
            status: "completed",
            conclusion: "failure",
            number: 3,
            started_at: iso(5),
            completed_at: iso(30),
          },
        ],
      },
    ]);

    const build = model.jobs[0].steps.find((s) => s.name === "Build");
    const check = model.jobs[0].steps.find((s) => s.name === "Check secrets");
    assert.equal(build?.isBackground, true);
    assert.equal(check?.kind, "failure");

    const svg = renderTimelineSvg(model);
    assert.ok(svg.includes(">bg<"));
    assert.ok(svg.includes('data-kind="failure"'));
  });

  it("includes 0-second (<1s) sequential steps so the critical path stays continuous", () => {
    const jobs: GitHubJob[] = [
      {
        id: 1,
        name: "Test (Bun)",
        workflow_name: "Check",
        status: "completed",
        conclusion: "success",
        started_at: iso(0),
        completed_at: iso(45),
        steps: [
          {
            name: "Set up runner",
            status: "completed",
            conclusion: "success",
            number: 2,
            started_at: iso(0),
            completed_at: iso(0),
          },
          {
            name: "Checkout",
            status: "completed",
            conclusion: "success",
            number: 3,
            started_at: iso(0),
            completed_at: iso(4),
          },
          {
            name: "Pre-pull images",
            status: "completed",
            conclusion: "success",
            number: 4,
            started_at: iso(4),
            completed_at: iso(4),
          },
          {
            name: "Install dependencies",
            status: "completed",
            conclusion: "success",
            number: 5,
            started_at: iso(4),
            completed_at: iso(15),
          },
          {
            name: "Run tests",
            status: "completed",
            conclusion: "success",
            number: 6,
            started_at: iso(15),
            completed_at: iso(45),
          },
        ],
      },
    ];

    const model = buildTimeline(jobs);
    assert.deepEqual(
      model.criticalSteps.map((s) => s.name),
      [
        "Set up runner",
        "Checkout",
        "Pre-pull images",
        "Install dependencies",
        "Run tests",
      ],
    );
    assert.equal(model.criticalActiveSec, 45);
  });

  it("shows Set up job and Complete job only when showSetup is true", () => {
    const jobs: GitHubJob[] = [
      {
        id: 1,
        name: "Bun - Windows",
        workflow_name: "ci",
        status: "completed",
        conclusion: "success",
        started_at: iso(0),
        completed_at: iso(15),
        steps: [
          {
            name: "Set up job",
            status: "completed",
            conclusion: "success",
            number: 1,
            started_at: iso(0),
            completed_at: iso(4),
          },
          {
            name: "Run tests",
            status: "completed",
            conclusion: "success",
            number: 2,
            started_at: iso(4),
            completed_at: iso(14),
          },
          {
            name: "Complete job",
            status: "completed",
            conclusion: "success",
            number: 3,
            started_at: iso(14),
            completed_at: iso(15),
          },
        ],
      },
    ];

    const hidden = buildTimeline(jobs);
    assert.deepEqual(
      hidden.jobs[0].steps.map((s) => s.name),
      ["Run tests"],
    );

    const shown = buildTimeline(jobs, { showSetup: true });
    assert.deepEqual(
      shown.jobs[0].steps.map((s) => s.name),
      ["Set up job", "Run tests", "Complete job"],
    );
    assert.deepEqual(
      shown.criticalSteps.map((s) => s.name),
      ["Set up job", "Run tests", "Complete job"],
    );
  });

  it("renders valid SVG without NaN or undefined across all EXAMPLE_PAYLOAD combinations", () => {
    const jobs = compactPayloadToJobs(EXAMPLE_PAYLOAD);
    for (const theme of ["dark", "light"] as const) {
      for (const mode of ["timeline", "compact"] as const) {
        for (const showWaits of [true, false]) {
          const model = buildTimeline(jobs, { showWaits });
          const svg = renderSvg(model, { theme, mode });
          assert.ok(svg.startsWith("<svg "));
          assert.ok(svg.endsWith("</svg>"));
          assert.ok(
            !svg.includes("NaN"),
            `Found NaN in ${theme}/${mode}/${showWaits}`,
          );
          assert.ok(
            !svg.includes("undefined"),
            `Found undefined in ${theme}/${mode}/${showWaits}`,
          );
          if (!showWaits) {
            assert.ok(!svg.includes("Wait for "));
          }
        }
      }
    }
  });
});
