import {
  type GitHubStep,
  parseBoolParam,
  parseRenderMode,
  parseTheme,
  type RenderMode,
  type ThemeName,
} from "./schema.ts";

export interface RenderOptions {
  theme: ThemeName;
  mode: RenderMode;
  showWaits: boolean;
  criticalOnly: boolean;
}

export const DEFAULT_RENDER_OPTIONS: RenderOptions = {
  theme: "dark",
  mode: "timeline",
  showWaits: true,
  criticalOnly: false,
};

export function parseRenderOptions(
  params: URLSearchParams,
  defaults: Partial<RenderOptions> = {},
): RenderOptions {
  const merged = { ...DEFAULT_RENDER_OPTIONS, ...defaults };
  const rawTheme = params.get("theme");
  const rawMode = params.get("mode");
  return {
    theme: rawTheme === null ? merged.theme : parseTheme(rawTheme),
    mode: rawMode === null ? merged.mode : parseRenderMode(rawMode),
    showWaits: parseBoolParam(params.get("show-waits"), merged.showWaits),
    criticalOnly: parseBoolParam(
      params.get("critical-only"),
      merged.criticalOnly,
    ),
  };
}

export function buildRenderQuery(
  opts: RenderOptions,
  extra: { d?: string | undefined; includeDefaults?: boolean } = {},
): string {
  const q = new URLSearchParams();
  if (extra.d) {
    q.set("d", extra.d);
  }
  if (extra.includeDefaults || opts.theme !== DEFAULT_RENDER_OPTIONS.theme) {
    q.set("theme", opts.theme);
  }
  if (extra.includeDefaults || opts.mode !== DEFAULT_RENDER_OPTIONS.mode) {
    q.set("mode", opts.mode);
  }
  if (
    extra.includeDefaults ||
    opts.showWaits !== DEFAULT_RENDER_OPTIONS.showWaits
  ) {
    q.set("show-waits", String(opts.showWaits));
  }
  if (
    extra.includeDefaults ||
    opts.criticalOnly !== DEFAULT_RENDER_OPTIONS.criticalOnly
  ) {
    q.set("critical-only", String(opts.criticalOnly));
  }
  const str = q.toString();
  return str ? `?${str}` : "";
}

const IGNORED_STEP_NAMES = new Set([
  "Parallel group",
  "Set up job",
  "Complete job",
]);

export function shouldIgnoreStep(
  step: Pick<GitHubStep, "name" | "status" | "conclusion" | "started_at">,
): boolean {
  return (
    step.conclusion === "skipped" ||
    step.status === "queued" ||
    !step.started_at ||
    IGNORED_STEP_NAMES.has(step.name)
  );
}

export function shouldIgnorePostStep(
  name: string,
  durationSec: number,
): boolean {
  return name.startsWith("Post ") && durationSec < 2;
}
