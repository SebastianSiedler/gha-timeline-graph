import { Head } from "@effect/ui";
import { Html, HtmlHead } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import {
  buildRenderQuery,
  DEFAULT_RENDER_OPTIONS,
  type RenderOptions,
} from "../options.ts";
import { RenderModeSchema, ThemeSchema } from "../schema.ts";
import { FAVICON_DATA_URI, ModeSwitcher, SegmentedLinks } from "./shared.ts";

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

const SITE_TITLE =
  "gha-timeline-graph — GitHub Actions Pipeline Timeline, DAG & Critical Path";
const SITE_DESCRIPTION =
  "Render duration-proportional GitHub Actions pipeline timelines, Jenkins-style DAGs, and automatic critical-path SVGs for public and private repositories. Zero storage, open source.";
const REPO_URL = "https://github.com/SebastianSiedler/gha-timeline-graph";
const MARKETPLACE_URL =
  "https://github.com/marketplace/actions/github-actions-timeline-graph";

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

const FEATURES = [
  {
    title: "Timeline, DAG & Compact views",
    body: "Inspect exact duration-proportional bars across concurrent jobs, switch to a Jenkins-style DAG for parallel branches, or embed a 118px critical-path strip.",
  },
  {
    title: "Automatic critical path",
    body: "Highlights the exact chain of steps that determines total wall-clock time across parallel groups, background steps, needs: chains, and cross-job waits.",
  },
  {
    title: "Private-repo safe & stateless",
    body: "Encodes compressed step timings directly in the URL with zero database, zero logs, and no GitHub tokens stored on the Worker.",
  },
] as const;

