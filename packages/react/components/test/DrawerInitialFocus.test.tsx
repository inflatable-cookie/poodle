import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Drawer } from "../src/Drawer";

afterEach(cleanup);

describe("Drawer initial focus (react)", () => {
  it("focuses the first focusable control", () => {
    render(
      <Drawer open title="Settings">
        <button type="button" data-testid="first-control">
          First
        </button>
        <button type="button" data-testid="second-control">
          Second
        </button>
      </Drawer>,
    );
    expect(document.activeElement).toBe(document.querySelector('[data-testid="first-control"]'));
  });

  it("focuses the surface when there is no focusable control", () => {
    render(
      <Drawer open title="Settings">
        <p>No focusable controls</p>
      </Drawer>,
    );
    expect(document.activeElement).toBe(document.querySelector(".poodle-drawer__surface"));
  });

  it("does not move focus that is already inside the surface", () => {
    render(
      <Drawer open title="Settings">
        <button type="button" data-testid="first-control">
          First
        </button>
        <input
          data-testid="already-focused"
          type="text"
          ref={(node) => {
            if (node) node.focus();
          }}
        />
      </Drawer>,
    );
    expect(document.activeElement).toBe(document.querySelector('[data-testid="already-focused"]'));
  });
});
