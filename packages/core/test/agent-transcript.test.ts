import { describe, expect, test } from "bun:test";

import { isPinnedToBottom } from "../src/agent-transcript.ts";

describe("isPinnedToBottom", () => {
  test("defaults the slack threshold to 32 px", () => {
    expect(isPinnedToBottom(668, 1000, 300)).toBe(true);
    expect(isPinnedToBottom(667, 1000, 300)).toBe(false);
  });
});
