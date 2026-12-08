import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { EXAMPLE_PAYLOAD } from "../src/example.ts";
import { compactPayloadToJobs } from "../src/payload.ts";
import { renderSvg } from "../src/svg.ts";
import { buildTimeline } from "../src/timeline.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const FONT_FILES = [
  "node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf",
  "node_modules/dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf",
  "node_modules/dejavu-fonts-ttf/ttf/DejaVuSansMono.ttf",
  "node_modules/dejavu-fonts-ttf/ttf/DejaVuSansMono-Bold.ttf",
].map((rel) => path.join(ROOT, rel));

function buildOgCardSvg(timelineSvg: string): string {
  const viewBoxMatch = /viewBox="([^"]+)"/.exec(timelineSvg);
  const viewBox = viewBoxMatch ? viewBoxMatch[1] : "0 0 920 600";
  const parts = viewBox.split(/\s+/).map(Number);
  const vbWidth = parts[2] || 920;
  const vbHeight = parts[3] || 600;

  // Strip outer <svg ...>...</svg> so we can cleanly nest it inside the card
  const innerSvg = timelineSvg
    .replace(/^<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "");

  const cardX = 48;
  const cardY = 198;
  const cardW = 1104;
  const cardH = 432;
  const innerPadX = 14;
  const innerPadY = 10;
  const targetW = cardW - innerPadX * 2;
  const targetH = Math.round((targetW / vbWidth) * vbHeight);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="og-bg" cx="15%" cy="0%" r="110%">
      <stop offset="0%" stop-color="#172030"/>
      <stop offset="60%" stop-color="#0d1117"/>
      <stop offset="100%" stop-color="#0d1117"/>
    </radialGradient>
    <linearGradient id="og-fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0d1117" stop-opacity="0"/>
      <stop offset="100%" stop-color="#0d1117" stop-opacity="0.96"/>
    </linearGradient>
    <clipPath id="og-card-clip">
      <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH + 16}" rx="14" ry="14"/>
    </clipPath>
  </defs>

  <rect width="1200" height="630" fill="url(#og-bg)"/>

  <!-- Brand -->
  <circle cx="54" cy="48" r="10" fill="#d29922" fill-opacity="0.22"/>
  <circle cx="54" cy="48" r="6" fill="#d29922"/>
  <text x="72" y="55" font-family="DejaVu Sans" font-weight="700" font-size="20" fill="#f0f6fc">gha-timeline-graph</text>

  <!-- Feature pills -->
  <g font-family="DejaVu Sans" font-weight="700" font-size="13" text-anchor="middle">
    <rect x="780" y="34" width="110" height="28" rx="14" fill="#d29922" fill-opacity="0.14" stroke="#d29922" stroke-opacity="0.55"/>
    <text x="835" y="52" fill="#f2cc60">Critical Path</text>

    <rect x="900" y="34" width="128" height="28" rx="14" fill="#ffffff" fill-opacity="0.05" stroke="#30363d"/>
    <text x="964" y="52" fill="#c9d1d9">Timeline &amp; DAG</text>

    <rect x="1038" y="34" width="114" height="28" rx="14" fill="#ffffff" fill-opacity="0.05" stroke="#30363d"/>
    <text x="1095" y="52" fill="#c9d1d9">Zero Storage</text>
  </g>

  <!-- Headline & subtitle -->
  <text x="48" y="122" font-family="DejaVu Sans" font-weight="700" font-size="34" fill="#f0f6fc">See what actually slows down your GitHub Actions.</text>
  <text x="48" y="158" font-family="DejaVu Sans" font-weight="400" font-size="18" fill="#8b949e">Duration-proportional step timelines &amp; Jenkins-style DAGs for public and private repos.</text>

  <!-- Timeline preview card -->
  <g clip-path="url(#og-card-clip)">
    <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH + 16}" rx="14" fill="#0d1117" stroke="#30363d" stroke-width="1.5"/>
    <svg x="${cardX + innerPadX}" y="${cardY + innerPadY}" width="${targetW}" height="${targetH}" viewBox="${viewBox}">
      ${innerSvg}
    </svg>
    <rect x="${cardX}" y="${630 - 80}" width="${cardW}" height="80" fill="url(#og-fade)"/>
  </g>
</svg>
`;
}

export interface GeneratedAssets {
  readonly svgs: Readonly<Record<string, string>>;
  readonly ogPng: Uint8Array;
  readonly ogImageTs: string;
}

export function buildGeneratedAssets(): GeneratedAssets {
  const model = buildTimeline(compactPayloadToJobs(EXAMPLE_PAYLOAD), {
    showWaits: false,
  });

  const exampleDark = renderSvg(model, { theme: "dark", mode: "timeline" });
  const exampleLight = renderSvg(model, { theme: "light", mode: "timeline" });
  const exampleDagDark = renderSvg(model, { theme: "dark", mode: "dag" });
  const exampleDagLight = renderSvg(model, { theme: "light", mode: "dag" });

  const ogSvg = buildOgCardSvg(exampleDark);
  const resvg = new Resvg(ogSvg, {
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: false,
      defaultFontFamily: "DejaVu Sans",
      sansSerifFamily: "DejaVu Sans",
      monospaceFamily: "DejaVu Sans Mono",
    },
  });
  const ogPng = new Uint8Array(resvg.render().asPng());
  const b64 = Buffer.from(ogPng).toString("base64");

  const ogImageTs = `// Auto-generated from docs/og.png (1200x630 OpenGraph preview image).
// Run \`pnpm assets:generate\` after changing SVG or OG card styling.
const OG_PNG_BASE64 =
  "${b64}";

let cachedBytes: Uint8Array | null = null;

export function getOgImageBytes(): Uint8Array {
  if (cachedBytes === null) {
    const binary = atob(OG_PNG_BASE64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    cachedBytes = bytes;
  }
  return cachedBytes;
}
`;

  return {
    svgs: {
      "docs/example-dark.svg": exampleDark,
      "docs/example-light.svg": exampleLight,
      "docs/example-dag-dark.svg": exampleDagDark,
      "docs/example-dag-light.svg": exampleDagLight,
    },
    ogPng,
    ogImageTs,
  };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const assets = buildGeneratedAssets();
  for (const [relPath, content] of Object.entries(assets.svgs)) {
    fs.writeFileSync(path.join(ROOT, relPath), content);
  }
  fs.writeFileSync(path.join(ROOT, "docs/og.png"), assets.ogPng);
  fs.writeFileSync(path.join(ROOT, "src/og-image.ts"), assets.ogImageTs);
  console.log(
    `Generated ${Object.keys(assets.svgs).length} SVGs, docs/og.png (${assets.ogPng.byteLength} bytes), and src/og-image.ts`,
  );
}
