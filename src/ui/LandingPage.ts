import { Head } from "@effect/ui";
import { Html, HtmlHead } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import {
  buildRenderQuery,
  DEFAULT_RENDER_OPTIONS,
  type RenderOptions,
} from "../options.ts";
import { RenderModeSchema, ThemeSchema } from "../schema.ts";
import { ModeSwitcher, SegmentedLinks } from "./shared.ts";

export const LandingPagePropsSchema = Schema.Struct({
  origin: Schema.String,
  theme: ThemeSchema,
  mode: RenderModeSchema,
  showWaits: Schema.Boolean,
  criticalOnly: Schema.Boolean,
});

export type LandingPageProps = Schema.Schema.Type<
  typeof LandingPagePropsSchema
>;

export function buildActionYamlSnippet(opts: RenderOptions): string {
  const withLines: string[] = [];
  if (opts.mode !== DEFAULT_RENDER_OPTIONS.mode) {
    withLines.push(`          mode: ${opts.mode}`);
  }
  if (opts.showWaits !== DEFAULT_RENDER_OPTIONS.showWaits) {
    withLines.push(`          show-waits: ${String(opts.showWaits)}`);
  }
  if (opts.criticalOnly !== DEFAULT_RENDER_OPTIONS.criticalOnly) {
    withLines.push(`          critical-only: ${String(opts.criticalOnly)}`);
  }
  return [
    "  summary:",
    "    name: Pipeline Timeline",
    "    needs: [test, deploy]",
    "    if: always() && !cancelled()",
    "    runs-on: ubuntu-latest",
    "    permissions:",
    "      actions: read",
    "    steps:",
    "      - uses: SebastianSiedler/gha-timeline-graph@v1",
    ...(withLines.length > 0 ? ["        with:", ...withLines] : []),
  ].join("\n");
}

export const LandingPage = Html.component({
  name: "LandingPage",
  props: LandingPagePropsSchema,
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: () => [
    Head.title(
      "gha-timeline-graph — GitHub Actions Pipeline Timeline & Critical Path",
    ),
    HtmlHead.lang("en"),
  ],
  view: (h) => {
    const opts: RenderOptions = {
      theme: h.props.theme,
      mode: h.props.mode,
      showWaits: h.props.showWaits,
      criticalOnly: h.props.criticalOnly,
    };
    const landingHref = (patch: Partial<RenderOptions>): string =>
      `/${buildRenderQuery({ ...opts, ...patch }, { includeDefaults: true })}`;
    const currentQuery = buildRenderQuery(opts, { includeDefaults: true });
    const actionYaml = buildActionYamlSnippet(opts);
    const publicSvgExample = `${h.props.origin}/:owner/:repo/runs/:runId.svg${buildRenderQuery(opts)}`;

    return h.main.children(
      h.h1("gha-timeline-graph"),
      h.p(
        "Duration-proportional pipeline timelines & critical-path SVGs for public and private GitHub Actions runs.",
      ),
      h.section.class("card pad").children(
        h.div.class("playground-hd").children(
          h.div.children(
            h.h2.attr("style", "margin:0;").children("Interactive Example"),
            h.div
              .class("subtitle")
              .children(
                "Experiment with layouts, themes, and wait-step visibility on a real multi-job CI/CD run.",
              ),
          ),
          h.div.class("controls").children(
            ModeSwitcher(h, opts.mode, (mode) => landingHref({ mode })),
            SegmentedLinks(h, "Theme", [
              {
                label: "Dark",
                href: landingHref({ theme: "dark" }),
                active: opts.theme === "dark",
              },
              {
                label: "Light",
                href: landingHref({ theme: "light" }),
                active: opts.theme === "light",
              },
            ]),
            SegmentedLinks(h, "Wait steps", [
              {
                label: "Hide waits",
                href: landingHref({ showWaits: false }),
                active: !opts.showWaits,
              },
              {
                label: "Show waits",
                href: landingHref({ showWaits: true }),
                active: opts.showWaits,
              },
            ]),
            h.a
              .attr("href", landingHref({ criticalOnly: !opts.criticalOnly }))
              .class("btn")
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
          .class(opts.theme === "light" ? "graph-box light" : "graph-box"),
        h.div
          .class("preview-meta")
          .children(
            h.span.children(
              "Query parameters: ",
              h.code.class("mono").children(currentQuery),
            ),
          ),
      ),
      h.section
        .class("card pad")
        .children(
          h.h2("Open any public GitHub Actions run"),
          h.form
            .attr("id", "runForm")
            .children(
              h.input
                .attr("id", "runUrl")
                .attr("type", "url")
                .attr("required", "")
                .attr(
                  "placeholder",
                  "https://github.com/owner/repo/actions/runs/123456789",
                ),
              h.button
                .attr("type", "submit")
                .class("submit-btn")
                .children("View Graph"),
            ),
          h.div
            .attr("id", "err")
            .class("err")
            .children(
              "Paste a full GitHub Actions run URL like https://github.com/owner/repo/actions/runs/123456789",
            ),
        ),
      h.section
        .class("card pad")
        .children(
          h.div
            .class("playground-hd")
            .attr("style", "margin-bottom:8px;")
            .children(
              h.h2
                .attr("style", "margin:0;")
                .children("Embed in GitHub Actions Job Summary"),
              h.button
                .attr("id", "copyYamlBtn")
                .attr("type", "button")
                .class("btn")
                .children("Copy"),
            ),
          h.p
            .attr("style", "margin-bottom:8px;")
            .children(
              "Add a lightweight final job to any public or private workflow (updates with your selection above):",
            ),
          h.pre.children(
            h.code.attr("id", "actionYamlCode").children(actionYaml),
          ),
          h.p
            .attr("style", "margin:12px 0 0;font-size:12.5px;")
            .children(
              "Or embed a public repo run directly: ",
              h.code.class("mono").children(publicSvgExample),
            ),
        ),
    );
  },
});

export const LANDING_EXTRA_CSS = `
  h1 { font-size: 24px; margin: 0 0 8px; letter-spacing: -0.01em; }
  h2 { font-size: 15px; margin: 0 0 6px; }
  p { color: #8b949e; margin: 0 0 18px; font-size: 14px; }
  .pad { padding: 20px; }
  .subtitle { font-size: 12.5px; color: #8b949e; margin-top: 2px; }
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

export const LANDING_SCRIPT = `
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
