import { shouldIgnorePostStep, shouldIgnoreStep } from "./options.ts";
import type { GitHubJob, GitHubStep } from "./schema.ts";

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
  htmlUrl?: string | undefined;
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

export function isWaitStepName(name: string): boolean {
  return STEP_WAIT_REGEX.test(name) || CROSS_JOB_WAIT_REGEX.test(name);
}

function toTimelineStep(
  rawJob: GitHubJob,
  rawStep: GitHubStep,
  nowSec: number,
  showSetup?: boolean,
): TimelineStep | null {
  if (shouldIgnoreStep(rawStep, { showSetup })) {
    return null;
  }
  const startSec = toEpochSec(rawStep.started_at);
  if (startSec === null) {
    return null;
  }
  const endSec = toEpochSec(rawStep.completed_at) ?? nowSec;
  const clampedEnd = Math.max(startSec, endSec);
  const durationSec = Math.max(0, clampedEnd - startSec);

  if (shouldIgnorePostStep(rawStep.name, durationSec)) {
    return null;
  }

  const kind: StepKind =
    rawStep.status !== "completed"
      ? "in_progress"
      : rawStep.conclusion === "failure"
        ? "failure"
        : "normal";

  return {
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
  };
}

function markBackgroundSteps(steps: TimelineStep[]): void {
  for (let i = 0; i < steps.length - 1; i += 1) {
    const curr = steps[i];
    const next = steps[i + 1];
    if (
      !isWaitStepName(curr.name) &&
      curr.endSec > next.endSec + 1 &&
      next.startSec <= curr.startSec + 1
    ) {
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
}

function normalizeJobs(
  rawJobs: readonly GitHubJob[],
  nowSec: number,
  excludeJobName?: string,
  showSetup?: boolean,
): TimelineJob[] {
  const jobs: TimelineJob[] = [];

  for (const rawJob of rawJobs) {
    if (excludeJobName && rawJob.name === excludeJobName) {
      continue;
    }
    if (rawJob.conclusion === "skipped") {
      continue;
    }

    const steps: TimelineStep[] = [];
    for (const rawStep of rawJob.steps ?? []) {
      const step = toTimelineStep(rawJob, rawStep, nowSec, showSetup);
      if (step) {
        steps.push(step);
      }
    }

    if (steps.length === 0) {
      continue;
    }

    markBackgroundSteps(steps);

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

  return jobs;
}

function findUpstreamByWaitStep(
  step: TimelineStep,
  jobs: readonly TimelineJob[],
  visitedJobIds: ReadonlySet<number>,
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
  jobs: readonly TimelineJob[],
  visitedJobIds: ReadonlySet<number>,
): TimelineJob | null {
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

function prependQueuedWaitBars(
  jobs: TimelineJob[],
  runStartSec: number,
): Set<string> {
  const syntheticQueuedKeys = new Set<string>();
  for (const job of jobs) {
    const queueSec = job.startSec - runStartSec;
    if (queueSec < 3) {
      continue;
    }
    const upstream = findUpstreamByNeedsTiming(job, jobs, new Set([job.id]));
    if (upstream) {
      continue;
    }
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
  return syntheticQueuedKeys;
}

function findLatestFinishingJob(jobs: readonly TimelineJob[]): {
  job: TimelineJob;
  maxEnd: number;
} {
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
  return { job: currentJob, maxEnd: currentMaxEnd };
}

function traceCriticalPath(
  jobs: readonly TimelineJob[],
  syntheticQueuedKeys: ReadonlySet<string>,
): TimelineStep[] {
  const latest = findLatestFinishingJob(jobs);
  let currentJob = latest.job;
  let cursor = latest.maxEnd;
  let lastChosenNumber = Number.POSITIVE_INFINITY;

  const visitedJobIds = new Set<number>();
  const visitedStepKeys = new Set<string>();
  const criticalStepsReversed: TimelineStep[] = [];

  while (true) {
    // First include any 0-second (<1s) sequential steps that sit directly at
    // `cursor` right before `lastChosenNumber` so sub-second steps in a chain
    // don't leave gaps in the critical path.
    const zeroSecCandidates = currentJob.steps
      .filter(
        (s) =>
          !visitedStepKeys.has(s.key) &&
          !syntheticQueuedKeys.has(s.key) &&
          s.startSec === cursor &&
          s.endSec === cursor &&
          s.number < lastChosenNumber,
      )
      .sort((a, b) => b.number - a.number);

    let chosen: TimelineStep;
    if (zeroSecCandidates.length > 0) {
      chosen = zeroSecCandidates[0];
    } else {
      const candidates = currentJob.steps.filter(
        (s) =>
          !visitedStepKeys.has(s.key) &&
          !syntheticQueuedKeys.has(s.key) &&
          s.startSec < cursor &&
          s.endSec <= cursor + 1,
      );

      if (candidates.length === 0) {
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
        lastChosenNumber = Number.POSITIVE_INFINITY;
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

      chosen = atFrontier[0];
    }

    visitedStepKeys.add(chosen.key);
    lastChosenNumber = chosen.number;

    const waitedJob = findUpstreamByWaitStep(chosen, jobs, visitedJobIds);
    if (waitedJob) {
      if (chosen.kind === "normal") {
        chosen.kind = "wait";
      }
      visitedJobIds.add(currentJob.id);
      currentJob = waitedJob;
      cursor = Math.max(...waitedJob.steps.map((s) => s.endSec));
      lastChosenNumber = Number.POSITIVE_INFINITY;
      continue;
    }

    if (chosen.kind === "normal") {
      chosen.kind = "crit";
    }
    criticalStepsReversed.push(chosen);
    cursor = chosen.startSec;
  }

  return criticalStepsReversed.reverse();
}

function buildCriticalLinks(
  criticalSteps: readonly TimelineStep[],
): CriticalLink[] {
  const links: CriticalLink[] = [];
  for (let i = 0; i < criticalSteps.length - 1; i += 1) {
    const from = criticalSteps[i];
    const to = criticalSteps[i + 1];
    links.push({
      fromKey: from.key,
      toKey: to.key,
      crossJob: from.jobId !== to.jobId,
    });
  }
  return links;
}

export function buildTimeline(
  rawJobs: readonly GitHubJob[],
  options: {
    nowSec?: number | undefined;
    excludeJobName?: string | undefined;
    showWaits?: boolean | undefined;
    showSetup?: boolean | undefined;
  } = {},
): TimelineModel {
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const workflowName = rawJobs[0]?.workflow_name ?? "Workflow";
  const isCompleted =
    rawJobs.length > 0 && rawJobs.every((j) => j.status === "completed");

  const jobs = normalizeJobs(
    rawJobs,
    nowSec,
    options.excludeJobName,
    options.showSetup,
  );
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

  const syntheticQueuedKeys = prependQueuedWaitBars(jobs, runStartSec);
  const tracedCritical = traceCriticalPath(jobs, syntheticQueuedKeys);

  const showWaits = options.showWaits ?? true;
  const visibleJobs = showWaits
    ? jobs
    : jobs
        .map((job) => ({
          ...job,
          steps: job.steps.filter((s) => !isWaitStepName(s.name)),
        }))
        .filter((job) => job.steps.length > 0);

  const criticalSteps = showWaits
    ? tracedCritical
    : tracedCritical.filter((s) => !isWaitStepName(s.name));

  const criticalLinks = buildCriticalLinks(criticalSteps);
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
