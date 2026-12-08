import * as Effect from "effect/Effect";
import { BadRequestError, PayloadTooLargeError } from "./errors.ts";
import {
  type CompactPayload,
  type CompactStep,
  type GitHubJob,
  type GitHubStep,
  parseCompactPayload,
} from "./schema.ts";

export type { CompactJob, CompactPayload, CompactStep } from "./schema.ts";

const MAX_ENCODED_LENGTH = 16_384;
const MAX_DECOMPRESSED_BYTES = 65_536;
const BASE_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);

function decodeConclusion(code: CompactStep["c"]): {
  status: string;
  conclusion: string | null;
} {
  switch (code) {
    case "f":
      return { status: "completed", conclusion: "failure" };
    case "c":
      return { status: "completed", conclusion: "cancelled" };
    case "p":
      return { status: "in_progress", conclusion: null };
    default:
      return { status: "completed", conclusion: "success" };
  }
}

function encodeConclusion(
  status: string,
  conclusion: string | null,
): CompactStep["c"] {
  if (status !== "completed") {
    return "p";
  }
  if (conclusion === "failure") {
    return "f";
  }
  if (conclusion === "cancelled") {
    return "c";
  }
  return undefined;
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded =
    input.replaceAll("-", "+").replaceAll("_", "/") +
    "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function readStreamWithLimitEffect(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
  limitMessage: string,
): Effect.Effect<Uint8Array, BadRequestError | PayloadTooLargeError> {
  return Effect.tryPromise({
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
          throw new PayloadTooLargeError({ message: limitMessage });
        }
        chunks.push(value);
      }

      const out = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return out;
    },
    catch: (cause) =>
      cause instanceof PayloadTooLargeError
        ? cause
        : new BadRequestError({
            message: "Failed to decompress or read stream payload",
            cause,
          }),
  });
}

export function encodeCompactPayloadEffect(
  payload: CompactPayload,
): Effect.Effect<string, BadRequestError | PayloadTooLargeError> {
  return Effect.gen(function* () {
    const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
    const stream = new Blob([jsonBytes])
      .stream()
      .pipeThrough(new CompressionStream("deflate-raw"));
    const compressed = yield* readStreamWithLimitEffect(
      stream,
      MAX_DECOMPRESSED_BYTES,
      "Compressed payload exceeds size limit",
    );
    return bytesToBase64Url(compressed);
  });
}

export function compactPayloadToJobs(payload: CompactPayload): GitHubJob[] {
  const workflowName = payload.w.length > 0 ? payload.w : "Workflow";

  return payload.j.map((job, jobIdx): GitHubJob => {
    const jobState = decodeConclusion(job.c);
    const steps: GitHubStep[] = job.t.map((step, stepIdx): GitHubStep => {
      const stepState = decodeConclusion(step.c);
      const startSec = Math.max(0, step.s);
      const endSec = Math.max(startSec, step.e);
      return {
        name: step.n || "Step",
        status: stepState.status,
        conclusion: stepState.conclusion,
        number: stepIdx + 1,
        started_at: new Date(BASE_EPOCH_MS + startSec * 1000).toISOString(),
        // Preserve snapshot end offset even for in_progress steps so elapsed duration
        // stays frozen at capture time instead of drifting to current wall-clock time.
        completed_at: new Date(BASE_EPOCH_MS + endSec * 1000).toISOString(),
      };
    });

    const jobStart = Math.max(0, job.s);
    const jobEnd = Math.max(jobStart, job.e);

    return {
      id: jobIdx + 1,
      name: job.n || `Job ${jobIdx + 1}`,
      workflow_name: workflowName,
      status: jobState.status,
      conclusion: jobState.conclusion,
      started_at: new Date(BASE_EPOCH_MS + jobStart * 1000).toISOString(),
      completed_at: new Date(BASE_EPOCH_MS + jobEnd * 1000).toISOString(),
      steps,
    };
  });
}

