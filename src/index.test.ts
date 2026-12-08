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
  it("serves landing HTML on GET / with SEO metadata, robots.txt, and sitemap.xml", async () => {
    const res = await worker.fetch(
      new Request("https://example.test/"),
      {},
      fakeCtx,
    );
    assert.equal(res.status, 200);
    assert.ok(res.headers.get("content-type")?.includes("text/html"));
    const body = await res.text();
    assert.ok(body.includes("gha-timeline-graph"));
    assert.ok(body.includes('name="description"'));
    assert.ok(body.includes('property="og:title"'));
    assert.ok(body.includes('rel="canonical"'));
    assert.ok(body.includes("application/ld+json"));

    const robotsRes = await worker.fetch(
      new Request("https://example.test/robots.txt"),
      {},
      fakeCtx,
    );
    assert.equal(robotsRes.status, 200);
    const robots = await robotsRes.text();
    assert.ok(robots.includes("Disallow: /render"));
    assert.ok(robots.includes("Sitemap: https://example.test/sitemap.xml"));

    const sitemapRes = await worker.fetch(
      new Request("https://example.test/sitemap.xml"),
      {},
      fakeCtx,
    );
    assert.equal(sitemapRes.status, 200);
    const sitemap = await sitemapRes.text();
    assert.ok(sitemap.includes("<loc>https://example.test/</loc>"));

    const faviconRes = await worker.fetch(
      new Request("https://example.test/favicon.ico"),
      {},
      fakeCtx,
    );
    assert.equal(faviconRes.status, 200);
    assert.ok(
      faviconRes.headers.get("content-type")?.includes("image/svg+xml"),
    );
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
    assert.ok(svgRes.headers.get("cache-control")?.includes("max-age=3600"));

    const compactRes = await worker.fetch(
      new Request(`https://example.test/render.svg?d=${data.d}&mode=compact`),
      {},
      fakeCtx,
    );
    assert.equal(compactRes.status, 200);
    const compactSvg = await compactRes.text();
    assert.ok(compactSvg.includes('height="118"'));

    // Render interactive HTML (includes direct links to Timeline, DAG, and Compact modes)
    const htmlRes = await worker.fetch(new Request(data.htmlUrl), {}, fakeCtx);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes("mode=timeline"));
    assert.ok(html.includes("mode=dag"));
    assert.ok(html.includes("mode=compact"));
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

  it("supports landing page query params and ?show-waits=false across routes", async () => {
    const landingRes = await worker.fetch(
      new Request(
        "https://example.test/?theme=light&mode=compact&show-waits=true",
      ),
      {},
      fakeCtx,
    );
    assert.equal(landingRes.status, 200);
    const landingHtml = await landingRes.text();
    assert.ok(landingHtml.includes('height="118"'));
    assert.ok(landingHtml.includes("theme=light&amp;mode=compact"));
    assert.ok(landingHtml.includes("mode: compact"));
    assert.ok(!landingHtml.includes("show-waits: false"));

    const dagLandingRes = await worker.fetch(
      new Request(
        "https://example.test/?mode=dag&show-waits=false&critical-only=true",
      ),
      {},
      fakeCtx,
    );
    const dagLandingHtml = await dagLandingRes.text();
    assert.ok(dagLandingHtml.includes("mode: dag"));
    assert.ok(dagLandingHtml.includes("show-waits: false"));
    assert.ok(dagLandingHtml.includes("critical-only: true"));
    assert.ok(dagLandingHtml.includes('opacity="0.22"'));
    assert.ok(
      dagLandingHtml.includes(
        "/:owner/:repo/runs/:runId.svg?mode=dag&amp;show-waits=false&amp;critical-only=true",
      ),
    );

    const jobsWithWait: GitHubJob[] = [
      {
        ...SAMPLE_JOBS[0],
        steps: [
          ...(SAMPLE_JOBS[0].steps ?? []),
          {
            name: "Wait for Build",
            status: "completed",
            conclusion: "success",
            number: 3,
            started_at: iso(10),
            completed_at: iso(20),
          },
        ],
      },
    ];

    const svgRes = await worker.fetch(
      new Request(
        "https://example.test/encode?format=svg&show-waits=false&theme=light",
        {
          method: "POST",
          body: JSON.stringify({ jobs: jobsWithWait }),
        },
      ),
      {},
      fakeCtx,
    );
    assert.equal(svgRes.status, 200);
    const svg = await svgRes.text();
    assert.ok(!svg.includes("Wait for Build"));
    assert.ok(svg.includes("Run tests"));

    const mdRes = await worker.fetch(
      new Request(
        "https://example.test/encode?format=markdown&show-waits=false",
        {
          method: "POST",
          body: JSON.stringify({ jobs: jobsWithWait }),
        },
      ),
      {},
      fakeCtx,
    );
    assert.equal(mdRes.status, 200);
    const md = await mdRes.text();
    assert.ok(md.includes("show-waits=false"));
  });

  it("enforces payload size limits with 413", async () => {
    const oversizedBody = "a".repeat(512 * 1024 + 10);
    const encodeRes = await worker.fetch(
      new Request("https://example.test/encode", {
        method: "POST",
        headers: { "Content-Length": String(oversizedBody.length) },
        body: oversizedBody,
      }),
      {},
      fakeCtx,
    );
    assert.equal(encodeRes.status, 413);

    const oversizedD = "a".repeat(16_385);
    const decodeRes = await worker.fetch(
      new Request(`https://example.test/render.svg?d=${oversizedD}`),
      {},
      fakeCtx,
    );
    assert.equal(decodeRes.status, 413);
  });

  it("fetches public GitHub runs, forwards optional token, and maps upstream errors", async () => {
    const originalFetch = globalThis.fetch;
    let capturedAuth: string | null = null;
    try {
      globalThis.fetch = (async (
        _input: RequestInfo | URL,
        init?: RequestInit,
      ) => {
        const headers = new Headers(init?.headers);
        capturedAuth = headers.get("Authorization");
        return new Response(JSON.stringify({ jobs: SAMPLE_JOBS }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }) as typeof fetch;

      const svgRes = await worker.fetch(
        new Request(
          "https://example.test/octocat/hello-world/runs/12345.svg?show-waits=false",
        ),
        { GITHUB_TOKEN: "test-token" },
        fakeCtx,
      );
      assert.equal(svgRes.status, 200);
      assert.equal(capturedAuth, "Bearer test-token");
      assert.ok(svgRes.headers.get("cache-control")?.includes("max-age=300"));
      const svg = await svgRes.text();
      assert.ok(svg.includes("Run tests"));

      const htmlRes = await worker.fetch(
        new Request("https://example.test/octocat/hello-world/runs/12345"),
        {},
        fakeCtx,
      );
      assert.equal(htmlRes.status, 200);
      const html = await htmlRes.text();
      assert.ok(html.includes("octocat/hello-world"));

      // 404 from GitHub API -> 404
      globalThis.fetch = (async () =>
        new Response("Not Found", { status: 404 })) as typeof fetch;
      const notFoundRes = await worker.fetch(
        new Request("https://example.test/octocat/missing/runs/999"),
        {},
        fakeCtx,
      );
      assert.equal(notFoundRes.status, 404);

      // 403 rate limit -> 429
      globalThis.fetch = (async () =>
        new Response("Forbidden", { status: 403 })) as typeof fetch;
      const rateLimitRes = await worker.fetch(
        new Request("https://example.test/octocat/hello-world/runs/999"),
        {},
        fakeCtx,
      );
      assert.equal(rateLimitRes.status, 429);

      // 500 upstream -> 502
      globalThis.fetch = (async () =>
        new Response("Server Error", { status: 500 })) as typeof fetch;
      const upstreamErrRes = await worker.fetch(
        new Request("https://example.test/octocat/hello-world/runs/999"),
        {},
        fakeCtx,
      );
      assert.equal(upstreamErrRes.status, 502);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("wires full OpenGraph, Twitter, and og:site_name tags on landing HTML", async () => {
    const landingRes = await worker.fetch(
      new Request("https://example.test/"),
      {},
      fakeCtx,
    );
    const html = await landingRes.text();
    assert.ok(html.includes("<title>gha-timeline-graph"));
    assert.ok(
      html.includes('property="og:site_name" content="gha-timeline-graph"'),
    );
    assert.ok(html.includes('property="og:title"'));
    assert.ok(html.includes('property="og:description"'));
    assert.ok(
      html.includes(
        'property="og:image" content="https://example.test/og.png"',
      ),
    );
    assert.ok(
      html.includes('name="twitter:card" content="summary_large_image"'),
    );
    assert.ok(
      html.includes(
        'name="twitter:image" content="https://example.test/og.png"',
      ),
    );
    assert.ok(html.includes('type="application/ld+json"'));
  });
});
