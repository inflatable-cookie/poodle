import { expect, test } from "bun:test";
import { scanPresentation } from "./check-presentation-cascade";

const specimen = "packages/gpui/preview/src/specimens/ui_presentation_provider.rs";
const providers = "packages/gpui/preview/src/providers.rs";
const clean = { [specimen]: "ui_presentation_provider(", [providers]: "// UiPresentationProvider" };

test("detects planted cascade violations and preserves exemptions", () => {
  expect(scanPresentation(clean).failures).toEqual([]);
  const { failures } = scanPresentation({
    ...clean,
    "packages/contracts/components/src/button.rs": "pub size: ControlSize,",
    "packages/contracts/components/src/ui_presentation_provider.rs": "pub size: ControlSize,",
    "packages/render/src/button.rs":
      "pub fn button(spec: &ButtonSpec) -> Node {\n let theme: &dyn ThemeProvider;\n}",
    "packages/render/src/context.rs": "let theme: &dyn ThemeProvider;",
    [providers]: "let provider = UiPresentationProvider;",
    [specimen]: "child.with_size(size)",
  });
  for (const label of [
    "concrete semantic",
    "renderer bypasses",
    "context-free",
    "preview provider facade",
    "manual-equivalent",
    "no longer routes",
  ]) {
    expect(
      failures.some((failure) => failure.includes(label)),
      label,
    ).toBe(true);
  }
  expect(failures.some((failure) => failure.includes("context.rs"))).toBe(false);
});
