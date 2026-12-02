import { afterEach, describe, expect, test } from "bun:test";

import {
  cancelWebMotion,
  liveWebMotionCount,
  nextToastVisuals,
  playClippedHeight,
  playWebAnimation,
  tabIndicatorBox,
} from "../src/dom/motion-runtime";
import {
  createMotionTrace,
  liveClockCount,
  MOTION_DURATION_MS,
  MOTION_ROLE,
  motionKey,
  type MotionIntent,
} from "../src/motion-policy";

afterEach(() => {
  cancelWebMotion();
});

type Hold = {
  cancel: () => void;
  finish: () => void;
};

function fakeElement(onCreate: (hold: Hold) => void): HTMLElement {
  const element = {
    style: {} as CSSStyleDeclaration,
    scrollHeight: 80,
    animate() {
      let settled = false;
      let resolve!: (value: unknown) => void;
      let reject!: (reason?: unknown) => void;
      const finished = new Promise((res, fail) => {
        resolve = res;
        reject = fail;
      });
      const hold: Hold = {
        cancel() {
          if (settled) {
            return;
          }
          settled = true;
          reject(new DOMException("The user aborted a request.", "AbortError"));
        },
        finish() {
          if (settled) {
            return;
          }
          settled = true;
          resolve(undefined);
        },
      };
      onCreate(hold);
      return { cancel: () => hold.cancel(), finished };
    },
  };
  return element as unknown as HTMLElement;
}

