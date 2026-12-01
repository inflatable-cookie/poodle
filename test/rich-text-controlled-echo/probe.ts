/**
 * Headless Chromium + WebKit proof that an accepted controlled echo of a
 * RichTextEditor user transaction is a true no-op in both web wrappers.
 * happy-dom can only approximate a real contenteditable: real caret motion,
 * real typing, real IME text insertion, and real history commands are what the
 * operator-visible defect moved, so this probe drives a live browser.
 *
 *   bun test/rich-text-controlled-echo/probe.ts --browser=chromium
 *   bun test/rich-text-controlled-echo/probe.ts --browser=webkit
 */

import type { Page } from "playwright";

import { check, finish, selectedEngines, withBrowser, withFixture } from "../browser-probe";

const engines = selectedEngines();

async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, 120);
      }),
  );
}

interface EditorState {
  paragraph: string;
  caretText: string | null;
  caretOffset: number;
  focused: boolean;
  host: string;
}

async function readState(page: Page, framework: string): Promise<EditorState> {
  return page.evaluate((fw) => {
    const section = document.querySelector<HTMLElement>(`[data-framework="${fw}"]`);
    if (!section) {
      throw new Error(`missing ${fw} section`);
    }
    const surface = section.querySelector<HTMLElement>(".ProseMirror");
    const paragraph = surface?.querySelector("p");
    const selection = window.getSelection();
    return {
      paragraph: paragraph?.textContent ?? "",
      caretText: selection?.anchorNode?.nodeValue ?? null,
      caretOffset: selection?.anchorOffset ?? -1,
      focused: surface !== null && document.activeElement === surface,
      host: section.querySelector("[data-part='host-document']")?.textContent ?? "",
    };
  }, framework);
}

/** Real pointer click into the first paragraph, then a placed DOM caret. */
async function focusSurface(page: Page, framework: string): Promise<void> {
  await page.locator(`[data-framework="${framework}"] .ProseMirror p`).first().click();
  await settle(page);
}

/**
 * Place a real DOM caret inside the first paragraph's text node. Chromium and
 * WebKit disagree about `Home` and about where a click lands, so the caret is
 * installed at an exact offset the way a browser selection natively is. The
 * engine reads it from the DOM on the next typed character.
 */
async function placeCaret(
  page: Page,
  framework: string,
  from: number,
  to: number = from,
): Promise<void> {
  await page.evaluate(
    (payload) => {
      const surface = document.querySelector<HTMLElement>(
        `[data-framework="${payload.framework}"] .ProseMirror`,
      );
      if (!surface) {
        throw new Error("missing editing surface");
      }
      surface.focus();
      const paragraph = surface.querySelector("p");
      const textNode = paragraph?.firstChild;
      if (!textNode) {
        throw new Error("missing paragraph text node");
      }
      const range = document.createRange();
      range.setStart(textNode, payload.from);
      range.setEnd(textNode, payload.to);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    },
    { framework, from, to },
  );
  await settle(page);
}

function containsCaret(cell: Element): boolean {
  return cell.contains(window.getSelection()?.anchorNode ?? null);
}

