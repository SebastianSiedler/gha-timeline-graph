import { renderLandingHtml, renderRunHtml } from "./html.ts";
import {
  compactJobs,
  decodeCompactPayload,
  encodeCompactPayload,
} from "./payload.ts";
import {
  parseEncodeFormat,
  parseGitHubJobsInput,
  parseRenderMode,
  parseTheme,
  type RenderMode,
} from "./schema.ts";
import { renderSvg } from "./svg.ts";
import { buildTimeline, type GitHubJob } from "./timeline.ts";

export interface WorkerEnv {
  GITHUB_TOKEN?: string;
}

const MAX_ENCODE_BODY_BYTES = 512 * 1024;
const RUN_ROUTE_REGEX =
  /^\/([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)\/runs\/(\d+)(\.svg)?$/;

async function readBodyWithLimit(
  request: Request,
  maxBytes: number,
): Promise<string> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) {
    throw new Error("Request body exceeds 512 KB limit");
  }
  const stream = request.body;
  if (!stream) {
    return "";
  }
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("Request body exceeds 512 KB limit");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(out);
}

function renderSummaryMarkdown(
  origin: string,
  encoded: string,
  mode: RenderMode,
): string {
  const modeSuffix = mode === "compact" ? "&mode=compact" : "";
  const darkUrl = `${origin}/render.svg?d=${encoded}&theme=dark${modeSuffix}`;
  const lightUrl = `${origin}/render.svg?d=${encoded}&theme=light${modeSuffix}`;
  const htmlUrl = `${origin}/render?d=${encoded}${modeSuffix}`;
  return [
    "### ⏱️ Pipeline Timeline & Critical Path",
    "",
    `<a href="${htmlUrl}">`,
    "  <picture>",
    `    <source media="(prefers-color-scheme: dark)" srcset="${darkUrl}">`,
    `    <img alt="Pipeline Timeline & Critical Path" src="${lightUrl}">`,
    "  </picture>",
    "</a>",
    "",
  ].join("\n");
}

