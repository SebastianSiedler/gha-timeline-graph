import type { GitHubJob } from "./schema.ts";

export type { GitHubJob, GitHubJobsResponse, GitHubStep } from "./schema.ts";

export type StepKind = "normal" | "crit" | "wait" | "failure" | "in_progress";

export interface TimelineStep {
  key: string;
  jobId: number;
  jobName: string;
  number: number;
  name: string;
  status: string;
  conclusion: string | null;
  startSec: number;
  endSec: number;
  durationSec: number;
  isBackground: boolean;
  kind: StepKind;
}

export interface TimelineJob {
  id: number;
  name: string;
  htmlUrl?: string;
  status: string;
  conclusion: string | null;
  startSec: number;
  endSec: number;
  durationSec: number;
  steps: TimelineStep[];
}

export interface CriticalLink {
  fromKey: string;
  toKey: string;
  crossJob: boolean;
}

export interface TimelineModel {
  workflowName: string;
  isCompleted: boolean;
  runStartSec: number;
  runEndSec: number;
  totalWallSec: number;
  criticalActiveSec: number;
  jobs: TimelineJob[];
  criticalSteps: TimelineStep[];
  criticalLinks: CriticalLink[];
}

const CROSS_JOB_WAIT_REGEX = /wait for (.+?)\s+job\b/i;
const STEP_WAIT_REGEX = /^wait for (.+)/i;
const IGNORED_STEP_NAMES = new Set([
  "Parallel group",
  "Set up job",
  "Complete job",
]);

function toEpochSec(iso: string | null | undefined): number | null {
  if (!iso) {
    return null;
  }
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    return null;
  }
  return Math.floor(ms / 1000);
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s === 0) {
    return "<1s";
  }
  if (s < 60) {
    return `${s}s`;
  }
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hours > 0) {
    return `${hours}h ${mins}m ${rem}s`;
  }
  return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
}

