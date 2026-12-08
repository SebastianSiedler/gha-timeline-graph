import type { Html, HtmlServer } from "@effect/ui/html";
import type { RenderMode, ThemeName } from "../schema.ts";

export interface PagePalette {
  bg: string;
  card: string;
  border: string;
  fg: string;
  muted: string;
  link: string;
}

export const PAGE_PALETTES: Record<ThemeName, PagePalette> = {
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

export const FAVICON_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%230d1117'/%3E%3Crect x='5' y='7' width='11' height='5' rx='2.5' fill='%233fb950'/%3E%3Crect x='11' y='14' width='16' height='5' rx='2.5' fill='%23f0883e'/%3E%3Crect x='7' y='21' width='12' height='5' rx='2.5' fill='%2358a6ff'/%3E%3C/svg%3E";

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
    theme: ThemeName;
    svg: string;
    extraCss?: string;
    script?: string;
  },
): string {
  const c = PAGE_PALETTES[params.theme];
  const bodyHtml = rendered.html.replace(
    /<div([^>]*data-svg-slot="true"[^>]*)><\/div>/,
    `<div$1>${params.svg}</div>`,
  );
  const htmlAttrs = rendered.htmlAttributes
    ? ` ${rendered.htmlAttributes}`
    : ' lang="en"';
  const bodyAttrs = rendered.bodyAttributes
    ? ` ${rendered.bodyAttributes}`
    : "";
  const combinedScript = `${REPLACE_LINKS_SCRIPT}${params.script ?? ""}`;

  return `<!DOCTYPE html>
<html${htmlAttrs}>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${rendered.head}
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
<body${bodyAttrs}>
  <div class="wrap">${bodyHtml}</div>
  <script>${combinedScript}</script>
</body>
</html>`;
}
