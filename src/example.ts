import type { CompactPayload } from "./schema.ts";

export const EXAMPLE_PAYLOAD: CompactPayload = {
  w: "Deploy",
  j: [
    {
      n: "Test",
      s: 0,
      e: 70,
      t: [
        { n: "Run actions/checkout@v7", s: 2, e: 6 },
        { n: "Run pnpm/action-setup@v6", s: 2, e: 7 },
        { n: "Run actions/setup-node@v7", s: 7, e: 22 },
        { n: "Install dependencies", s: 22, e: 31 },
        { n: "Lint & format check (Biome)", s: 31, e: 44 },
        { n: "Type check", s: 31, e: 59 },
        { n: "Run tests & coverage", s: 31, e: 67 },
      ],
    },
    {
      n: "Deploy to production",
      s: 0,
      e: 91,
      t: [
        { n: "Run actions/checkout@v7", s: 3, e: 9 },
        { n: "Run pnpm/action-setup@v6", s: 3, e: 9 },
        { n: "Install sops", s: 3, e: 4 },
        { n: "Run actions/setup-node@v7", s: 9, e: 20 },
        { n: "Install dependencies", s: 20, e: 27 },
        { n: "Load production secrets", s: 20, e: 21 },
        { n: "Build (production)", s: 27, e: 41 },
        { n: "Restore base bundle size stats", s: 27, e: 28 },
        { n: "Wait for Test job before production deploy", s: 28, e: 73 },
        { n: "Wait for Production Build", s: 73, e: 73 },
        { n: "Check bundle size budgets & save main stats", s: 73, e: 74 },
        { n: "Record pre-migration D1 Time Travel bookmark", s: 73, e: 76 },
        { n: "Deploy web to production (Alchemy)", s: 76, e: 85 },
        { n: "Deploy analytics to production (Alchemy)", s: 76, e: 85 },
        { n: "Verify Production Redirects", s: 85, e: 86 },
        { n: "Verify Analytics Cloudflare Access", s: 85, e: 86 },
        {
          n: "Publish to Official MCP Registry (if server.json version is new)",
          s: 85,
          e: 85,
        },
        { n: "Wait for bundle check", s: 86, e: 86 },
      ],
    },
  ],
};
