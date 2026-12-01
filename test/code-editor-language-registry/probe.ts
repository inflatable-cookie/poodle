/**
 * Headless Chromium + WebKit proof of the g18.012 CodeEditor language
 * registry, the g18.021 token-bound presentation plumbing, and the g18.023
 * dual syntax palettes. jsdom covers the semantic suite; this probe proves
 * the parts only a real browser can: real dynamic ESM grammar loading,
 * controlled switching without remount, focus/undo survival across switches,
 * fail-closed rejected-load behavior in a live page, real mount-time
 * unknown-id refusal through each framework's boundary mechanism, and — for
 * g18.023 — representative TypeScript and JSON resolving to dedicated
 * `color.syntax.*` roles (never UI status/accent tokens), multi-hue
 * perceptual variety, ordinary identifiers on primary text, invalid syntax
 * with a non-colour cue, AA contrast for every role against every named
 * theme's actual editor panel, overlays that never repaint token text, and
 * live theme switches that restyle the same mounted editor.
 *
 *   bun test/code-editor-language-registry/probe.ts --browser=chromium
 *   bun test/code-editor-language-registry/probe.ts --browser=webkit
 */

import type { Page } from "playwright";

import { check, finish, selectedEngines, settle, withBrowser, withFixture } from "../browser-probe";

const engines = selectedEngines();

/**
 * g18.023: the representative TypeScript sample. It must expose at least five
 * distinct chromatic syntax roles through the real grammar while leaving
 * ordinary identifier uses (`entry` at its use site, `string`, `boolean`) on
 * primary text. Keep byte-identical with the harness samples.
 */
const DOC = `// ledger
type Ledger = { owner: string; balance: number };
const answer = 42;
const label = "hello";
export function audit(entry: Ledger): boolean {
  return entry.balance > 0;
}
`;

const SYNTAX_ROLES = [
  "comment",
  "keyword",
  "string",
  "literal",
  "type",
  "callable",
  "property",
  "operator",
  "punctuation",
  "invalid",
] as const;
type SyntaxRole = (typeof SYNTAX_ROLES)[number];

/** Chromatic roles: the perceptual-variety floor is measured across these. */
const CHROMATIC_ROLES: Array<SyntaxRole> = [
  "keyword",
  "string",
  "literal",
  "type",
  "callable",
  "property",
];

/** Every named Poodle theme; the sweep proves AA contrast for each panel. */
const ALL_THEMES = [
  "iceberg",
  "eclipse",
  "graphite",
  "midnight",
  "nord",
  "rose",
  "forest",
  "solarized",
  "solarized-light",
  "hornet",
  "cobalt",
  "clay",
  "meadow",
] as const;

type Counters = { typescript: number; json: number; broken: number };

declare global {
  interface Window {
    __registryCounters?: Record<string, Counters>;
    __rejections: Array<string>;
  }
}

/**
 * g18.023: computed reference colours for the semantic syntax roles the
 * private highlight style consumes. Captured live so theme switches are
 * compared against the variables the mounted editor actually resolves.
 */
async function roleColors(page: Page): Promise<Partial<Record<SyntaxRole, string>>> {
  return page.evaluate(
    (roles) => {
      const probe = document.createElement("span");
      probe.setAttribute("style", "position:absolute;visibility:hidden;pointer-events:none");
      document.body.append(probe);
      const out: Partial<Record<SyntaxRole, string>> = {};
      for (const role of roles) {
        probe.style.color = `var(--poodle-color-syntax-${role})`;
        out[role] = getComputedStyle(probe).color;
      }
      probe.remove();
      return out;
    },
    [...SYNTAX_ROLES],
  );
}

/** Alpha of a computed rgba()/color(srgb ... / a) value; 1 when opaque. */
function overlayAlpha(background: string): number {
  const comma = background.match(/,\s*([\d.]+)\s*\)$/);
  if (comma?.[1] !== undefined) {
    return Number.parseFloat(comma[1]);
  }
  const slash = background.match(/\/\s*([\d.]+)\s*\)$/);
  if (slash?.[1] !== undefined) {
    return Number.parseFloat(slash[1]);
  }
  return 1;
}

type StyledSpan = {
  text: string;
  color: string;
  invalid: boolean;
  line: number;
};