export function decodeCompactPayloadEffect(
  encoded: string,
): Effect.Effect<GitHubJob[], BadRequestError | PayloadTooLargeError> {
  return Effect.gen(function* () {
    if (!encoded) {
      return yield* new BadRequestError({
        message: "Missing required query parameter: d",
      });
    }
    if (encoded.length > MAX_ENCODED_LENGTH) {
      return yield* new PayloadTooLargeError({
        message: "Encoded payload parameter exceeds maximum length",
      });
    }

    const compressed = yield* Effect.try({
      try: () => base64UrlToBytes(encoded),
      catch: (cause) =>
        new BadRequestError({
          message: "Invalid base64url payload parameter",
          cause,
        }),
    });

    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    const stream = new Blob([copy])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));

    const rawBytes = yield* readStreamWithLimitEffect(
      stream,
      MAX_DECOMPRESSED_BYTES,
      "Decompressed payload exceeds size limit",
    );

    const parsed = yield* Effect.try({
      try: () => JSON.parse(new TextDecoder().decode(rawBytes)) as unknown,
      catch: (cause) =>
        new BadRequestError({ message: "Malformed JSON in payload", cause }),
    });

    const payload = yield* Effect.try({
      try: () => parseCompactPayload(parsed),
      catch: (cause) =>
        new BadRequestError({
          message: "Payload failed schema validation",
          cause,
        }),
    });

    return compactPayloadToJobs(payload);
  });
}

export function encodeCompactPayload(payload: CompactPayload): Promise<string> {
  return Effect.runPromise(encodeCompactPayloadEffect(payload));
}

export function decodeCompactPayload(encoded: string): Promise<GitHubJob[]> {
  return Effect.runPromise(decodeCompactPayloadEffect(encoded));
}

export function compactJobs(
  jobs: readonly GitHubJob[],
  excludeJobName?: string,
  nowSec = Math.floor(Date.now() / 1000),
): CompactPayload {
  const filtered = jobs.filter(
    (j) =>
      j.conclusion !== "skipped" &&
      (!excludeJobName || j.name !== excludeJobName) &&
      (j.steps?.length ?? 0) > 0,
  );

  const epochTimes: number[] = [];
  for (const job of filtered) {
    if (job.started_at) {
      epochTimes.push(Math.floor(Date.parse(job.started_at) / 1000));
    }
    for (const step of job.steps ?? []) {
      if (step.started_at) {
        epochTimes.push(Math.floor(Date.parse(step.started_at) / 1000));
      }
    }
  }
  const baseSec = epochTimes.length > 0 ? Math.min(...epochTimes) : 0;

  return {
    w: filtered[0]?.workflow_name ?? "Workflow",
    j: filtered.map((job) => {
      const js = job.started_at
        ? Math.max(0, Math.floor(Date.parse(job.started_at) / 1000) - baseSec)
        : 0;
      const je = job.completed_at
        ? Math.max(
            js,
            Math.floor(Date.parse(job.completed_at) / 1000) - baseSec,
          )
        : Math.max(js, nowSec - baseSec);
      const jc = encodeConclusion(job.status, job.conclusion);

      const steps: CompactStep[] = [];
      for (const step of job.steps ?? []) {
        if (
          step.conclusion === "skipped" ||
          step.status === "queued" ||
          !step.started_at ||
          step.name === "Parallel group" ||
          step.name === "Set up job" ||
          step.name === "Complete job"
        ) {
          continue;
        }
        const ss = Math.max(
          0,
          Math.floor(Date.parse(step.started_at) / 1000) - baseSec,
        );
        const se = step.completed_at
          ? Math.max(
              ss,
              Math.floor(Date.parse(step.completed_at) / 1000) - baseSec,
            )
          : Math.max(ss, nowSec - baseSec);
        if (step.name.startsWith("Post ") && se - ss < 2) {
          continue;
        }
        const sc = encodeConclusion(step.status, step.conclusion);
        steps.push(
          sc
            ? { n: step.name, s: ss, e: se, c: sc }
            : { n: step.name, s: ss, e: se },
        );
      }

      return jc
        ? { n: job.name, s: js, e: je, c: jc, t: steps }
        : { n: job.name, s: js, e: je, t: steps };
    }),
  };
}
