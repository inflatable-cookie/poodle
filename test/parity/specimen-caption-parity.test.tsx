import { findOwn, requireValue } from "../fixtures/require-value";
import { cleanup as cleanupReact, render as renderReact, waitFor } from "@testing-library/react";
import { cleanup as cleanupSvelte, render as renderSvelte } from "@testing-library/svelte";
import { parityIcons } from "../fixtures/parity-icons";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { IconProvider } from "../../packages/react/components/src";
import { SceneSpecimen as ReactSceneSpecimen } from "../../packages/react/preview/src/gallery/SceneSpecimen";
import { specimenMap as reactMap } from "../../packages/react/preview/src/gallery/specimen-map";
import { specimenMap as svelteMap } from "../../packages/svelte/preview/src/specimens/registry";
import AxisSceneFixture from "../../packages/svelte/preview/test/AxisSceneFixture.svelte";
import PilotSpecimenHarness from "../../packages/svelte/preview/test/PilotSpecimenHarness.svelte";
import { WEB_COMPONENT_ROUTE_SLUGS } from "../../scripts/component-denominator";

const SCENE_SLUGS = new Set(["avatar", "callout", "empty-state", "pill", "spinner"]);
const NOISY_SLUGS = new Set(["toolbar", "error-boundary"]);

/** Captions whose wording legitimately contains "size" without duplicating the
 *  control-size axis matrix (domain terms or pre-existing typography grouping). */
type CaptionAllowlist = Partial<Record<string, ReadonlySet<string>>>;
const ALLOWED_SIZE_CAPTIONS = {
  pagination: new Set(["Simple variant with info and page size"]),
  "card-radio-group": new Set(["Instance size (3 columns)"]),
  text: new Set(["Sizes and leading"]),
} satisfies CaptionAllowlist;

/** Captions visible on the Examples tab, in DOM order. */
function captions(root: ParentNode = document): Array<string> {
  return [...root.querySelectorAll<HTMLElement>(".poodle-specimen-group")].map((group) =>
    (group.querySelector("[class*=eyebrow]")?.textContent ?? "").trim(),
  );
}

function renderSvelteSpecimen(slug: string) {
  if (SCENE_SLUGS.has(slug)) {
    return renderSvelte(AxisSceneFixture, { props: { slug } });
  }
  const Specimen = svelteMap[slug];
  expect(Specimen, `${slug} missing from Svelte registry`).toBeTruthy();
  return renderSvelte(PilotSpecimenHarness, { props: { specimen: Specimen } });
}

function renderReactSpecimen(slug: string) {
  const element = SCENE_SLUGS.has(slug)
    ? createElement(ReactSceneSpecimen, { slug })
    : createElement(requireValue(reactMap[slug], "React specimen registration"));
  if (!SCENE_SLUGS.has(slug)) {
    expect(reactMap[slug], `${slug} missing from React registry`).toBeTruthy();
  }
  return renderReact(createElement(IconProvider, { icons: parityIcons }, element));
}

describe("specimen caption parity", () => {
  it.each(WEB_COMPONENT_ROUTE_SLUGS)(
    "%s renders matching non-blank Examples captions without axis matrices in both runtimes",
    async (slug) => {
      if (NOISY_SLUGS.has(slug)) {
        vi.restoreAllMocks();
      }
      document.body.innerHTML = "";

      renderSvelteSpecimen(slug);
      if (slug === "meter-surface") {
        await waitFor(() => {
          expect(captions().some((caption) => caption === "Live meter strip")).toBe(true);
        });
      }
      const svelteCaptions = captions();
      cleanupSvelte();

      renderReactSpecimen(slug);
      if (slug === "meter-surface") {
        await waitFor(() => {
          expect(captions().some((caption) => caption === "Live meter strip")).toBe(true);
        });
      }
      const reactCaptions = captions();
      cleanupReact();

      expect(svelteCaptions.length, `${slug} (Svelte) has no Examples captions`).toBeGreaterThan(0);
      expect(reactCaptions.length, `${slug} (React) has no Examples captions`).toBeGreaterThan(0);
      expect(svelteCaptions.filter((caption) => caption === "")).toEqual([]);
      expect(reactCaptions.filter((caption) => caption === "")).toEqual([]);
      expect(reactCaptions).toEqual(svelteCaptions);
      const allowedSizeCaptions = findOwn(ALLOWED_SIZE_CAPTIONS, slug);
      for (const caption of svelteCaptions) {
        if (allowedSizeCaptions?.has(caption)) {
          continue;
        }
        expect(caption, `${slug}: axis matrix caption in Examples`).not.toMatch(
          /\bsizes?\b|\bdensit/i,
        );
      }
    },
    60_000,
  );
});
