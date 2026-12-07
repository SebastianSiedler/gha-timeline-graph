import * as Schema from "effect/Schema";
import type { GitHubJob } from "./timeline.ts";

export const ThemeSchema = Schema.Literals(["dark", "light"]);
export type ThemeName = Schema.Schema.Type<typeof ThemeSchema>;

export const RenderModeSchema = Schema.Literals(["timeline", "compact"]);
export type RenderMode = Schema.Schema.Type<typeof RenderModeSchema>;

export const EncodeFormatSchema = Schema.Literals(["json", "markdown", "svg"]);
export type EncodeFormat = Schema.Schema.Type<typeof EncodeFormatSchema>;

export const ConclusionCodeSchema = Schema.Literals(["s", "f", "c", "p"]);
export type ConclusionCode = Schema.Schema.Type<typeof ConclusionCodeSchema>;

export const CompactStepSchema = Schema.Struct({
  n: Schema.String,
  s: Schema.Finite,
  e: Schema.Finite,
  c: Schema.optional(ConclusionCodeSchema),
});

export const CompactJobSchema = Schema.Struct({
  n: Schema.String,
  s: Schema.Finite,
  e: Schema.Finite,
  c: Schema.optional(ConclusionCodeSchema),
  t: Schema.Array(CompactStepSchema),
});

export const CompactPayloadSchema = Schema.Struct({
  w: Schema.String,
  j: Schema.Array(CompactJobSchema),
});

export type CompactStep = Schema.Schema.Type<typeof CompactStepSchema>;
export type CompactJob = Schema.Schema.Type<typeof CompactJobSchema>;
export type CompactPayload = Schema.Schema.Type<typeof CompactPayloadSchema>;

const GitHubStepSchema = Schema.Struct({
  name: Schema.String,
  status: Schema.String,
  conclusion: Schema.NullOr(Schema.String),
  number: Schema.Finite,
  started_at: Schema.NullOr(Schema.String),
  completed_at: Schema.NullOr(Schema.String),
});

const GitHubJobSchema = Schema.Struct({
  id: Schema.Finite,
  name: Schema.String,
  html_url: Schema.optional(Schema.String),
  status: Schema.String,
  conclusion: Schema.NullOr(Schema.String),
  started_at: Schema.NullOr(Schema.String),
  completed_at: Schema.NullOr(Schema.String),
  workflow_name: Schema.optional(Schema.String),
  steps: Schema.optional(Schema.Array(GitHubStepSchema)),
});

const GitHubJobsEnvelopeSchema = Schema.Struct({
  jobs: Schema.Array(GitHubJobSchema),
});

const GitHubJobsInputSchema = Schema.Union([
  Schema.Array(GitHubJobSchema),
  GitHubJobsEnvelopeSchema,
]);

export function parseCompactPayload(input: unknown): CompactPayload {
  return Schema.decodeUnknownSync(CompactPayloadSchema)(input);
}

export function parseGitHubJobsInput(input: unknown): GitHubJob[] {
  const decoded = Schema.decodeUnknownSync(GitHubJobsInputSchema)(input);
  const rawJobs = "jobs" in decoded ? decoded.jobs : decoded;
  return rawJobs.map((job) => ({
    ...job,
    steps: job.steps ? [...job.steps] : undefined,
  }));
}

export function parseTheme(raw: string | null): ThemeName {
  return raw === "light" ? "light" : "dark";
}

export function parseRenderMode(raw: string | null): RenderMode {
  return raw === "compact" ? "compact" : "timeline";
}

export function parseEncodeFormat(raw: string | null): EncodeFormat {
  if (raw === "markdown" || raw === "svg") {
    return raw;
  }
  return "json";
}