/** Every span inside the editor content that carries non-default colour. */
async function styledSpans(page: Page, framework: string): Promise<Array<StyledSpan>> {
  return page.evaluate((fw) => {
    const frame = document.querySelector(`[data-framework="${fw}"] [data-part='main-editor']`);
    const content = frame?.querySelector<HTMLElement>(".cm-content");
    if (!content) {
      throw new Error(`missing ${fw} editor content`);
    }
    const base = getComputedStyle(content).color;
    const lines = [...content.querySelectorAll(":scope > .cm-line")];
    return [...content.querySelectorAll("span")].flatMap((span) => {
      const color = getComputedStyle(span).color;
      const invalid = span.classList.contains("poodle-code-editor__syntax-invalid");
      if (color === base && !invalid) {
        return [];
      }
      const line = lines.findIndex((line) => line.contains(span));
      return [{ text: span.textContent ?? "", color, invalid, line }];
    });
  }, framework);
}

/**
 * The styled spans of one rendered editor line, by its exact text. Used to
 * prove the use-site of an ordinary identifier carries no syntax span.
 */
async function styledSpansOnLine(
  page: Page,
  framework: string,
  lineText: string,
): Promise<Array<string>> {
  return page.evaluate(
    ([fw, needle]) => {
      const content = document.querySelector<HTMLElement>(
        `[data-framework="${fw}"] [data-part='main-editor'] .cm-content`,
      );
      if (!content) {
        throw new Error(`missing ${fw} editor content`);
      }
      const base = getComputedStyle(content).color;
      const line = [...content.querySelectorAll<HTMLElement>(":scope > .cm-line")].find(
        (candidate) => (candidate.textContent ?? "") === needle,
      );
      if (!line) {
        throw new Error(`missing line ${JSON.stringify(needle)}`);
      }
      return [...line.querySelectorAll("span")].flatMap((span) =>
        getComputedStyle(span).color === base ? [] : [span.textContent ?? ""],
      );
    },
    [framework, lineText] as const,
  );
}

/** The resolved background colour of the mounted editor panel. */
async function panelColor(page: Page, framework: string): Promise<string> {
  return page.evaluate((fw) => {
    const editor = document.querySelector<HTMLElement>(
      `[data-framework="${fw}"] [data-part='main-editor'] .poodle-code-editor`,
    );
    if (!editor) {
      throw new Error(`missing ${fw} editor panel`);
    }
    return getComputedStyle(editor).backgroundColor;
  }, framework);
}

/** Per-role WCAG contrast of the syntax roles against the editor panel. */
async function roleContrasts(page: Page, framework: string) {
  const [roles, panel] = await Promise.all([roleColors(page), panelColor(page, framework)]);
  const contrasts = await page.evaluate(
    ({ roles, panel, names }) => {
      // Read rendered sRGB channels so the check works across CSS color spaces.
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context || !CSS.supports("color", panel)) {
        throw new Error(`unreadable editor panel: ${panel}`);
      }
      // oxlint-disable-next-line unicorn/consistent-function-scoping -- Playwright serializes this function with the page callback.
      const linearize = (channel: number) => {
        const srgb = channel / 255;
        return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
      };
      const luminance = ([red, green, blue]: Uint8ClampedArray) => {
        if (red === undefined || green === undefined || blue === undefined) {
          throw new Error("Canvas pixel has no RGB channels");
        }
        return 0.2126 * linearize(red) + 0.7152 * linearize(green) + 0.0722 * linearize(blue);
      };
      const paintPanel = () => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = panel;
        context.fillRect(0, 0, 1, 1);
      };
      paintPanel();
      const background = context.getImageData(0, 0, 1, 1).data;
      if (background[3] !== 255) {
        throw new Error(`opaque editor panel expected: ${panel}`);
      }
      const bg = luminance(background);
      return names.map((role) => {
        const color = roles[role];
        if (color === undefined || !CSS.supports("color", color)) {
          throw new Error(`unreadable syntax color for ${role}: ${color}`);
        }
        paintPanel();
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const fg = luminance(context.getImageData(0, 0, 1, 1).data);
        return { role, ratio: (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05) };
      });
    },
    { roles, panel, names: [...SYNTAX_ROLES] },
  );
  return { contrasts, panel };
}

async function clickPart(page: Page, framework: string, part: string): Promise<void> {
  await page.evaluate(
    ([fw, id]) => {
      const button = document.querySelector<HTMLElement>(
        `[data-framework="${fw}"] [data-part='${id}']`,
      );
      if (!button) {
        throw new Error(`missing ${fw} ${id} button`);
      }
      button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    },
    [framework, part],
  );
}

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((name) => {
    document.documentElement.dataset.theme = name;
  }, theme);
}

