import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { CommandPalette } from "../src/CommandPalette";
import { Dialog } from "../src/Dialog";
import { Drawer } from "../src/Drawer";

const KINDS = ["Dialog", "Drawer", "CommandPalette"] as const;
type OverlayKind = (typeof KINDS)[number];

interface State {
  first: OverlayKind | null;
  firstOpen: boolean;
  firstModal: boolean;
  second: OverlayKind | null;
  secondOpen: boolean;
  secondModal: boolean;
}

const items = [{ id: "save", title: "Save", group: "File" }];

function Overlay({
  kind,
  open,
  modal,
  label,
}: {
  kind: OverlayKind;
  open: boolean;
  modal: boolean;
  label: string;
}) {
  if (kind === "Dialog") {
    return (
      <Dialog open={open} title={label}>
        <button type="button">{label} inside</button>
      </Dialog>
    );
  }
  if (kind === "Drawer") {
    return (
      <Drawer open={open} modal={modal} title={label}>
        <button type="button">{label} inside</button>
      </Drawer>
    );
  }
  return <CommandPalette open={open} title={label} items={items} />;
}

function Harness(props: State) {
  const { first, firstOpen, firstModal, second, secondOpen, secondModal } = props;
  return (
    <>
      {first ? (
        <Overlay kind={first} open={firstOpen} modal={firstModal} label="First" />
      ) : null}
      {second ? (
        <Overlay kind={second} open={secondOpen} modal={secondModal} label="Second" />
      ) : null}
    </>
  );
}

const settle = () =>
  act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });

afterEach(async () => {
  cleanup();
  await settle();
  document.body.style.overflow = "";
  document.documentElement.style.overflow = "";
});

function mount(initial: Partial<State>) {
  let current: State = {
    first: null,
    firstOpen: true,
    firstModal: true,
    second: null,
    secondOpen: true,
    secondModal: true,
    ...initial,
  };
  const view = render(<Harness {...current} />);
  return {
    async update(next: Partial<State>) {
      current = { ...current, ...next };
      act(() => {
        view.rerender(<Harness {...current} />);
      });
      await settle();
    },
  };
}

describe("overlay body scroll lock (react)", () => {
  for (const first of KINDS) {
    for (const second of KINDS) {
      describe(`${first} + ${second}`, () => {
        it.each(["first", "second"] as const)(
          "keeps the page locked until both close, closing %s first",
          async (closing) => {
            document.body.style.overflow = "scroll";
            document.documentElement.style.overflow = "auto";
            const view = mount({ first, second, firstOpen: true, secondOpen: true });
            await settle();
            expect(document.body.style.overflow).toBe("hidden");
            expect(document.documentElement.style.overflow).toBe("hidden");

            await view.update(closing === "first" ? { firstOpen: false } : { secondOpen: false });
            expect(document.body.style.overflow).toBe("hidden");
            expect(document.documentElement.style.overflow).toBe("hidden");

            await view.update({ firstOpen: false, secondOpen: false });
            expect(document.body.style.overflow).toBe("scroll");
            expect(document.documentElement.style.overflow).toBe("auto");
          },
        );
      });
    }
  }

  it("keeps the lock when one overlay closes as another opens in the same update", async () => {
    document.body.style.overflow = "auto";
    const view = mount({ first: "Dialog", firstOpen: true });
    await settle();
    expect(document.body.style.overflow).toBe("hidden");

    await view.update({ firstOpen: false, second: "Drawer", secondOpen: true });
    expect(document.querySelector(".poodle-drawer")).toBeTruthy();
    expect(document.body.style.overflow).toBe("hidden");

    await view.update({ secondOpen: false });
    expect(document.body.style.overflow).toBe("auto");
  });

  it("keeps the lock when an open overlay unmounts as another opens in the same update", async () => {
    document.body.style.overflow = "scroll";
    const view = mount({ first: "CommandPalette", firstOpen: true });
    await settle();
    expect(document.body.style.overflow).toBe("hidden");

    await view.update({ first: null, second: "Dialog", secondOpen: true });
    expect(document.querySelector(".poodle-dialog")).toBeTruthy();
    expect(document.body.style.overflow).toBe("hidden");

    await view.update({ secondOpen: false });
    expect(document.body.style.overflow).toBe("scroll");
  });

  it.each(KINDS)("releases the lock when %s unmounts while open", async (kind) => {
    document.body.style.overflow = "scroll";
    const view = mount({ first: kind, firstOpen: true });
    await settle();
    expect(document.body.style.overflow).toBe("hidden");

    await view.update({ first: null });
    expect(document.body.style.overflow).toBe("scroll");
  });

  it.each(KINDS)("stays locked when %s unmounts while another overlay is open", async (kind) => {
    const other: OverlayKind = kind === "Drawer" ? "Dialog" : "Drawer";
    document.body.style.overflow = "auto";
    const view = mount({ first: kind, firstOpen: true, second: other, secondOpen: true });
    await settle();
    expect(document.body.style.overflow).toBe("hidden");

    await view.update({ first: null });
    expect(document.body.style.overflow).toBe("hidden");

    await view.update({ secondOpen: false });
    expect(document.body.style.overflow).toBe("auto");
  });

  it("restores inline overflow priority on html and body when the last overlay closes", async () => {
    document.documentElement.style.setProperty("overflow", "auto", "important");
    document.body.style.setProperty("overflow", "scroll", "important");
    const view = mount({ first: "Dialog", firstOpen: true, second: "Drawer", secondOpen: true });
    await settle();
    expect(document.body.style.overflow).toBe("hidden");

    await view.update({ firstOpen: false });
    expect(document.body.style.overflow).toBe("hidden");

    await view.update({ secondOpen: false });
    expect(document.body.style.overflow).toBe("scroll");
    expect(document.body.style.getPropertyPriority("overflow")).toBe("important");
    expect(document.documentElement.style.overflow).toBe("auto");
    expect(document.documentElement.style.getPropertyPriority("overflow")).toBe("important");
  });

  it("does not lock scroll for a non-modal Drawer", async () => {
    document.body.style.overflow = "scroll";
    const view = mount({ first: "Drawer", firstOpen: true, firstModal: false });
    await settle();
    expect(document.body.style.overflow).toBe("scroll");

    await view.update({ firstOpen: false });
    expect(document.body.style.overflow).toBe("scroll");
  });
});
