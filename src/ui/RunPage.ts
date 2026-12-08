import { Head } from "@effect/ui";
import { Html, HtmlHead } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import {
  buildRenderQuery,
  DEFAULT_RENDER_OPTIONS,
  type RenderOptions,
} from "../options.ts";
import { RenderModeSchema, type ThemeName, ThemeSchema } from "../schema.ts";
import { formatDuration } from "../timeline.ts";
import {
  FAVICON_DATA_URI,
  ModeSwitcher,
  PAGE_PALETTES,
  SegmentedLinks,
  SiteFooter,
  SiteHeader,
} from "./shared.ts";

export const CriticalRowSchema = Schema.Struct({
  index: Schema.Number,
  jobName: Schema.String,
  jobUrl: Schema.NullOr(Schema.String),
  stepName: Schema.String,
  durationLabel: Schema.String,
  sharePct: Schema.Number,
});

export const RunPagePropsSchema = Schema.Struct({
  workflowName: Schema.String,
  totalWallSec: Schema.Number,
  criticalActiveSec: Schema.Number,
  owner: Schema.NullOr(Schema.String),
  repo: Schema.NullOr(Schema.String),
  runId: Schema.NullOr(Schema.String),
  encodedPayload: Schema.NullOr(Schema.String),
  origin: Schema.String,
  theme: ThemeSchema,
  mode: RenderModeSchema,
  showWaits: Schema.Boolean,
  criticalOnly: Schema.Boolean,
  criticalRows: Schema.Array(CriticalRowSchema),
});

export type RunPageProps = Schema.Schema.Type<typeof RunPagePropsSchema>;

