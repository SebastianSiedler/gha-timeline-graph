# gha-timeline-graph

A stateless Cloudflare Worker that renders **duration-proportional pipeline timeline SVGs** and **interactive critical-path views** for public GitHub Actions workflow runs.

## Features

- **True duration-proportional bars** — stacked concurrent jobs aligned to `0:00` on the same time axis
- **Automatic critical path** — highlights bottleneck steps with soft amber styling and smooth Bézier connectors across parallel steps, background steps, `needs:` job dependencies, and cross-job wait steps
- **Zero storage** — fetches live from the GitHub Actions REST API and caches completed runs at Cloudflare's edge (`immutable`)
- **Dark & light themes** — `?theme=dark` (default) or `?theme=light`
- **Interactive HTML view** — hover tooltips, "highlight critical path only" toggle, clickable job links, and copyable Markdown embed

## Routes

| Route | Response |
| :--- | :--- |
| `GET /` | Landing page — paste any public GitHub Actions run URL |
| `GET /:owner/:repo/runs/:runId.svg` | Public repo SVG (`?theme=dark\|light`, `?exclude=<Job Name>`) |
| `GET /:owner/:repo/runs/:runId` | Public repo interactive HTML view + Critical Path Breakdown |
| `GET /render.svg?d=<payload>` | Stateless SVG for **private repos** (deflate-raw + base64url payload) |
| `GET /render?d=<payload>` | Stateless interactive HTML view for **private repos** |

## Embed in GitHub Actions Job Summary

### Public repositories (1 line, zero scripts)

```yaml
  summary:
    name: Pipeline Timeline
    needs: [test, deploy]
    if: always() && !cancelled()
    runs-on: ubuntu-latest
    steps:
      - name: Add pipeline graph to job summary
        run: |
          BASE="https://<your-worker-domain>"
          URL="${BASE}/${{ github.repository }}/runs/${{ github.run_id }}"
          echo "[![Pipeline Graph](${URL}.svg?exclude=Pipeline%20Timeline)](${URL})" >> "$GITHUB_STEP_SUMMARY"
```

### Private repositories (zero tokens on the Worker, zero storage)

Your workflow uses its own scoped `GITHUB_TOKEN` to fetch the run's job timings, strips them down to step names + relative durations (no logs or secrets), compresses them with `deflate-raw` + `base64url`, and passes the payload in `?d=...` to `/render.svg`:

```yaml
  summary:
    name: Pipeline Timeline
    needs: [test, deploy]
    if: always() && !cancelled()
    runs-on: ubuntu-latest
    steps:
      - name: Add pipeline graph to job summary
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          WORKER_URL: https://<your-worker-domain>
        run: |
          node -e '
            const zlib = require("node:zlib");
            const fs = require("node:fs");
            const url = `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}/jobs?per_page=100`;
            fetch(url, { headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: "application/vnd.github+json" } })
              .then(r => r.json())
              .then(({ jobs }) => {
                const kept = jobs.filter(j => j.conclusion !== "skipped" && j.name !== "Pipeline Timeline" && j.steps?.length);
                const t0 = Math.min(...kept.flatMap(j => [j.started_at, ...j.steps.map(s => s.started_at)].filter(Boolean).map(d => Math.floor(Date.parse(d) / 1000))));
                const code = (st, c) => st !== "completed" ? "p" : c === "failure" ? "f" : c === "cancelled" ? "c" : undefined;
                const payload = {
                  w: kept[0]?.workflow_name ?? "Workflow",
                  j: kept.map(j => ({
                    n: j.name,
                    s: Math.max(0, Math.floor(Date.parse(j.started_at) / 1000) - t0),
                    e: Math.max(0, Math.floor(Date.parse(j.completed_at ?? j.started_at) / 1000) - t0),
                    c: code(j.status, j.conclusion),
                    t: j.steps
                      .filter(s => s.started_at && s.conclusion !== "skipped" && !["Parallel group", "Set up job", "Complete job"].includes(s.name))
                      .map(s => ({ n: s.name, s: Math.max(0, Math.floor(Date.parse(s.started_at) / 1000) - t0), e: Math.max(0, Math.floor(Date.parse(s.completed_at ?? s.started_at) / 1000) - t0), c: code(s.status, s.conclusion) }))
                      .filter(s => !(s.n.startsWith("Post ") && s.e - s.s < 2)),
                  })),
                };
                const d = zlib.deflateRawSync(JSON.stringify(payload)).toString("base64url");
                const base = process.env.WORKER_URL;
                fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `[![Pipeline Graph](${base}/render.svg?d=${d})](${base}/render?d=${d})\n`);
              });
          '
```

## Development & Deployment

```bash
pnpm install
pnpm test
pnpm typecheck
pnpm dev
```

Deploy to Cloudflare Workers (via [Alchemy](https://alchemy.run)):

```bash
pnpm infra:plan
pnpm deploy
```

### Optional: Higher GitHub API Rate Limits

Unauthenticated GitHub API requests are limited to 60 requests/hour per IP. To raise the limit to 5,000 requests/hour for public repositories, pass a read-only personal access token (`GITHUB_TOKEN`, no repo scopes needed) in your environment when deploying with Alchemy.
