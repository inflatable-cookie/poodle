import { chromium } from "playwright";
import { check, finish, withFixture, withBrowser } from "../browser-probe";
await withFixture(import.meta.url, (url) =>
  withBrowser(chromium, async (browser) => {
    for (const framework of ["svelte", "react"]) {
      for (const mode of ["text", "plain", "effect"]) {
        const page = await browser.newPage();
        const events: Array<string> = [];
        page.on("console", (m) => {
          if (m.text().startsWith("target ")) {
            events.push(m.text());
          }
        });
        await page.goto(url + (framework === "react" ? "#react" : ""));
        const trigger = page.getByRole("button", { name: mode, exact: true });
        await trigger.click();
        await page.waitForTimeout(200);
        check(
          `${framework} ${mode} keeps target focus`,
          await page.getByLabel("target").evaluate((el) => el === document.activeElement),
        );
        if (framework === "svelte" && mode === "effect") {
          check(
            "effect fires one focus and no blur",
            events.join(",") === "target focus",
            events.join(","),
          );
        }
        await page.keyboard.press("Escape");
        await page.waitForTimeout(100);
        check(
          `${framework} ${mode} returns to trigger`,
          await trigger.evaluate((el) => el === document.activeElement),
        );
        await page.close();
      }
    }
  }),
);
finish("dialog-focus");
