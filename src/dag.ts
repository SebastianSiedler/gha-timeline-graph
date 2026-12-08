import type { ThemeName } from "./schema.ts";
import { escapeXml } from "./svg.ts";
import {
  formatDuration,
  type TimelineJob,
  type TimelineModel,
  type TimelineStep,
} from "./timeline.ts";

export interface DagStage {
  id: string;
  jobId: number;
  jobName: string;
  col: number;
  steps: TimelineStep[];
  isCritical: boolean;
}

export interface DagEdge {
  fromStageId: string;
  toStageId: string;
  isCritical: boolean;
  crossJob: boolean;
}

export interface DagGraph {
  stages: DagStage[];
  edges: DagEdge[];
  entryStageIds: string[];
  exitStageIds: string[];
  maxCol: number;
}

function groupJobIntoStages(job: TimelineJob): TimelineStep[][] {
  const sorted = [...job.steps].sort((a, b) => {
    if (a.startSec !== b.startSec) {
      return a.startSec - b.startSec;
    }
    return a.number - b.number;
  });

  const groups: TimelineStep[][] = [];
  for (const step of sorted) {
    const lastGroup = groups[groups.length - 1];
    const lastGroupMaxEnd = lastGroup
      ? Math.max(...lastGroup.map((s) => s.endSec))
      : -1;
    const startedTogether =
      lastGroup !== undefined &&
      Math.abs(step.startSec - lastGroup[0].startSec) <= 1;
    const actuallyOverlaps = step.startSec < lastGroupMaxEnd;
    if (startedTogether && actuallyOverlaps) {
      lastGroup.push(step);
    } else {
      groups.push([step]);
    }
  }
  return groups;
}

export function buildDag(model: TimelineModel): DagGraph {
  const stages: DagStage[] = [];
  const edges: DagEdge[] = [];
  const stageById = new Map<string, DagStage>();
  const stageIdByStepKey = new Map<string, string>();
  const jobStageIds = new Map<number, string[]>();

  const critKeys = new Set(model.criticalSteps.map((s) => s.key));

  for (const job of model.jobs) {
    const groups = groupJobIntoStages(job);
    const ids: string[] = [];

    for (let i = 0; i < groups.length; i += 1) {
      const steps = groups[i];
      const id = `${job.id}:${i}`;
      const isCritical = steps.some((s) => critKeys.has(s.key));
      const stage: DagStage = {
        id,
        jobId: job.id,
        jobName: job.name,
        col: i,
        steps,
        isCritical,
      };
      stages.push(stage);
      stageById.set(id, stage);
      ids.push(id);
      for (const s of steps) {
        stageIdByStepKey.set(s.key, id);
      }

      if (i > 0) {
        const prevId = ids[i - 1];
        const prevStage = stageById.get(prevId);
        edges.push({
          fromStageId: prevId,
          toStageId: id,
          isCritical: Boolean(prevStage?.isCritical && isCritical),
          crossJob: false,
        });
      }
    }

    if (ids.length > 0) {
      jobStageIds.set(job.id, ids);
    }
  }

  // Add cross-job edges from traced critical links (e.g. Wait for Test job -> Deploy)
  const edgeKeys = new Set(
    edges.map((e) => `${e.fromStageId}->${e.toStageId}`),
  );
  for (const link of model.criticalLinks) {
    if (!link.crossJob) {
      continue;
    }
    const fromStageId = stageIdByStepKey.get(link.fromKey);
    const toStageId = stageIdByStepKey.get(link.toKey);
    if (!fromStageId || !toStageId || fromStageId === toStageId) {
      continue;
    }
    const edgeKey = `${fromStageId}->${toStageId}`;
    if (!edgeKeys.has(edgeKey)) {
      edgeKeys.add(edgeKey);
      edges.push({
        fromStageId,
        toStageId,
        isCritical: true,
        crossJob: true,
      });
    }
  }

  // Topological column relaxation so every edge goes strictly left-to-right
  let changed = true;
  let guard = 0;
  while (changed && guard < stages.length + 2) {
    changed = false;
    guard += 1;
    for (const edge of edges) {
      const from = stageById.get(edge.fromStageId);
      const to = stageById.get(edge.toStageId);
      if (from && to && to.col <= from.col) {
        to.col = from.col + 1;
        changed = true;
      }
    }
  }

  const hasIncoming = new Set(edges.map((e) => e.toStageId));
  const hasOutgoing = new Set(edges.map((e) => e.fromStageId));

  const entryStageIds = stages
    .filter((s) => !hasIncoming.has(s.id))
    .map((s) => s.id);
  const exitStageIds = stages
    .filter((s) => !hasOutgoing.has(s.id))
    .map((s) => s.id);
  const maxCol = stages.length > 0 ? Math.max(...stages.map((s) => s.col)) : 0;

  return { stages, edges, entryStageIds, exitStageIds, maxCol };
}

