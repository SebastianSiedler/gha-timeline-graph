import { EXAMPLE_PAYLOAD } from "./example.ts";
import {
  buildRenderQuery,
  DEFAULT_RENDER_OPTIONS,
  type RenderOptions,
} from "./options.ts";
import { compactPayloadToJobs } from "./payload.ts";
import {
  escapeXml,
  type RenderMode,
  renderSvg,
  type ThemeName,
} from "./svg.ts";
import {
  buildTimeline,
  formatDuration,
  type TimelineModel,
} from "./timeline.ts";

interface PagePalette {
  bg: string;
  card: string;
  border: string;
  fg: string;
  muted: string;
  link: string;
}

const PAGE_PALETTES: Record<ThemeName, PagePalette> = {
  dark: {
    bg: "#0d1117",
    card: "#161b22",
    border: "#30363d",
    fg: "#e6edf3",
    muted: "#8b949e",
    link: "#58a6ff",
  },
  light: {
    bg: "#ffffff",
    card: "#f6f8fa",
    border: "#d0d7de",
    fg: "#1f2328",
    muted: "#656d76",
    link: "#0969da",
  },
};

function renderPageShell(params: {
  title: string;
  theme: ThemeName;
  extraCss?: string;
  body: string;
  script?: string;
}): string {
  const c = PAGE_PALETTES[params.theme];
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeXml(params.title)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 16px 52px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: ${c.bg};
      color: ${c.fg};
      line-height: 1.5;
    }
    .wrap { max-width: 1080px; margin: 0 auto; }
    .card {
      background: ${c.card};
      border: 1px solid ${c.border};
      border-radius: 10px;
      margin-bottom: 18px;
    }
    .graph-box {
      border: 1px solid ${c.border};
      border-radius: 10px;
      overflow-x: auto;
      background: ${c.bg};
    }
    .graph-box.light { background: #ffffff; }
    .graph-box svg { display: block; width: 100%; height: auto; min-width: 720px; }
    .crit-only .step-row:not([data-kind="crit"]) { opacity: 0.2; }
    .btn {
      padding: 6px 12px;
      border-radius: 6px;
      border: 1px solid ${c.border};
      background: ${c.card};
      color: ${c.fg};
      font-size: 12.5px;
      text-decoration: none;
      cursor: pointer;
      font-weight: 500;
    }
    .btn:hover { opacity: 0.85; }
    .seg {
      display: inline-flex;
      border: 1px solid ${c.border};
      border-radius: 6px;
      overflow: hidden;
      background: ${c.bg};
    }
    .seg a {
      display: inline-block;
      color: ${c.muted};
      padding: 6px 11px;
      font-size: 12.5px;
      font-weight: 500;
      text-decoration: none;
    }
    .seg a + a { border-left: 1px solid ${c.border}; }
    .seg a.active {
      background: rgba(240, 136, 62, 0.22);
      color: #ffa657;
    }
    .seg a:hover:not(.active) { color: ${c.fg}; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    a { color: ${c.link}; text-decoration: none; }
    a:hover { text-decoration: underline; }
    ${params.extraCss ?? ""}
  </style>
</head>
<body>
  <div class="wrap">${params.body}</div>
  ${params.script ? `<script>${params.script}</script>` : ""}
</body>
</html>`;
}

function renderModeSwitcher(
  currentMode: RenderMode,
  hrefForMode: (mode: RenderMode) => string,
): string {
  const modes: ReadonlyArray<{ value: RenderMode; label: string }> = [
    { value: "timeline", label: "Timeline" },
    { value: "dag", label: "DAG" },
    { value: "compact", label: "Compact" },
  ];
  const links = modes
    .map(
      ({ value, label }) =>
        `<a href="${escapeXml(hrefForMode(value))}" class="${currentMode === value ? "active" : ""}">${label}</a>`,
    )
    .join("");
  return `<div class="seg" role="group" aria-label="Layout mode">${links}</div>`;
}

export function renderLandingHtml(
  origin: string,
  options: Partial<RenderOptions> = {},
): string {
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

  const landingHref = (patch: Partial<RenderOptions>): string =>
    `/${buildRenderQuery({ ...opts, ...patch }, { includeDefaults: true })}`;
  const currentQuery = buildRenderQuery(opts, { includeDefaults: true });

  const actionWithLines: string[] = [];
  if (opts.mode !== DEFAULT_RENDER_OPTIONS.mode) {
    actionWithLines.push(`          mode: ${opts.mode}`);
  }
  if (opts.showWaits !== DEFAULT_RENDER_OPTIONS.showWaits) {
    actionWithLines.push(`          show-waits: ${String(opts.showWaits)}`);
  }
  if (opts.criticalOnly !== DEFAULT_RENDER_OPTIONS.criticalOnly) {
    actionWithLines.push(
      `          critical-only: ${String(opts.criticalOnly)}`,
    );
  }
  const actionYaml = [
    "  summary:",
    "    name: Pipeline Timeline",
    "    needs: [test, deploy]",
    "    if: always() && !cancelled()",
    "    runs-on: ubuntu-latest",
    "    permissions:",
    "      actions: read",
    "    steps:",
    "      - uses: SebastianSiedler/gha-timeline-graph@v1",
    ...(actionWithLines.length > 0
      ? ["        with:", ...actionWithLines]
      : []),
  ].join("\n");
  const publicSvgExample = `${origin}/:owner/:repo/runs/:runId.svg${buildRenderQuery(opts)}`;

  const extraCss = `
    h1 { font-size: 24px; margin: 0 0 8px; letter-spacing: -0.01em; }
    h2 { font-size: 15px; margin: 0 0 6px; }
    p { color: #8b949e; margin: 0 0 18px; font-size: 14px; }
    .pad { padding: 20px; }
    .playground-hd { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
    .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .preview-meta { margin-top: 10px; font-size: 12px; color: #8b949e; }
    .preview-meta code { color: #c9d1d9; background: #0d1117; border: 1px solid #21262d; border-radius: 5px; padding: 3px 8px; }
    form { display: flex; gap: 8px; flex-wrap: wrap; }
    input[type="url"] { flex: 1 1 320px; padding: 10px 12px; border-radius: 6px; border: 1px solid #30363d; background: #0d1117; color: #f0f6fc; font-size: 14px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .submit-btn { padding: 10px 16px; border-radius: 6px; border: 1px solid #f0883e; background: rgba(240, 136, 62, 0.2); color: #ffa657; font-weight: 600; font-size: 14px; cursor: pointer; }
    .submit-btn:hover { background: rgba(240, 136, 62, 0.32); }
    pre { margin: 10px 0 0; padding: 12px; border-radius: 6px; background: #0d1117; border: 1px solid #21262d; overflow-x: auto; font-size: 12.5px; color: #c9d1d9; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .err { color: #ff7b72; font-size: 13px; margin-top: 8px; display: none; }
  `;

  const body = `
    <h1>gha-timeline-graph</h1>
    <p>Duration-proportional pipeline timelines &amp; critical-path SVGs for public and private GitHub Actions runs.</p>

    <div class="card pad">
      <div class="playground-hd">
        <div>
          <h2 style="margin:0;">Interactive Example</h2>
          <div style="font-size:12.5px;color:#8b949e;margin-top:2px;">Experiment with layouts, themes, and wait-step visibility on a real multi-job CI/CD run.</div>
        </div>
        <div class="controls">
          ${renderModeSwitcher(opts.mode, (mode) => landingHref({ mode }))}
          <div class="seg" role="group" aria-label="Theme">
            <a href="${escapeXml(landingHref({ theme: "dark" }))}" class="${opts.theme === "dark" ? "active" : ""}">Dark</a>
            <a href="${escapeXml(landingHref({ theme: "light" }))}" class="${opts.theme === "light" ? "active" : ""}">Light</a>
          </div>
          <div class="seg" role="group" aria-label="Wait steps">
            <a href="${escapeXml(landingHref({ showWaits: false }))}" class="${!opts.showWaits ? "active" : ""}">Hide waits</a>
            <a href="${escapeXml(landingHref({ showWaits: true }))}" class="${opts.showWaits ? "active" : ""}">Show waits</a>
          </div>
          <a href="${escapeXml(landingHref({ criticalOnly: !opts.criticalOnly }))}" class="btn">${opts.criticalOnly ? "Show all steps" : "Highlight critical path only"}</a>
        </div>
      </div>
      <div id="graphBox" class="graph-box${opts.theme === "light" ? " light" : ""}">${svg}</div>
      <div class="preview-meta">
        <span>Query parameters: <code class="mono">${escapeXml(currentQuery)}</code></span>
      </div>
    </div>

    <div class="card pad">
      <h2>Open any public GitHub Actions run</h2>
      <form id="runForm">
        <input id="runUrl" type="url" required placeholder="https://github.com/owner/repo/actions/runs/123456789" />
        <button type="submit" class="submit-btn">View Graph</button>
      </form>
      <div id="err" class="err">Paste a full GitHub Actions run URL like https://github.com/owner/repo/actions/runs/123456789</div>
    </div>

    <div class="card pad">
      <div class="playground-hd" style="margin-bottom:8px;">
        <h2 style="margin:0;">Embed in GitHub Actions Job Summary</h2>
        <button id="copyYamlBtn" type="button" class="btn">Copy</button>
      </div>
      <p style="margin-bottom:8px;">Add a lightweight final job to any public or private workflow (updates with your selection above):</p>
      <pre><code id="actionYamlCode">${escapeXml(actionYaml)}</code></pre>
      <p style="margin:12px 0 0;font-size:12.5px;">Or embed a public repo run directly: <code class="mono">${escapeXml(publicSvgExample)}</code></p>
    </div>
  `;

  const script = `
    const copyYamlBtn = document.getElementById("copyYamlBtn");
    copyYamlBtn.addEventListener("click", async () => {
      const text = document.getElementById("actionYamlCode").textContent || "";
      await navigator.clipboard.writeText(text);
      copyYamlBtn.textContent = "Copied!";
      setTimeout(() => { copyYamlBtn.textContent = "Copy"; }, 1500);
    });

    document.getElementById("runForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const raw = document.getElementById("runUrl").value.trim();
      const match = raw.match(/github\\.com\\/([a-zA-Z0-9._-]+)\\/([a-zA-Z0-9._-]+)\\/actions\\/runs\\/(\\d+)/);
      const err = document.getElementById("err");
      if (!match) {
        err.style.display = "block";
        return;
      }
      err.style.display = "none";
      window.location.href = "/" + match[1] + "/" + match[2] + "/runs/" + match[3];
    });
  `;

  return renderPageShell({
    title:
      "gha-timeline-graph — GitHub Actions Pipeline Timeline & Critical Path",
    theme: "dark",
    extraCss,
    body,
    script,
  });
}

export function renderRunHtml(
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
): string {
  const { owner, repo, runId, encodedPayload, origin } = params;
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
  const isLight = opts.theme === "light";
  const nextTheme: ThemeName = isLight ? "dark" : "light";

  const hasGitHubRef = Boolean(owner && repo && runId);
  const ghRunUrl =
    owner && repo && runId
      ? `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${encodeURIComponent(runId)}`
      : null;

  const routeBase = encodedPayload
    ? `${origin}/render`
    : `${origin}/${owner}/${repo}/runs/${runId}`;
  const embedQuery = buildRenderQuery(
    { ...opts, theme: DEFAULT_RENDER_OPTIONS.theme },
    { d: encodedPayload },
  );
  const svgUrl = `${routeBase}.svg${embedQuery}`;
  const pageUrl = `${routeBase}${embedQuery}`;
  const themeHref = buildRenderQuery(
    { ...opts, theme: nextTheme },
    { d: encodedPayload, includeDefaults: true },
  );
  const runModeHref = (mode: RenderMode): string =>
    buildRenderQuery(
      { ...opts, mode },
      { d: encodedPayload, includeDefaults: true },
    );
  const showWaitsHref = buildRenderQuery(
    { ...opts, showWaits: !opts.showWaits },
    { d: encodedPayload, includeDefaults: true },
  );
  const criticalOnlyHref = buildRenderQuery(
    { ...opts, criticalOnly: !opts.criticalOnly },
    { d: encodedPayload, includeDefaults: true },
  );
  const rawSvgHref = `${routeBase}.svg${buildRenderQuery(opts, { d: encodedPayload, includeDefaults: true })}`;
  const embedSnippet = `[![Pipeline Graph](${svgUrl})](${pageUrl})`;
  const pageTitle = hasGitHubRef
    ? `${model.workflowName} #${runId} — ${owner}/${repo}`
    : `${model.workflowName} — Pipeline Timeline`;

  const jobUrlById = new Map(model.jobs.map((j) => [j.id, j.htmlUrl]));
  const c = PAGE_PALETTES[opts.theme];

  const rowsHtml = model.criticalSteps
    .map((step, idx) => {
      const share =
        model.criticalActiveSec > 0
          ? Math.round((step.durationSec / model.criticalActiveSec) * 100)
          : 0;
      const jobUrl = jobUrlById.get(step.jobId);
      const jobCell = jobUrl
        ? `<a href="${escapeXml(jobUrl)}" target="_blank" rel="noopener noreferrer">${escapeXml(step.jobName)}</a>`
        : escapeXml(step.jobName);
      return `<tr>
        <td class="num">${idx + 1}</td>
        <td>${jobCell}</td>
        <td class="step-name">${escapeXml(step.name)}</td>
        <td class="num mono">${escapeXml(formatDuration(step.durationSec))}</td>
        <td class="num mono">${share}%</td>
      </tr>`;
    })
    .join("\n");

  const extraCss = `
    .topbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
    h1 { font-size: 18px; margin: 0; }
    .meta { font-size: 13px; color: ${c.muted}; margin-top: 3px; }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .graph-box { margin-bottom: 18px; }
    .card { overflow: hidden; }
    .card-hd { padding: 10px 16px; border-bottom: 1px solid ${c.border}; display: flex; justify-content: space-between; align-items: center; font-size: 13px; font-weight: 600; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 8px 16px; text-align: left; border-bottom: 1px solid ${c.border}; }
    tr:last-child td { border-bottom: none; }
    th { color: ${c.muted}; font-weight: 500; font-size: 12px; }
    .num { text-align: right; }
    .step-name { font-weight: 500; }
    .embed { padding: 12px 16px; display: flex; gap: 8px; align-items: center; }
    .embed code { flex: 1; overflow-x: auto; white-space: nowrap; font-size: 12px; color: ${c.muted}; }
  `;

  const body = `
    <div class="topbar">
      <div>
        <h1>${escapeXml(model.workflowName)}${hasGitHubRef ? ` · <span class="mono">${escapeXml(`${owner}/${repo}`)}</span>` : ""}</h1>
        <div class="meta">
          ${ghRunUrl ? `Run <a href="${escapeXml(ghRunUrl)}" target="_blank" rel="noopener noreferrer">#${escapeXml(runId ?? "")}</a> · ` : ""}Wall time <span class="mono">${escapeXml(formatDuration(model.totalWallSec))}</span>
          · Critical path <span class="mono">${escapeXml(formatDuration(model.criticalActiveSec))}</span>
        </div>
      </div>
      <div class="actions">
        ${renderModeSwitcher(opts.mode, runModeHref)}
        <a class="btn" href="${escapeXml(criticalOnlyHref)}">${opts.criticalOnly ? "Show all steps" : "Highlight critical path only"}</a>
        <a class="btn" href="${escapeXml(showWaitsHref)}">${opts.showWaits ? "Hide wait steps" : "Show wait steps"}</a>
        <a class="btn" href="${escapeXml(themeHref)}">${isLight ? "Dark mode" : "Light mode"}</a>
        <a class="btn" href="${escapeXml(rawSvgHref)}" target="_blank" rel="noopener noreferrer">Raw SVG</a>
        ${ghRunUrl ? `<a class="btn" href="${escapeXml(ghRunUrl)}" target="_blank" rel="noopener noreferrer">GitHub Run ↗</a>` : ""}
      </div>
    </div>

    <div id="graphBox" class="graph-box">${svg}</div>

    <div class="card">
      <div class="card-hd">
        <span>Critical Path Breakdown</span>
        <span class="mono" style="color:${c.muted};font-weight:400;">${escapeXml(formatDuration(model.criticalActiveSec))} active / ${escapeXml(formatDuration(model.totalWallSec))} wall</span>
      </div>
      <table>
        <thead>
          <tr>
            <th class="num" style="width:42px;">#</th>
            <th>Job</th>
            <th>Step</th>
            <th class="num">Duration</th>
            <th class="num" style="width:72px;">Share</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>

    <div class="card">
      <div class="card-hd"><span>Markdown Embed</span></div>
      <div class="embed">
        <code id="embedCode" class="mono">${escapeXml(embedSnippet)}</code>
        <button id="copyBtn" type="button" class="btn">Copy</button>
      </div>
    </div>
  `;

  const script = `
    const copyBtn = document.getElementById("copyBtn");
    copyBtn.addEventListener("click", async () => {
      const text = document.getElementById("embedCode").textContent || "";
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = "Copied!";
      setTimeout(() => { copyBtn.textContent = "Copy"; }, 1500);
    });
  `;

  return renderPageShell({
    title: pageTitle,
    theme: opts.theme,
    extraCss,
    body,
    script,
  });
}