describe("web motion runtime", () => {
  test("replacing a key does not let the cancelled promise drop the new handle", async () => {
    const holds: Hold[] = [];
    const element = fakeElement((hold) => holds.push(hold));
    const intent: MotionIntent = {
      owner: "owner",
      role: MOTION_ROLE.toastEnter,
      channel: "item",
      target: "enter",
      properties: ["opacity"],
      durationMs: MOTION_DURATION_MS.standard,
      reducedOpacity: true,
    };
    playWebAnimation(createMotionTrace("full"), { ...intent }, element, [{ opacity: 0 }, { opacity: 1 }]);
    expect(liveWebMotionCount()).toBe(1);
    playWebAnimation(
      createMotionTrace("full"),
      { ...intent, target: "enter-again" },
      element,
      [{ opacity: 1 }, { opacity: 0 }],
    );
    expect(liveWebMotionCount()).toBe(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(liveWebMotionCount()).toBe(1);
    holds.at(-1)?.finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(liveWebMotionCount()).toBe(0);
  });

  test("clipped height retains the same owner clock across calls", () => {
    const holds: Hold[] = [];
    const element = fakeElement((hold) => holds.push(hold));
    const open = playClippedHeight(element, {
      owner: "panel",
      open: true,
      policy: "full",
      initial: false,
    });
    expect(open.schedule).toBe(true);
    expect(liveWebMotionCount()).toBe(1);
    const again = playClippedHeight(element, {
      owner: "panel",
      open: true,
      policy: "full",
      initial: false,
    });
    expect(again.interruption).toBe("inert");
    expect(liveWebMotionCount()).toBe(1);
  });

  test("natural clipped-height completion removes the exact live handle", async () => {
    const holds: Hold[] = [];
    const element = fakeElement((hold) => holds.push(hold));
    let completion: string | undefined;
    const decision = playClippedHeight(element, {
      owner: "panel",
      open: true,
      policy: "full",
      initial: false,
      onComplete: (status) => {
        completion = status;
      },
    });

    expect(decision.schedule).toBe(true);
    expect(liveWebMotionCount()).toBe(1);
    holds[0]?.finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(completion).toBe("finish");
    expect(liveWebMotionCount()).toBe(0);
    expect(element.style.height).toBe("");
  });

  test("finished open animation releases its forwards fill so the panel settles to auto height", async () => {
    // Regression for poodle#130: the open target measured 0px while the
    // content was still hidden, and the finished animation kept pinning that
    // height through `fill: "forwards"` after settle() cleared the inline
    // style. The fake below is faithful where it matters: finishing applies
    // the endpoint fill, and cancel() releases it even after finish.
    let fill: string | null = null;
    let finishAnimation!: () => void;
    const element = {
      style: {} as CSSStyleDeclaration,
      scrollHeight: 0,
      animate(keyframes: Keyframe[]) {
        let settled = false;
        let resolve!: (value: unknown) => void;
        let reject!: (reason?: unknown) => void;
        const finished = new Promise((res, fail) => {
          resolve = res;
          reject = fail;
        });
        finishAnimation = () => {
          if (settled) {
            return;
          }
          settled = true;
          const endpoint = keyframes.at(-1) as { height?: unknown } | undefined;
          fill = typeof endpoint?.height === "string" ? endpoint.height : null;
          resolve(undefined);
        };
        return {
          cancel() {
            fill = null;
            if (settled) {
              return;
            }
            settled = true;
            reject(new DOMException("The user aborted a request.", "AbortError"));
          },
          finished,
        };
      },
    } as unknown as HTMLElement;
    const decision = playClippedHeight(element, {
      owner: "panel",
      open: true,
      policy: "full",
      initial: false,
    });
    expect(decision.schedule).toBe(true);
    finishAnimation();
    await Promise.resolve();
    await Promise.resolve();
    expect(element.style.height).toBe("");
    expect(fill).toBeNull();
  });

  test("unsupported WAAPI paints the endpoint without retaining a clock", () => {
    const element = { style: {} as CSSStyleDeclaration } as unknown as HTMLElement;
    const trace = createMotionTrace("full");
    const decision = playWebAnimation(
      trace,
      {
        owner: "owner",
        role: MOTION_ROLE.toastEnter,
        channel: "item",
        target: "enter",
        properties: ["opacity"],
        durationMs: MOTION_DURATION_MS.standard,
        reducedOpacity: true,
      },
      element,
      [{ opacity: 0 }, { opacity: 1 }],
    );
    expect(decision.schedule).toBe(false);
    expect(decision.paintEndpoint).toBe(true);
    expect(liveClockCount(trace)).toBe(0);
    expect(liveWebMotionCount()).toBe(0);
  });

  test("cancelling a handle cannot erase a synchronous replacement", () => {
    const holds: Hold[] = [];
    const element = fakeElement((hold) => holds.push(hold));
    const intent: MotionIntent = {
      owner: "owner",
      role: MOTION_ROLE.toastEnter,
      channel: "item",
      target: "enter",
      properties: ["opacity"],
      durationMs: MOTION_DURATION_MS.standard,
      reducedOpacity: true,
    };
    const replacementTrace = createMotionTrace("full");
    let replaced = false;
    playWebAnimation(
      createMotionTrace("full"),
      intent,
      element,
      [{ opacity: 0 }, { opacity: 1 }],
      "ease-out",
      (status) => {
        if (status === "cancel" && !replaced) {
          replaced = true;
          playWebAnimation(
            replacementTrace,
            { ...intent, target: "replacement" },
            element,
            [{ opacity: 1 }, { opacity: 0 }],
          );
        }
      },
    );

    cancelWebMotion(motionKey(intent.owner, intent.role, intent.channel));
    expect(liveWebMotionCount()).toBe(1);
    holds.at(-1)?.finish();
  });
});

function measuredElement(
  rect: Pick<DOMRect, "left" | "top" | "width" | "height">,
  scroll: { left?: number; top?: number } = {},
): HTMLElement {
  return {
    scrollLeft: scroll.left ?? 0,
    scrollTop: scroll.top ?? 0,
    getBoundingClientRect: () => rect as DOMRect,
  } as unknown as HTMLElement;
}

describe("tabs indicator content-space geometry", () => {
  test("selection while manually scrolled keeps the horizontal underline on the selected tab", () => {
    const list = measuredElement(
      { left: 40, top: 12, width: 240, height: 36 },
      { left: 120 },
    );
    const selected = measuredElement({ left: 180, top: 12, width: 72, height: 36 });

    expect(tabIndicatorBox(list, selected, "horizontal")).toEqual({
      left: 260,
      top: 34,
      width: 72,
      height: 2,
    });
  });

  test("programmatic reveal before measurement uses the revealed content offset", () => {
    const list = measuredElement(
      { left: 20, top: 8, width: 200, height: 32 },
      { left: 180 },
    );
    const revealed = measuredElement({ left: 170, top: 8, width: 90, height: 32 });

    expect(tabIndicatorBox(list, revealed, "horizontal")?.left).toBe(330);
  });

  test("remeasurement while vertically scrolled remains in list content coordinates", () => {
    const list = measuredElement(
      { left: 10, top: 30, width: 110, height: 220 },
      { top: 96 },
    );
    const selected = measuredElement({ left: 10, top: 134, width: 110, height: 40 });
    expect(tabIndicatorBox(list, selected, "vertical")).toEqual({
      left: 108,
      top: 200,
      width: 2,
      height: 40,
    });

    list.scrollTop = 128;
    const reflowed = measuredElement({ left: 10, top: 102, width: 110, height: 48 });
    expect(tabIndicatorBox(list, reflowed, "vertical")).toEqual({
      left: 108,
      top: 200,
      width: 2,
      height: 48,
    });
  });
});

describe("nextToastVisuals", () => {
  test("preloaded ids paint settled", () => {
    expect(nextToastVisuals([], ["save"], true)).toEqual([{ id: "save", phase: "settled" }]);
  });

  test("same-id replacement keeps the live phase", () => {
    const previous = [{ id: "job", phase: "settled" as const }];
    expect(nextToastVisuals(previous, ["job"], false)).toEqual([{ id: "job", phase: "settled" }]);
  });

  test("a new id enters; a departing id exits", () => {
    const previous = [{ id: "keep", phase: "settled" as const }, { id: "old", phase: "settled" as const }];
    expect(nextToastVisuals(previous, ["keep", "fresh"], false)).toEqual([
      { id: "keep", phase: "settled" },
      { id: "fresh", phase: "enter" },
      { id: "old", phase: "exit" },
    ]);
  });
});
