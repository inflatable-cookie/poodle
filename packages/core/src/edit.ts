/**
 * Edit-mode machinery (EditableLabel, EditableList).
 * Contracts: docs/contracts/components/editable-label.md, editable-list.md,
 * "Behavior Machine" sections.
 *
 * Edit-label machine: view/editing with portable set-T commit trim,
 * Unicode-scalar maxLength, and cancel-restores semantics. List grab-and-move:
 * pure keyboard-intent resolution for accessible reordering (grab, arrow-move,
 * boundary, escape-cancel). Focus calls, announcements, and drag DOM plumbing
 * stay adapter-side.
 */

import type { TransitionResult } from "./machine";

// ── Portable set-T trim (Unicode White_Space + U+FEFF) ──

const EDITABLE_LABEL_TRIM_SCALARS: ReadonlySet<number> = new Set([
  0x00_09, 0x00_0a, 0x00_0b, 0x00_0c, 0x00_0d, 0x00_20, 0x00_85, 0x00_a0, 0x16_80, 0x20_00, 0x20_01,
  0x20_02, 0x20_03, 0x20_04, 0x20_05, 0x20_06, 0x20_07, 0x20_08, 0x20_09, 0x20_0a, 0x20_28, 0x20_29,
  0x20_2f, 0x20_5f, 0x30_00, 0xfe_ff,
]);

function isTrimScalar(char: string | undefined): boolean {
  const codePoint = char?.codePointAt(0);
  return codePoint !== undefined && EDITABLE_LABEL_TRIM_SCALARS.has(codePoint);
}

/** Drop the longest prefix and suffix in portable set T. Interior scalars stay. */
export function trimEditableLabel(value: string): string {
  const chars = Array.from(value);
  let start = 0;
  let end = chars.length;

  while (start < end && isTrimScalar(chars[start])) {
    start += 1;
  }

  while (end > start && isTrimScalar(chars[end - 1])) {
    end -= 1;
  }

  return chars.slice(start, end).join("");
}

/** Keep at most `maxLength` Unicode scalar values. */
export function clampEditableLabelDraft(draft: string, maxLength: number | null): string {
  if (maxLength === null || !Number.isFinite(maxLength) || maxLength < 0) {
    return draft;
  }

  const limit = Math.floor(maxLength);
  const chars = Array.from(draft);
  return chars.length <= limit ? draft : chars.slice(0, limit).join("");
}

// ── Edit-label machine ──

export type EditLabelState = "view" | "editing";

export interface EditLabelContext {
  value: string;
  draft: string;
  disabled: boolean;
  maxLength: number | null;
}

export type EditLabelEvent =
  | { type: "START_EDIT" }
  | { type: "SET_DRAFT"; draft: string }
  | { type: "COMMIT" }
  | { type: "COMMIT_BLUR" }
  | { type: "CANCEL" }
  | { type: "REPLACE_VALUE"; value: string }
  | { type: "SET_DISABLED"; disabled: boolean }
  | { type: "TEARDOWN" };

export type EditLabelEffect =
  | { type: "emitEditStart" }
  | { type: "focusInput" }
  | { type: "emitCommit"; value: string; previousValue: string; restoreFocus: boolean }
  | { type: "emitCancel"; restoreFocus: boolean };

export type EditLabelResult = TransitionResult<EditLabelState, EditLabelContext, EditLabelEffect>;

export function editLabelContext(init: Partial<EditLabelContext> = {}): EditLabelContext {
  return {
    value: "",
    draft: "",
    disabled: false,
    maxLength: null,
    ...init,
  };
}

function commitFromEditing(context: EditLabelContext, restoreFocus: boolean): EditLabelResult {
  const value = trimEditableLabel(context.draft);

  return {
    state: "view",
    context: { ...context, draft: context.value },
    effects: [{ type: "emitCommit", value, previousValue: context.value, restoreFocus }],
  };
}

function cancelFromEditing(context: EditLabelContext, restoreFocus: boolean): EditLabelResult {
  return {
    state: "view",
    context: { ...context, draft: context.value },
    effects: [{ type: "emitCancel", restoreFocus }],
  };
}

export function editLabelTransition(
  state: EditLabelState,
  context: EditLabelContext,
  event: EditLabelEvent,
): EditLabelResult {
  const stay: EditLabelResult = { state, context, effects: [] };

  switch (event.type) {
    case "START_EDIT": {
      if (state !== "view" || context.disabled) {
        return stay;
      }

      return {
        state: "editing",
        context: { ...context, draft: context.value },
        effects: [{ type: "emitEditStart" }, { type: "focusInput" }],
      };
    }
    case "SET_DRAFT": {
      if (state !== "editing") {
        return stay;
      }

      const draft = clampEditableLabelDraft(event.draft, context.maxLength);
      return { state, context: { ...context, draft }, effects: [] };
    }
    case "COMMIT": {
      return state === "editing" ? commitFromEditing(context, true) : stay;
    }
    case "COMMIT_BLUR": {
      return state === "editing" ? commitFromEditing(context, false) : stay;
    }
    case "CANCEL": {
      return state === "editing" ? cancelFromEditing(context, true) : stay;
    }
    case "REPLACE_VALUE": {
      if (state !== "editing") {
        return {
          state,
          context: { ...context, value: event.value, draft: event.value },
          effects: [],
        };
      }

      if (event.value === context.value) {
        return stay;
      }

      return {
        state: "view",
        context: { ...context, value: event.value, draft: event.value },
        effects: [],
      };
    }
    case "SET_DISABLED": {
      const next = { ...context, disabled: event.disabled };

      if (state === "editing" && event.disabled) {
        return {
          state: "view",
          context: { ...next, draft: context.value },
          effects: [{ type: "emitCancel", restoreFocus: false }],
        };
      }

      return { state, context: next, effects: [] };
    }
    case "TEARDOWN": {
      if (state !== "editing") {
        return stay;
      }

      return {
        state: "view",
        context: { ...context, draft: context.value },
        effects: [],
      };
    }
  }
}

// ── List grab-and-move keyboard intents ──

export type ListReorderIntent =
  | { type: "grab" }
  | { type: "drop" }
  | { type: "cancelGrab" }
  | { type: "move"; from: number; to: number }
  | { type: "boundary" };

/**
 * Accessible-reorder keydown resolution: Space/Enter toggles grab, Escape
 * cancels a grab, arrows move the active item (the grabbed one when a grab
 * is active, else the focused one) and report boundaries.
 */
export function listReorderKeyIntent(
  key: string,
  index: number,
  grabbedIndex: number | null,
  itemCount: number,
): ListReorderIntent | null {
  if (key === " " || key === "Enter") {
    return grabbedIndex === index ? { type: "drop" } : { type: "grab" };
  }

  if (key === "Escape" && grabbedIndex !== null) {
    return { type: "cancelGrab" };
  }

  if (key !== "ArrowUp" && key !== "ArrowDown") {
    return null;
  }

  const activeIndex = grabbedIndex ?? index;
  const targetIndex = key === "ArrowUp" ? activeIndex - 1 : activeIndex + 1;

  if (targetIndex < 0 || targetIndex >= itemCount) {
    return { type: "boundary" };
  }

  return { type: "move", from: activeIndex, to: targetIndex };
}