export const RunPage = Html.component({
  name: "RunPage",
  props: RunPagePropsSchema,
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props }) => {
    const isPublic = Boolean(props.owner && props.repo && props.runId);
    const title = isPublic
      ? `${props.workflowName} #${props.runId} — ${props.owner}/${props.repo}`
      : `${props.workflowName} — Pipeline Timeline`;
    const description = `Pipeline timeline & critical path for ${props.workflowName} (${formatDuration(props.criticalActiveSec)} active / ${formatDuration(props.totalWallSec)} wall).`;
    const ogImage = `${props.origin}/og.png`;
    return [
      Head.title(title),
      HtmlHead.lang("en"),
      HtmlHead.meta({ name: "description", content: description }),
      HtmlHead.meta({
        name: "robots",
        content: isPublic ? "index,follow" : "noindex,nofollow",
      }),
      ...(isPublic
        ? [
            HtmlHead.meta({ property: "og:type", content: "website" }),
            HtmlHead.meta({ property: "og:title", content: title }),
            HtmlHead.meta({ property: "og:description", content: description }),
            HtmlHead.meta({ property: "og:image", content: ogImage }),
            HtmlHead.meta({
              name: "twitter:card",
              content: "summary_large_image",
            }),
            HtmlHead.meta({ name: "twitter:title", content: title }),
            HtmlHead.meta({
              name: "twitter:description",
              content: description,
            }),
            HtmlHead.meta({ name: "twitter:image", content: ogImage }),
          ]
        : []),
      HtmlHead.link({
        rel: "icon",
        type: "image/svg+xml",
        href: FAVICON_DATA_URI,
      }),
    ];
  },
  view: (h) => {
    const {
      workflowName,
      totalWallSec,
      criticalActiveSec,
      owner,
      repo,
      runId,
      encodedPayload,
      origin,
      criticalRows,
    } = h.props;
    const opts: RenderOptions = {
      theme: h.props.theme,
      mode: h.props.mode,
      showWaits: h.props.showWaits,
      criticalOnly: h.props.criticalOnly,
    };
    const isLight = opts.theme === "light";
    const hasGitHubRef = Boolean(owner && repo && runId);
    const ghRunUrl =
      owner && repo && runId
        ? `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${encodeURIComponent(runId)}`
        : null;

    const d = encodedPayload ?? undefined;
    const routeBase = encodedPayload
      ? `${origin}/render`
      : `${origin}/${owner ?? ""}/${repo ?? ""}/runs/${runId ?? ""}`;
    const embedQuery = buildRenderQuery(
      { ...opts, theme: DEFAULT_RENDER_OPTIONS.theme },
      { d },
    );
    const svgUrl = `${routeBase}.svg${embedQuery}`;
    const pageUrl = `${routeBase}${embedQuery}`;
    const hrefFor = (patch: Partial<RenderOptions>): string =>
      buildRenderQuery({ ...opts, ...patch }, { d, includeDefaults: true });
    const rawSvgHref = `${routeBase}.svg${buildRenderQuery(opts, { d, includeDefaults: true })}`;
    const embedSnippet = `[![Pipeline Graph](${svgUrl})](${pageUrl})`;

    return h.div.class("page-shell").children(
      SiteHeader(h),
      h.main.children(
        h.section.class("run-header").children(
          h.div.class("run-title-row").children(
            h.div.children(
              h.h1.children(
                workflowName,
                hasGitHubRef
                  ? h.span.children(
                      " · ",
                      h.span.class("mono").children(`${owner}/${repo}`),
                    )
                  : null,
              ),
              h.div.class("meta").children(
                ghRunUrl
                  ? h.span.children(
                      "Run ",
                      h.a
                        .attr("href", ghRunUrl)
                        .attr("target", "_blank")
                        .attr("rel", "noopener noreferrer")
                        .children(`#${runId ?? ""}`),
                      " · ",
                    )
                  : null,
                "Wall time ",
                h.span
                  .class("stat-pill mono")
                  .children(formatDuration(totalWallSec)),
                " · Critical path ",
                h.span
                  .class("stat-pill stat-crit mono")
                  .children(formatDuration(criticalActiveSec)),
              ),
            ),
            h.div
              .class("ext-links")
              .children(
                h.a
                  .attr("href", rawSvgHref)
                  .attr("target", "_blank")
                  .attr("rel", "noopener noreferrer")
                  .class("btn")
                  .children("Raw SVG"),
                ghRunUrl
                  ? h.a
                      .attr("href", ghRunUrl)
                      .attr("target", "_blank")
                      .attr("rel", "noopener noreferrer")
                      .class("btn")
                      .children("GitHub Run ↗")
                  : null,
              ),
          ),
          h.nav
            .class("toolbar")
            .attr("aria-label", "View controls")
            .children(
              ModeSwitcher(h, opts.mode, (mode) => hrefFor({ mode })),
              SegmentedLinks(h, "Theme", [
                {
                  label: "Dark",
                  href: hrefFor({ theme: "dark" }),
                  active: opts.theme === "dark",
                },
                {
                  label: "Light",
                  href: hrefFor({ theme: "light" }),
                  active: opts.theme === "light",
                },
              ]),
              SegmentedLinks(h, "Wait steps", [
                {
                  label: "Hide waits",
                  href: hrefFor({ showWaits: false }),
                  active: !opts.showWaits,
                },
                {
                  label: "Show waits",
                  href: hrefFor({ showWaits: true }),
                  active: opts.showWaits,
                },
              ]),
              h.a
                .attr("href", hrefFor({ criticalOnly: !opts.criticalOnly }))
                .attr("data-replace", "true")
                .class(opts.criticalOnly ? "btn btn-active" : "btn")
                .children(
                  opts.criticalOnly
                    ? "Show all steps"
                    : "Highlight critical path only",
                ),
            ),
        ),
        h.div
          .attr("id", "graphBox")
          .attr("data-svg-slot", "true")
          .class(isLight ? "graph-box light" : "graph-box"),
        h.section
          .class("card")
          .children(
            h.div
              .class("card-hd")
              .children(
                h.span("Critical Path Breakdown"),
                h.span
                  .class("mono muted-label")
                  .children(
                    `${formatDuration(criticalActiveSec)} active / ${formatDuration(totalWallSec)} wall`,
                  ),
              ),
            h.table.children(
              h.thead.children(
                h.tr.children(
                  h.th.class("num").attr("style", "width:42px;").children("#"),
                  h.th("Job"),
                  h.th("Step"),
                  h.th.class("num").children("Duration"),
                  h.th
                    .class("num")
                    .attr("style", "width:72px;")
                    .children("Share"),
                ),
              ),
              h.tbody.children(
                ...criticalRows.map((row) =>
                  h.tr.children(
                    h.td.class("num").children(String(row.index)),
                    h.td.children(
                      row.jobUrl
                        ? h.a
                            .attr("href", row.jobUrl)
                            .attr("target", "_blank")
                            .attr("rel", "noopener noreferrer")
                            .children(row.jobName)
                        : row.jobName,
                    ),
                    h.td.class("step-name").children(row.stepName),
                    h.td.class("num mono").children(row.durationLabel),
                    h.td.class("num mono").children(`${row.sharePct}%`),
                  ),
                ),
              ),
            ),
          ),
        h.section
          .class("card")
          .children(
            h.div.class("card-hd").children(h.span("Markdown Embed")),
            h.div
              .class("embed")
              .children(
                h.code
                  .attr("id", "embedCode")
                  .class("mono")
                  .children(embedSnippet),
                h.button
                  .attr("id", "copyBtn")
                  .attr("type", "button")
                  .class("btn")
                  .children("Copy"),
              ),
          ),
      ),
      SiteFooter(h),
    );
  },
});

