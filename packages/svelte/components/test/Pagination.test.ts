import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import Pagination from "../src/Pagination.svelte";

describe("Pagination (svelte)", () => {
  it("disables boundary buttons and reports navigation via onPageChange", async () => {
    const onPageChange = vi.fn();
    const first = render(Pagination, {
      props: { currentPage: 1, totalPages: 5, ariaLabel: "Results pagination", onPageChange },
    });
    const prev = first.container.querySelector<HTMLButtonElement>('button[aria-label="Previous page"]')!;
    const next = first.container.querySelector<HTMLButtonElement>('button[aria-label="Next page"]')!;
    expect(prev.disabled).toBe(true);
    expect(next.disabled).toBe(false);

    await fireEvent.click(next);
    expect(onPageChange).toHaveBeenCalledWith(2);

    await fireEvent.click(next);
    expect(onPageChange).toHaveBeenCalledTimes(2);
    expect(onPageChange).toHaveBeenCalledWith(2);

    const last = render(Pagination, {
      props: { currentPage: 5, totalPages: 5, onPageChange },
    });
    const lastNext = last.container.querySelector<HTMLButtonElement>('button[aria-label="Next page"]')!;
    expect(lastNext.disabled).toBe(true);
  });

  it("clamps out-of-range page props into the valid window", () => {
    const { container } = render(Pagination, { props: { currentPage: 99, totalPages: 5 } });
    const current = container.querySelector('.poodle-pagination__button[data-current="true"]')!;
    expect(current.textContent?.trim()).toBe("5");

    const low = render(Pagination, { props: { page: -3, totalPages: 5 } });
    const lowCurrent = low.container.querySelector('.poodle-pagination__button[data-current="true"]')!;
    expect(lowCurrent.textContent?.trim()).toBe("1");
  });

  it("marks the current page and truncates distant ranges with ellipsis", () => {
    const { container } = render(Pagination, {
      props: { currentPage: 5, totalPages: 20, siblingCount: 1, ariaLabel: "Extended pagination" },
    });
    const current = container.querySelector('button[aria-label="Page 5"]')!;
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(current.getAttribute("data-current")).toBe("true");

    const labels = [...container.querySelectorAll<HTMLButtonElement>('.pagination__button, .poodle-pagination__button')]
      .map((button) => button.getAttribute("aria-label"))
      .filter((label) => label?.startsWith("Page "))
      .map((label) => Number(label?.slice(5)));
    expect(labels).toEqual([1, 4, 5, 6, 20]);
    expect(container.querySelectorAll(".poodle-pagination__ellipsis").length).toBe(2);
  });

  it("hides entirely when a single page exists and no limit selector is shown", () => {
    const { container } = render(Pagination, { props: { totalPages: 1, currentPage: 1 } });
    expect(container.querySelector("nav")).toBeNull();

    const withLimit = render(Pagination, {
      props: { totalPages: 1, currentPage: 1, showLimitSelector: true },
    });
    expect(withLimit.container.querySelector("nav")).not.toBeNull();
  });

  it("shows the info row and reports limit changes", async () => {
    const onLimitChange = vi.fn();
    const { container } = render(Pagination, {
      props: {
        page: 3,
        limit: 25,
        total: 248,
        showLimitSelector: true,
        limitOptions: [10, 25, 50, 100],
        onLimitChange,
      },
    });
    expect(container.querySelector(".poodle-pagination__info")?.textContent).toContain("Showing 51 to 75 of 248");

    const select = container.querySelector<HTMLSelectElement>(".poodle-pagination__limit select")!;
    await fireEvent.change(select, { target: { value: "50" } });
    expect(onLimitChange).toHaveBeenCalledWith(50);
  });

  it("routes adjacent moves and jumps through the controller when provided", async () => {
    const goToPage = vi.fn();
    const nextPage = vi.fn();
    const prevPage = vi.fn();
    const onPageChange = vi.fn();
    const controller = {
      currentPage: 3,
      pageSize: 20,
      total: 140,
      totalPages: 7,
      showingFrom: 41,
      showingTo: 60,
      hasPrevPage: true,
      hasNextPage: true,
      prevPage,
      nextPage,
      setPageSize: vi.fn(),
      goToPage,
    };
    const { container } = render(Pagination, {
      props: { controller, variant: "full", ariaLabel: "Full pagination", onPageChange },
    });
    expect(container.querySelector(".poodle-pagination__summary")?.textContent).toContain("Page 3 of 7");

    await fireEvent.click(container.querySelector<HTMLButtonElement>('button[aria-label="Next page"]')!);
    expect(nextPage).toHaveBeenCalledOnce();
    expect(onPageChange).not.toHaveBeenCalled();

    await fireEvent.click(container.querySelector<HTMLButtonElement>('button[aria-label="First page"]')!);
    expect(goToPage).toHaveBeenCalledWith(1);

    await fireEvent.click(container.querySelector<HTMLButtonElement>('button[aria-label="Last page"]')!);
    expect(goToPage).toHaveBeenCalledWith(7);
  });

  it("falls back to onPageChange for non-adjacent jumps without goToPage", async () => {
    const onPageChange = vi.fn();
    const controller = {
      currentPage: 3,
      pageSize: 20,
      total: 100,
      totalPages: 5,
      showingFrom: 41,
      showingTo: 60,
      hasPrevPage: true,
      hasNextPage: true,
      prevPage: vi.fn(),
      nextPage: vi.fn(),
      setPageSize: vi.fn(),
    };
    const { container } = render(Pagination, {
      props: { controller, onPageChange },
    });
    const page5 = container.querySelector<HTMLButtonElement>('button[aria-label="Page 5"]')!;
    await fireEvent.click(page5);
    expect(onPageChange).toHaveBeenCalledWith(5);
  });

  it("shows the simple item-range summary", () => {
    const { container } = render(Pagination, {
      props: { page: 3, limit: 25, total: 248, variant: "simple" },
    });
    const summary = container.querySelector(".poodle-pagination__summary")?.textContent ?? "";
    expect(summary).toContain("51–75");
    expect(summary).toContain("of 248");
  });

  it("disables page buttons and the limit selector while loading", () => {
    const { container } = render(Pagination, {
      props: {
        currentPage: 2,
        totalPages: 5,
        showLimitSelector: true,
        limitOptions: [10, 25, 50],
        loading: true,
      },
    });
    const next = container.querySelector<HTMLButtonElement>('button[aria-label="Next page"]')!;
    const page = container.querySelector<HTMLButtonElement>('button[aria-label="Page 3"]')!;
    const select = container.querySelector<HTMLSelectElement>(".poodle-pagination__limit select")!;
    expect(next.disabled).toBe(true);
    expect(page.disabled).toBe(true);
    expect(select.disabled).toBe(true);
    expect(container.querySelector(".poodle-pagination--loading")).not.toBeNull();
  });

  it("does not scroll after unmount or after a newer controller request supersedes it", async () => {
    const scrollParent = document.createElement("div");
    scrollParent.style.overflowY = "auto";
    Object.defineProperty(scrollParent, "scrollHeight", { value: 500, configurable: true });
    Object.defineProperty(scrollParent, "clientHeight", { value: 100, configurable: true });
    const scrollTo = vi.fn();
    scrollParent.scrollTo = scrollTo;
    const target = document.createElement("div");
    target.getBoundingClientRect = () => ({ top: 200 }) as DOMRect;
    scrollParent.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
    scrollParent.appendChild(target);
    document.body.appendChild(scrollParent);

    try {
      const resolvers: Array<() => void> = [];
      let rejectLimit!: (reason?: unknown) => void;
      const controller = {
        currentPage: 2,
        pageSize: 20,
        total: 100,
        totalPages: 5,
        showingFrom: 21,
        showingTo: 40,
        hasPrevPage: true,
        hasNextPage: true,
        prevPage: () => new Promise<void>((resolve) => resolvers.push(resolve)),
        nextPage: () => new Promise<void>((resolve) => resolvers.push(resolve)),
        setPageSize: () => new Promise<void>((_resolve, reject) => (rejectLimit = reject)),
      };

      const view = render(Pagination, {
        props: {
          controller,
          scrollTarget: target,
          showLimitSelector: true,
          limitOptions: [10, 20, 50],
        },
      });
      await fireEvent.click(view.container.querySelector<HTMLButtonElement>('button[aria-label="Previous page"]')!);
      await fireEvent.click(view.container.querySelector<HTMLButtonElement>('button[aria-label="Next page"]')!);
      resolvers[0]!();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(scrollTo).not.toHaveBeenCalled();

      view.unmount();
      resolvers[1]!();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(scrollTo).not.toHaveBeenCalled();

      const rejectView = render(Pagination, {
        props: {
          controller,
          scrollTarget: target,
          showLimitSelector: true,
          limitOptions: [10, 20, 50],
        },
      });
      const unhandled: unknown[] = [];
      const onUnhandled = (reason: unknown) => {
        unhandled.push(reason);
      };
      process.once("unhandledRejection", onUnhandled);
      await fireEvent.change(rejectView.container.querySelector<HTMLSelectElement>(".poodle-pagination__limit select")!, {
        target: { value: "50" },
      });
      rejectView.unmount();
      rejectLimit(new Error("limit failed"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      process.off("unhandledRejection", onUnhandled);
      expect(unhandled).toHaveLength(1);
      expect(scrollTo).not.toHaveBeenCalled();
    } finally {
      scrollParent.remove();
    }
  });
});