async function counters(page: Page, framework: string): Promise<Counters> {
  return page.evaluate((fw) => {
    const counters = window.__registryCounters?.[fw];
    if (!counters) {
      throw new Error(`Missing registry counters for ${fw}`);
    }
    return { ...counters };
  }, framework);
}

async function selectLanguage(page: Page, framework: string, language: string): Promise<void> {
  await clickPart(page, framework, `language-${language}`);
}

async function readEditor(
  page: Page,
  framework: string,
): Promise<{
  doc: string;
  marked: boolean;
  focused: boolean;
}> {
  return page.evaluate((fw) => {
    const section = document.querySelector<HTMLElement>(`[data-framework="${fw}"]`);
    if (!section) {
      throw new Error(`missing ${fw} section`);
    }
    const frame = section.querySelector("[data-part='main-editor']");
    const editor = frame?.querySelector<HTMLElement>(".cm-editor");
    const content = frame?.querySelector<HTMLElement>(".cm-content");
    return {
      doc: content
        ? [...content.querySelectorAll(".cm-line")].map((line) => line.textContent ?? "").join("\n")
        : "",
      marked: editor !== undefined && editor !== null && editor.hasAttribute("data-probe-id"),
      focused: content !== null && document.activeElement === content,
    };
  }, framework);
}

async function markEditor(page: Page, framework: string): Promise<void> {
  await page.evaluate((fw) => {
    const editor = document.querySelector<HTMLElement>(
      `[data-framework="${fw}"] [data-part='main-editor'] .cm-editor`,
    );
    if (!editor) {
      throw new Error(`missing ${fw} editor`);
    }
    editor.setAttribute("data-probe-id", "mounted");
  }, framework);
}

/** Focus the editor and park the caret at the exact end of the document. */
async function typeText(page: Page, framework: string, text: string): Promise<void> {
  await page
    .locator(`[data-framework="${framework}"] [data-part='main-editor'] .cm-content`)
    .click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(text);
  await settle(page, 200);
}

/** Double-click a word to make a real text selection on the mounted editor. */
async function selectWord(page: Page, framework: string, word: string): Promise<void> {
  await page
    .locator(`[data-framework="${framework}"] [data-part='main-editor'] .cm-content`)
    .getByText(word, { exact: true })
    .first()
    .dblclick();
  await settle(page, 200);
}

/** Undo until the document is exactly `doc`, bounded for flake safety. */
async function undoUntil(page: Page, framework: string, doc: string): Promise<boolean> {
  for (let steps = 0; steps < 20; steps += 1) {
    const current = await readEditor(page, framework);
    if (current.doc === doc) {
      return true;
    }
    await page.keyboard.press("ControlOrMeta+z");
    await settle(page, 200);
  }
  return (await readEditor(page, framework)).doc === doc;
}