async function fetchRunJobs(
  owner: string,
  repo: string,
  runId: string,
  token?: string,
): Promise<{ jobs: GitHubJob[] } | { error: string; status: number }> {
  const allJobs: GitHubJob[] = [];
  let page = 1;

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "gha-timeline-graph",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  while (page <= 5) {
    const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${encodeURIComponent(runId)}/jobs?per_page=100&page=${page}`;
    const res = await fetch(url, { headers });

    if (!res.ok) {
      const status = res.status === 404 ? 404 : res.status === 403 ? 429 : 502;
      const detail =
        res.status === 404
          ? "Workflow run not found (note: only public repositories are supported without authentication)."
          : res.status === 403
            ? "GitHub API rate limit exceeded. Try again shortly."
            : `GitHub API returned ${res.status}.`;
      return { error: detail, status };
    }

    const parsed: unknown = await res.json();
    const pageJobs = parseGitHubJobsInput(parsed);
    allJobs.push(...pageJobs);
    if (pageJobs.length < 100) {
      break;
    }
    page += 1;
  }

  return { jobs: allJobs };
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    // Stateless encoder for private repositories: accepts raw GitHub `/actions/runs/:id/jobs` JSON
    if (url.pathname === "/encode") {
      if (request.method !== "POST") {
        return new Response("Method Not Allowed. Use POST /encode.", {
          status: 405,
        });
      }
      try {
        const rawBody = await readBodyWithLimit(request, MAX_ENCODE_BODY_BYTES);
        if (!rawBody.trim()) {
          return new Response("Empty request body", { status: 400 });
        }
        const parsed: unknown = JSON.parse(rawBody);
        const rawJobs = parseGitHubJobsInput(parsed);

        const excludeJob = url.searchParams.get("exclude") ?? undefined;
        const format = parseEncodeFormat(url.searchParams.get("format"));
        const theme = parseTheme(url.searchParams.get("theme"));
        const mode = parseRenderMode(url.searchParams.get("mode"));

        const compact = compactJobs(rawJobs, excludeJob);
        const d = await encodeCompactPayload(compact);

        if (format === "svg") {
          const decoded = await decodeCompactPayload(d);
          const model = buildTimeline(decoded);
          return new Response(renderSvg(model, { theme, mode }), {
            headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
          });
        }

        const markdown = renderSummaryMarkdown(url.origin, d, mode);
        if (format === "markdown") {
          return new Response(markdown, {
            headers: { "Content-Type": "text/markdown; charset=utf-8" },
          });
        }

        const modeSuffix = mode === "compact" ? "&mode=compact" : "";
        return Response.json({
          d,
          svgUrl: `${url.origin}/render.svg?d=${d}&theme=dark${modeSuffix}`,
          svgLightUrl: `${url.origin}/render.svg?d=${d}&theme=light${modeSuffix}`,
          htmlUrl: `${url.origin}/render?d=${d}${modeSuffix}`,
          markdown,
        });
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : "Failed to encode jobs payload";
        const status = msg.includes("limit") ? 413 : 400;
        return new Response(msg, {
          status,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    if (url.pathname === "/" || url.pathname === "") {
      return new Response(renderLandingHtml(url.origin), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        },
      });
    }

    // Stateless payload route for private repositories: /render.svg?d=... or /render?d=...
    if (url.pathname === "/render" || url.pathname === "/render.svg") {
      const encoded = url.searchParams.get("d");
      if (!encoded) {
        return new Response("Missing required query parameter: d", {
          status: 400,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
      const theme = parseTheme(url.searchParams.get("theme"));
      const mode = parseRenderMode(url.searchParams.get("mode"));

      try {
        const jobs = await decodeCompactPayload(encoded);
        const model = buildTimeline(jobs);
        const cacheControl = "public, max-age=31536000, immutable";

        if (url.pathname === "/render.svg") {
          return new Response(renderSvg(model, { theme, mode }), {
            headers: {
              "Content-Type": "image/svg+xml; charset=utf-8",
              "Cache-Control": cacheControl,
            },
          });
        }

        return new Response(
          renderRunHtml(model, {
            encodedPayload: encoded,
            origin: url.origin,
            theme,
            mode,
          }),
          {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": cacheControl,
            },
          },
        );
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : "Invalid timeline payload";
        return new Response(msg, {
          status: 400,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
    }

    const match = RUN_ROUTE_REGEX.exec(url.pathname);
    if (!match) {
      return new Response(
        "Not Found. Expected /:owner/:repo/runs/:runId or /:owner/:repo/runs/:runId.svg",
        { status: 404 },
      );
    }

    const [, owner, repo, runId, svgExt] = match;
    const isSvg = svgExt === ".svg";
    const theme = parseTheme(url.searchParams.get("theme"));
    const mode = parseRenderMode(url.searchParams.get("mode"));
    const excludeJob = url.searchParams.get("exclude") ?? undefined;

    // Check Cloudflare edge cache first (when running in Workers runtime)
    const cache = typeof caches !== "undefined" ? caches.default : undefined;
    const cacheKey = new Request(url.toString(), { method: "GET" });
    if (cache) {
      const cached = await cache.match(cacheKey);
      if (cached) {
        return cached;
      }
    }

    const result = await fetchRunJobs(owner, repo, runId, env.GITHUB_TOKEN);
    if ("error" in result) {
      return new Response(result.error, {
        status: result.status,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    const model = buildTimeline(result.jobs, { excludeJobName: excludeJob });

    const cacheControl = model.isCompleted
      ? "public, max-age=31536000, immutable"
      : "public, max-age=5";

    const response = isSvg
      ? new Response(renderSvg(model, { theme, mode }), {
          headers: {
            "Content-Type": "image/svg+xml; charset=utf-8",
            "Cache-Control": cacheControl,
          },
        })
      : new Response(
          renderRunHtml(model, {
            owner,
            repo,
            runId,
            origin: url.origin,
            theme,
            mode,
          }),
          {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": cacheControl,
            },
          },
        );

    if (cache && model.isCompleted) {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }

    return response;
  },
};
