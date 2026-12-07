import assert from "node:assert/strict";
import { describe, it } from "node:test";
import worker from "./index.ts";
import { parseCompactPayload, parseGitHubJobsInput } from "./schema.ts";
import { renderSvg } from "./svg.ts";
import { buildTimeline, type GitHubJob } from "./timeline.ts";

function iso(offsetSec: number): string {
  return new Date(
    Date.UTC(2026, 0, 1, 12, 0, 0) + offsetSec * 1000,
  ).toISOString();
}

const SAMPLE_JOBS: GitHubJob[] = [
  {
    id: 1,
    name: "Test",
    workflow_name: "Deploy",
    status: "completed",
    conclusion: "success",
    started_at: iso(0),
    completed_at: iso(40),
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
        status: "completed",
        conclusion: "success",
        number: 2,
        started_at: iso(10),
        completed_at: iso(40),
      },
    ],
  },
];

const fakeCtx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
  props: {},
} as unknown as ExecutionContext;

describe("effect/Schema validation", () => {
  it("rejects malformed compact payloads", () => {
    assert.throws(() => parseCompactPayload({ w: 123, j: "bad" }));
    assert.throws(() =>
      parseCompactPayload({
        w: "CI",
        j: [{ n: "Test", s: "bad", e: 10, t: [] }],
      }),
    );
  });

  it("accepts both { jobs: [...] } and raw [...] GitHub jobs inputs", () => {
    assert.equal(parseGitHubJobsInput({ jobs: SAMPLE_JOBS }).length, 1);
    assert.equal(parseGitHubJobsInput(SAMPLE_JOBS).length, 1);
    assert.throws(() => parseGitHubJobsInput({ invalid: true }));
  });
});

describe("renderSvg modes", () => {
  it("renders compact mode as a 118px critical-path strip", () => {
    const model = buildTimeline(SAMPLE_JOBS);
    const compact = renderSvg(model, { theme: "dark", mode: "compact" });
    assert.ok(compact.includes('height="118"'));
    assert.ok(compact.includes("Top bottlenecks:"));
    assert.ok(compact.includes("Run tests (30s)"));
  });
});

describe("Worker HTTP routes", () => {
  it("serves landing HTML on GET /", async () => {
    const res = await worker.fetch(
      new Request("https://example.test/"),
      {},
      fakeCtx,
    );
    assert.equal(res.status, 200);
    assert.ok(res.headers.get("content-type")?.includes("text/html"));
    const body = await res.text();
    assert.ok(body.includes("gha-timeline-graph"));
  });

  it("returns 404 for unknown paths and 405 for unsupported methods", async () => {
    const notFound = await worker.fetch(
      new Request("https://example.test/unknown"),
      {},
      fakeCtx,
    );
    assert.equal(notFound.status, 404);

    const badMethod = await worker.fetch(
      new Request("https://example.test/encode", { method: "GET" }),
      {},
      fakeCtx,
    );
    assert.equal(badMethod.status, 405);
  });

  it("encodes raw GitHub jobs via POST /encode and renders via GET /render.svg & /render", async () => {
    const encodeRes = await worker.fetch(
      new Request("https://example.test/encode?format=json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobs: SAMPLE_JOBS }),
      }),
      {},
      fakeCtx,
    );
    assert.equal(encodeRes.status, 200);
    const data = (await encodeRes.json()) as {
      d: string;
      svgUrl: string;
      htmlUrl: string;
      markdown: string;
    };
    assert.ok(data.d.length > 0);
    assert.ok(data.markdown.includes("<picture>"));

    // Render SVG (timeline & compact)
    const svgRes = await worker.fetch(new Request(data.svgUrl), {}, fakeCtx);
    assert.equal(svgRes.status, 200);
    assert.ok(svgRes.headers.get("content-type")?.includes("image/svg+xml"));
    assert.ok(svgRes.headers.get("cache-control")?.includes("immutable"));

    const compactRes = await worker.fetch(
      new Request(`https://example.test/render.svg?d=${data.d}&mode=compact`),
      {},
      fakeCtx,
    );
    assert.equal(compactRes.status, 200);
    const compactSvg = await compactRes.text();
    assert.ok(compactSvg.includes('height="118"'));

    // Render interactive HTML
    const htmlRes = await worker.fetch(new Request(data.htmlUrl), {}, fakeCtx);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes("Compact mode"));
    assert.ok(html.includes("Critical Path Breakdown"));
  });

  it("supports ?format=markdown and ?format=svg on POST /encode and rejects invalid bodies", async () => {
    const mdRes = await worker.fetch(
      new Request("https://example.test/encode?format=markdown&mode=compact", {
        method: "POST",
        body: JSON.stringify({ jobs: SAMPLE_JOBS }),
      }),
      {},
      fakeCtx,
    );
    assert.equal(mdRes.status, 200);
    const md = await mdRes.text();
    assert.ok(md.includes("mode=compact"));

    const badRes = await worker.fetch(
      new Request("https://example.test/encode", {
        method: "POST",
        body: JSON.stringify({ notJobs: true }),
      }),
      {},
      fakeCtx,
    );
    assert.equal(badRes.status, 400);

    const badDecode = await worker.fetch(
      new Request("https://example.test/render.svg?d=not-valid-deflate"),
      {},
      fakeCtx,
    );
    assert.equal(badDecode.status, 400);
  });
});