export function formatTick(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

function findUpstreamByWaitStep(
  step: TimelineStep,
  jobs: TimelineJob[],
  visitedJobIds: Set<number>,
): TimelineJob | null {
  const match = CROSS_JOB_WAIT_REGEX.exec(step.name);
  if (!match) {
    return null;
  }
  const targetName = match[1]?.trim().toLowerCase();
  if (!targetName) {
    return null;
  }

  for (const job of jobs) {
    if (visitedJobIds.has(job.id) || job.id === step.jobId) {
      continue;
    }
    const candidateName = job.name.toLowerCase();
    if (candidateName !== targetName && !candidateName.startsWith(targetName)) {
      continue;
    }
    const finishedNearWaitEnd =
      job.endSec >= step.endSec - 5 && job.endSec <= step.endSec + 2;
    const waitedOnUpstream = step.startSec < job.endSec - 1;
    if (finishedNearWaitEnd && waitedOnUpstream) {
      return job;
    }
  }

  return null;
}

function findUpstreamByNeedsTiming(
  currentJob: TimelineJob,
  jobs: TimelineJob[],
  visitedJobIds: Set<number>,
): TimelineJob | null {
  // If another job finished shortly before `currentJob` started, it's likely an
  // upstream `needs:` dependency that gated `currentJob`.
  let best: TimelineJob | null = null;
  for (const job of jobs) {
    if (visitedJobIds.has(job.id) || job.id === currentJob.id) {
      continue;
    }
    const gap = currentJob.startSec - job.endSec;
    if (gap >= -2 && gap <= 20) {
      if (!best || job.endSec > best.endSec) {
        best = job;
      }
    }
  }
  return best;
}

export function buildTimeline(
  rawJobs: readonly GitHubJob[],
  options: {
    nowSec?: number;
    excludeJobName?: string;
    showWaits?: boolean;
  } = {},
): TimelineModel {
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const workflowName = rawJobs[0]?.workflow_name ?? "Workflow";

  const isCompleted =
    rawJobs.length > 0 && rawJobs.every((j) => j.status === "completed");

  const jobs: TimelineJob[] = [];

  for (const rawJob of rawJobs) {
    if (options.excludeJobName && rawJob.name === options.excludeJobName) {
      continue;
    }
    if (rawJob.conclusion === "skipped") {
      continue;
    }

    const rawSteps = rawJob.steps ?? [];
    const steps: TimelineStep[] = [];

    // First pass: collect real steps
    for (const rawStep of rawSteps) {
      if (rawStep.conclusion === "skipped" || rawStep.status === "queued") {
        continue;
      }
      if (IGNORED_STEP_NAMES.has(rawStep.name)) {
        continue;
      }
      const startSec = toEpochSec(rawStep.started_at);
      if (startSec === null) {
        continue;
      }
      const endSec = toEpochSec(rawStep.completed_at) ?? nowSec;
      const clampedEnd = Math.max(startSec, endSec);
      const durationSec = Math.max(0, clampedEnd - startSec);

      if (rawStep.name.startsWith("Post ") && durationSec < 2) {
        continue;
      }

      const kind: StepKind =
        rawStep.status !== "completed"
          ? "in_progress"
          : rawStep.conclusion === "failure"
            ? "failure"
            : "normal";

      steps.push({
        key: `${rawJob.id}:${rawStep.number}`,
        jobId: rawJob.id,
        jobName: rawJob.name,
        number: rawStep.number,
        name: rawStep.name,
        status: rawStep.status,
        conclusion: rawStep.conclusion,
        startSec,
        endSec: clampedEnd,
        durationSec,
        isBackground: false,
        kind,
      });
    }

    if (steps.length === 0) {
      continue;
    }

    // Mark background steps (steps that continue running after the next step starts,
    // excluding steps inside the same parallel group by checking if they started
    // before a non-overlapping foreground step).
    for (let i = 0; i < steps.length - 1; i += 1) {
      const curr = steps[i];
      const next = steps[i + 1];
      if (
        !STEP_WAIT_REGEX.test(curr.name) &&
        !CROSS_JOB_WAIT_REGEX.test(curr.name) &&
        curr.endSec > next.endSec + 1 &&
        next.startSec <= curr.startSec + 1
      ) {
        // Check if this looks like a `background: true` step followed by short foreground steps
        const following = steps[i + 2];
        if (
          following &&
          following.startSec >= next.endSec - 1 &&
          following.startSec < curr.endSec
        ) {
          curr.isBackground = true;
        }
      }
    }

    const jobStart =
      toEpochSec(rawJob.started_at) ??
      Math.min(...steps.map((s) => s.startSec));
    const jobEnd =
      toEpochSec(rawJob.completed_at) ??
      Math.max(...steps.map((s) => s.endSec));

    jobs.push({
      id: rawJob.id,
      name: rawJob.name,
      htmlUrl: rawJob.html_url,
      status: rawJob.status,
      conclusion: rawJob.conclusion,
      startSec: jobStart,
      endSec: Math.max(jobStart, jobEnd),
      durationSec: Math.max(0, jobEnd - jobStart),
      steps,
    });
  }

  if (jobs.length === 0) {
    return {
      workflowName,
      isCompleted,
      runStartSec: nowSec,
      runEndSec: nowSec,
      totalWallSec: 0,
      criticalActiveSec: 0,
      jobs: [],
      criticalSteps: [],
      criticalLinks: [],
    };
  }

  const allSteps = jobs.flatMap((j) => j.steps);
  const runStartSec = Math.min(
    ...jobs.map((j) => j.startSec),
    ...allSteps.map((s) => s.startSec),
  );
  const runEndSec = Math.max(
    ...jobs.map((j) => j.endSec),
    ...allSteps.map((s) => s.endSec),
  );
  const totalWallSec = Math.max(1, runEndSec - runStartSec);

  // If a job started significantly after the run began and wasn't gated by an
  // upstream `needs:` job in this run, prepend a "Queued (runner / concurrency)"
  // wait bar so the gap before its first step is explained visually.
  const syntheticQueuedKeys = new Set<string>();
  for (const job of jobs) {
    const queueSec = job.startSec - runStartSec;
    if (queueSec >= 3) {
      const upstream = findUpstreamByNeedsTiming(job, jobs, new Set([job.id]));
      if (!upstream) {
        const key = `${job.id}:queued`;
        syntheticQueuedKeys.add(key);
        job.steps.unshift({
          key,
          jobId: job.id,
          jobName: job.name,
          number: 0,
          name: "Queued (runner / concurrency)",
          status: "completed",
          conclusion: "success",
          startSec: runStartSec,
          endSec: job.startSec,
          durationSec: queueSec,
          isBackground: false,
          kind: "wait",
        });
      }
    }
  }

  // Trace critical path backwards from the job whose last step finished latest.
  let currentJob = jobs[0];
  let currentMaxEnd = Math.max(...currentJob.steps.map((s) => s.endSec));
  for (const job of jobs.slice(1)) {
    const jobMaxEnd = Math.max(...job.steps.map((s) => s.endSec));
    if (
      jobMaxEnd > currentMaxEnd ||
      (jobMaxEnd === currentMaxEnd && job.endSec > currentJob.endSec)
    ) {
      currentJob = job;
      currentMaxEnd = jobMaxEnd;
    }
  }

  const visitedJobIds = new Set<number>();
  const visitedStepKeys = new Set<string>();
  const criticalStepsReversed: TimelineStep[] = [];
  let cursor = currentMaxEnd;

  while (true) {
    const candidates = currentJob.steps.filter(
      (s) =>
        !visitedStepKeys.has(s.key) &&
        !syntheticQueuedKeys.has(s.key) &&
        s.startSec < cursor &&
        s.endSec <= cursor + 1,
    );

    if (candidates.length === 0) {
      // Check if this job was gated by a standard `needs:` upstream job.
      visitedJobIds.add(currentJob.id);
      const needsUpstream = findUpstreamByNeedsTiming(
        currentJob,
        jobs,
        visitedJobIds,
      );
      if (!needsUpstream) {
        break;
      }
      currentJob = needsUpstream;
      cursor = Math.max(...needsUpstream.steps.map((s) => s.endSec));
      continue;
    }

    const latestEnd = Math.max(...candidates.map((s) => s.endSec));
    const atFrontier = candidates.filter((s) => s.endSec === latestEnd);

    atFrontier.sort((a, b) => {
      if (a.startSec !== b.startSec) {
        return a.startSec - b.startSec;
      }
      return b.number - a.number;
    });

    const chosen = atFrontier[0];
    visitedStepKeys.add(chosen.key);

    const waitedJob = findUpstreamByWaitStep(chosen, jobs, visitedJobIds);
    if (waitedJob) {
      if (chosen.kind === "normal") {
        chosen.kind = "wait";
      }
      visitedJobIds.add(currentJob.id);
      currentJob = waitedJob;
      cursor = Math.max(...waitedJob.steps.map((s) => s.endSec));
      continue;
    }

    if (chosen.kind === "normal") {
      chosen.kind = "crit";
    }
    criticalStepsReversed.push(chosen);
    cursor = chosen.startSec;
  }

  const showWaits = options.showWaits ?? true;
  const isWaitStep = (step: TimelineStep): boolean =>
    STEP_WAIT_REGEX.test(step.name) || CROSS_JOB_WAIT_REGEX.test(step.name);

  const visibleJobs = showWaits
    ? jobs
    : jobs
        .map((job) => ({
          ...job,
          steps: job.steps.filter((s) => !isWaitStep(s)),
        }))
        .filter((job) => job.steps.length > 0);

  const criticalSteps = showWaits
    ? criticalStepsReversed.reverse()
    : criticalStepsReversed.reverse().filter((s) => !isWaitStep(s));
  const criticalLinks: CriticalLink[] = [];
  for (let i = 0; i < criticalSteps.length - 1; i += 1) {
    const from = criticalSteps[i];
    const to = criticalSteps[i + 1];
    criticalLinks.push({
      fromKey: from.key,
      toKey: to.key,
      crossJob: from.jobId !== to.jobId,
    });
  }

  const criticalActiveSec = criticalSteps.reduce(
    (sum, s) => sum + s.durationSec,
    0,
  );

  return {
    workflowName,
    isCompleted,
    runStartSec,
    runEndSec,
    totalWallSec,
    criticalActiveSec,
    jobs: visibleJobs,
    criticalSteps,
    criticalLinks,
  };
}
