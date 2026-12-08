import * as Effect from "effect/Effect";
import {
  type AppError,
  BadRequestError,
  errorToResponse,
  GitHubApiError,
  MethodNotAllowedError,
  NotFoundError,
  PayloadTooLargeError,
} from "./errors.ts";
import { renderLandingHtmlEffect, renderRunHtmlEffect } from "./html.ts";
import { getOgImageBytes } from "./og-image.ts";
import {
  buildRenderQuery,
  parseRenderOptions,
  type RenderOptions,
} from "./options.ts";
import {
  compactJobs,
  decodeCompactPayloadEffect,
  encodeCompactPayloadEffect,
} from "./payload.ts";
import { parseEncodeFormat, parseGitHubJobsInput } from "./schema.ts";
import { renderSvg } from "./svg.ts";
import { buildTimeline, type GitHubJob } from "./timeline.ts";
import { FAVICON_SVG } from "./ui/shared.ts";

export interface WorkerEnv {
  GITHUB_TOKEN?: string;
}

const MAX_ENCODE_BODY_BYTES = 512 * 1024;
const RUN_ROUTE_REGEX =
  /^\/([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)\/runs\/(\d+)(\.svg)?$/;

function readBodyWithLimitEffect(
  request: Request,
  maxBytes: number,
): Effect.Effect<string, BadRequestError | PayloadTooLargeError> {
  return Effect.gen(function* () {
    const contentLength = request.headers.get("content-length");
    if (contentLength && Number(contentLength) > maxBytes) {
      return yield* new PayloadTooLargeError({
        message: "Request body exceeds 512 KB limit",
      });
    }
    const stream = request.body;
    if (!stream) {
      return "";
    }
    return yield* Effect.tryPromise({
      try: async () => {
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
            throw new PayloadTooLargeError({
              message: "Request body exceeds 512 KB limit",
            });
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
      },
      catch: (cause) =>
        cause instanceof PayloadTooLargeError
          ? cause
          : new BadRequestError({
              message: "Failed to read request body",
              cause,
            }),
    });
  });
}

function renderSummaryMarkdown(
  origin: string,
  encoded: string,
  opts: RenderOptions,
): string {
  const darkUrl = `${origin}/render.svg${buildRenderQuery({ ...opts, theme: "dark" }, { d: encoded, includeDefaults: true })}`;
  const lightUrl = `${origin}/render.svg${buildRenderQuery({ ...opts, theme: "light" }, { d: encoded, includeDefaults: true })}`;
  const htmlUrl = `${origin}/render${buildRenderQuery({ ...opts, theme: "dark" }, { d: encoded })}`;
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

function fetchRunJobsEffect(
  owner: string,
  repo: string,
  runId: string,
  token?: string,
): Effect.Effect<GitHubJob[], GitHubApiError> {
  return Effect.gen(function* () {
    const allJobs: GitHubJob[] = [];
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "gha-timeline-graph",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    for (let page = 1; page <= 5; page += 1) {
      const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${encodeURIComponent(runId)}/jobs?per_page=100&page=${page}`;
      const res = yield* Effect.tryPromise({
        try: () => fetch(apiUrl, { headers }),
        catch: (cause) =>
          new GitHubApiError({
            status: 502,
            message: "Failed to reach GitHub API",
            cause,
          }),
      });

      if (!res.ok) {
        const status: 404 | 429 | 502 =
          res.status === 404 ? 404 : res.status === 403 ? 429 : 502;
        const message =
          res.status === 404
            ? "Workflow run not found (note: only public repositories are supported without authentication)."
            : res.status === 403
              ? "GitHub API rate limit exceeded. Try again shortly."
              : `GitHub API returned ${res.status}.`;
        return yield* new GitHubApiError({ status, message });
      }

      const rawJson = yield* Effect.tryPromise({
        try: () => res.json() as Promise<unknown>,
        catch: (cause) =>
          new GitHubApiError({
            status: 502,
            message: "Invalid JSON from GitHub API",
            cause,
          }),
      });

      const pageJobs = yield* Effect.try({
        try: () => parseGitHubJobsInput(rawJson),
        catch: (cause) =>
          new GitHubApiError({
            status: 502,
            message: "Unexpected GitHub API jobs payload",
            cause,
          }),
      });

      allJobs.push(...pageJobs);
      if (pageJobs.length < 100) {
        break;
      }
    }

    return allJobs;
  }).pipe(
    Effect.timeout("10 seconds"),
    Effect.catchTag("TimeoutError", () =>
      Effect.fail(
        new GitHubApiError({
          status: 502,
          message: "GitHub API request timed out",
        }),
      ),
    ),
  );
}

function handleEncode(
  request: Request,
  url: URL,
): Effect.Effect<Response, AppError> {
  return Effect.gen(function* () {
    if (request.method !== "POST") {
      return yield* new MethodNotAllowedError({
        message: "Method Not Allowed. Use POST /encode.",
      });
    }

    const rawBody = yield* readBodyWithLimitEffect(
      request,
      MAX_ENCODE_BODY_BYTES,
    );
    if (!rawBody.trim()) {
      return yield* new BadRequestError({ message: "Empty request body" });
    }

    const parsed = yield* Effect.try({
      try: () => JSON.parse(rawBody) as unknown,
      catch: (cause) =>
        new BadRequestError({ message: "Invalid JSON request body", cause }),
    });

    const rawJobs = yield* Effect.try({
      try: () => parseGitHubJobsInput(parsed),
      catch: (cause) =>
        new BadRequestError({
          message: "Expected GitHub jobs JSON ({ jobs: [...] } or [...])",
          cause,
        }),
    });

    const excludeJob = url.searchParams.get("exclude") ?? undefined;
    const format = parseEncodeFormat(url.searchParams.get("format"));
    const opts = parseRenderOptions(url.searchParams);

    const compact = compactJobs(rawJobs, excludeJob);
    const d = yield* encodeCompactPayloadEffect(compact);

    if (format === "svg") {
      const decoded = yield* decodeCompactPayloadEffect(d);
      const model = buildTimeline(decoded, { showWaits: opts.showWaits });
      return new Response(
        renderSvg(model, {
          theme: opts.theme,
          mode: opts.mode,
          criticalOnly: opts.criticalOnly,
        }),
        { headers: { "Content-Type": "image/svg+xml; charset=utf-8" } },
      );
    }

    const markdown = renderSummaryMarkdown(url.origin, d, opts);
    if (format === "markdown") {
      return new Response(markdown, {
        headers: { "Content-Type": "text/markdown; charset=utf-8" },
      });
    }

    return Response.json({
      d,
      svgUrl: `${url.origin}/render.svg${buildRenderQuery({ ...opts, theme: "dark" }, { d, includeDefaults: true })}`,
      svgLightUrl: `${url.origin}/render.svg${buildRenderQuery({ ...opts, theme: "light" }, { d, includeDefaults: true })}`,
      htmlUrl: `${url.origin}/render${buildRenderQuery({ ...opts, theme: "dark" }, { d })}`,
      markdown,
    });
  });
}

function handleRender(url: URL): Effect.Effect<Response, AppError> {
  return Effect.gen(function* () {
    const encoded = url.searchParams.get("d") ?? "";
    const opts = parseRenderOptions(url.searchParams);

    const jobs = yield* decodeCompactPayloadEffect(encoded);
    const model = buildTimeline(jobs, { showWaits: opts.showWaits });

    if (url.pathname === "/render.svg") {
      return new Response(
        renderSvg(model, {
          theme: opts.theme,
          mode: opts.mode,
          criticalOnly: opts.criticalOnly,
        }),
        {
          headers: {
            "Content-Type": "image/svg+xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        },
      );
    }

    const html = yield* renderRunHtmlEffect(model, {
      encodedPayload: encoded,
      origin: url.origin,
      ...opts,
    });

    return new Response(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=60",
      },
    });
  });
}

function handlePublicRun(
  url: URL,
  owner: string,
  repo: string,
  runId: string,
  isSvg: boolean,
  env: WorkerEnv,
  ctx: ExecutionContext,
): Effect.Effect<Response, AppError> {
  return Effect.gen(function* () {
    const opts = parseRenderOptions(url.searchParams);
    const excludeJob = url.searchParams.get("exclude") ?? undefined;

    const cache = typeof caches !== "undefined" ? caches.default : undefined;
    const jobsCacheKey = new Request(
      `https://cache.internal/gh-jobs/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(runId)}`,
      { method: "GET" },
    );

    let jobs: readonly GitHubJob[] | undefined;
    if (cache) {
      const cached = yield* Effect.promise(() => cache.match(jobsCacheKey));
      if (cached) {
        const cachedJson = yield* Effect.tryPromise({
          try: () => cached.json() as Promise<unknown>,
          catch: () =>
            new GitHubApiError({
              status: 502,
              message: "Invalid cached GitHub jobs payload",
            }),
        }).pipe(Effect.option);
        if (cachedJson._tag === "Some") {
          jobs = parseGitHubJobsInput(cachedJson.value);
        }
      }
    }

    if (!jobs) {
      jobs = yield* fetchRunJobsEffect(owner, repo, runId, env.GITHUB_TOKEN);
      const isCompletedRun =
        jobs.length > 0 && jobs.every((j) => j.status === "completed");
      if (cache && isCompletedRun) {
        ctx.waitUntil(
          cache.put(
            jobsCacheKey,
            new Response(JSON.stringify(jobs), {
              headers: {
                "Content-Type": "application/json",
                "Cache-Control": "public, max-age=86400",
              },
            }),
          ),
        );
      }
    }

    const model = buildTimeline(jobs, {
      excludeJobName: excludeJob,
      showWaits: opts.showWaits,
    });

    const cacheControl = model.isCompleted
      ? isSvg
        ? "public, max-age=300"
        : "public, max-age=60"
      : "public, max-age=5";

    const response = isSvg
      ? new Response(
          renderSvg(model, {
            theme: opts.theme,
            mode: opts.mode,
            criticalOnly: opts.criticalOnly,
          }),
          {
            headers: {
              "Content-Type": "image/svg+xml; charset=utf-8",
              "Cache-Control": cacheControl,
            },
          },
        )
      : new Response(
          yield* renderRunHtmlEffect(model, {
            owner,
            repo,
            runId,
            origin: url.origin,
            ...opts,
          }),
          {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": cacheControl,
            },
          },
        );

    return response;
  });
}

function routeRequest(
  request: Request,
  env: WorkerEnv,
  ctx: ExecutionContext,
): Effect.Effect<Response, AppError> {
  const url = new URL(request.url);

  if (url.pathname === "/encode") {
    return handleEncode(request, url);
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return Effect.fail(
      new MethodNotAllowedError({ message: "Method Not Allowed" }),
    );
  }

  if (url.pathname === "/favicon.ico") {
    return Effect.succeed(
      new Response(FAVICON_SVG, {
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
        },
      }),
    );
  }

  if (url.pathname === "/og.png") {
    return Effect.succeed(
      new Response(getOgImageBytes(), {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=86400",
        },
      }),
    );
  }

  if (url.pathname === "/robots.txt") {
    const body = `User-agent: *\nAllow: /\nDisallow: /render\nSitemap: ${url.origin}/sitemap.xml\n`;
    return Effect.succeed(
      new Response(body, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
        },
      }),
    );
  }

  if (url.pathname === "/sitemap.xml") {
    const body = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      `  <url><loc>${url.origin}/</loc></url>`,
      "</urlset>",
      "",
    ].join("\n");
    return Effect.succeed(
      new Response(body, {
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
        },
      }),
    );
  }

  if (url.pathname === "/" || url.pathname === "") {
    const opts = parseRenderOptions(url.searchParams, { showWaits: false });
    return Effect.gen(function* () {
      const html = yield* renderLandingHtmlEffect(url.origin, opts);
      return new Response(html, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        },
      });
    });
  }

  if (url.pathname === "/render" || url.pathname === "/render.svg") {
    return handleRender(url);
  }

  const match = RUN_ROUTE_REGEX.exec(url.pathname);
  if (!match) {
    return Effect.fail(
      new NotFoundError({
        message:
          "Not Found. Expected /:owner/:repo/runs/:runId or /:owner/:repo/runs/:runId.svg",
      }),
    );
  }

  const [, owner, repo, runId, svgExt] = match;
  return handlePublicRun(url, owner, repo, runId, svgExt === ".svg", env, ctx);
}

export default {
  fetch(
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    return routeRequest(request, env, ctx).pipe(
      Effect.catch((error) => Effect.succeed(errorToResponse(error))),
      Effect.runPromise,
    );
  },
};
