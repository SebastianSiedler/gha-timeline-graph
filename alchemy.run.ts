import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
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
    providers: Cloudflare.providers(),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const isProduction = stage === "production";

    const githubToken = yield* readOptionalSecret("GITHUB_TOKEN");
    const workerEnv: DeclaredWorkerEnv = {
      ...(githubToken !== undefined ? { GITHUB_TOKEN: githubToken } : {}),
    };

    const worker = yield* Cloudflare.Workers.Worker("TimelineGraph", {
      name: isProduction ? "gha-timeline-graph" : `gha-timeline-graph-${stage}`,
      main: "src/index.ts",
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

    return {
      url: worker.url,
    };
  }),
);
