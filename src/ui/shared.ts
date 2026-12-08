import type { Html, HtmlServer } from "@effect/ui/html";
import type { RenderMode, ThemeName } from "../schema.ts";

export const SITE_NAME = "gha-timeline-graph";
export const REPO_URL =
  "https://github.com/SebastianSiedler/gha-timeline-graph";
export const MARKETPLACE_URL =
  "https://github.com/marketplace/actions/github-actions-timeline-graph";

export interface PageHead {
  readonly title: string;
  readonly description: string;
  readonly canonicalUrl?: string;
  readonly robots?: string;
  readonly themeColor?: string;
  readonly ogImage?: string;
  readonly jsonLd?: Record<string, unknown>;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeHtmlText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function renderHeadTags(head: PageHead): string {
  const tags: string[] = [
    `<title>${escapeHtmlText(head.title)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(head.description)}" />`,
  ];
  if (head.themeColor) {
    tags.push(
      `<meta name="theme-color" content="${escapeHtmlAttr(head.themeColor)}" />`,
    );
  }
  if (head.robots) {
    tags.push(
      `<meta name="robots" content="${escapeHtmlAttr(head.robots)}" />`,
    );
  }
  if (head.ogImage) {
    tags.push(
      `<meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />`,
      `<meta property="og:type" content="website" />`,
      `<meta property="og:title" content="${escapeHtmlAttr(head.title)}" />`,
      `<meta property="og:description" content="${escapeHtmlAttr(head.description)}" />`,
      ...(head.canonicalUrl
        ? [
            `<meta property="og:url" content="${escapeHtmlAttr(head.canonicalUrl)}" />`,
          ]
        : []),
      `<meta property="og:image" content="${escapeHtmlAttr(head.ogImage)}" />`,
      `<meta property="og:image:type" content="image/png" />`,
      `<meta property="og:image:width" content="1200" />`,
      `<meta property="og:image:height" content="630" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${escapeHtmlAttr(head.title)}" />`,
      `<meta name="twitter:description" content="${escapeHtmlAttr(head.description)}" />`,
      `<meta name="twitter:image" content="${escapeHtmlAttr(head.ogImage)}" />`,
    );
  }
  if (head.canonicalUrl) {
    tags.push(
      `<link rel="canonical" href="${escapeHtmlAttr(head.canonicalUrl)}" />`,
    );
  }
  tags.push(
    `<link rel="icon" type="image/svg+xml" href="${escapeHtmlAttr(FAVICON_DATA_URI)}" />`,
  );
  if (head.jsonLd) {
    const safeJson = JSON.stringify(head.jsonLd).replaceAll("<", "\\u003c");
    tags.push(`<script type="application/ld+json">${safeJson}</script>`);
  }
  return tags.join("\n  ");
}

export interface PagePalette {
  bg: string;
  card: string;
  border: string;
  fg: string;
  title: string;
  muted: string;
  link: string;
  shadow: string;
}

export const PAGE_PALETTES: Record<ThemeName, PagePalette> = {
  dark: {
    bg: "#0d1117",
    card: "#161b22",
    border: "#30363d",
    fg: "#e6edf3",
    title: "#f0f6fc",
    muted: "#8b949e",
    link: "#58a6ff",
    shadow: "0 12px 36px rgba(0, 0, 0, 0.35)",
  },
  light: {
    bg: "#ffffff",
    card: "#f6f8fa",
    border: "#d0d7de",
    fg: "#1f2328",
    title: "#1f2328",
    muted: "#656d76",
    link: "#0969da",
    shadow: "0 8px 28px rgba(31, 35, 40, 0.08)",
  },
};

export interface SegmentedLinkItem {
  readonly label: string;
  readonly href: string;
  readonly active: boolean;
}

export function SegmentedLinks<M>(
  h: Html.H<M>,
  ariaLabel: string,
  items: ReadonlyArray<SegmentedLinkItem>,
) {
  return h.div
    .class("seg")
    .attr("role", "group")
    .attr("aria-label", ariaLabel)
    .children(
      ...items.map((item) =>
        h.a
          .attr("href", item.href)
          .attr("data-replace", "true")
          .class(item.active ? "active" : "")
          .children(item.label),
      ),
    );
}

export function ModeSwitcher<M>(
  h: Html.H<M>,
  currentMode: RenderMode,
  hrefForMode: (mode: RenderMode) => string,
) {
  const modes: ReadonlyArray<{ value: RenderMode; label: string }> = [
    { value: "timeline", label: "Timeline" },
    { value: "dag", label: "DAG" },
    { value: "compact", label: "Compact" },
  ];
  return SegmentedLinks(
    h,
    "Layout mode",
    modes.map(({ value, label }) => ({
      label,
      href: hrefForMode(value),
      active: currentMode === value,
    })),
  );
}

export function SiteHeader<M>(h: Html.H<M>) {
  return h.header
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
    );
}

