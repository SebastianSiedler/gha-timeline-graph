import { describe, it } from "node:test";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import * as Effect from "effect/Effect";
import { LandingPage } from "./LandingPage.ts";
import { RunPage } from "./RunPage.ts";

describe("Effect UI components (HtmlScene)", () => {
  it("renders LandingPage with synced controls, YAML embed, and direct SVG link", () => {
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(LandingPage, {
        origin: "https://gha.example.test",
        theme: "dark",
        mode: "dag",
        showWaits: false,
        showSetup: false,
        criticalOnly: true,
      });

      s.expect(
        HtmlLocator.role("heading", {
          name: "See what actually bottlenecks your GitHub Actions.",
        }),
      )
        .toExist()
        .expect(HtmlLocator.role("link", { name: "Timeline" }))
        .toHaveAttribute(
          "href",
          "/?theme=dark&mode=timeline&show-waits=false&show-setup=false&critical-only=true",
        )
        .expect(HtmlLocator.role("link", { name: "DAG" }))
        .toHaveAttribute("class", /\bactive\b/)
        .expect(HtmlLocator.role("link", { name: "Show setup" }))
        .toHaveAttribute(
          "href",
          "/?theme=dark&mode=dag&show-waits=false&show-setup=true&critical-only=true",
        )
        .expect(HtmlLocator.role("link", { name: "Show all steps" }))
        .toHaveAttribute(
          "href",
          "/?theme=dark&mode=dag&show-waits=false&show-setup=false&critical-only=false",
        )
        .expect(Locator.text("mode: dag"))
        .toExist()
        .expect(Locator.text("show-waits: false"))
        .toExist()
        .expect(Locator.text("critical-only: true"))
        .toExist()
        .expect(
          Locator.text(
            "https://gha.example.test/:owner/:repo/runs/:runId.svg?mode=dag&show-waits=false&critical-only=true",
          ),
        )
        .toExist();
    }).pipe(Effect.scoped, Effect.runSync);
  });

  it("renders RunPage with direct Timeline/DAG/Compact switcher and Critical Path table", () => {
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(RunPage, {
        workflowName: "Deploy",
        totalWallSec: 91,
        criticalActiveSec: 75,
        owner: "octocat",
        repo: "hello-world",
        runId: "42",
        encodedPayload: null,
        origin: "https://gha.example.test",
        theme: "light",
        mode: "compact",
        showWaits: false,
        showSetup: false,
        criticalOnly: false,
        criticalRows: [
          {
            index: 1,
            jobName: "Test",
            jobUrl: "https://github.com/octocat/hello-world/jobs/1",
            stepName: "Run tests",
            durationLabel: "36s",
            sharePct: 48,
          },
        ],
      });

      // Even in compact mode, DAG and Timeline links are directly clickable + Home nav link exists
      s.expect(HtmlLocator.role("link", { name: "gha-timeline-graph" }))
        .toHaveAttribute("href", "/")
        .expect(HtmlLocator.role("link", { name: "Compact" }))
        .toHaveAttribute("class", /\bactive\b/)
        .expect(HtmlLocator.role("link", { name: "DAG" }))
        .toHaveAttribute(
          "href",
          "?theme=light&mode=dag&show-waits=false&show-setup=false&critical-only=false",
        )
        .expect(HtmlLocator.role("link", { name: "Timeline" }))
        .toHaveAttribute(
          "href",
          "?theme=light&mode=timeline&show-waits=false&show-setup=false&critical-only=false",
        )
        .expect(HtmlLocator.role("link", { name: "Show setup" }))
        .toHaveAttribute(
          "href",
          "?theme=light&mode=compact&show-waits=false&show-setup=true&critical-only=false",
        )
        .expect(HtmlLocator.role("link", { name: "Dark" }))
        .toExist()
        .expect(HtmlLocator.role("cell", { name: "Run tests" }))
        .toExist();
    }).pipe(Effect.scoped, Effect.runSync);
  });
});