interface DagPalette {
  bg: string;
  cardBorder: string;
  titleText: string;
  text: string;
  mutedText: string;
  rail: string;
  critStroke: string;
  critGlow: string;
  critText: string;
  successFill: string;
  failFill: string;
  progressFill: string;
  waitFill: string;
  nodeBg: string;
  terminalFill: string;
}

const DAG_PALETTES: Record<ThemeName, DagPalette> = {
  dark: {
    bg: "#0d1117",
    cardBorder: "#21262d",
    titleText: "#f0f6fc",
    text: "#e6edf3",
    mutedText: "#8b949e",
    rail: "#30363d",
    critStroke: "#f0883e",
    critGlow: "rgba(240, 136, 62, 0.25)",
    critText: "#ffa657",
    successFill: "#2ea043",
    failFill: "#f85149",
    progressFill: "#d29922",
    waitFill: "#58a6ff",
    nodeBg: "#161b22",
    terminalFill: "#484f58",
  },
  light: {
    bg: "#ffffff",
    cardBorder: "#d0d7de",
    titleText: "#1f2328",
    text: "#1f2328",
    mutedText: "#656d76",
    rail: "#afb8c1",
    critStroke: "#d97706",
    critGlow: "rgba(217, 119, 6, 0.18)",
    critText: "#b45309",
    successFill: "#1a7f37",
    failFill: "#cf222e",
    progressFill: "#9a6700",
    waitFill: "#0969da",
    nodeBg: "#f6f8fa",
    terminalFill: "#8c959f",
  },
};

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, maxChars - 1).trimEnd()}…`;
}

function renderStatusIcon(
  step: TimelineStep,
  cx: number,
  cy: number,
  p: DagPalette,
): string {
  const r = 11;
  const isCrit = step.kind === "crit";
  const isFail = step.kind === "failure";
  const isProg = step.kind === "in_progress";
  const isWait = step.kind === "wait";

  const fill = isFail
    ? p.failFill
    : isProg
      ? p.progressFill
      : isWait
        ? p.waitFill
        : p.successFill;

  const halo = isCrit
    ? `<circle cx="${cx}" cy="${cy}" r="${r + 4.5}" fill="${p.critGlow}" stroke="${p.critStroke}" stroke-width="1.5" />`
    : "";

  const glyph = isFail
    ? `<path d="M ${cx - 4} ${cy - 4} L ${cx + 4} ${cy + 4} M ${cx + 4} ${cy - 4} L ${cx - 4} ${cy + 4}" stroke="#ffffff" stroke-width="2" stroke-linecap="round" />`
    : isProg
      ? `<circle cx="${cx}" cy="${cy}" r="4" fill="none" stroke="#ffffff" stroke-width="2" stroke-dasharray="10 6" />`
      : isWait
        ? `<circle cx="${cx}" cy="${cy}" r="3.5" fill="#ffffff" />`
        : `<path d="M ${cx - 4.5} ${cy + 0.2} L ${cx - 1.2} ${cy + 3.5} L ${cx + 4.8} ${cy - 3.5}" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />`;

  return `${halo}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" />${glyph}`;
}

