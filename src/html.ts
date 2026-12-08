import { EXAMPLE_PAYLOAD } from "./example.ts";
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

export function renderLandingHtml(
  origin: string,
  options: {
    theme?: ThemeName;
    mode?: RenderMode;
    showWaits?: boolean;
  } = {},
): string {
  const safeOrigin = escapeXml(origin);
  const theme: ThemeName = options.theme ?? "dark";
  const mode: RenderMode = options.mode ?? "timeline";
  const showWaits = options.showWaits ?? false;

  const model = buildTimeline(compactPayloadToJobs(EXAMPLE_PAYLOAD), {
    showWaits,
  });
  const svg = renderSvg(model, { theme, mode });

  const landingHref = (next: {
    t?: ThemeName;
    m?: RenderMode;
    sw?: boolean;
  }): string => {
    const q = new URLSearchParams({
      theme: next.t ?? theme,
      mode: next.m ?? mode,
      "show-waits": String(next.sw ?? showWaits),
    });
    return `/?${q.toString()}`;
  };
  const currentQuery = `?theme=${theme}&mode=${mode}&show-waits=${String(showWaits)}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>gha-timeline-graph — GitHub Actions Pipeline Timeline &amp; Critical Path</title>
  <style>
    :root { color-scheme: dark light; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px 20px 56px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #0d1117;
      color: #e6edf3;
      line-height: 1.5;
    }
    .wrap { max-width: 1080px; margin: 0 auto; }
    h1 { font-size: 24px; margin: 0 0 8px; letter-spacing: -0.01em; }
    p { color: #8b949e; margin: 0 0 20px; font-size: 14px; }
    .card {
      background: #161b22;
      border: 1px solid #30363d;
      border-radius: 10px;
      padding: 20px;
      margin-bottom: 18px;
    }
    .playground-hd {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .seg {
      display: inline-flex;
      border: 1px solid #30363d;
      border-radius: 6px;
      overflow: hidden;
      background: #0d1117;
    }
    .seg a {
      display: inline-block;
      color: #8b949e;
      padding: 6px 11px;
      font-size: 12.5px;
      font-weight: 500;
      text-decoration: none;
    }
    .seg a + a { border-left: 1px solid #30363d; }
    .seg a.active {
      background: rgba(240, 136, 62, 0.22);
      color: #ffa657;
    }
    .seg a:hover:not(.active) { color: #e6edf3; }
    .btn-toggle {
      padding: 6px 11px;
      border-radius: 6px;
      border: 1px solid #30363d;
      background: #0d1117;
      color: #e6edf3;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
    }
    .btn-toggle:hover { border-color: #8b949e; }
    .preview-box {
      border: 1px solid #30363d;
      border-radius: 10px;
      overflow-x: auto;
      background: #0d1117;
    }
    .preview-box.light { background: #ffffff; }
    .preview-box svg {
      display: block;
      width: 100%;
      height: auto;
      min-width: 720px;
    }
    .crit-only .step-row:not([data-kind="crit"]) { opacity: 0.2; }
    .preview-meta {
      margin-top: 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      font-size: 12px;
      color: #8b949e;
    }
    .preview-meta code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: #c9d1d9;
      background: #0d1117;
      border: 1px solid #21262d;
      border-radius: 5px;
      padding: 3px 8px;
    }
    form { display: flex; gap: 8px; flex-wrap: wrap; }
    input[type="url"] {
      flex: 1 1 320px;
      padding: 10px 12px;
      border-radius: 6px;
      border: 1px solid #30363d;
      background: #0d1117;
      color: #f0f6fc;
      font-size: 14px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .submit-btn {
      padding: 10px 16px;
      border-radius: 6px;
      border: 1px solid #f0883e;
      background: rgba(240, 136, 62, 0.2);
      color: #ffa657;
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
    }
    .submit-btn:hover { background: rgba(240, 136, 62, 0.32); }
    pre {
      margin: 10px 0 0;
      padding: 12px;
      border-radius: 6px;
      background: #0d1117;
      border: 1px solid #21262d;
      overflow-x: auto;
      font-size: 12.5px;
      color: #c9d1d9;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .err { color: #ff7b72; font-size: 13px; margin-top: 8px; display: none; }
    h2 { font-size: 15px; margin: 0 0 6px; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>gha-timeline-graph</h1>
    <p>Duration-proportional pipeline timelines &amp; critical-path SVGs for public and private GitHub Actions runs.</p>

    <div class="card">
      <div class="playground-hd">
        <div>
          <h2 style="margin:0;">Interactive Example</h2>
          <div style="font-size:12.5px;color:#8b949e;margin-top:2px;">Experiment with layouts, themes, and wait-step visibility on a real multi-job CI/CD run.</div>
        </div>
        <div class="controls">
          <div class="seg" role="group" aria-label="Layout mode">
            <a href="${escapeXml(landingHref({ m: "timeline" }))}" class="${mode === "timeline" ? "active" : ""}">Timeline</a>
            <a href="${escapeXml(landingHref({ m: "compact" }))}" class="${mode === "compact" ? "active" : ""}">Compact</a>
          </div>
          <div class="seg" role="group" aria-label="Theme">
            <a href="${escapeXml(landingHref({ t: "dark" }))}" class="${theme === "dark" ? "active" : ""}">Dark</a>
            <a href="${escapeXml(landingHref({ t: "light" }))}" class="${theme === "light" ? "active" : ""}">Light</a>
          </div>
          <div class="seg" role="group" aria-label="Wait steps">
            <a href="${escapeXml(landingHref({ sw: false }))}" class="${!showWaits ? "active" : ""}">Hide waits</a>
            <a href="${escapeXml(landingHref({ sw: true }))}" class="${showWaits ? "active" : ""}">Show waits</a>
          </div>
          <button id="critToggle" type="button" class="btn-toggle">Highlight critical path</button>
        </div>
      </div>
      <div id="previewBox" class="preview-box${theme === "light" ? " light" : ""}">
        ${svg}
      </div>
      <div class="preview-meta">
        <span>Query parameters: <code>${escapeXml(currentQuery)}</code></span>
      </div>
    </div>

    <div class="card">
      <h2>Open any public GitHub Actions run</h2>
      <form id="runForm">
        <input id="runUrl" type="url" required placeholder="https://github.com/owner/repo/actions/runs/123456789" />
        <button type="submit" class="submit-btn">View Graph</button>
      </form>
      <div id="err" class="err">Paste a full GitHub Actions run URL like https://github.com/owner/repo/actions/runs/123456789</div>
    </div>

    <div class="card">
      <h2>Embed in GitHub Actions Job Summary</h2>
      <p style="margin-bottom:8px;">Add a lightweight final job to any public or private workflow:</p>
      <pre><code>  summary:
    name: Pipeline Timeline
    needs: [test, deploy]
    if: always() &amp;&amp; !cancelled()
    runs-on: ubuntu-latest
    permissions:
      actions: read
    steps:
      - uses: SebastianSiedler/gha-timeline-graph@v1
        with:
          show-waits: false</code></pre>
      <p style="margin:12px 0 0;font-size:12.5px;">Or embed a public repo run directly: <code>${safeOrigin}/:owner/:repo/runs/:runId.svg</code></p>
    </div>
  </div>

  <script>
    const previewBox = document.getElementById("previewBox");
    const critToggle = document.getElementById("critToggle");
    let critOnly = false;
    critToggle.addEventListener("click", () => {
      critOnly = !critOnly;
      previewBox.classList.toggle("crit-only", critOnly);
      critToggle.textContent = critOnly ? "Show all steps" : "Highlight critical path";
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
  </script>
</body>
</html>`;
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
  },
): string {
  const { owner, repo, runId, encodedPayload, origin, theme } = params;
  const mode: RenderMode = params.mode ?? "timeline";
  const showWaits = params.showWaits ?? true;
  const svg = renderSvg(model, { theme, mode });
  const isLight = theme === "light";
  const nextTheme: ThemeName = isLight ? "dark" : "light";
  const nextMode: RenderMode = mode === "compact" ? "timeline" : "compact";
  const nextShowWaits = !showWaits;

  const hasGitHubRef = Boolean(owner && repo && runId);
  const ghRunUrl =
    owner && repo && runId
      ? `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${encodeURIComponent(runId)}`
      : null;

  const buildQuery = (opts: {
    t?: ThemeName;
    m?: RenderMode;
    sw?: boolean;
    includeDefaults?: boolean;
  }): string => {
    const q = new URLSearchParams();
    if (encodedPayload) {
      q.set("d", encodedPayload);
    }
    if (opts.t && (opts.includeDefaults || opts.t !== "dark")) {
      q.set("theme", opts.t);
    }
    if (opts.m && (opts.includeDefaults || opts.m === "compact")) {
      q.set("mode", opts.m);
    }
    if (opts.sw === false) {
      q.set("show-waits", "false");
    }
    const str = q.toString();
    return str ? `?${str}` : "";
  };

  const routeBase = encodedPayload
    ? `${origin}/render`
    : `${origin}/${owner}/${repo}/runs/${runId}`;
  const svgUrl = `${routeBase}.svg${buildQuery({ m: mode, sw: showWaits })}`;
  const pageUrl = `${routeBase}${buildQuery({ m: mode, sw: showWaits })}`;
  const themeHref = buildQuery({
    t: nextTheme,
    m: mode,
    sw: showWaits,
    includeDefaults: true,
  });
  const modeHref = buildQuery({
    t: theme,
    m: nextMode,
    sw: showWaits,
    includeDefaults: true,
  });
  const showWaitsHref = buildQuery({
    t: theme,
    m: mode,
    sw: nextShowWaits,
    includeDefaults: true,
  });
  const rawSvgHref = `${routeBase}.svg${buildQuery({ t: theme, m: mode, sw: showWaits, includeDefaults: true })}`;
  const embedSnippet = `[![Pipeline Graph](${svgUrl})](${pageUrl})`;
  const pageTitle = hasGitHubRef
    ? `${model.workflowName} #${runId} — ${owner}/${repo}`
    : `${model.workflowName} — Pipeline Timeline`;

  const jobUrlById = new Map(model.jobs.map((j) => [j.id, j.htmlUrl]));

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

  const bg = isLight ? "#ffffff" : "#0d1117";
  const card = isLight ? "#f6f8fa" : "#161b22";
  const border = isLight ? "#d0d7de" : "#30363d";
  const fg = isLight ? "#1f2328" : "#e6edf3";
  const muted = isLight ? "#656d76" : "#8b949e";
  const link = isLight ? "#0969da" : "#58a6ff";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeXml(pageTitle)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 16px 48px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: ${bg};
      color: ${fg};
    }
    .wrap { max-width: 1080px; margin: 0 auto; }
    .topbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
    }
    h1 { font-size: 18px; margin: 0; }
    .meta { font-size: 13px; color: ${muted}; margin-top: 3px; }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .btn {
      padding: 6px 12px;
      border-radius: 6px;
      border: 1px solid ${border};
      background: ${card};
      color: ${fg};
      font-size: 12.5px;
      text-decoration: none;
      cursor: pointer;
      font-weight: 500;
    }
    .btn:hover { opacity: 0.85; }
    .graph-box {
      border: 1px solid ${border};
      border-radius: 10px;
      overflow-x: auto;
      background: ${bg};
      margin-bottom: 18px;
    }
    .graph-box svg { display: block; width: 100%; height: auto; min-width: 720px; }
    .crit-only .step-row:not([data-kind="crit"]) { opacity: 0.2; }
    .card {
      border: 1px solid ${border};
      border-radius: 10px;
      background: ${card};
      overflow: hidden;
      margin-bottom: 16px;
    }
    .card-hd {
      padding: 10px 16px;
      border-bottom: 1px solid ${border};
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 13px;
      font-weight: 600;
    }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 8px 16px; text-align: left; border-bottom: 1px solid ${border}; }
    tr:last-child td { border-bottom: none; }
    th { color: ${muted}; font-weight: 500; font-size: 12px; }
    .num { text-align: right; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .step-name { font-weight: 500; }
    a { color: ${link}; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .embed { padding: 12px 16px; display: flex; gap: 8px; align-items: center; }
    .embed code {
      flex: 1;
      overflow-x: auto;
      white-space: nowrap;
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: ${muted};
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="topbar">
      <div>
        <h1>${escapeXml(model.workflowName)}${hasGitHubRef ? ` · <span class="mono">${escapeXml(`${owner}/${repo}`)}</span>` : ""}</h1>
        <div class="meta">
          ${ghRunUrl ? `Run <a href="${escapeXml(ghRunUrl)}" target="_blank" rel="noopener noreferrer">#${escapeXml(runId ?? "")}</a> · ` : ""}Wall time <span class="mono">${escapeXml(formatDuration(model.totalWallSec))}</span>
          · Critical path <span class="mono">${escapeXml(formatDuration(model.criticalActiveSec))}</span>
        </div>
      </div>
      <div class="actions">
        <button id="critToggle" type="button" class="btn">Highlight critical path only</button>
        <a class="btn" href="${escapeXml(showWaitsHref)}">${showWaits ? "Hide wait steps" : "Show wait steps"}</a>
        <a class="btn" href="${escapeXml(modeHref)}">${mode === "compact" ? "Full timeline" : "Compact mode"}</a>
        <a class="btn" href="${escapeXml(themeHref)}">${isLight ? "Dark mode" : "Light mode"}</a>
        <a class="btn" href="${escapeXml(rawSvgHref)}" target="_blank" rel="noopener noreferrer">Raw SVG</a>
        ${ghRunUrl ? `<a class="btn" href="${escapeXml(ghRunUrl)}" target="_blank" rel="noopener noreferrer">GitHub Run ↗</a>` : ""}
      </div>
    </div>

    <div id="graphBox" class="graph-box">${svg}</div>

    <div class="card">
      <div class="card-hd">
        <span>Critical Path Breakdown</span>
        <span class="mono" style="color:${muted};font-weight:400;">${escapeXml(formatDuration(model.criticalActiveSec))} active / ${escapeXml(formatDuration(model.totalWallSec))} wall</span>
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
        <code id="embedCode">${escapeXml(embedSnippet)}</code>
        <button id="copyBtn" type="button" class="btn">Copy</button>
      </div>
    </div>
  </div>

  <script>
    const graphBox = document.getElementById("graphBox");
    const critToggle = document.getElementById("critToggle");
    let critOnly = false;
    critToggle.addEventListener("click", () => {
      critOnly = !critOnly;
      graphBox.classList.toggle("crit-only", critOnly);
      critToggle.textContent = critOnly ? "Show all steps" : "Highlight critical path only";
    });

    const copyBtn = document.getElementById("copyBtn");
    copyBtn.addEventListener("click", async () => {
      const text = document.getElementById("embedCode").textContent || "";
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = "Copied!";
      setTimeout(() => { copyBtn.textContent = "Copy"; }, 1500);
    });
  </script>
</body>
</html>`;
}
