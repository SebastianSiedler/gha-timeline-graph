# gha-timeline-graph

A stateless Cloudflare Worker & GitHub Action that renders **duration-proportional pipeline timeline SVGs**, **Jenkins-style DAGs**, and **interactive critical-path views** for GitHub Actions workflow runs — supporting both **public and private repositories** with zero storage and zero tokens required on the Worker.

Try the live interactive playground at **[gha.sebastiansiedler.com](https://gha.sebastiansiedler.com)**.

### Timeline View

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/example-dark.svg">
  <img alt="Example Pipeline Timeline & Critical Path" src="./docs/example-light.svg">
</picture>

### DAG View (`mode=dag`)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/example-dag-dark.svg">
  <img alt="Example Pipeline DAG & Critical Path" src="./docs/example-dag-light.svg">
</picture>

## Why?

GitHub Actions' built-in visualization graph only shows **jobs** and their `needs:` edges — it hides what actually happened *inside* each job. When you're trying to speed up a slow pipeline (especially one with concurrent jobs, parallel step groups, background steps, or `concurrency:` queues), you're left clicking through individual job logs to figure out where time was spent.

`gha-timeline-graph` renders **every step across every job** on a single shared, duration-proportional timeline (or a Jenkins Blue Ocean–style DAG) and automatically highlights the **critical path** — so you can see in one glance which steps actually bottlenecked your run and which ones ran off-path in parallel.

## Features

- **Three layout modes** — `timeline` (duration-proportional bars aligned to `0:00`), `dag` (Jenkins-style stage graph with orthogonal rounded-elbow rails), and `compact` (118px critical-path strip)
- **Automatic critical path** — highlights bottleneck steps with amber styling and cross-job connectors across parallel steps, background steps, `needs:` dependencies, and cross-job wait steps
- **Critical-only & wait filtering** — pass `?critical-only=true` to dim non-critical steps or `?show-waits=false` to hide `Wait for ...` synchronization steps
- **Queue visibility** — automatically surfaces runner / `concurrency:` queue delays when a job starts late
- **Zero storage & private-repo safe** — stateless `/encode` + `/render.svg?d=...` endpoints keep private repos 100% private with no database and no GitHub tokens on the Worker
- **Dark & light themes** — `?theme=dark` (default) or `?theme=light`
- **Interactive HTML view** — click any embedded SVG to open the interactive viewer with layout switcher, critical-path-only toggle, wait toggle, theme switcher, and breakdown table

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
          mode: timeline       # timeline (default), dag, or compact
          show-waits: true     # set to false to hide "Wait for ..." synchronization steps
          show-setup: false    # set to true to show "Set up job" & "Complete job" steps
          critical-only: false # set to true to dim non-critical steps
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
| `GET /` | Interactive playground & landing page — paste any public GitHub Actions run URL |
| `GET /:owner/:repo/runs/:runId.svg` | Public repo SVG (`?theme=dark\|light`, `?mode=timeline\|dag\|compact`, `?exclude=<Job Name>`, `?show-waits=true\|false`, `?show-setup=true\|false`, `?critical-only=true\|false`) |
| `GET /:owner/:repo/runs/:runId` | Public repo interactive HTML view + Critical Path Breakdown |
| `POST /encode` | Accepts raw GitHub `/actions/runs/:id/jobs` JSON → returns JSON, `?format=markdown`, or `?format=svg` |
| `GET /render.svg?d=<payload>` | Stateless SVG for **private repos** (deflate-raw + base64url payload) |
| `GET /render?d=<payload>` | Stateless interactive HTML view for **private repos** |

## Development & Deployment

```bash
pnpm install
pnpm assets:generate # regenerate docs/example-*.svg and public/og.png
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

### GitHub API Rate Limits (`WORKER_GITHUB_TOKEN`)

Unauthenticated GitHub API requests on the public-repo route are limited to 60 requests/hour per IP. To raise the limit to 5,000 requests/hour for public repositories, set `WORKER_GITHUB_TOKEN` (a read-only fine-grained PAT with **Public repositories** access and no account/repo write permissions) in your environment when deploying with Alchemy. Production deploys (`--stage production`) require `WORKER_GITHUB_TOKEN` to be non-empty; local and preview stages keep it optional.