async function runFramework(page: Page, framework: string, browserName: string): Promise<void> {
  const section = `[data-framework="${framework}"]`;
  await page.locator(`${section} [data-part='main-editor'] .cm-content`).waitFor();

  // Collect unhandled rejections so a rejected load is observable in-page.
  await page.evaluate(() => {
    const w = window;
    w.__rejections = [];
    window.addEventListener("unhandledrejection", (event) => {
      w.__rejections.push(
        event.reason instanceof Error ? event.reason.message : String(event.reason),
      );
    });
  });

  await markEditor(page, framework);
  const initial = await readEditor(page, framework);
  const initialCounters = await counters(page, framework);
  check(
    `${browserName} ${framework} initial mount loads exactly the selected language`,
    initial.doc === DOC &&
      initial.marked &&
      initialCounters.typescript === 1 &&
      initialCounters.json === 0 &&
      initialCounters.broken === 0,
    `doc=${JSON.stringify(initial.doc)} counters=${JSON.stringify(initialCounters)}`,
  );

  // 0b. g18.023: representative TypeScript resolves to the dedicated syntax
  //     roles. Every span colour must equal the live --poodle-color-syntax-*
  //     variable for its role — never an accent or UI status token.
  const eclipseRefs = await roleColors(page);
  const tsSpans = await styledSpans(page, framework);
  const tsExpectations: Array<[string, SyntaxRole, RegExp]> = [
    ["ledger comment", "comment", /^\/\/ ledger$/],
    ["type keyword", "keyword", /^type$/],
    ["const keyword", "keyword", /^const$/],
    ["Ledger type", "type", /^Ledger$/],
    ["audit callable", "callable", /^audit$/],
    ["answer callable", "callable", /^answer$/],
    ["42 literal", "literal", /^42$/],
    ["hello string", "string", /^"hello"$/],
    ["balance property", "property", /^balance$/],
    ["compare operator", "operator", /^>$/],
    ["brace punctuation", "punctuation", /^[{(;,)]+$/],
  ];
  for (const [label, role, pattern] of tsExpectations) {
    const span = tsSpans.find((candidate) => pattern.test(candidate.text.trim()));
    check(
      `${browserName} ${framework} typescript ${label} span uses --poodle-color-syntax-${role}`,
      Boolean(span) && span?.color === eclipseRefs[role],
      span ? `color=${span.color} expected=${eclipseRefs[role]}` : "no styled span",
    );
  }
  check(
    `${browserName} ${framework} full typescript renders syntax spans`,
    tsSpans.length >= tsExpectations.length,
    JSON.stringify(tsSpans),
  );

  // Perceptual variety: at least five distinct chromatic roles where the
  // grammar exposes them — no accent/white field.
  const distinctChromaticTs = new Set(
    CHROMATIC_ROLES.flatMap((role) => {
      const color = eclipseRefs[role];
      return color && tsSpans.some((span) => span.color === color) ? [color] : [];
    }),
  );
  check(
    `${browserName} ${framework} typescript renders at least five distinct chromatic roles`,
    distinctChromaticTs.size >= 5,
    `distinct=${distinctChromaticTs.size} of ${CHROMATIC_ROLES.join(",")}`,
  );

  // Ordinary identifiers stay primary text: on the use-site line the only
  // styled spans are `return`, `balance`, and `>` — `entry` carries none.
  const useSiteSpans = await styledSpansOnLine(page, framework, "  return entry.balance > 0;");
  check(
    `${browserName} ${framework} ordinary identifier use stays unstyled primary text`,
    useSiteSpans.includes("entry") === false &&
      useSiteSpans.some((text) => text.trim() === "balance") &&
      useSiteSpans.some((text) => text.trim() === "return"),
    JSON.stringify(useSiteSpans),
  );

  // 1. Controlled switch to the second consumer language: one additional lazy
  //    load, same editor instance, document preserved.
  await selectLanguage(page, framework, "json");
  await settle(page, 200);
  const jsonState = await readEditor(page, framework);
  const jsonCounters = await counters(page, framework);
  check(
    `${browserName} ${framework} switching loads the second language once on the same editor`,
    jsonState.doc === DOC &&
      jsonState.marked &&
      jsonCounters.typescript === 1 &&
      jsonCounters.json === 1,
    `counters=${JSON.stringify(jsonCounters)} marked=${jsonState.marked}`,
  );

  // 2. Switching back reuses the memoized load: no new loader invocation.
  await selectLanguage(page, framework, "typescript");
  await settle(page, 200);
  const backState = await readEditor(page, framework);
  const backCounters = await counters(page, framework);
  check(
    `${browserName} ${framework} re-selection reuses the memoized load`,
    backState.doc === DOC &&
      backState.marked &&
      backCounters.typescript === 1 &&
      backCounters.json === 1,
    `counters=${JSON.stringify(backCounters)}`,
  );

  // 2b. g18.023: a real JSON sample tokenizes with its own roles. Property
  //     keys read as property, strings as string, numbers/booleans as
  //     literal, and braces/separators as punctuation.
  await clickPart(page, framework, "sample-json");
  await settle(page, 200);
  const jsonSampleSpans = await styledSpans(page, framework);
  const jsonExpectations: Array<[string, SyntaxRole, RegExp]> = [
    ["answer key", "property", /^"answer"$/],
    ["label key", "property", /^"label"$/],
    ["hello string", "string", /^"hello"$/],
    ["42 literal", "literal", /^42$/],
    ["true literal", "literal", /^true$/],
    ["brace punctuation", "punctuation", /^[{}:,]+$/],
  ];
  for (const [label, role, pattern] of jsonExpectations) {
    const span = jsonSampleSpans.find((candidate) => pattern.test(candidate.text.trim()));
    check(
      `${browserName} ${framework} json ${label} span uses --poodle-color-syntax-${role}`,
      Boolean(span) && span?.color === eclipseRefs[role],
      span ? `color=${span.color} expected=${eclipseRefs[role]}` : "no styled span",
    );
  }
  const distinctChromaticJson = new Set(
    CHROMATIC_ROLES.flatMap((role) => {
      const color = eclipseRefs[role];
      return color && jsonSampleSpans.some((span) => span.color === color) ? [color] : [];
    }),
  );
  check(
    `${browserName} ${framework} json renders its chromatic roles distinctly`,
    distinctChromaticJson.size >= 3,
    `distinct=${distinctChromaticJson.size}`,
  );
  const combinedChromatic = new Set([...distinctChromaticTs, ...distinctChromaticJson]);
  check(
    `${browserName} ${framework} ts+json together expose at least five distinct chromatic roles`,
    combinedChromatic.size >= 5,
    `distinct=${combinedChromatic.size}`,
  );
  await clickPart(page, framework, "sample-typescript");
  await settle(page, 200);

  // 3. Plain text is built in: no registry entry, no loader, same editor.
  await selectLanguage(page, framework, "plain-text");
  await settle(page, 200);
  const plainState = await readEditor(page, framework);
  const plainCounters = await counters(page, framework);
  check(
    `${browserName} ${framework} plain-text switches without consulting the registry`,
    plainState.doc === DOC &&
      plainState.marked &&
      plainCounters.typescript === 1 &&
      plainCounters.json === 1 &&
      plainCounters.broken === 0,
    `counters=${JSON.stringify(plainCounters)}`,
  );
  const plainLanguageSpans = await styledSpans(page, framework);
  check(
    `${browserName} ${framework} plain-text renders zero syntax spans`,
    plainLanguageSpans.length === 0,
    JSON.stringify(plainLanguageSpans),
  );

  // 4. Editing survives switching: typed text persists and undo history works
  //    across a plain-text -> typescript -> json round trip.
  await typeText(page, framework, "\nconst live = true;");
  const typed = await readEditor(page, framework);
  check(
    `${browserName} ${framework} typing lands at the end of the plain-text editor`,
    typed.doc === `${DOC}\nconst live = true;`,
    `doc=${JSON.stringify(typed.doc)}`,
  );
  await selectLanguage(page, framework, "typescript");
  await settle(page, 200);
  await selectLanguage(page, framework, "json");
  await settle(page, 200);
  const afterSwitch = await readEditor(page, framework);
  check(
    `${browserName} ${framework} typed text survives two language switches`,
    afterSwitch.doc === `${DOC}\nconst live = true;` && afterSwitch.marked,
    `doc=${JSON.stringify(afterSwitch.doc)}`,
  );
  const undoReached = await undoUntil(page, framework, DOC);
  const afterUndo = await readEditor(page, framework);
  check(
    `${browserName} ${framework} undo history survives language switching`,
    undoReached && afterUndo.doc === DOC && afterUndo.marked,
    `doc=${JSON.stringify(afterUndo.doc)}`,
  );

  // 5. A rejected load fails closed: the rejection surfaces, the previous
  //    language stays active, and nothing remounts.
  const beforeBroken = await counters(page, framework);
  await selectLanguage(page, framework, "broken");
  await settle(page, 200);
  await settle(page, 200);
  const brokenState = await readEditor(page, framework);
  const brokenCounters = await counters(page, framework);
  const rejections = await page.evaluate(() => {
    const w = window;
    return [...w.__rejections];
  });
  check(
    `${browserName} ${framework} the rejected load surfaces as an unhandled rejection`,
    rejections.some((message) => message.includes("grammar exploded")),
    `rejections=${JSON.stringify(rejections)}`,
  );
  check(
    `${browserName} ${framework} the failed switch loads only the broken loader and keeps the editor`,
    brokenCounters.broken === beforeBroken.broken + 1 &&
      brokenState.marked &&
      brokenState.doc === DOC,
    `counters=${JSON.stringify(brokenCounters)} marked=${brokenState.marked}`,
  );

  // 6. Recovery: reselecting an admitted id reconfigures through the memoized
  //    registry without remounting.
  await selectLanguage(page, framework, "typescript");
  await settle(page, 200);
  const recovered = await readEditor(page, framework);
  const recoveredCounters = await counters(page, framework);
  check(
    `${browserName} ${framework} the editor recovers through the memoized registry after a failed load`,
    recovered.marked &&
      recoveredCounters.typescript === 1 &&
      recoveredCounters.broken === beforeBroken.broken + 1,
    `counters=${JSON.stringify(recoveredCounters)}`,
  );

  // 7. A mounted unknown id is refused, never silently downgraded to plain
  //    text: the boundary catches the real mount error and no editor mounts.
  await page.evaluate((fw) => {
    const button = document.querySelector<HTMLElement>(
      `[data-framework="${fw}"] [data-part='mount-invalid']`,
    );
    if (!button) {
      throw new Error(`missing ${fw} mount-invalid button`);
    }
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }, framework);
  await settle(page, 200);
  const refusal = await page.evaluate((fw) => {
    const scope = document.querySelector<HTMLElement>(`[data-framework="${fw}"]`);
    if (!scope) {
      throw new Error(`missing ${fw} section`);
    }
    return {
      message: scope.querySelector("[data-part='mount-refusal']")?.textContent ?? "",
      mounted: scope.querySelectorAll("[data-part='refusal-editor'] .cm-editor").length,
    };
  }, framework);
  check(
    `${browserName} ${framework} an unknown id is refused at mount with the exact failure`,
    /unsupported language "cobol"/.test(refusal.message),
    `message=${JSON.stringify(refusal.message)}`,
  );
  check(
    `${browserName} ${framework} the refused mount never presents an editor`,
    refusal.mounted === 0,
    `mounted=${refusal.mounted}`,
  );
  const stillThere = await readEditor(page, framework);
  check(
    `${browserName} ${framework} the refused mount leaves the working editor untouched`,
    stillThere.marked && stillThere.doc === DOC,
    `marked=${stillThere.marked}`,
  );

  // 8. g18.021: full -> plain performance mode drops token presentation on the
  //    same mounted editor without consulting the registry; full restores it.
  await clickPart(page, framework, "mode-plain");
  await settle(page, 200);
  const plainModeState = await readEditor(page, framework);
  const plainModeCounters = await counters(page, framework);
  const plainModeSpans = await styledSpans(page, framework);
  check(
    `${browserName} ${framework} plain performance mode drops syntax spans on the same editor`,
    plainModeState.doc === DOC && plainModeState.marked && plainModeSpans.length === 0,
    `doc=${JSON.stringify(plainModeState.doc)} spans=${JSON.stringify(plainModeSpans)} marked=${plainModeState.marked}`,
  );
  check(
    `${browserName} ${framework} plain performance mode loads no grammar`,
    plainModeCounters.typescript === 1 && plainModeCounters.json === 1,
    `counters=${JSON.stringify(plainModeCounters)}`,
  );
  await clickPart(page, framework, "mode-full");
  await settle(page, 200);
  const restoredModeState = await readEditor(page, framework);
  const restoredModeSpans = await styledSpans(page, framework);
  const restoredKeyword = restoredModeSpans.find((span) => span.text.trim() === "const");
  check(
    `${browserName} ${framework} returning to full mode reinstates token presentation without remounting`,
    restoredModeState.doc === DOC &&
      restoredModeState.marked &&
      Boolean(restoredKeyword) &&
      restoredKeyword?.color === eclipseRefs["keyword"],
    `color=${restoredKeyword?.color} expected=${eclipseRefs["keyword"]} marked=${restoredModeState.marked}`,
  );

  // 9. g18.023: malformed TypeScript plants parser error nodes; they take the
  //    invalid role AND a non-colour wavy-underline cue, then lose both when
  //    the document is repaired. Host diagnostics stay host-owned.
  await clickPart(page, framework, "sample-invalid");
  await settle(page, 200);
  const invalidState = await readEditor(page, framework);
  const invalidRefs = await roleColors(page);
  const invalidSpans = await styledSpans(page, framework);
  const invalidMarks = invalidSpans.filter((span) => span.invalid);
  check(
    `${browserName} ${framework} parser error nodes receive the invalid syntax role`,
    invalidState.marked &&
      invalidMarks.length > 0 &&
      invalidMarks.every((span) => span.color === invalidRefs["invalid"]),
    JSON.stringify(invalidMarks.slice(0, 5)),
  );
  const invalidCue = await page.evaluate((fw) => {
    const mark = document.querySelector(
      `[data-framework="${fw}"] [data-part='main-editor'] .poodle-code-editor__syntax-invalid`,
    );
    if (!mark) {
      return null;
    }
    const style = getComputedStyle(mark);
    return { decoration: style.textDecorationLine, style: style.textDecorationStyle };
  }, framework);
  check(
    `${browserName} ${framework} invalid syntax keeps a non-colour wavy cue`,
    invalidCue !== null &&
      invalidCue.decoration.includes("underline") &&
      invalidCue.style === "wavy",
    JSON.stringify(invalidCue),
  );
  const invalidContrast =
    (await roleContrasts(page, framework)).contrasts.find(({ role }) => role === "invalid")
      ?.ratio ?? 0;
  check(
    `${browserName} ${framework} the invalid role itself meets AA on the panel`,
    invalidContrast >= 4.5,
    `contrast=${invalidContrast.toFixed(2)}`,
  );
  await clickPart(page, framework, "sample-typescript");
  await settle(page, 200);
  const cleanedSpans = await styledSpans(page, framework);
  check(
    `${browserName} ${framework} repairing the document removes the invalid marks`,
    cleanedSpans.every((span) => !span.invalid),
    JSON.stringify(cleanedSpans.filter((span) => span.invalid)),
  );

  // 10. g18.023: overlays never erase legibility. A text selection and an
  //     active search match tint the background without repainting token
  //     text; every span keeps its exact role colour under both overlays.
  await selectWord(page, framework, "balance");
  const selectionSpans = await styledSpans(page, framework);
  const selectionOverlay = await page.evaluate((fw) => {
    const root = document.querySelector(
      `[data-framework="${fw}"] [data-part='main-editor'] .cm-editor`,
    );
    const overlay = root?.querySelector(".cm-selectionBackground");
    if (overlay) {
      return getComputedStyle(overlay).backgroundColor;
    }
    const selection = window.getSelection();
    const anchor = selection?.anchorNode;
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- Playwright serializes the page callback and its local helper.
    const isElement = (node: Node | null | undefined): node is Element =>
      node?.nodeType === Node.ELEMENT_NODE;
    const element = isElement(anchor) ? anchor : anchor?.parentElement;
    if (!element || !root?.contains(element) || selection?.isCollapsed) {
      return null;
    }
    return getComputedStyle(element, "::selection").backgroundColor;
  }, framework);
  const selectedProperty = selectionSpans.find((span) => span.text.trim() === "balance");
  check(
    `${browserName} ${framework} the selection overlay keeps token text at its role colour`,
    Boolean(selectedProperty) &&
      selectedProperty?.color === eclipseRefs["property"] &&
      selectionSpans.some(
        (span) => span.text.trim() === "const" && span.color === eclipseRefs["keyword"],
      ),
    JSON.stringify(
      selectionSpans.filter((span) => ["balance", "const"].includes(span.text.trim())),
    ),
  );
  const selectionAlpha = selectionOverlay === null ? 0 : overlayAlpha(selectionOverlay);
  check(
    `${browserName} ${framework} the selection overlay is translucent over the panel`,
    selectionAlpha > 0 && selectionAlpha < 1,
    `background=${selectionOverlay}`,
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+f");
  await page.keyboard.type("balance");
  await page.keyboard.press("Enter");
  await settle(page, 200);
  const searchOverlay = await page.evaluate((fw) => {
    const content = document.querySelector<HTMLElement>(
      `[data-framework="${fw}"] [data-part='main-editor'] .cm-content`,
    );
    const match = content?.querySelector(".cm-searchMatch");
    return match ? getComputedStyle(match).backgroundColor : null;
  }, framework);
  const searchSpans = await styledSpans(page, framework);
  const searchedProperty = searchSpans.find((span) => span.text.trim() === "balance");
  check(
    `${browserName} ${framework} the search-match overlay keeps token text at its role colour`,
    searchOverlay !== null &&
      Boolean(searchedProperty) &&
      searchedProperty?.color === eclipseRefs["property"],
    `background=${searchOverlay} spans=${JSON.stringify(searchSpans.filter((span) => span.text.trim() === "balance"))}`,
  );
  check(
    `${browserName} ${framework} the search-match overlay is translucent over the panel`,
    searchOverlay !== null && overlayAlpha(searchOverlay) <= 0.5,
    `background=${searchOverlay} alpha=${searchOverlay === null ? "-" : overlayAlpha(searchOverlay)}`,
  );
  await page.keyboard.press("Escape");
  await settle(page, 200);

  // 11. g18.023: every named theme's actual panel keeps every syntax role at
  //     AA contrast, and switching themes restyles the same mounted editor
  //     live — no remount, no grammar reload, no document, selection, or
  //     history change.
  await page.evaluate((fw) => {
    const editor = document.querySelector<HTMLElement>(
      `[data-framework="${fw}"] [data-part='main-editor'] .cm-editor`,
    );
    if (!editor) {
      throw new Error(`missing ${fw} editor`);
    }
    editor.setAttribute("data-probe-mounted", "");
  }, framework);
  await selectWord(page, framework, "Ledger");
  const selectionText = await page.evaluate(() => document.getSelection()?.toString() ?? "");
  for (const theme of ALL_THEMES) {
    await setTheme(page, theme);
    await settle(page, 200);
    const { contrasts, panel } = await roleContrasts(page, framework);
    const underAA = contrasts.filter(({ ratio }) => ratio < 4.5);
    check(
      `${browserName} ${framework} ${theme}: every syntax role meets AA on the actual panel`,
      underAA.length === 0,
      `panel=${panel} ${underAA.map(({ role, ratio }) => `${role}=${ratio.toFixed(2)}`).join(", ")}`,
    );
    const refs = await roleColors(page);
    const spans = await styledSpans(page, framework);
    const keyword = spans.find((span) => span.text.trim() === "const");
    const identity = await page.evaluate((fw) => {
      const editor = document.querySelector<HTMLElement>(
        `[data-framework="${fw}"] [data-part='main-editor'] .cm-editor`,
      );
      return (
        editor !== null &&
        editor.hasAttribute("data-probe-mounted") &&
        editor.hasAttribute("data-probe-id")
      );
    }, framework);
    const docStill = await readEditor(page, framework);
    check(
      `${browserName} ${framework} ${theme}: theme switch restyles the same mounted editor`,
      identity &&
        docStill.doc === DOC &&
        docStill.marked &&
        Boolean(keyword) &&
        keyword?.color === refs["keyword"],
      `keyword=${keyword?.color} identity=${identity} doc=${docStill.doc === DOC}`,
    );
    check(
      `${browserName} ${framework} ${theme}: selection survives the theme switch`,
      (await page.evaluate(() => document.getSelection()?.toString() ?? "")) === selectionText,
      `selection=${JSON.stringify(selectionText)}`,
    );
  }

  await setTheme(page, "eclipse");
  await settle(page, 200);
  const eclipseAgain = await styledSpans(page, framework);
  const eclipseKeyword = eclipseAgain.find((span) => span.text.trim() === "const");
  check(
    `${browserName} ${framework} returning to eclipse restores the original token colours`,
    Boolean(eclipseKeyword) && eclipseKeyword?.color === eclipseRefs["keyword"],
    `color=${eclipseKeyword?.color} expected=${eclipseRefs["keyword"]}`,
  );

  // 12. g18.023: forced colours keep the editor legible — text stays painted
  //     and mounted, and the presentation recovers after the mode ends.
  await page.emulateMedia({ forcedColors: "active" });
  await settle(page, 200);
  const forced = await page.evaluate((fw) => {
    const content = document.querySelector<HTMLElement>(
      `[data-framework="${fw}"] [data-part='main-editor'] .cm-content`,
    );
    const editor = document.querySelector<HTMLElement>(
      `[data-framework="${fw}"] [data-part='main-editor'] .cm-editor`,
    );
    if (!content || !editor) {
      return { present: false, mounted: false, color: "", visible: false };
    }
    const style = getComputedStyle(content);
    return {
      present: true,
      mounted: editor.hasAttribute("data-probe-mounted"),
      color: style.color,
      visible: style.visibility === "visible" && style.display !== "none",
    };
  }, framework);
  check(
    `${browserName} ${framework} forced colours keep the mounted editor legible`,
    forced.present && forced.mounted && forced.visible && forced.color !== "rgba(0, 0, 0, 0)",
    JSON.stringify(forced),
  );
  await page.emulateMedia({ forcedColors: "none" });
  await settle(page, 200);
  const afterForced = await styledSpans(page, framework);
  const afterForcedKeyword = afterForced.find((span) => span.text.trim() === "const");
  check(
    `${browserName} ${framework} presentation recovers after forced colours end`,
    Boolean(afterForcedKeyword) && afterForcedKeyword?.color === eclipseRefs["keyword"],
    `color=${afterForcedKeyword?.color} expected=${eclipseRefs["keyword"]}`,
  );
}

await withFixture(import.meta.url, async (origin) => {
  for (const [browserName, browserType] of engines) {
    await withBrowser(browserType, async (browser) => {
      const page = await browser.newPage({ viewport: { width: 960, height: 720 } });
      await page.goto(`${origin}/`, { waitUntil: "networkidle" });
      await page.waitForSelector(
        '[data-framework="svelte"] [data-part="main-editor"] .poodle-code-editor',
      );
      await page.waitForSelector(
        '[data-framework="react"] [data-part="main-editor"] .poodle-code-editor',
      );
      await runFramework(page, "svelte", browserName);
      await runFramework(page, "react", browserName);
    });
  }
});

finish("CodeEditor language-registry");