export const LandingPage = Html.component({
  name: "LandingPage",
  props: LandingPagePropsSchema,
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props }) => {
    const canonical = `${props.origin}/`;
    return [
      Head.title(SITE_TITLE),
      HtmlHead.lang("en"),
      HtmlHead.meta({ name: "description", content: SITE_DESCRIPTION }),
      HtmlHead.meta({ name: "theme-color", content: "#0d1117" }),
      HtmlHead.meta({ property: "og:type", content: "website" }),
      HtmlHead.meta({ property: "og:title", content: SITE_TITLE }),
      HtmlHead.meta({ property: "og:description", content: SITE_DESCRIPTION }),
      HtmlHead.meta({ property: "og:url", content: canonical }),
      HtmlHead.meta({ name: "twitter:card", content: "summary_large_image" }),
      HtmlHead.meta({ name: "twitter:title", content: SITE_TITLE }),
      HtmlHead.meta({ name: "twitter:description", content: SITE_DESCRIPTION }),
      HtmlHead.link({ rel: "canonical", href: canonical }),
      HtmlHead.link({
        rel: "icon",
        type: "image/svg+xml",
        href: FAVICON_DATA_URI,
      }),
      HtmlHead.jsonLd({
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        name: "gha-timeline-graph",
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Any",
        description: SITE_DESCRIPTION,
        url: canonical,
        codeRepository: REPO_URL,
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "USD",
        },
      }),
    ];
  },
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

    return h.div.class("page-shell").children(
      h.header
        .class("nav")
        .children(
          h.a
            .attr("href", "/")
            .class("brand")
            .children(
              h.span.class("brand-dot").attr("aria-hidden", "true"),
              h.span("gha-timeline-graph"),
            ),
          h.nav
            .class("nav-links")
            .attr("aria-label", "Project links")
            .children(
              h.a
                .attr("href", MARKETPLACE_URL)
                .attr("target", "_blank")
                .attr("rel", "noopener noreferrer")
                .class("nav-link")
                .children("GitHub Action"),
              h.a
                .attr("href", REPO_URL)
                .attr("target", "_blank")
                .attr("rel", "noopener noreferrer")
                .class("btn")
                .children("GitHub ↗"),
            ),
        ),
      h.main.children(
        h.section
          .class("hero")
          .children(
            h.div
              .class("eyebrow")
              .children("Open Source · Stateless · Public & Private Repos"),
            h.h1("See what actually bottlenecks your GitHub Actions."),
            h.p
              .class("hero-sub")
              .children(
                "Duration-proportional pipeline timelines, Jenkins-style DAGs, and automatic critical-path SVGs — embedded right inside your GitHub Actions Job Summary.",
              ),
            h.form
              .attr("id", "runForm")
              .class("hero-form")
              .children(
                h.input
                  .attr("id", "runUrl")
                  .attr("type", "url")
                  .attr("required", "")
                  .attr("aria-label", "Public GitHub Actions run URL")
                  .attr(
                    "placeholder",
                    "Paste any public run URL: https://github.com/owner/repo/actions/runs/123456789",
                  ),
                h.button
                  .attr("type", "submit")
                  .class("submit-btn")
                  .children("Visualize Run →"),
              ),
            h.div
              .attr("id", "err")
              .class("err")
              .children(
                "Paste a full GitHub Actions run URL like https://github.com/owner/repo/actions/runs/123456789",
              ),
          ),
        h.section.class("card pad playground-card").children(
          h.div.class("playground-hd").children(
            h.div.children(
              h.h2.attr("style", "margin:0;").children("Interactive Example"),
              h.div
                .class("subtitle")
                .children(
                  "Try different layouts, themes, and filters on a real multi-job CI/CD run.",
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
          .class("features")
          .attr("aria-label", "Key features")
          .children(
            ...FEATURES.map((f) =>
              h.article
                .class("card feature-card")
                .children(h.h3(f.title), h.p(f.body)),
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
                  .children("Copy YAML"),
              ),
            h.p
              .attr("style", "margin-bottom:10px;")
              .children(
                "Add a lightweight final job to any public or private workflow (updates automatically with your selection above):",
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
      ),
      h.footer
        .class("footer")
        .children(
          h.span("Built with Effect & Cloudflare Workers"),
          h.div
            .class("footer-links")
            .children(
              h.a
                .attr("href", MARKETPLACE_URL)
                .attr("target", "_blank")
                .attr("rel", "noopener noreferrer")
                .children("Marketplace"),
              h.span("·"),
              h.a
                .attr("href", REPO_URL)
                .attr("target", "_blank")
                .attr("rel", "noopener noreferrer")
                .children("Source on GitHub"),
            ),
        ),
    );
  },
});

export const LANDING_EXTRA_CSS = `
  body {
    background:
      radial-gradient(900px 420px at 50% -120px, rgba(240, 136, 62, 0.14), transparent 70%),
      #0d1117;
  }
  .nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 36px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: 15px;
    font-weight: 600;
    color: #f0f6fc;
    text-decoration: none;
    letter-spacing: -0.01em;
  }
  .brand:hover { text-decoration: none; opacity: 0.9; }
  .brand-dot {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    background: linear-gradient(135deg, #f0883e, #3fb950);
    box-shadow: 0 0 12px rgba(240, 136, 62, 0.55);
  }
  .nav-links { display: flex; align-items: center; gap: 14px; }
  .nav-link { font-size: 13px; color: #8b949e; font-weight: 500; }
  .nav-link:hover { color: #f0f6fc; text-decoration: none; }
  .hero {
    text-align: center;
    max-width: 740px;
    margin: 0 auto 32px;
  }
  .eyebrow {
    display: inline-block;
    font-size: 12px;
    font-weight: 500;
    color: #ffa657;
    background: rgba(240, 136, 62, 0.12);
    border: 1px solid rgba(240, 136, 62, 0.3);
    border-radius: 999px;
    padding: 4px 12px;
    margin-bottom: 14px;
  }
  h1 {
    font-size: clamp(28px, 4.4vw, 40px);
    line-height: 1.15;
    margin: 0 0 12px;
    letter-spacing: -0.025em;
    color: #f0f6fc;
  }
  .hero-sub {
    color: #8b949e;
    margin: 0 auto 22px;
    font-size: 15.5px;
    max-width: 620px;
  }
  .hero-form {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    max-width: 660px;
    margin: 0 auto;
  }
  h2 { font-size: 15px; margin: 0 0 6px; color: #f0f6fc; }
  h3 { font-size: 14px; margin: 0 0 6px; color: #f0f6fc; }
  p { color: #8b949e; margin: 0 0 16px; font-size: 14px; }
  .pad { padding: 20px; }
  .playground-card {
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
    border-color: #30363d;
  }
  .subtitle { font-size: 12.5px; color: #8b949e; margin-top: 2px; }
  .playground-hd { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
  .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .btn-active { border-color: #f0883e; background: rgba(240, 136, 62, 0.22); color: #ffa657; }
  .preview-meta { margin-top: 10px; font-size: 12px; color: #8b949e; }
  .preview-meta code { color: #c9d1d9; background: #0d1117; border: 1px solid #21262d; border-radius: 5px; padding: 3px 8px; }
  .features {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 14px;
    margin-bottom: 18px;
  }
  .feature-card {
    padding: 18px;
    margin-bottom: 0;
  }
  .feature-card p { margin: 0; font-size: 13.5px; line-height: 1.55; }
  input[type="url"] { flex: 1 1 320px; padding: 11px 14px; border-radius: 8px; border: 1px solid #30363d; background: #161b22; color: #f0f6fc; font-size: 13.5px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  input[type="url"]:focus { outline: none; border-color: #f0883e; box-shadow: 0 0 0 3px rgba(240, 136, 62, 0.16); }
  .submit-btn { padding: 11px 18px; border-radius: 8px; border: 1px solid #f0883e; background: rgba(240, 136, 62, 0.22); color: #ffa657; font-weight: 600; font-size: 13.5px; cursor: pointer; }
  .submit-btn:hover { background: rgba(240, 136, 62, 0.34); }
  pre { margin: 10px 0 0; padding: 14px; border-radius: 8px; background: #0d1117; border: 1px solid #21262d; overflow-x: auto; font-size: 12.5px; color: #c9d1d9; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .err { color: #ff7b72; font-size: 13px; margin-top: 8px; display: none; }
  .footer {
    margin-top: 28px;
    padding-top: 18px;
    border-top: 1px solid #21262d;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 12.5px;
    color: #6e7681;
  }
  .footer-links { display: flex; align-items: center; gap: 8px; }
  .footer-links a { color: #8b949e; }
  .footer-links a:hover { color: #f0f6fc; }
`;

export const LANDING_SCRIPT = `
  const copyYamlBtn = document.getElementById("copyYamlBtn");
  copyYamlBtn.addEventListener("click", async () => {
    const text = document.getElementById("actionYamlCode").textContent || "";
    await navigator.clipboard.writeText(text);
    copyYamlBtn.textContent = "Copied!";
    setTimeout(() => { copyYamlBtn.textContent = "Copy YAML"; }, 1500);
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
