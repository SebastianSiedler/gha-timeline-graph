import * as Cloudflare from "@alchemy.run/cloudflare";
import * as GitHub from "@alchemy.run/github";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import type { WorkerEnv } from "./src/index.ts";

/**
 * Compile-time contract: every optional binding declared on `WorkerEnv` in
 * `src/index.ts` must match what `alchemy.run.ts` passes to the Worker.
 */
type DeclaredWorkerEnv = Partial<
  Record<keyof WorkerEnv, Cloudflare.Workers.WorkerBindingResource>
>;

const readOptionalSecret = (name: string) =>
  Config.option(Config.Redacted(name)).pipe(
    Effect.map((opt) =>
      Option.filter(opt, (secret) => Redacted.value(secret).trim().length > 0),
    ),
    Effect.map(Option.getOrUndefined),
  );

export default Alchemy.Stack(
  "gha-timeline-graph",
  {
    providers: Layer.mergeAll(Cloudflare.providers(), GitHub.providers()),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const isProduction = stage === "production";

    // Read-only token for raising GitHub public API rate limits in the Worker (60 -> 5,000 req/hr).
    // Required in production so we never silently deploy without it; optional in local/dev stages.
    // Intentionally distinct from GITHUB_ACCESS_TOKEN used by @alchemy.run/github at deploy time.
    const workerGithubToken = isProduction
      ? yield* Config.Redacted("WORKER_GITHUB_TOKEN").pipe(
          Effect.tap((secret) =>
            Redacted.value(secret).trim().length > 0
              ? Effect.void
              : Effect.die(
                  new Error(
                    "WORKER_GITHUB_TOKEN must be non-empty for production deployment.",
                  ),
                ),
          ),
        )
      : yield* readOptionalSecret("WORKER_GITHUB_TOKEN");
    const workerEnv: DeclaredWorkerEnv = {
      ...(workerGithubToken !== undefined
        ? { GITHUB_TOKEN: workerGithubToken }
        : {}),
    };

    const worker = yield* Cloudflare.Workers.Worker("TimelineGraph", {
      name: isProduction ? "gha-timeline-graph" : `gha-timeline-graph-${stage}`,
      main: "src/index.ts",
      assets: "public",
      ...(isProduction
        ? {
            domain: {
              name: "gha.sebastiansiedler.com",
              zoneName: "sebastiansiedler.com",
            },
            workersDev: false,
          }
        : {}),
      compatibility: {
        date: "2026-12-07",
      },
      observability: {
        enabled: true,
        headSamplingRate: 1,
        logs: {
          enabled: true,
          invocationLogs: true,
        },
        traces: {
          enabled: true,
        },
      },
      ...(Object.keys(workerEnv).length > 0 ? { env: workerEnv } : {}),
    });

    if (isProduction) {
      const repo = yield* GitHub.Repository("Repository", {
        owner: "SebastianSiedler",
        name: "gha-timeline-graph",
        description:
          "Duration-proportional pipeline timeline & critical path SVGs for GitHub Actions runs (public & private repos).",
        homepage: "https://gha.sebastiansiedler.com",
        visibility: "public",
        topics: [
          "github-actions",
          "ci-cd",
          "critical-path",
          "timeline",
          "svg",
          "cloudflare-workers",
        ],
        deleteBranchOnMerge: true,
      });

      return {
        url: worker.url,
        repoUrl: repo.htmlUrl,
      };
    }

    return {
      url: worker.url,
    };
  }),
);
