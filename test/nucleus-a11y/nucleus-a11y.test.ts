// g16.111 — Svelte half of the A1 paired accessibility receipt.
//
// For every shared scenario: mount the Svelte component with the scenario's
// props, replay its actions through DOM events, extract the accessibility
// snapshot, and prove the committed Svelte snapshot is exactly this run's
// output for this scenario hash. When a committed GPUI snapshot exists for
// the row, the two are compared here as well, so a Svelte-side drift bites
// in this project and a GPUI-side drift bites in `effigy regressions:native`.
//
// Regenerate the committed Svelte snapshots with
// `POODLE_NUCLEUS_A11Y_WRITE=1 effigy test:nucleus-a11y`.

import { isUnparsedObject, parseObject } from "../fixtures/json";
import type { UnparsedObject } from "../fixtures/json";
import { render } from "@testing-library/svelte";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createRawSnippet } from "svelte";
import { writable } from "svelte/store";
import { describe, expect, it } from "vitest";

import { isSvelteFixture } from "../fixtures/render-types";
const components = await import("@inflatable-cookie/poodle-svelte");
import AgentPlan from "../../packages/svelte/components/src/AgentPlan.svelte";
import AgentTranscript from "../../packages/svelte/components/src/AgentTranscript.svelte";

import {
  A1_SNAPSHOT_SCHEMA,
  diffSnapshotNodes,
  listScenarioRows,
  readScenario,
  serializeSnapshot,
  snapshotPath,
  SVELTE_RUN_RECORD,
  A1_SVELTE_RUNTIME,
} from "./contract";
import type { A1Scenario, SnapshotFile } from "./contract";
import { extractSnapshotNodes, replayActions, settle } from "./extract";

const root = path.resolve(import.meta.dirname, "../..");
const write = process.env.POODLE_NUCLEUS_A11Y_WRITE === "1";

/// Slot content the scenario fixes as text. Shared with the Rust proof,
/// which renders the same text as a node.
function fixtureProps(scenario: A1Scenario): UnparsedObject {
  if (scenario.component === "ToastHost") {
    const items = scenario.props.toasts;
    const toasts = writable<Array<unknown>>(Array.isArray(items) ? items : []);
    return { ...scenario.props, store: { toasts, dismiss: () => {} } };
  }
  const panelText = scenario.fixtures?.panel_text;
  const triggerText = scenario.fixtures?.trigger_text;
  const props: UnparsedObject = {};
  if (typeof panelText === "string") {
    const rawProbe = scenario.fixtures?.a11y_probe;
    const probe = isUnparsedObject(rawProbe) ? rawProbe : undefined;
    const probeRole = typeof probe?.role === "string" ? probe.role : undefined;
    const probeLabel = typeof probe?.label === "string" ? probe.label : undefined;
    props.children = panelText.includes("{value}")
      ? createRawSnippet((value?: () => string | undefined) => ({
          render: () =>
            probeRole
              ? `<span role="${probeRole}" aria-label="${probeLabel ?? ""}">${panelText.replace("{value}", value?.() ?? "")}</span>`
              : `<p>${panelText.replace("{value}", value?.() ?? "")}</p>`,
        }))
      : createRawSnippet(() => ({
          render: () =>
            probeRole
              ? `<span role="${probeRole}" aria-label="${probeLabel ?? ""}">${panelText}</span>`
              : `<p>${panelText}</p>`,
        }));
  }
  if (typeof triggerText === "string") {
    props.trigger = createRawSnippet(() => ({
      render: () => `<button type="button">${triggerText}</button>`,
    }));
  }
  if (scenario.component === "MessageCenter") {
    props.onItemSelect = () => {};
  }
  return props;
}

describe("g16.111 Nucleus A1 Svelte accessibility snapshots", () => {
  const rows = listScenarioRows(root);
  const fixtures = new Map<string, unknown>(
    Object.entries({ ...components, AgentPlan, AgentTranscript }),
  );

  it("pairs every scenario with both Svelte and GPUI snapshots", () => {
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(
        existsSync(path.join(root, snapshotPath(row, "svelte"))),
        `${snapshotPath(row, "svelte")} is missing`,
      ).toBe(true);
      expect(
        existsSync(path.join(root, snapshotPath(row, "gpui"))),
        `${snapshotPath(row, "gpui")} is missing`,
      ).toBe(true);
    }
  });

  for (const row of rows) {
    it(`${row}: the executed Svelte projection is the committed snapshot`, async () => {
      const loaded = readScenario(root, row);
      const Component = fixtures.get(loaded.scenario.component);
      if (!isSvelteFixture(Component)) {
        throw new Error(`${loaded.scenario.component} is not a public Svelte component`);
      }

      const props =
        loaded.scenario.component === "ToastHost"
          ? fixtureProps(loaded.scenario)
          : { ...loaded.scenario.props, ...fixtureProps(loaded.scenario) };
      const view = render(Component, { props });
      await settle();
      let currentProps = props;
      await replayActions(loaded.scenario.actions, async ({ item }) => {
        if (loaded.scenario.component !== "AgentTranscript" || !Array.isArray(currentProps.items)) {
          throw new Error(
            "programmatic_append is only supported by the AgentTranscript host fixture",
          );
        }
        currentProps = { ...currentProps, items: [...currentProps.items, item] };
        await view.rerender(currentProps);
      });

      const file: SnapshotFile = {
        schema: A1_SNAPSHOT_SCHEMA,
        component: loaded.scenario.component,
        scenario_id: loaded.scenario.scenario_id,
        scenario_path: loaded.path,
        scenario_sha256: loaded.sha256,
        runtime: A1_SVELTE_RUNTIME,
        run: SVELTE_RUN_RECORD,
        nodes: extractSnapshotNodes(loaded.scenario),
      };
      if (loaded.row !== "status-indicator") {
        expect(file.nodes.length, "the mounted DOM exposes at least one role").toBeGreaterThan(0);
      }

      const committedPath = path.join(root, snapshotPath(row, "svelte"));
      if (write) {
        writeFileSync(committedPath, serializeSnapshot(file));
      } else {
        expect(
          existsSync(committedPath),
          `${snapshotPath(row, "svelte")} is missing; run with POODLE_NUCLEUS_A11Y_WRITE=1`,
        ).toBe(true);
        expect(JSON.parse(readFileSync(committedPath, "utf8"))).toEqual(file);
      }

      const gpuiPath = path.join(root, snapshotPath(row, "gpui"));
      if (existsSync(gpuiPath)) {
        const gpui = parseObject(readFileSync(gpuiPath, "utf8"), gpuiPath);
        if (!Array.isArray(gpui.nodes) || !gpui.nodes.every(isUnparsedObject)) {
          throw new Error(`Invalid nodes in ${gpuiPath}`);
        }
        expect(
          gpui.scenario_sha256,
          `${snapshotPath(row, "gpui")} ran against a different scenario file`,
        ).toBe(loaded.sha256);
        expect(diffSnapshotNodes(gpui.nodes, file.nodes, loaded.scenario.roleRemaps ?? [])).toEqual(
          [],
        );
      }
    });
  }
});
