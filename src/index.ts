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
import { renderLandingHtml, renderRunHtml } from "./html.ts";
import {
  compactJobs,
  decodeCompactPayloadEffect,
  encodeCompactPayloadEffect,
} from "./payload.ts";
import {
  parseBoolParam,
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
  mode: RenderMode,
  showWaits: boolean,
): string {
  const modeSuffix = mode === "compact" ? "&mode=compact" : "";
  const waitsSuffix = showWaits ? "" : "&show-waits=false";
  const extra = `${modeSuffix}${waitsSuffix}`;
  const darkUrl = `${origin}/render.svg?d=${encoded}&theme=dark${extra}`;
  const lightUrl = `${origin}/render.svg?d=${encoded}&theme=light${extra}`;
  const htmlUrl = `${origin}/render?d=${encoded}${extra}`;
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
    const theme = parseTheme(url.searchParams.get("theme"));
    const mode = parseRenderMode(url.searchParams.get("mode"));
    const showWaits = parseBoolParam(url.searchParams.get("show-waits"), true);

    const compact = compactJobs(rawJobs, excludeJob);
    const d = yield* encodeCompactPayloadEffect(compact);

    if (format === "svg") {
      const decoded = yield* decodeCompactPayloadEffect(d);
      const model = buildTimeline(decoded, { showWaits });
      return new Response(renderSvg(model, { theme, mode }), {
        headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
      });
    }

    const markdown = renderSummaryMarkdown(url.origin, d, mode, showWaits);
    if (format === "markdown") {
      return new Response(markdown, {
        headers: { "Content-Type": "text/markdown; charset=utf-8" },
      });
    }

    const extra = `${mode === "compact" ? "&mode=compact" : ""}${showWaits ? "" : "&show-waits=false"}`;
    return Response.json({
      d,
      svgUrl: `${url.origin}/render.svg?d=${d}&theme=dark${extra}`,
      svgLightUrl: `${url.origin}/render.svg?d=${d}&theme=light${extra}`,
      htmlUrl: `${url.origin}/render?d=${d}${extra}`,
      markdown,
    });
  });
}

function handleRender(url: URL): Effect.Effect<Response, AppError> {
  return Effect.gen(function* () {
    const encoded = url.searchParams.get("d") ?? "";
    const theme = parseTheme(url.searchParams.get("theme"));
    const mode = parseRenderMode(url.searchParams.get("mode"));
    const showWaits = parseBoolParam(url.searchParams.get("show-waits"), true);

    const jobs = yield* decodeCompactPayloadEffect(encoded);
    const model = buildTimeline(jobs, { showWaits });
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
        showWaits,
      }),
      {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": cacheControl,
        },
      },
    );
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
    const theme = parseTheme(url.searchParams.get("theme"));
    const mode = parseRenderMode(url.searchParams.get("mode"));
    const excludeJob = url.searchParams.get("exclude") ?? undefined;
    const showWaits = parseBoolParam(url.searchParams.get("show-waits"), true);

    const cache = typeof caches !== "undefined" ? caches.default : undefined;
    const cacheKey = new Request(url.toString(), { method: "GET" });
    if (cache) {
      const cached = yield* Effect.promise(() => cache.match(cacheKey));
      if (cached) {
        return cached;
      }
    }

    const jobs = yield* fetchRunJobsEffect(
      owner,
      repo,
      runId,
      env.GITHUB_TOKEN,
    );
    const model = buildTimeline(jobs, {
      excludeJobName: excludeJob,
      showWaits,
    });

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
            showWaits,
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

  if (url.pathname === "/" || url.pathname === "") {
    const theme = parseTheme(url.searchParams.get("theme"));
    const mode = parseRenderMode(url.searchParams.get("mode"));
    const showWaits = parseBoolParam(url.searchParams.get("show-waits"), false);
    return Effect.succeed(
      new Response(renderLandingHtml(url.origin, { theme, mode, showWaits }), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        },
      }),
    );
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
