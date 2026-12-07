import {
  formatDuration,
  formatTick,
  type TimelineModel,
  type TimelineStep,
} from "./timeline.ts";

export type ThemeName = "dark" | "light";

interface ThemePalette {
  bg: string;
  cardBg: string;
  cardBorder: string;
  gridLine: string;
  titleText: string;
  text: string;
  mutedText: string;
  tickText: string;
  barFill: string;
  barStroke: string;
  critFill: string;
  critStroke: string;
  critText: string;
  waitFill: string;
  waitStroke: string;
  waitText: string;
  failFill: string;
  failStroke: string;
  failText: string;
  progressFill: string;
  progressStroke: string;
  successDot: string;
  failDot: string;
  progressDot: string;
  badgeBg: string;
  badgeBorder: string;
}

const PALETTES: Record<ThemeName, ThemePalette> = {
  dark: {
    bg: "#0d1117",
    cardBg: "#161b22",
    cardBorder: "#21262d",
    gridLine: "#21262d",
    titleText: "#f0f6fc",
    text: "#e6edf3",
    mutedText: "#8b949e",
    tickText: "#6e7681",
    barFill: "#21262d",
    barStroke: "#30363d",
    critFill: "rgba(240, 136, 62, 0.24)",
    critStroke: "#f0883e",
    critText: "#ffa657",
    waitFill: "rgba(88, 166, 255, 0.14)",
    waitStroke: "#58a6ff",
    waitText: "#79c0ff",
    failFill: "rgba(248, 81, 73, 0.22)",
    failStroke: "#f85149",
    failText: "#ff7b72",
    progressFill: "rgba(210, 153, 34, 0.22)",
    progressStroke: "#d29922",
    successDot: "#3fb950",
    failDot: "#f85149",
    progressDot: "#d29922",
    badgeBg: "#21262d",
    badgeBorder: "#30363d",
  },
  light: {
    bg: "#ffffff",
    cardBg: "#f6f8fa",
    cardBorder: "#d0d7de",
    gridLine: "#eaeef2",
    titleText: "#1f2328",
    text: "#1f2328",
    mutedText: "#656d76",
    tickText: "#8c959f",
    barFill: "#eaeef2",
    barStroke: "#d0d7de",
    critFill: "rgba(217, 119, 6, 0.16)",
    critStroke: "#d97706",
    critText: "#b45309",
    waitFill: "rgba(9, 105, 218, 0.12)",
    waitStroke: "#0969da",
    waitText: "#0969da",
    failFill: "rgba(207, 34, 46, 0.14)",
    failStroke: "#cf222e",
    failText: "#cf222e",
    progressFill: "rgba(154, 103, 0, 0.14)",
    progressStroke: "#9a6700",
    successDot: "#1a7f37",
    failDot: "#cf222e",
    progressDot: "#9a6700",
    badgeBg: "#eaeef2",
    badgeBorder: "#d0d7de",
  },
};

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, maxChars - 1).trimEnd()}…`;
}

function computeTicks(totalSec: number): number[] {
  const candidates = [5, 10, 15, 20, 30, 60, 120, 300, 600, 900, 1800];
  let step = 60;
  for (const c of candidates) {
    if (totalSec / c <= 7) {
      step = c;
      break;
    }
  }
  const ticks: number[] = [];
  for (let t = 0; t <= totalSec; t += step) {
    ticks.push(t);
  }
  return ticks;
}

export function renderTimelineSvg(
  model: TimelineModel,
  options: { theme?: ThemeName; title?: string } = {},
): string {
  const theme = options.theme ?? "dark";
  const p = PALETTES[theme];

  const WIDTH = 1040;
  const LEFT_COL = 264;
  const RIGHT_PAD = 68;
  const CHART_W = WIDTH - LEFT_COL - RIGHT_PAD;
  const ROW_H = 28;
  const BAR_H = 18;
  const JOB_HEADER_H = 34;
  const JOB_GAP = 14;
  const TOP_PAD = 56;
  const BOTTOM_PAD = 22;

  if (model.jobs.length === 0) {
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} 96" width="${WIDTH}" height="96">`,
      `<rect x="0" y="0" width="${WIDTH}" height="96" rx="10" fill="${p.bg}" stroke="${p.cardBorder}" />`,
      `<text x="24" y="54" fill="${p.mutedText}" font-size="13" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">No completed or active job steps found for this run yet.</text>`,
      "</svg>",
    ].join("");
  }

  const totalSec = Math.max(1, model.totalWallSec);
  const xOf = (epochSec: number): number =>
    LEFT_COL + ((epochSec - model.runStartSec) / totalSec) * CHART_W;

  interface LayoutStep extends TimelineStep {
    x: number;
    y: number;
    w: number;
    cy: number;
  }

  const posByKey = new Map<string, LayoutStep>();
  const jobLayouts: Array<{
    job: TimelineModel["jobs"][number];
    startY: number;
    endY: number;
    rows: LayoutStep[];
  }> = [];

  let y = TOP_PAD;
  for (const job of model.jobs) {
    const startY = y;
    y += JOB_HEADER_H;
    const rows: LayoutStep[] = [];
    for (const step of job.steps) {
      const cy = y + ROW_H / 2;
      const x1 = xOf(step.startSec);
      const rawW = xOf(step.endSec) - x1;
      const w = Math.max(4, rawW);
      const item: LayoutStep = {
        ...step,
        x: x1,
        w,
        y: cy - BAR_H / 2,
        cy,
      };
      posByKey.set(step.key, item);
      rows.push(item);
      y += ROW_H;
    }
    jobLayouts.push({ job, startY, endY: y + 8, rows });
    y += JOB_GAP;
  }

  const HEIGHT = y + BOTTOM_PAD - JOB_GAP;
  const ticks = computeTicks(totalSec);
  const titleText =
    options.title ??
    `${model.workflowName} — Pipeline Timeline & Critical Path (${formatDuration(totalSec)})`;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="img" aria-label="${escapeXml(titleText)}" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;">`,
    "<defs>",
    `<marker id="arrowCrit" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">`,
    `<path d="M 0 1 L 10 5 L 0 9 z" fill="${p.critStroke}" />`,
    "</marker>",
    "</defs>",
    `<rect x="0" y="0" width="${WIDTH}" height="${HEIGHT}" rx="10" fill="${p.bg}" />`,
    `<text x="20" y="28" fill="${p.titleText}" font-size="14" font-weight="600">${escapeXml(truncate(titleText, 64))}</text>`,
    // Legend
    `<g transform="translate(${WIDTH - 392}, 18)" font-size="11.5" fill="${p.mutedText}">`,
    `<rect x="0" y="-9" width="12" height="12" rx="3" fill="${p.critFill}" stroke="${p.critStroke}" stroke-width="1.5"/>`,
    `<text x="18" y="1">Critical path</text>`,
    `<rect x="108" y="-9" width="12" height="12" rx="3" fill="${p.waitFill}" stroke="${p.waitStroke}" stroke-dasharray="3 2" stroke-width="1.2"/>`,
    `<text x="126" y="1">Waiting on job</text>`,
    `<rect x="232" y="-9" width="12" height="12" rx="3" fill="${p.barFill}" stroke="${p.barStroke}" stroke-width="1"/>`,
    `<text x="250" y="1">Parallel / off-path</text>`,
    "</g>",
  ];

  // Time gridlines & ticks
  for (const t of ticks) {
    const gx = (LEFT_COL + (t / totalSec) * CHART_W).toFixed(1);
    parts.push(
      `<line x1="${gx}" y1="${TOP_PAD - 8}" x2="${gx}" y2="${HEIGHT - BOTTOM_PAD + 4}" stroke="${p.gridLine}" stroke-width="1" />`,
      `<text x="${gx}" y="${TOP_PAD - 14}" fill="${p.tickText}" font-size="11" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${formatTick(t)}</text>`,
    );
  }

  // Job swimlanes & bars
  for (const jl of jobLayouts) {
    const dotColor =
      jl.job.status !== "completed"
        ? p.progressDot
        : jl.job.conclusion === "failure"
          ? p.failDot
          : p.successDot;

    parts.push(
      `<rect x="12" y="${jl.startY}" width="${WIDTH - 24}" height="${jl.endY - jl.startY}" rx="8" fill="${p.cardBg}" fill-opacity="0.7" stroke="${p.cardBorder}" stroke-width="1" />`,
      `<circle cx="28" cy="${jl.startY + 18}" r="4.5" fill="${dotColor}" />`,
      `<text x="40" y="${jl.startY + 22}" fill="${p.text}" font-size="12.5" font-weight="600">${escapeXml(truncate(jl.job.name, 56))}</text>`,
      `<text x="${WIDTH - 26}" y="${jl.startY + 22}" fill="${p.mutedText}" font-size="11.5" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${escapeXml(formatDuration(jl.job.durationSec))}</text>`,
      `<line x1="12" y1="${jl.startY + JOB_HEADER_H - 2}" x2="${WIDTH - 12}" y2="${jl.startY + JOB_HEADER_H - 2}" stroke="${p.cardBorder}" stroke-width="1" />`,
    );

    for (const row of jl.rows) {
      const isCrit = row.kind === "crit";
      const isWait = row.kind === "wait";
      const isFail = row.kind === "failure";
      const isProg = row.kind === "in_progress";

      const nameFill = isFail
        ? p.failText
        : isCrit
          ? p.titleText
          : isWait
            ? p.waitText
            : p.mutedText;
      const nameWeight = isCrit || isFail ? "600" : "400";
      const maxLabelChars = row.isBackground ? 28 : 32;

      parts.push(
        `<g class="step-row" data-kind="${row.kind}" data-key="${escapeXml(row.key)}">`,
        `<title>${escapeXml(`${row.jobName} · ${row.name} (${formatDuration(row.durationSec)})`)}</title>`,
        `<text x="24" y="${row.cy + 4}" fill="${nameFill}" font-size="12" font-weight="${nameWeight}">${escapeXml(truncate(row.name, maxLabelChars))}</text>`,
      );

      if (row.isBackground) {
        parts.push(
          `<rect x="${LEFT_COL - 32}" y="${row.cy - 7}" width="22" height="14" rx="4" fill="${p.badgeBg}" stroke="${p.badgeBorder}" />`,
          `<text x="${LEFT_COL - 21}" y="${row.cy + 3.5}" fill="${p.mutedText}" font-size="9.5" text-anchor="middle" font-family="ui-monospace, monospace">bg</text>`,
        );
      }

      let fill = p.barFill;
      let stroke = p.barStroke;
      let strokeW = 1;
      let dash = "";
      let durColor = p.mutedText;

      if (isFail) {
        fill = p.failFill;
        stroke = p.failStroke;
        strokeW = 1.5;
        durColor = p.failText;
      } else if (isCrit) {
        fill = p.critFill;
        stroke = p.critStroke;
        strokeW = 1.5;
        durColor = p.critText;
      } else if (isWait) {
        fill = p.waitFill;
        stroke = p.waitStroke;
        strokeW = 1.25;
        dash = ' stroke-dasharray="4 3"';
        durColor = p.waitText;
      } else if (isProg) {
        fill = p.progressFill;
        stroke = p.progressStroke;
        strokeW = 1.25;
        dash = ' stroke-dasharray="4 2"';
        durColor = p.critText;
      }

      parts.push(
        `<rect x="${row.x.toFixed(1)}" y="${row.y.toFixed(1)}" width="${row.w.toFixed(1)}" height="${BAR_H}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}"${dash} />`,
      );

      const durLabel = formatDuration(row.durationSec);
      const durWeight = isCrit || isFail ? "600" : "500";
      if (row.w >= 46) {
        parts.push(
          `<text x="${(row.x + row.w - 7).toFixed(1)}" y="${row.cy + 4}" fill="${durColor}" font-size="11" font-weight="${durWeight}" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${escapeXml(durLabel)}</text>`,
        );
      } else {
        parts.push(
          `<text x="${(row.x + row.w + 7).toFixed(1)}" y="${row.cy + 4}" fill="${durColor}" font-size="11" font-weight="${durWeight}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${escapeXml(durLabel)}</text>`,
        );
      }

      parts.push("</g>");
    }
  }

  // Smooth Bézier connectors along the critical path
  for (const link of model.criticalLinks) {
    const a = posByKey.get(link.fromKey);
    const b = posByKey.get(link.toKey);
    if (!a || !b) {
      continue;
    }
    const x1 = a.x + a.w;
    const y1 = a.cy;
    const x2 = b.x;
    const y2 = b.cy;

    if (link.crossJob) {
      const ctrl1X = Math.max(x1, x2) + 14;
      parts.push(
        `<path d="M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${ctrl1X.toFixed(1)} ${y1.toFixed(1)}, ${(x2 - 14).toFixed(1)} ${y2.toFixed(1)}, ${(x2 - 2).toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="${p.critStroke}" stroke-width="1.75" stroke-dasharray="4 2" marker-end="url(#arrowCrit)" />`,
      );
    } else {
      parts.push(
        `<path d="M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + 10).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - 10).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="${p.critStroke}" stroke-width="1.5" stroke-opacity="0.75" />`,
      );
    }
  }

  parts.push("</svg>");
  return parts.join("");
}
