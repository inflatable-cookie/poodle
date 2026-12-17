import { check, finish, selectedEngines, withBrowser, withFixture } from "../browser-probe";

await withFixture(import.meta.url, async (origin) => {
  for (const [engine, browserType] of selectedEngines()) {
    await withBrowser(browserType, async (browser) => {
      const page = await browser.newPage();
      await page.goto(origin);
      for (const width of [1280, 1440, 1728]) {
        await page.setViewportSize({ width, height: 900 });
        for (const framework of ["svelte", "react"]) {
          const cards = page.locator(`#${framework}-mount .poodle-list-card`);
          await cards.nth(3).waitFor();
          const results = await cards.evaluateAll((elements) =>
            elements.map((card) => {
              const title = card.querySelector<HTMLElement>(".poodle-list-card__title");
              const group = card.querySelector(".poodle-list-card__badges");
              const badges = [...card.querySelectorAll<HTMLElement>(".poodle-pill")];
              const firstBadge = badges[0];
              if (!title || !group || !firstBadge) {
                throw new Error("Missing title or badges in ListCard fixture");
              }

              const titleBox = title.getBoundingClientRect();
              const groupBox = group.getBoundingClientRect();
              const cardBox = card.getBoundingClientRect();
              const badgeBoxes = badges.map((badge) => badge.getBoundingClientRect());
              const firstBadgeBottom = firstBadge.getBoundingClientRect().bottom;
              return {
                title: title.textContent,
                titleWidth: titleBox.width,
                badgesBelowTitle: groupBox.top >= titleBox.bottom,
                badgesWrap: badgeBoxes.some((box) => box.top >= firstBadgeBottom),
                staysInside: badgeBoxes.every(
                  ({ left, right }) => left >= cardBox.left && right <= cardBox.right,
                ),
                labelsFit: badges.every((badge) => badge.scrollWidth <= badge.clientWidth + 1),
              };
            }),
          );

          for (const [index, result] of results.entries()) {
            const label = `${engine} ${framework} ${width}px · ${result.title}`;
            const crowded = index > 0;
            check(`${label} keeps a readable title`, result.titleWidth >= 40);
            check(`${label} positions badges`, result.badgesBelowTitle === crowded);
            check(`${label} wraps badges as needed`, result.badgesWrap === crowded);
            check(
              `${label} contains all badges and labels`,
              result.staysInside && result.labelsFit,
            );
          }
        }
        const pageFits = await page.evaluate(
          () => document.documentElement.scrollWidth === document.documentElement.clientWidth,
        );
        check(`${engine} ${width}px grid fits the viewport`, pageFits);
      }
    });
  }
});

finish("ListCard overflow");