export function renderDagSvg(
  model: TimelineModel,
  options: { theme?: ThemeName; title?: string; criticalOnly?: boolean } = {},
): string {
  const theme = options.theme ?? "dark";
  const criticalOnly = Boolean(options.criticalOnly);
  const p = DAG_PALETTES[theme];
  const dag = buildDag(model);

  const TITLE_H = 54;
  const PAD_X = 36;
  const PAD_BOTTOM = 28;
  const BOX_HALF = 76;
  const BRIDGE_W = 28;
  const TERMINAL_STEM = 34;
  const COL_W = BOX_HALF * 2 + BRIDGE_W;
  const NODE_ROW_H = 62;
  const TRACK_GAP = 32;

  if (dag.stages.length === 0) {
    const W = 1040;
    const H = 96;
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
      `<rect x="0" y="0" width="${W}" height="${H}" rx="10" fill="${p.bg}" stroke="${p.cardBorder}" />`,
      `<text x="24" y="54" fill="${p.mutedText}" font-size="13" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">No completed or active job steps found for this run yet.</text>`,
      "</svg>",
    ].join("");
  }

  // Assign vertical tracks per job so parallel branches never collide across jobs
  const jobIds = [...new Set(dag.stages.map((s) => s.jobId))];
  const trackMeta = new Map<number, { topY: number; height: number }>();
  let cursorY = TITLE_H + 14;
  for (const jobId of jobIds) {
    const jobStages = dag.stages.filter((s) => s.jobId === jobId);
    const maxParallel = Math.max(...jobStages.map((s) => s.steps.length), 1);
    const height = maxParallel * NODE_ROW_H;
    trackMeta.set(jobId, { topY: cursorY, height });
    cursorY += height + TRACK_GAP;
  }

  const startX = PAD_X + 12;
  const firstColX = startX + TERMINAL_STEM + BOX_HALF;
  const colCenterX = (col: number): number => firstColX + col * COL_W;
  const endX = colCenterX(dag.maxCol) + BOX_HALF + TERMINAL_STEM;
  const WIDTH = Math.max(920, Math.round(endX + PAD_X + 12));
  const HEIGHT = Math.max(180, cursorY - TRACK_GAP + PAD_BOTTOM);

  interface NodePos {
    step: TimelineStep;
    cx: number;
    cy: number;
  }

  const stageNodes = new Map<string, NodePos[]>();
  const stageCenterY = new Map<string, number>();

  const allTrackCenters = [...trackMeta.values()].map(
    (t) => t.topY + t.height / 2,
  );
  const terminalY =
    allTrackCenters.reduce((a, b) => a + b, 0) /
    Math.max(1, allTrackCenters.length);

  // Track each job's active column span [minCol, maxCol] so any column where
  // only a single job is active centers cleanly on the vertical midpoint.
  const colSpanByJob = new Map<number, { min: number; max: number }>();
  for (const stage of dag.stages) {
    const span = colSpanByJob.get(stage.jobId);
    if (!span) {
      colSpanByJob.set(stage.jobId, { min: stage.col, max: stage.col });
    } else {
      span.min = Math.min(span.min, stage.col);
      span.max = Math.max(span.max, stage.col);
    }
  }

  const stagesAtColCount = new Map<number, number>();
  for (const stage of dag.stages) {
    stagesAtColCount.set(stage.col, (stagesAtColCount.get(stage.col) ?? 0) + 1);
  }

  for (const stage of dag.stages) {
    const track = trackMeta.get(stage.jobId);
    if (!track) {
      continue;
    }
    const cx = colCenterX(stage.col);
    const count = stage.steps.length;
    const totalH = (count - 1) * NODE_ROW_H;
    const otherJobActiveHere = [...colSpanByJob.entries()].some(
      ([otherJobId, span]) =>
        otherJobId !== stage.jobId &&
        span.min <= stage.col &&
        span.max >= stage.col,
    );
    const isCenteredColumn =
      (stagesAtColCount.get(stage.col) ?? 0) === 1 && !otherJobActiveHere;
    const centerY = isCenteredColumn
      ? terminalY
      : track.topY + track.height / 2;
    const baseY = centerY - totalH / 2;
    const nodes: NodePos[] = stage.steps.map((step, idx) => ({
      step,
      cx,
      cy: baseY + idx * NODE_ROW_H,
    }));
    stageNodes.set(stage.id, nodes);
    stageCenterY.set(stage.id, centerY);
  }

  const titleText =
    options.title ??
    `${model.workflowName} — Pipeline DAG (${formatDuration(model.totalWallSec)})`;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="img" aria-label="${escapeXml(titleText)}" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;">`,
    `<rect x="0" y="0" width="${WIDTH}" height="${HEIGHT}" rx="10" fill="${p.bg}" />`,
    `<text x="20" y="28" fill="${p.titleText}" font-size="14" font-weight="600">${escapeXml(truncate(titleText, 64))}</text>`,
    // Legend
    `<g transform="translate(${WIDTH - 280}, 20)" font-size="11.5" fill="${p.mutedText}">`,
    `<circle cx="6" cy="-3" r="5" fill="${p.successFill}" stroke="${p.critStroke}" stroke-width="2" />`,
    `<text x="18" y="1">Critical path</text>`,
    `<circle cx="116" cy="-3" r="5" fill="${p.successFill}" />`,
    `<text x="128" y="1">Completed step</text>`,
    "</g>",
  ];

  // Orthogonal rounded-elbow rail builders (Jenkins / Cloudflare style)
  const CORNER_R = 10;

  const elbowPath = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    midX = (x1 + x2) / 2,
  ): string => {
    const dy = y2 - y1;
    if (Math.abs(dy) < 0.5) {
      return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }
    const sy = Math.sign(dy);
    const r = Math.min(
      CORNER_R,
      Math.abs(dy) / 2,
      Math.abs(midX - x1),
      Math.abs(x2 - midX),
    );
    return [
      `M ${x1.toFixed(1)} ${y1.toFixed(1)}`,
      `L ${(midX - r).toFixed(1)} ${y1.toFixed(1)}`,
      `Q ${midX.toFixed(1)} ${y1.toFixed(1)}, ${midX.toFixed(1)} ${(y1 + sy * r).toFixed(1)}`,
      `L ${midX.toFixed(1)} ${(y2 - sy * r).toFixed(1)}`,
      `Q ${midX.toFixed(1)} ${y2.toFixed(1)}, ${(midX + r).toFixed(1)} ${y2.toFixed(1)}`,
      `L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    ].join(" ");
  };

  const fanInPath = (
    x1: number,
    y1: number,
    joinX: number,
    hubY: number,
    endX: number,
  ): string => {
    const dy = hubY - y1;
    if (Math.abs(dy) < 0.5) {
      return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${endX.toFixed(1)} ${hubY.toFixed(1)}`;
    }
    const sy = Math.sign(dy);
    const r = Math.min(
      CORNER_R,
      Math.abs(dy) / 2,
      Math.abs(joinX - x1),
      Math.abs(endX - joinX),
    );
    return [
      `M ${x1.toFixed(1)} ${y1.toFixed(1)}`,
      `L ${(joinX - r).toFixed(1)} ${y1.toFixed(1)}`,
      `Q ${joinX.toFixed(1)} ${y1.toFixed(1)}, ${joinX.toFixed(1)} ${(y1 + sy * r).toFixed(1)}`,
      `L ${joinX.toFixed(1)} ${(hubY - sy * r).toFixed(1)}`,
      `Q ${joinX.toFixed(1)} ${hubY.toFixed(1)}, ${(joinX + r).toFixed(1)} ${hubY.toFixed(1)}`,
      `L ${endX.toFixed(1)} ${hubY.toFixed(1)}`,
    ].join(" ");
  };

  const fanOutPath = (
    startXHub: number,
    splitX: number,
    hubY: number,
    x2: number,
    y2: number,
  ): string => {
    const dy = y2 - hubY;
    if (Math.abs(dy) < 0.5) {
      return `M ${startXHub.toFixed(1)} ${hubY.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }
    const sy = Math.sign(dy);
    const r = Math.min(
      CORNER_R,
      Math.abs(dy) / 2,
      Math.abs(splitX - startXHub),
      Math.abs(x2 - splitX),
    );
    return [
      `M ${startXHub.toFixed(1)} ${hubY.toFixed(1)}`,
      `L ${(splitX - r).toFixed(1)} ${hubY.toFixed(1)}`,
      `Q ${splitX.toFixed(1)} ${hubY.toFixed(1)}, ${splitX.toFixed(1)} ${(hubY + sy * r).toFixed(1)}`,
      `L ${splitX.toFixed(1)} ${(y2 - sy * r).toFixed(1)}`,
      `Q ${splitX.toFixed(1)} ${y2.toFixed(1)}, ${(splitX + r).toFixed(1)} ${y2.toFixed(1)}`,
      `L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    ].join(" ");
  };

  const normalRails: string[] = [];
  const critRails: string[] = [];
  const pushRail = (d: string, isCrit: boolean, dashed = false): void => {
    const stroke = isCrit ? p.critStroke : p.rail;
    const width = isCrit ? 2.25 : 1.75;
    const dashAttr = dashed ? ' stroke-dasharray="5 3"' : "";
    const opacityAttr = criticalOnly && !isCrit ? ' stroke-opacity="0.22"' : "";
    const el = `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${dashAttr}${opacityAttr} />`;
    if (isCrit) {
      critRails.push(el);
    } else {
      normalRails.push(el);
    }
  };

  // Start terminal -> entry stages (vertical rail at cx - BOX_HALF for exact symmetry)
  for (const stageId of dag.entryStageIds) {
    const nodes = stageNodes.get(stageId) ?? [];
    for (const n of nodes) {
      pushRail(
        elbowPath(startX, terminalY, n.cx, n.cy, n.cx - BOX_HALF),
        n.step.kind === "crit",
      );
    }
  }

  const incomingCount = new Map<string, number>();
  for (const edge of dag.edges) {
    incomingCount.set(
      edge.toStageId,
      (incomingCount.get(edge.toStageId) ?? 0) + 1,
    );
  }

  // Stage -> Stage rails via shared vertical trunk at midX (orthogonal rounded elbows)
  for (const edge of dag.edges) {
    const fromNodes = stageNodes.get(edge.fromStageId) ?? [];
    const toNodes = stageNodes.get(edge.toStageId) ?? [];
    if (fromNodes.length === 0 || toNodes.length === 0) {
      continue;
    }

    const fromX = fromNodes[0].cx;
    const toX = toNodes[0].cx;
    const midX = (fromX + toX) / 2;
    const fromY = stageCenterY.get(edge.fromStageId) ?? fromNodes[0].cy;
    const toY = stageCenterY.get(edge.toStageId) ?? toNodes[0].cy;
    const isMerge = (incomingCount.get(edge.toStageId) ?? 0) > 1;
    const hubY = edge.crossJob || isMerge ? toY : (fromY + toY) / 2;

    if (fromNodes.length === 1 && toNodes.length === 1) {
      pushRail(
        elbowPath(
          fromNodes[0].cx,
          fromNodes[0].cy,
          toNodes[0].cx,
          toNodes[0].cy,
          midX,
        ),
        edge.isCritical,
        edge.crossJob,
      );
      continue;
    }

    const joinX = fromNodes.length > 1 ? fromX + BOX_HALF : midX;
    const splitX = toNodes.length > 1 ? toX - BOX_HALF : midX;

    for (const f of fromNodes) {
      pushRail(
        fanInPath(f.cx, f.cy, joinX, hubY, midX),
        edge.isCritical && f.step.kind === "crit",
        edge.crossJob,
      );
    }
    for (const t of toNodes) {
      pushRail(
        fanOutPath(midX, splitX, hubY, t.cx, t.cy),
        edge.isCritical && t.step.kind === "crit",
        edge.crossJob,
      );
    }
  }

  // Exit stages -> End terminal (vertical rail at cx + BOX_HALF for exact symmetry)
  for (const stageId of dag.exitStageIds) {
    const nodes = stageNodes.get(stageId) ?? [];
    for (const n of nodes) {
      pushRail(
        elbowPath(n.cx, n.cy, endX, terminalY, n.cx + BOX_HALF),
        n.step.kind === "crit",
      );
    }
  }

  // Render normal rails first, then critical-path rails on top
  parts.push(...normalRails, ...critRails);

  // Start & End terminal dots
  parts.push(
    `<circle cx="${startX}" cy="${terminalY.toFixed(1)}" r="5" fill="${p.terminalFill}" />`,
    `<circle cx="${endX}" cy="${terminalY.toFixed(1)}" r="5" fill="${p.terminalFill}" />`,
  );

  // Draw step nodes on top of rails
  for (const stage of dag.stages) {
    const nodes = stageNodes.get(stage.id) ?? [];
    for (const { step, cx, cy } of nodes) {
      const isCrit = step.kind === "crit";
      const dur = formatDuration(step.durationSec);
      const labelColor = isCrit ? p.titleText : p.text;
      const durColor = isCrit ? p.critText : p.mutedText;
      const labelWeight = isCrit ? "600" : "400";

      const opacityAttr = criticalOnly && !isCrit ? ' opacity="0.22"' : "";
      parts.push(
        `<g class="step-row" data-kind="${step.kind}" data-key="${escapeXml(step.key)}"${opacityAttr}>`,
        `<title>${escapeXml(`${step.jobName} · ${step.name} (${dur})`)}</title>`,
        renderStatusIcon(step, cx, cy, p),
        `<text x="${cx}" y="${(cy + 26).toFixed(1)}" fill="${labelColor}" font-size="11" font-weight="${labelWeight}" text-anchor="middle">${escapeXml(truncate(step.name, 20))}</text>`,
        `<text x="${cx}" y="${(cy + 39).toFixed(1)}" fill="${durColor}" font-size="10" font-weight="${isCrit ? "600" : "400"}" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${escapeXml(dur)}</text>`,
        "</g>",
      );
    }
  }

  parts.push("</svg>");
  return parts.join("");
}