export function runPageExtraCss(theme: ThemeName): string {
  const c = PAGE_PALETTES[theme];
  const isLight = theme === "light";
  const critPillBg = isLight
    ? "rgba(217, 119, 6, 0.14)"
    : "rgba(240, 136, 62, 0.18)";
  const critPillText = isLight ? "#b45309" : "#ffa657";
  return `
    .run-header { margin-bottom: 16px; }
    .run-title-row { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
    h1 { font-size: 20px; margin: 0; color: ${c.title}; letter-spacing: -0.015em; }
    .meta { font-size: 13px; color: ${c.muted}; margin-top: 6px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .stat-pill { font-size: 12px; padding: 2px 7px; border-radius: 5px; background: ${c.card}; border: 1px solid ${c.border}; color: ${c.fg}; }
    .stat-crit { background: ${critPillBg}; border-color: transparent; color: ${critPillText}; font-weight: 600; }
    .ext-links { display: flex; gap: 8px; flex-wrap: wrap; }
    .toolbar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .graph-box { margin-bottom: 20px; }
    .card { overflow: hidden; }
    .card-hd { padding: 11px 16px; border-bottom: 1px solid ${c.border}; display: flex; justify-content: space-between; align-items: center; font-size: 13px; font-weight: 600; }
    .muted-label { color: ${c.muted}; font-weight: 400; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 9px 16px; text-align: left; border-bottom: 1px solid ${c.border}; }
    tr:last-child td { border-bottom: none; }
    th { color: ${c.muted}; font-weight: 500; font-size: 12px; }
    .num { text-align: right; }
    .step-name { font-weight: 500; }
    .embed { padding: 12px 16px; display: flex; gap: 8px; align-items: center; }
    .embed code { flex: 1; overflow-x: auto; white-space: nowrap; font-size: 12px; color: ${c.muted}; }
  `;
}

export const RUN_PAGE_SCRIPT = `
  const copyBtn = document.getElementById("copyBtn");
  copyBtn.addEventListener("click", async () => {
    const text = document.getElementById("embedCode").textContent || "";
    await navigator.clipboard.writeText(text);
    copyBtn.textContent = "Copied!";
    setTimeout(() => { copyBtn.textContent = "Copy"; }, 1500);
  });
`;
