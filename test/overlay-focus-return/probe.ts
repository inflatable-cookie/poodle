import { chromium } from "playwright";
import type { Locator, Page } from "playwright";

import { check, finish, settle, withBrowser, withFixture } from "../browser-probe";

interface OverlayRow {
  component: string;
  trigger: string;
  surface: string;
  choose?: [string, ...Array<string>];
  enterSurface?: string;
  dialog?: boolean;
  toggle?: boolean;
  keepsFocus?: boolean;
}

const menuChoice: [string] = ['[role="menuitem"]:has-text("Choose")'];
const calendarDay = (day: string): [string] => ['button[aria-label*="' + day + '"]'];
const picker = (component: string, slug: string, extra: Partial<OverlayRow> = {}): OverlayRow => ({
  component,
  trigger: `.poodle-${slug}__trigger`,
  surface: `.poodle-${slug}__surface`,
  ...extra,
});
const rows: Array<OverlayRow> = [
  { ...picker("Menu", "menu"), surface: '[role="menu"]', choose: menuChoice, dialog: true },
  {
    component: "ContextMenu",
    trigger: ".poodle-context-menu",
    surface: '[role="menu"]',
    choose: menuChoice,
    dialog: true,
    toggle: false,
  },
  {
    component: "ListCard",
    trigger: ".poodle-list-card__leading-button",
    surface: '[role="menu"]',
    choose: menuChoice,
    dialog: true,
  },
  {
    component: "SplitButton",
    trigger: ".poodle-split-button__toggle",
    surface: ".poodle-split-button__menu",
    choose: menuChoice,
    dialog: true,
  },
  {
    ...picker("Menubar", "menubar"),
    surface: ".poodle-menubar__overlay",
    choose: menuChoice,
    dialog: true,
  },
  {
    ...picker("NavigationMenu", "navigation-menu"),
    trigger: ".poodle-navigation-menu__trigger:first-child",
    surface: ".poodle-navigation-menu__viewport",
    enterSurface: "button",
  },
  { ...picker("Popover", "popover"), choose: ['button:has-text("Choose")'], dialog: true },
  {
    component: "Binding",
    trigger: '[data-part="trigger"]',
    surface: '[data-part="surface"]',
    choose: ['button:has-text("Choose")'],
    dialog: true,
  },
  picker("FilterBuilder", "filter-builder", { enterSurface: "select" }),
  picker("OrderBy", "order-by", { enterSurface: "select" }),
  picker("ModelPicker", "model-picker"),
  picker("ThemeSelect", "theme-select", { choose: ['[role="option"]:has-text("Date")'] }),
  picker("RefSelect", "ref-select", { choose: ['[role="option"]:has-text("Date")'] }),
  { ...picker("Select", "select"), surface: ".poodle-select__listbox", keepsFocus: true },
  picker("ColorPicker", "color-picker", { enterSurface: 'input[aria-label="Hex color"]' }),
  picker("DatePicker", "date-picker", {
    enterSurface: "button:enabled",
    choose: calendarDay("Mar 16, 2026"),
  }),
  picker("DateRangePicker", "date-range-picker", {
    enterSurface: "button:enabled",
    choose: [...calendarDay("Mar 16, 2026"), ...calendarDay("Mar 17, 2026")],
  }),
  picker("DateTimePicker", "date-time-picker", { enterSurface: "button:enabled" }),
  picker("DateTimeRangePicker", "date-time-range-picker", { enterSurface: "button:enabled" }),
  picker("DateTimeZonePicker", "date-time-zone-picker", { enterSurface: "button:enabled" }),
];

const focused = (locator: Locator) => locator.evaluate((node) => node === document.activeElement);

async function runAdapter(page: Page, origin: string, framework: string): Promise<void> {
  const elsewhere = page.locator("#elsewhere");

  for (const row of rows) {
    const trigger = page.locator(row.trigger);
    const surface = page.locator(row.surface);
    const name = (scenario: string) => `${framework} ${row.component} / ${scenario}`;
    const open = async (moveFocus = false) => {
      await page.goto(`${origin}/?framework=${framework}&component=${row.component}`, {
        timeout: 15_000,
      });
      if (moveFocus) {
        await page.getByRole("checkbox").check();
      }
      await trigger.click({ button: row.component === "ContextMenu" ? "right" : "left" });
      await surface.waitFor();
      await settle(page, 16);
      if (row.enterSurface) {
        await surface.locator(row.enterSurface).first().focus();
      }
      check(
        name("open focus"),
        row.keepsFocus
          ? await focused(trigger)
          : await surface.evaluate((node) => node.contains(document.activeElement)),
      );
    };
    const closed = async (scenario: string, target: Locator) => {
      await settle(page, 30);
      const isClosed = (await surface.count()) === 0;
      const actual = await page.evaluate(
        () => document.activeElement?.tagName + "." + document.activeElement?.className,
      );
      check(
        `${name(scenario)} (${isClosed ? "closed" : "open"}, focused ${actual})`,
        isClosed && (await focused(target)),
      );
    };

    try {
      await open();
      await page.keyboard.press("Escape");
      await closed("Escape", trigger);

      await open();
      await elsewhere.click();
      await closed("outside control", elsewhere);

      await open();
      await page.locator("#blank").click();
      await closed("empty space", row.keepsFocus ? page.locator("body") : trigger);

      await open();
      await elsewhere.focus();
      await page.keyboard.press("Escape");
      await closed("application focus on Escape", elsewhere);

      if (row.toggle !== false) {
        await open();
        await trigger.click();
        await closed("toggle", trigger);
      }

      if (row.keepsFocus) {
        await open();
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Enter");
        await closed("choose", trigger);
      }

      if (row.choose) {
        await open();
        for (const selector of row.choose) {
          await surface.locator(selector).click();
        }
        await closed("choose", trigger);
      }

      if (row.dialog) {
        await open();
        await surface
          .getByRole(
            row.component === "Popover" || row.component === "Binding" ? "button" : "menuitem",
            { name: "Dialog", exact: true },
          )
          .click();
        const dialog = page.getByRole("alertdialog");
        await dialog.waitFor();
        await surface.waitFor({ state: "detached" });
        await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
        await dialog.waitFor({ state: "detached" });
        await closed("dialog return", trigger);
      }

      if (row.component === "SplitButton") {
        await open();
        const choose = surface.getByRole("menuitem", { name: "Choose", exact: true });
        const dialog = surface.getByRole("menuitem", { name: "Dialog", exact: true });
        await dialog.focus();
        await page.keyboard.press("Home");
        check(name("Home skips disabled"), await focused(choose));
        await choose.focus();
        await page.keyboard.press("End");
        check(name("End skips disabled"), await focused(dialog));
      }

      if (
        row.choose &&
        [
          "Menu",
          "ListCard",
          "Popover",
          "Binding",
          "SplitButton",
          "Menubar",
          "ContextMenu",
        ].includes(row.component)
      ) {
        await open(true);
        await surface.locator(row.choose[0]).click();
        await closed("application focus on choose", elsewhere);
      }
    } catch (error) {
      check(`${name("fixture")} ${String(error)}`, false);
    }
  }
}

await withFixture(import.meta.url, async (origin) => {
  await withBrowser(chromium, async (browser) => {
    for (const framework of ["svelte", "react"]) {
      const page = await browser.newPage({ viewport: { width: 900, height: 680 } });
      page.setDefaultTimeout(2000);
      await runAdapter(page, origin, framework);
      await page.close();
    }
  });
});

finish("overlay focus return");
