import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Source-bound proof for the g18.026 Slider-family foundation.
 *
 * The private rendering foundation (`slider-family.css`) is the only place the
 * shared block mechanics live. Both public component sheets import it and keep
 * only genuine single/range modifiers. This test fails if a Slider repair is
 * copied back into a component sheet instead of landing on the foundation.
 */

const stylesDir = join(import.meta.dir, "..", "src", "styles");
const read = (name: string): string => readFileSync(join(stylesDir, name), "utf8");

const family = read("slider-family.css");
const slider = read("slider.css");
const range = read("range-slider.css");

describe("slider-family style foundation", () => {
  test("shared family selectors, ladder variables, 44px targets and block layout stay on slider-family.css", () => {
    expect(slider).toContain('@import "./slider-family.css";');
    expect(range).toContain('@import "./slider-family.css";');
    expect(slider).not.toContain("--poodle-range-");

    // Family-owned selectors and ladder/marker definitions must not be copied
    // back into either component stylesheet.
    for (const shared of [
      ":is(.poodle-slider__capsule, .poodle-range-slider__capsule)",
      ":is(.poodle-slider__inline, .poodle-range-slider__inline)",
      ":is(.poodle-slider__hit, .poodle-range-slider__hit)",
      ":is(.poodle-slider__thumb, .poodle-range-slider__thumb)",
    ]) {
      expect(family).toContain(shared);
      expect(slider).not.toContain(shared);
      expect(range).not.toContain(shared);
    }

    for (const ladderVar of [
      "--poodle-slider-family-control-min-height:",
      "--poodle-slider-family-thumb-size:",
      "--poodle-slider-family-track-thickness:",
      "--poodle-slider-family-block-height:",
      "--poodle-slider-family-block-hit:",
      "--poodle-slider-family-marker-inset:",
      "--poodle-slider-family-marker-thickness:",
    ]) {
      expect(family).toContain(ladderVar);
      expect(slider).not.toContain(ladderVar);
      expect(range).not.toContain(ladderVar);
    }

    expect(slider).toContain("--poodle-slider-family-marker:");
    expect(range).toContain("--poodle-slider-family-marker:");

    // Keep the 44px layout-neutral target and vertical block layout checks
    // guarded in CI until a browser probe runs in ci:web.
    expect(family).toContain("--poodle-slider-family-block-hit: 44px;");
    expect(family).toContain("pointer-events: auto;");
    expect(family).toContain("overflow: visible;");
    expect(family).toContain("width: var(--poodle-slider-family-block-height);");
    expect(family).toContain("grid-template-rows: auto minmax(0, 1fr) auto;");
    expect(family).toContain("transform: translate(-50%, -50%) rotate(-90deg);");
    const blockTrackRule = family.match(
      /\[data-variant="block"\] :is\(\.poodle-slider__track, \.poodle-range-slider__track\)\s*\{([^}]*)\}/,
    )?.[1];
    expect(blockTrackRule).toBeDefined();
    expect(blockTrackRule).toContain("width: auto;");
    expect(blockTrackRule).toContain("height: auto;");
  });
});
