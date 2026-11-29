/**
 * Cross-runtime update-status conformance: runs the shared vectors in
 * packages/contracts/headless/vectors/update.json against the TypeScript core.
 * The Rust mirror runs the same vectors (tests/update_conformance.rs).
 *
 * Covers the display copy, tones, actions and notices of `updateStatusView`,
 * and the message and retry rule of every `UpdateRejectionCode`, so a rename on
 * either side fails here or on the Rust side.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  updateDownloadLabel,
  updateRejectionMessage,
  updateRejectionRetry,
  updateStatusView,
  type UpdateRejectionCode,
  type UpdateStatusAction,
  type UpdateStatusInput,
} from "../src/update";

interface ViewVector {
  id: string;
  input: UpdateStatusInput;
  expect: {
    state: string;
    tone: string;
    title: string;
    body: string | null;
    actions: string[];
    notice: { tone: string; message: string; retry: string | null } | null;
  };
}

interface RejectionVector {
  code: UpdateRejectionCode;
  message: string;
  retry: string | null;
}

interface DownloadLabelVector {
  id: string;
  fraction: number | "NaN" | "Infinity" | "-Infinity" | null;
  expect: string;
}

const vectors = JSON.parse(
  readFileSync(
    join(import.meta.dir, "..", "..", "contracts", "headless", "vectors", "update.json"),
    "utf8",
  ),
) as {
  views: ViewVector[];
  rejections: RejectionVector[];
  downloadLabels: DownloadLabelVector[];
};

const parseDownloadFraction = (fraction: DownloadLabelVector["fraction"]): number | null => {
  if (fraction === "NaN") return Number.NaN;
  if (fraction === "Infinity") return Number.POSITIVE_INFINITY;
  if (fraction === "-Infinity") return Number.NEGATIVE_INFINITY;
  return fraction;
};

const actionType = (action: UpdateStatusAction): string => action.type;

describe("update status view (shared vectors)", () => {
  for (const vector of vectors.views) {
    test(vector.id, () => {
      const view = updateStatusView(vector.input);
      expect(view.state).toBe(vector.expect.state as typeof view.state);
      expect(view.tone).toBe(vector.expect.tone as typeof view.tone);
      expect(view.title).toBe(vector.expect.title);
      expect(view.body).toBe(vector.expect.body);
      expect(view.actions.map(actionType)).toEqual(vector.expect.actions);
      if (vector.expect.notice === null) {
        expect(view.notice).toBeNull();
      } else {
        expect(view.notice).not.toBeNull();
        expect(view.notice?.tone).toBe(vector.expect.notice.tone as "neutral" | "danger");
        expect(view.notice?.message).toBe(vector.expect.notice.message);
        expect(view.notice?.retry ? actionType(view.notice.retry) : null).toBe(
          vector.expect.notice.retry,
        );
      }
    });
  }
});

describe("update rejections (shared vectors)", () => {
  for (const vector of vectors.rejections) {
    test(`${vector.code}: message and retry`, () => {
      expect(updateRejectionMessage(vector.code)).toBe(vector.message);
      const retry = updateRejectionRetry(vector.code);
      expect(retry ? actionType(retry) : null).toBe(vector.retry);
    });
  }

  test("every rejection code in the vector is one the core knows", () => {
    const knownCodes: Record<UpdateRejectionCode, true> = {
      staleAuthority: true,
      noOffer: true,
      unavailable: true,
      channelMismatch: true,
      unreachable: true,
      signatureRejected: true,
      notWritable: true,
      malformedArtifact: true,
      installFailed: true,
    };
    const codes: string[] = vectors.rejections.map((vector) => vector.code).sort();
    const expected: string[] = Object.keys(knownCodes).sort();
    expect(codes).toEqual(expected);
  });
});

describe("updateDownloadLabel (shared vectors)", () => {
  for (const vector of vectors.downloadLabels) {
    test(vector.id, () => {
      expect(updateDownloadLabel(parseDownloadFraction(vector.fraction))).toBe(vector.expect);
    });
  }
});
