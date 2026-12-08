import { HtmlServer } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import { EXAMPLE_PAYLOAD } from "./example.ts";
import { DEFAULT_RENDER_OPTIONS, type RenderOptions } from "./options.ts";
import { compactPayloadToJobs } from "./payload.ts";
import { type RenderMode, renderSvg, type ThemeName } from "./svg.ts";
import {
  buildTimeline,
  formatDuration,
  type TimelineModel,
} from "./timeline.ts";
import {
  LANDING_EXTRA_CSS,
  LANDING_SCRIPT,
  LandingPage,
} from "./ui/LandingPage.ts";
import { RUN_PAGE_SCRIPT, RunPage, runPageExtraCss } from "./ui/RunPage.ts";
import { renderDocument } from "./ui/shared.ts";

export function renderLandingHtmlEffect(
  origin: string,
  options: Partial<RenderOptions> = {},
): Effect.Effect<string> {
  return Effect.gen(function* () {
    const opts: RenderOptions = {
      theme: options.theme ?? "dark",
      mode: options.mode ?? "timeline",
      showWaits: options.showWaits ?? false,
      criticalOnly: options.criticalOnly ?? false,
    };

    const model = buildTimeline(compactPayloadToJobs(EXAMPLE_PAYLOAD), {
      showWaits: opts.showWaits,
    });
    const svg = renderSvg(model, {
      theme: opts.theme,
      mode: opts.mode,
      criticalOnly: opts.criticalOnly,
    });

    const rendered = yield* HtmlServer.renderToHtml(LandingPage, {
      origin,
      ...opts,
    });

    return renderDocument(rendered, {
      theme: "dark",
      svg,
      extraCss: LANDING_EXTRA_CSS,
      script: LANDING_SCRIPT,
    });
  });
}

export function renderRunHtmlEffect(
  model: TimelineModel,
  params: {
    owner?: string;
    repo?: string;
    runId?: string;
    encodedPayload?: string;
    origin: string;
    theme: ThemeName;
    mode?: RenderMode;
    showWaits?: boolean;
    criticalOnly?: boolean;
  },
): Effect.Effect<string> {
  return Effect.gen(function* () {
    const opts: RenderOptions = {
      theme: params.theme,
      mode: params.mode ?? DEFAULT_RENDER_OPTIONS.mode,
      showWaits: params.showWaits ?? DEFAULT_RENDER_OPTIONS.showWaits,
      criticalOnly: params.criticalOnly ?? DEFAULT_RENDER_OPTIONS.criticalOnly,
    };

    const svg = renderSvg(model, {
      theme: opts.theme,
      mode: opts.mode,
      criticalOnly: opts.criticalOnly,
    });

    const jobUrlById = new Map(model.jobs.map((j) => [j.id, j.htmlUrl]));
    const criticalRows = model.criticalSteps.map((step, idx) => ({
      index: idx + 1,
      jobName: step.jobName,
      jobUrl: jobUrlById.get(step.jobId) ?? null,
      stepName: step.name,
      durationLabel: formatDuration(step.durationSec),
      sharePct:
        model.criticalActiveSec > 0
          ? Math.round((step.durationSec / model.criticalActiveSec) * 100)
          : 0,
    }));

    const rendered = yield* HtmlServer.renderToHtml(RunPage, {
      workflowName: model.workflowName,
      totalWallSec: model.totalWallSec,
      criticalActiveSec: model.criticalActiveSec,
      owner: params.owner ?? null,
      repo: params.repo ?? null,
      runId: params.runId ?? null,
      encodedPayload: params.encodedPayload ?? null,
      origin: params.origin,
      ...opts,
      criticalRows,
    });

    return renderDocument(rendered, {
      theme: opts.theme,
      svg,
      extraCss: runPageExtraCss(opts.theme),
      script: RUN_PAGE_SCRIPT,
    });
  });
}
