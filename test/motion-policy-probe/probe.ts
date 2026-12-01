/**
 * Headless Chromium + WebKit proof for g16.034 shared motion policy.
 *
 *   bun test/motion-policy-probe/probe.ts --browser=chromium
 *   bun test/motion-policy-probe/probe.ts --browser=webkit
 */
import type { Page } from "playwright";

import { check, finish, frames, selectedEngines, withBrowser, withFixture } from "../browser-probe";

const engines = selectedEngines();

async function runFramework(page: Page, framework: string, browserName: string): Promise<void> {
  console.log(`\n${browserName} / ${framework}`);
  const section = `[data-framework="${framework}"]`;

  await page.waitForSelector(`${section} [data-case="disclosure"] [data-motion-ready="true"]`);
  const beforeClose = await page.evaluate((sel) => {
    const host = document.querySelector<HTMLElement>(sel);
    if (!host) {
      throw new Error("Missing fixture element: host");
    }
    const clip = host.querySelector<HTMLElement>(".poodle-collapsible__content-clip");
    if (!clip) {
      throw new Error("Missing fixture element: clip");
    }
    const content = host.querySelector<HTMLElement>(".poodle-collapsible__content");
    if (!content) {
      throw new Error("Missing fixture element: content");
    }
    return {
      clipHeight: clip.getBoundingClientRect().height,
      hidden: content.hasAttribute("hidden"),
    };
  }, `${section} [data-case="disclosure"]`);
  check(
    `${framework} open disclosure occupies layout`,
    beforeClose.clipHeight > 8 && !beforeClose.hidden,
    `h=${beforeClose.clipHeight.toFixed(1)} hidden=${beforeClose.hidden}`,
  );

  await page.click(`${section} [data-case="disclosure"] .poodle-collapsible__trigger`);
  const closing = await page.evaluate((sel) => {
    const host = document.querySelector<HTMLElement>(sel);
    if (!host) {
      throw new Error("Missing fixture element: host");
    }
    const clip = host.querySelector<HTMLElement>(".poodle-collapsible__content-clip");
    if (!clip) {
      throw new Error("Missing fixture element: clip");
    }
    const content = host.querySelector<HTMLElement>(".poodle-collapsible__content");
    if (!content) {
      throw new Error("Missing fixture element: content");
    }
    return {
      clipHeight: clip.getBoundingClientRect().height,
      hidden: content.hasAttribute("hidden"),
      inert: content.hasAttribute("inert"),
    };
  }, `${section} [data-case="disclosure"]`);
  check(
    `${framework} closing disclosure stays in layout and is inert`,
    closing.clipHeight > 0 && !closing.hidden && closing.inert,
    `h=${closing.clipHeight.toFixed(1)} hidden=${closing.hidden} inert=${closing.inert}`,
  );

  const resize = await page.locator(`${section} [data-case="tabs"]`).evaluate(async (host) => {
    const indicator = host.querySelector(".poodle-tabs__indicator");
    const selected = host.querySelector('[role="tab"][aria-selected="true"]');
    if (!host || !indicator || !selected) {
      throw new Error("missing indicator or selected tab");
    }

    const widthBefore = indicator.getBoundingClientRect().width;
    const transitions: Array<string> = [];
    const recordTransition = (event: Event) => {
      if ("propertyName" in event && typeof event.propertyName === "string") {
        transitions.push(event.propertyName);
      }
    };
    indicator.addEventListener("transitionrun", recordTransition);
    try {
      host.style.width = "8rem";
      // Give ResizeObserver and the renderer time to commit the new geometry.
      // transitionrun records even a transition that ends before we measure.
      for (let frame = 0; frame < 4; frame += 1) {
        await new Promise((resolve) => {
          requestAnimationFrame(resolve);
        });
      }
      const indicatorBox = indicator.getBoundingClientRect();
      const tabBox = selected.getBoundingClientRect();
      return {
        widthBefore,
        widthAfter: indicatorBox.width,
        leftAfter: indicatorBox.left,
        tabWidth: tabBox.width,
        tabLeft: tabBox.left,
        transitions,
        activeAnimations: indicator.getAnimations().length,
      };
    } finally {
      indicator.removeEventListener("transitionrun", recordTransition);
    }
  });
  check(`${framework} underline indicator paints`, resize.widthBefore > 8);
  check(
    `${framework} tabs indicator snaps on resize`,
    Math.abs(resize.widthAfter - resize.widthBefore) > 1 &&
      Math.abs(resize.widthAfter - resize.tabWidth) < 1 &&
      Math.abs(resize.leftAfter - resize.tabLeft) < 1 &&
      resize.transitions.length === 0 &&
      resize.activeAnimations === 0,
    JSON.stringify(resize),
  );

  const liveBefore = await page.evaluate((sel) => {
    const toasts = [...document.querySelectorAll<HTMLElement>(`${sel} .poodle-toast`)].map(
      (node) => {
        const toast = node;
        return {
          id: toast.querySelector("strong")?.textContent,
          phase: toast.dataset.motion,
          live: toast.getAttribute("aria-live"),
        };
      },
    );
    return toasts;
  }, `${section} [data-case="toast"]`);
  check(
    `${framework} preloaded toasts do not enter`,
    liveBefore.length === 2 && liveBefore.every((toast) => toast.phase === "settled"),
    JSON.stringify(liveBefore),
  );
  check(
    `${framework} danger toast is assertive once`,
    liveBefore.some((toast) => toast.id === "Danger" && toast.live === "assertive"),
    JSON.stringify(liveBefore),
  );

  await page.focus(`${section} [data-case="toast"] [aria-label="Dismiss Danger"]`);
  await page.click(`${section} [data-case="toast"] [aria-label="Dismiss Danger"]`);
  await frames(page, 2);
  const afterDismiss = await page.evaluate((sel) => {
    const toasts = [...document.querySelectorAll<HTMLElement>(`${sel} .poodle-toast`)].map(
      (node) => {
        const toast = node;
        return {
          id: toast.querySelector("strong")?.textContent,
          phase: toast.dataset.motion,
          live: toast.getAttribute("aria-live"),
          hidden: toast.getAttribute("aria-hidden"),
        };
      },
    );
    return {
      toasts,
      active: document.activeElement?.getAttribute("aria-label") ?? null,
    };
  }, `${section} [data-case="toast"]`);
  const exiting = afterDismiss.toasts.find((toast) => toast.phase === "exit");
  check(
    `${framework} exit remnant is inert to live region`,
    Boolean(exiting && exiting.hidden === "true" && exiting.live === null),
    JSON.stringify(afterDismiss.toasts),
  );
  check(
    `${framework} focused dismissal moves to remaining toast`,
    afterDismiss.active === "Dismiss Kept",
    `active=${afterDismiss.active}`,
  );

  const reduced = await page.evaluate((sel) => {
    const button = document.querySelector<HTMLElement>(`${sel} .poodle-icon-button`);
    if (!button) {
      throw new Error("Missing fixture element: button");
    }
    return getComputedStyle(button).transitionProperty;
  }, `${section} [data-case="icon-reduced"]`);
  check(
    `${framework} reduced IconButton transitions opacity only`,
    reduced === "opacity",
    `transition-property=${reduced}`,
  );
}

await withFixture(import.meta.url, async (origin) => {
  for (const [browserName, browserType] of engines) {
    await withBrowser(browserType, async (browser) => {
      const page = await browser.newPage({ viewport: { width: 960, height: 720 } });
      await page.goto(`${origin}/`, { waitUntil: "networkidle" });
      await page.waitForSelector('[data-framework="svelte"] .poodle-collapsible');
      await page.waitForSelector('[data-framework="react"] .poodle-collapsible');
      await frames(page, 4);
      await runFramework(page, "svelte", browserName);
      await runFramework(page, "react", browserName);
    });
  }
});

finish("motion-policy probe");