async function runFramework(page: Page, framework: string, browserName: string): Promise<void> {
  const section = `[data-framework="${framework}"]`;
  await page.locator(`${section} .ProseMirror`).waitFor();
  await settle(page);

  // 1. Repeated middle-of-block typing through immediate controlled echoes.
  await focusSurface(page, framework);
  await placeCaret(page, framework, 5);
  const entered = await readState(page, framework);
  check(
    `${browserName} ${framework} entered the paragraph mid-block with focus`,
    entered.focused && entered.caretOffset === 5 && entered.paragraph === "alpha beta",
    `focused=${entered.focused} offset=${entered.caretOffset} paragraph=${JSON.stringify(entered.paragraph)}`,
  );

  let inserted = "";
  let expectedOffset = 5;
  for (const character of ["X", "Y", "Z"]) {
    await page.keyboard.type(character);
    await settle(page);
    inserted += character;
    expectedOffset += 1;
    const state = await readState(page, framework);
    const expectedText = `alpha${inserted} beta`;
    check(
      `${browserName} ${framework} caret stays after "${character}" through the echo`,
      state.focused && state.caretOffset === expectedOffset && state.paragraph === expectedText,
      `focused=${state.focused} offset=${state.caretOffset} paragraph=${JSON.stringify(state.paragraph)}`,
    );
  }
  const typed = await readState(page, framework);
  check(
    `${browserName} ${framework} the host document echoes the fully typed text`,
    typed.host.includes("alphaXYZ beta"),
    `host=${typed.host.slice(0, 120)}`,
  );

  // 2. IME text insertion commits once and keeps its place.
  await page.keyboard.insertText("\u6f22");
  await settle(page);
  const composed = await readState(page, framework);
  check(
    `${browserName} ${framework} an IME commit keeps the caret at the input position`,
    composed.focused &&
      composed.caretOffset === expectedOffset + 1 &&
      composed.paragraph === "alphaXYZ\u6f22 beta" &&
      composed.host.includes("alphaXYZ\u6f22 beta"),
    `focused=${composed.focused} offset=${composed.caretOffset} paragraph=${JSON.stringify(composed.paragraph)}`,
  );

  // 3. Undo and redo history survive every accepted echo.
  const undo = page.locator(`${section} [data-command="undo"] button`);
  await undo.click();
  await settle(page);
  const undone = await readState(page, framework);
  check(
    `${browserName} ${framework} undo reverts the echoed typing and restores focus`,
    undone.focused && undone.paragraph !== "alphaXYZ\u6f22 beta" && undone.paragraph.length < 15,
    `focused=${undone.focused} paragraph=${JSON.stringify(undone.paragraph)}`,
  );
  const redo = page.locator(`${section} [data-command="redo"] button`);
  await redo.click();
  await settle(page);
  const redone = await readState(page, framework);
  check(
    `${browserName} ${framework} redo restores the echoed typing`,
    redone.focused && redone.paragraph === "alphaXYZ\u6f22 beta",
    `focused=${redone.focused} paragraph=${JSON.stringify(redone.paragraph)}`,
  );

  // 4. Replacing a non-collapsed selection keeps the resulting caret.
  await focusSurface(page, framework);
  await placeCaret(page, framework, 5, 10);
  await page.keyboard.type("B");
  await settle(page);
  const replaced = await readState(page, framework);
  check(
    `${browserName} ${framework} a non-collapsed replacement keeps the collapsed caret`,
    replaced.focused &&
      replaced.caretOffset === 6 &&
      replaced.paragraph === "alphaBbeta" &&
      replaced.host.includes("alphaBbeta"),
    `focused=${replaced.focused} offset=${replaced.caretOffset} paragraph=${JSON.stringify(replaced.paragraph)}`,
  );

  // Tab navigates cells; Escape then Tab releases the editor's focus.
  const surface = page.locator(`${section} .ProseMirror`);
  const firstCell = surface.getByRole("columnheader", { name: "Name", exact: true });
  const nextCell = surface.getByRole("columnheader", { name: "Status", exact: true });
  await firstCell.click();
  await settle(page);
  check(
    `${browserName} ${framework} starts with the caret in the first table cell`,
    await firstCell.evaluate(containsCaret),
  );
  await page.keyboard.press("Tab");
  await settle(page);
  check(
    `${browserName} ${framework} Tab moves the caret to the next table cell`,
    (await nextCell.evaluate(containsCaret)) &&
      (await surface.evaluate((element) => document.activeElement === element)),
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  check(
    `${browserName} ${framework} Escape then Tab moves focus outside the editor`,
    await page
      .locator(`${section} [data-part="controlled-editor"]`)
      .evaluate(
        (element) =>
          document.activeElement !== document.body && !element.contains(document.activeElement),
      ),
  );
}

await withFixture(import.meta.url, async (origin) => {
  for (const [browserName, browserType] of engines) {
    await withBrowser(browserType, async (browser) => {
      const page = await browser.newPage({ viewport: { width: 960, height: 720 } });
      await page.goto(`${origin}/`, { waitUntil: "networkidle" });
      await page.waitForSelector('[data-framework="svelte"] .poodle-rich-text-editor');
      await page.waitForSelector('[data-framework="react"] .poodle-rich-text-editor');
      await runFramework(page, "svelte", browserName);
      await runFramework(page, "react", browserName);
    });
  }
});

finish("RichTextEditor controlled-echo");
