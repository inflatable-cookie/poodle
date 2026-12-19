/** Menu and Menubar focus with real key presses, clicks and focus. Run through
 * test:menu-focus-return. A simulated DOM cannot prove these: the browser turns
 * Enter and Space into clicks, repeats held keys, and moves focus on mousedown.
 */

import type { Page } from "playwright";

import { check, finish, selectedEngines, withBrowser, withFixture } from "../browser-probe";

async function settle(page: Page): Promise<void> {
  // Outlives every deferred restore, which are zero-delay timers.
  await page.waitForTimeout(100);
}

async function run(page: Page, origin: string, framework: string, mode: string): Promise<void> {
  const name = (claim: string) => `${framework} ${mode}: ${claim}`;
  const trigger = page.getByRole("button", { name: "Actions", exact: true });
  const menu = page.getByRole("menu");
  const onTrigger = () => trigger.evaluate((node) => node === document.activeElement);
  const onItem = (label: string) =>
    page
      .getByRole("menuitem", { name: label, exact: true })
      .evaluate((node) => node === document.activeElement);
  const opens = async () => Number(await page.locator("output").textContent());
  const reset = async () => {
    await page.goto(
      `${origin}/?framework=${framework}${mode === "interactive" ? "&interactive" : ""}`,
      {
        waitUntil: "networkidle",
      },
    );
    await trigger.focus();
  };

  await reset();
  // Also proves the trigger is a single control: nested buttons would give two.
  check(
    name("one tab stop"),
    (await page
      .locator(".poodle-menu")
      .evaluate(
        (root) =>
          [...root.querySelectorAll<HTMLElement>("*")].filter((node) => node.tabIndex >= 0).length,
      )) === 1,
  );

  await reset();
  await page.goto(`${page.url()}&mounted`, { waitUntil: "networkidle" });
  await settle(page);
  check(name("mounted open takes focus"), await onItem("Rename"));
  await page.keyboard.press("Escape");
  await settle(page);
  check(
    name("Escape after mounting open returns to the trigger"),
    (await menu.count()) === 0 && (await onTrigger()),
  );

  for (const key of ["Enter", "Space", "ArrowDown"]) {
    await reset();
    await page.keyboard.press(key);
    await settle(page);
    check(name(`${key} opens once`), (await opens()) === 1 && (await onItem("Rename")));
    await page.keyboard.press("Escape");
    await settle(page);
    check(
      name(`Escape after ${key} returns to the trigger`),
      (await menu.count()) === 0 && (await onTrigger()),
    );
  }

  await reset();
  await trigger.click();
  await settle(page);
  check(name("click opens once"), (await opens()) === 1 && (await onItem("Rename")));
  await trigger.click();
  await settle(page);
  check(name("click on the trigger closes"), (await menu.count()) === 0 && (await opens()) === 1);

  for (const key of ["Enter", "Space"]) {
    await reset();
    await page.keyboard.press("ArrowDown");
    await settle(page);
    // A second `down` without `up` is an auto-repeat of the same press.
    await page.keyboard.down(key);
    await settle(page);
    await page.keyboard.down(key);
    await page.keyboard.up(key);
    await settle(page);
    check(
      name(`held ${key} activates an item without reopening`),
      (await menu.count()) === 0 && (await opens()) === 1 && (await onTrigger()),
    );
  }

  await reset();
  await page.keyboard.press("ArrowDown");
  await settle(page);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await dialog.waitFor();
  await settle(page);
  check(
    name("AlertDialog takes focus"),
    await dialog.evaluate((node) => node.contains(document.activeElement)),
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await settle(page);
  check(
    name("cancelled AlertDialog returns to the trigger"),
    (await dialog.count()) === 0 && (await onTrigger()),
  );

  // A controlled host that closes the menu well after the dialog has opened.
  for (const query of ["late", "late&slow"]) {
    await reset();
    await page.goto(`${page.url()}&${query}`, { waitUntil: "networkidle" });
    await trigger.focus();
    await page.keyboard.press("ArrowDown");
    await page.getByRole("menuitem", { name: "Delete", exact: true }).waitFor();
    await settle(page);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await dialog.waitFor();
    check(name(`${query}: menu is still open behind the dialog`), (await menu.count()) === 1);
    await page.locator('[role="menu"]').waitFor({ state: "detached" });
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await settle(page);
    check(
      name(`${query}: cancelled AlertDialog returns to the trigger`),
      (await dialog.count()) === 0 && (await onTrigger()),
    );
  }

  await reset();
  await page.keyboard.press("ArrowDown");
  await settle(page);
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowRight");
  await settle(page);
  check(name("flyout takes focus"), await onItem("Archive"));
  await page.keyboard.press("Enter");
  await settle(page);
  check(
    name("flyout action returns to the root trigger"),
    (await menu.count()) === 0 && (await onTrigger()),
  );

  await reset();
  await page.keyboard.press("ArrowDown");
  await settle(page);
  // An input-like target would hide WebKit's no-focus-on-click buttons; focusing
  // is a platform choice there, so only Chromium asserts the pressed button.
  const elsewhere = page.getByRole("button", { name: "Elsewhere", exact: true });
  await elsewhere.click();
  await settle(page);
  if (page.context().browser()?.browserType().name() === "chromium") {
    check(
      name("a pressed control keeps focus"),
      (await menu.count()) === 0 &&
        (await elsewhere.evaluate((node) => node === document.activeElement)),
    );
  }

  await reset();
  await page.keyboard.press("ArrowDown");
  await settle(page);
  await page.mouse.click(600, 380);
  await settle(page);
  check(
    name("a press on empty space returns to the trigger"),
    (await menu.count()) === 0 && (await onTrigger()),
  );
}

async function runMenubar(page: Page, origin: string, framework: string): Promise<void> {
  const name = (claim: string) => `${framework} menubar: ${claim}`;
  const trigger = (label: string) => page.getByRole("menuitem", { name: label, exact: true });
  const focused = (label: string) =>
    trigger(label).evaluate((node) => node === document.activeElement);
  const closedOn = async (label: string) =>
    (await page.getByRole("menu").count()) === 0 && (await focused(label));
  const press = async (key: string) => {
    await page.keyboard.press(key);
    await settle(page);
  };
  const reset = async (query = "") => {
    await page.goto(`${origin}/?framework=${framework}&menubar${query}`, {
      waitUntil: "networkidle",
    });
    await settle(page);
  };

  for (const prop of ["value", "defaultValue"]) {
    await reset(`&open=${prop}`);
    check(name(`mounted with ${prop} takes focus`), await focused("New"));
    await press("Escape");
    check(
      name(`Escape after mounting with ${prop} returns to the trigger`),
      await closedOn("File"),
    );
  }

  for (const key of ["Enter", "Space", "ArrowDown"]) {
    await reset();
    await trigger("File").focus();
    await press(key);
    check(name(`${key} opens on the first item`), await focused("New"));
    await press("Escape");
    check(name(`Escape after ${key} returns to the trigger`), await closedOn("File"));
  }

  await reset();
  await trigger("Edit").click();
  await settle(page);
  check(name("click skips a disabled first item"), await focused("Redo"));
  await reset();
  await trigger("File").click();
  await settle(page);
  check(name("click opens on the first item"), await focused("New"));
  await trigger("Edit").hover();
  await settle(page);
  check(name("hovering to the next menu takes its first enabled item"), await focused("Redo"));
  await trigger("File").hover();
  await settle(page);
  check(name("hovering back takes that menu's first item"), await focused("New"));
  await press("ArrowRight");
  {
    check(name("ArrowRight moves to the next menu"), await focused("Redo"));
    await press("ArrowLeft");
    check(name("ArrowLeft moves to the previous menu"), await focused("New"));
    await press("ArrowRight");
    await press("Escape");
    check(name("Escape returns to the current menu's trigger"), await closedOn("Edit"));
  }

  await reset();
  await trigger("File").click();
  await settle(page);
  await trigger("File").click();
  await settle(page);
  check(name("click on the open trigger closes"), (await page.getByRole("menu").count()) === 0);
}

async function runListCard(page: Page, origin: string, framework: string): Promise<void> {
  const name = (claim: string) => `${framework} list-card: ${claim}`;
  const trigger = page.getByRole("button", { name: "Clip actions", exact: true });
  const menu = page.getByRole("menu");
  const onTrigger = () => trigger.evaluate((node) => node === document.activeElement);
  const onItem = (label: string) =>
    page
      .getByRole("menuitem", { name: label, exact: true })
      .evaluate((node) => node === document.activeElement);
  const reset = async () => {
    await page.goto(`${origin}/?framework=${framework}&list-card`, { waitUntil: "networkidle" });
    await trigger.focus();
  };

  await reset();
  check(
    name("leading trigger exposes aria-haspopup and collapsed aria-expanded"),
    (await trigger.getAttribute("aria-haspopup")) === "menu" &&
      (await trigger.getAttribute("aria-expanded")) === "false",
  );

  await trigger.click();
  await settle(page);
  check(
    name("opening skips disabled first item and sets aria-expanded"),
    (await trigger.getAttribute("aria-expanded")) === "true" && (await onItem("Rename")),
  );

  await page.keyboard.press("Escape");
  await settle(page);
  check(
    name("Escape returns focus to leading trigger"),
    (await menu.count()) === 0 &&
      (await trigger.getAttribute("aria-expanded")) === "false" &&
      (await onTrigger()),
  );

  await reset();
  await trigger.click();
  await settle(page);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await dialog.waitFor();
  await settle(page);
  check(
    name("AlertDialog takes focus"),
    (await menu.count()) === 0 &&
      (await dialog.evaluate((node) => node.contains(document.activeElement))),
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await settle(page);
  check(
    name("cancelled AlertDialog returns focus to leading trigger"),
    (await dialog.count()) === 0 && (await onTrigger()),
  );
}

await withFixture(import.meta.url, async (origin) => {
  for (const [, browserType] of selectedEngines()) {
    await withBrowser(browserType, async (browser) => {
      const page = await browser.newPage({ viewport: { width: 720, height: 420 } });
      page.setDefaultTimeout(5000);
      for (const framework of ["svelte", "react"]) {
        for (const mode of ["default", "interactive"]) {
          await run(page, origin, framework, mode);
        }
        await runMenubar(page, origin, framework);
        await runListCard(page, origin, framework);
      }
    });
  }
});

finish("menu focus return");