export function SiteFooter<M>(h: Html.H<M>) {
  return h.footer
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
    );
}

export const FAVICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#0d1117"/><rect x="5" y="7" width="11" height="5" rx="2.5" fill="#3fb950"/><rect x="11" y="14" width="16" height="5" rx="2.5" fill="#f0883e"/><rect x="7" y="21" width="12" height="5" rx="2.5" fill="#58a6ff"/></svg>';

export const FAVICON_DATA_URI = `data:image/svg+xml,${encodeURIComponent(FAVICON_SVG)}`;

export const SVG_SLOT_MARKER = "<!--__GHA_GRAPH_SVG__-->";

const REPLACE_LINKS_SCRIPT = `
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target instanceof Element ? e.target.closest("a[data-replace]") : null;
    if (!link) return;
    e.preventDefault();
    window.location.replace(link.href);
  });
`;

export function renderDocument<M>(
  rendered: HtmlServer.Rendered<M>,
  params: {
    head: PageHead;
    theme: ThemeName;
    svg: string;
    extraCss?: string;
    script?: string;
  },
): string {
  const c = PAGE_PALETTES[params.theme];
  const isLight = params.theme === "light";
  const bodyHtml = rendered.html.replace(
    /<div([^>]*data-svg-slot="true"[^>]*)><\/div>/,
    `<div$1>${params.svg}</div>`,
  );
  const headHtml = renderHeadTags(params.head);
  const combinedScript = `${REPLACE_LINKS_SCRIPT}${params.script ?? ""}`;
  const accentText = isLight ? "#b45309" : "#ffa657";
  const accentBg = isLight
    ? "rgba(217, 119, 6, 0.14)"
    : "rgba(240, 136, 62, 0.22)";
  const accentBorder = isLight ? "#d97706" : "#f0883e";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${headHtml}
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
    .nav {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 28px;
      padding-bottom: 16px;
      border-bottom: 1px solid ${c.border};
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      font-size: 15px;
      font-weight: 600;
      color: ${c.title};
      text-decoration: none;
      letter-spacing: -0.01em;
    }
    .brand:hover { text-decoration: none; opacity: 0.85; }
    .brand-dot {
      width: 10px;
      height: 10px;
      border-radius: 3px;
      background: linear-gradient(135deg, #f0883e, #3fb950);
      box-shadow: 0 0 10px rgba(240, 136, 62, 0.45);
    }
    .nav-links { display: flex; align-items: center; gap: 14px; }
    .nav-link { font-size: 13px; color: ${c.muted}; font-weight: 500; }
    .nav-link:hover { color: ${c.title}; text-decoration: none; }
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
      box-shadow: ${c.shadow};
    }
    .graph-box.light { background: #ffffff; }
    .graph-box svg { display: block; width: 100%; height: auto; min-width: 720px; }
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
    .btn:hover { opacity: 0.85; text-decoration: none; }
    .btn-active {
      border-color: ${accentBorder};
      background: ${accentBg};
      color: ${accentText};
    }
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
      background: ${accentBg};
      color: ${accentText};
    }
    .seg a:hover:not(.active) { color: ${c.fg}; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    a { color: ${c.link}; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .footer {
      margin-top: 28px;
      padding-top: 18px;
      border-top: 1px solid ${c.border};
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 12.5px;
      color: ${c.muted};
    }
    .footer-links { display: flex; align-items: center; gap: 8px; }
    .footer-links a { color: ${c.muted}; }
    .footer-links a:hover { color: ${c.title}; }
    ${params.extraCss ?? ""}
  </style>
</head>
<body>
  <div class="wrap">${bodyHtml}</div>
  <script>${combinedScript}</script>
</body>
</html>`;
}
