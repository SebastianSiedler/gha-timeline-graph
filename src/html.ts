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
  SITE_DESCRIPTION,
  SITE_TITLE,
} from "./ui/LandingPage.ts";
import { RUN_PAGE_SCRIPT, RunPage, runPageExtraCss } from "./ui/RunPage.ts";
import { REPO_URL, renderDocument } from "./ui/shared.ts";

export function renderLandingHtmlEffect(
  origin: string,
  options: Partial<RenderOptions> = {},
): Effect.Effect<string> {
  return Effect.gen(function* () {
    const opts: RenderOptions = {
      theme: options.theme ?? "dark",
      mode: options.mode ?? "timeline",
      showWaits: options.showWaits ?? false,
      showSetup: options.showSetup ?? false,
      criticalOnly: options.criticalOnly ?? false,
    };

    const model = buildTimeline(compactPayloadToJobs(EXAMPLE_PAYLOAD), {
      showWaits: opts.showWaits,
      showSetup: opts.showSetup,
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

    const canonicalUrl = `${origin}/`;
    return renderDocument(rendered, {
      head: {
        title: SITE_TITLE,
        description: SITE_DESCRIPTION,
        canonicalUrl,
        themeColor: "#0d1117",
        ogImage: `${origin}/og.png`,
        jsonLd: {
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "gha-timeline-graph",
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Any",
          description: SITE_DESCRIPTION,
          url: canonicalUrl,
          codeRepository: REPO_URL,
          offers: {
            "@type": "Offer",
            price: "0",
            priceCurrency: "USD",
          },
        },
      },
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
    showSetup?: boolean;
    criticalOnly?: boolean;
  },
): Effect.Effect<string> {
  return Effect.gen(function* () {
    const opts: RenderOptions = {
      theme: params.theme,
      mode: params.mode ?? DEFAULT_RENDER_OPTIONS.mode,
      showWaits: params.showWaits ?? DEFAULT_RENDER_OPTIONS.showWaits,
      showSetup: params.showSetup ?? DEFAULT_RENDER_OPTIONS.showSetup,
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

    const isPublic = Boolean(params.owner && params.repo && params.runId);
    const title = isPublic
      ? `${model.workflowName} #${params.runId} — ${params.owner}/${params.repo}`
      : `${model.workflowName} — Pipeline Timeline`;
    const description = `Pipeline timeline & critical path for ${model.workflowName} (${formatDuration(model.criticalActiveSec)} active / ${formatDuration(model.totalWallSec)} wall).`;
    const canonicalUrl =
      params.owner && params.repo && params.runId
        ? `${params.origin}/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/runs/${encodeURIComponent(params.runId)}`
        : undefined;

    return renderDocument(rendered, {
      head: {
        title,
        description,
        robots: isPublic ? "index,follow" : "noindex,nofollow",
        themeColor: opts.theme === "light" ? "#ffffff" : "#0d1117",
        ...(canonicalUrl ? { canonicalUrl } : {}),
        ...(isPublic ? { ogImage: `${params.origin}/og.png` } : {}),
      },
      theme: opts.theme,
      svg,
      extraCss: runPageExtraCss(opts.theme),
      script: RUN_PAGE_SCRIPT,
    });
  });
}
