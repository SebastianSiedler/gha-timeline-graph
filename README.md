# gha-timeline-graph

A stateless Cloudflare Worker & GitHub Action that renders **duration-proportional pipeline timeline SVGs** and **interactive critical-path views** for GitHub Actions workflow runs — supporting both **public and private repositories** with zero storage and zero tokens on the Worker.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/example-dark.svg">
  <img alt="Example Pipeline Timeline & Critical Path" src="./docs/example-light.svg">
</picture>

## Why?

GitHub Actions' built-in visualization graph only shows **jobs** and their `needs:` edges — it hides what actually happened *inside* each job. When you're trying to speed up a slow pipeline (especially one with concurrent jobs, `parallel:` step groups, `background:` steps, or `concurrency:` queues), you're left clicking through individual job logs to figure out where time was spent.

`gha-timeline-graph` renders **every step across every job** on a single shared, duration-proportional timeline and automatically highlights the **critical path** — so you can see in one glance which steps actually bottlenecked your run and which ones ran off-path in parallel.

## Features

- **True duration-proportional bars** — stacked concurrent jobs aligned to `0:00` on the same time axis
- **Automatic critical path** — highlights bottleneck steps with soft amber styling and smooth Bézier connectors across parallel steps, background steps, `needs:` dependencies, and cross-job wait steps
- **Queue visibility** — automatically surfaces runner / `concurrency:` queue delays when a job starts late
- **Zero storage & private-repo safe** — stateless `/encode` + `/render.svg?d=...` endpoints keep private repos 100% private with no GitHub tokens on the Worker
- **Dark & light themes** — `?theme=dark` (default) or `?theme=light`
- **Interactive HTML view** — click any embedded SVG to open the interactive viewer with critical-path-only toggle, theme switcher, and breakdown table

## Usage in GitHub Actions

### Option 1: Composite GitHub Action (Recommended — works for both public & private repos)

Add a lightweight `summary` job to your workflow:

```yaml
  summary:
    name: Pipeline Timeline
    needs: [test, deploy]
    if: always() && !cancelled()
    runs-on: ubuntu-latest
    permissions:
      actions: read
    steps:
      - uses: SebastianSiedler/gha-timeline-graph@v1
        with:
          show-waits: true # set to false to hide "Wait for ..." synchronization steps
```

### Option 2: 2-line `curl` via `POST /encode` (no third-party Action needed)

Pipe raw GitHub Actions jobs JSON directly to `POST /encode?format=markdown`:

```yaml
  summary:
    name: Pipeline Timeline
    needs: [test, deploy]
    if: always() && !cancelled()
    runs-on: ubuntu-latest
    permissions:
      actions: read
    steps:
      - name: Render pipeline timeline
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          gh api "repos/${{ github.repository }}/actions/runs/${{ github.run_id }}/jobs?per_page=100" \
            | curl -fsSL -X POST -H "Content-Type: application/json" --data-binary @- \
              "https://gha.sebastiansiedler.com/encode?exclude=Pipeline%20Timeline&format=markdown" \
            >> "$GITHUB_STEP_SUMMARY"
```

### Option 3: Public repositories (1 line, zero API calls in CI)

```yaml
  summary:
    name: Pipeline Timeline
    needs: [test, deploy]
    if: always() && !cancelled()
    runs-on: ubuntu-latest
    steps:
      - run: |
          URL="https://gha.sebastiansiedler.com/${{ github.repository }}/runs/${{ github.run_id }}"
          echo "[![Pipeline Graph](${URL}.svg?exclude=Pipeline%20Timeline)](${URL})" >> "$GITHUB_STEP_SUMMARY"
```

## Routes

| Route | Response |
| :--- | :--- |
| `GET /` | Landing page — paste any public GitHub Actions run URL |
| `GET /:owner/:repo/runs/:runId.svg` | Public repo SVG (`?theme=dark\|light`, `?mode=timeline\|compact`, `?exclude=<Job Name>`, `?show-waits=true\|false`) |
| `GET /:owner/:repo/runs/:runId` | Public repo interactive HTML view + Critical Path Breakdown |
| `POST /encode` | Accepts raw GitHub `/actions/runs/:id/jobs` JSON → returns JSON, `?format=markdown`, or `?format=svg` |
| `GET /render.svg?d=<payload>` | Stateless SVG for **private repos** (deflate-raw + base64url payload) |
| `GET /render?d=<payload>` | Stateless interactive HTML view for **private repos** |

## Development & Deployment

```bash
pnpm install
pnpm check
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

Unauthenticated GitHub API requests on the public-repo route are limited to 60 requests/hour per IP. To raise the limit to 5,000 requests/hour for public repositories, pass a read-only personal access token (`GITHUB_TOKEN`, no repo scopes needed) in your environment when deploying with Alchemy.
