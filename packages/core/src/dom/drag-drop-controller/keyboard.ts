import type {
  DragConnection,
  DragRegistry,
  DragState,
  KeyboardTargetEntry,
  SourceEntry,
  TargetEntry,
} from "./state";
import type { KeyboardDropCommand, KeyboardDropDirection } from "./types";
import { isDisabled } from "./dom-helpers";
import type { DragOperation, DragSession, DragSubject, DropIntent } from "../../drag-drop";
import { eligibilityFromCanDrop } from "./geometry";
import type { CachedRect, createDropGeometry } from "./geometry";
import { isDomInstance } from "../native-types";
import type { createSessionDriver } from "./session";
import type { createPointerSensor } from "./pointer";
import type { createDragPresentation } from "./presentation";

function spatialCompare(left: CachedRect, right: CachedRect): number {
  if (left.top !== right.top) {
    return left.top - right.top;
  }
  if (left.left !== right.left) {
    return left.left - right.left;
  }
  return 0;
}

export function createKeyboardSensor(
  state: DragState,
  registry: DragRegistry,
  connection: DragConnection,
  dependencies: {
    geometry: Pick<
      ReturnType<typeof createDropGeometry>,
      "measure" | "refreshLayout" | "evaluateTarget"
    >;
    session: Pick<ReturnType<typeof createSessionDriver>, "beginSession" | "dispatch">;
    pointer: Pick<
      ReturnType<typeof createPointerSensor>,
      "activate" | "hasPointerCandidate" | "abandonUnarmedGesture"
    >;
    presentation: Pick<ReturnType<typeof createDragPresentation>, "publishDomState">;
  },
) {
  let keyboardTargetIndex = -1;

  function hasMatchingLogicalTarget(kind: string): boolean {
    for (const entry of registry.keyboardTargets.values()) {
      if (entry.registration.acceptedKinds.includes(kind)) {
        return true;
      }
    }
    return false;
  }

  function matchingLogicalKeyboard(source?: SourceEntry | null): boolean {
    const kind = source?.registration.subject.kind;
    return (
      source?.registration.keyboardOrder !== undefined &&
      kind !== undefined &&
      hasMatchingLogicalTarget(kind)
    );
  }

  function requestKeyboardDrop(command: KeyboardDropCommand): boolean {
    if (connection.destroyed || state.phase !== "idle") {
      return false;
    }
    const source = registry.sources.get(command.sourceId);
    if (!source || source.registration.disabled || isDisabled(source.element)) {
      return false;
    }
    if (source.registration.allowedOperations.length === 0) {
      return false;
    }

    const logical = registry.keyboardTargets.get(command.targetId);
    const dom = registry.targets.get(command.targetId);
    const registration = logical?.registration ?? dom?.registration;
    if (!registration || registration.disabled) {
      return false;
    }
    if (!logical && dom && isDisabled(dom.element)) {
      return false;
    }
    if (!registration.acceptedKinds.includes(source.registration.subject.kind)) {
      return false;
    }

    const rect = dependencies.geometry.measure(source.element);
    const sessionId = dependencies.session.beginSession(
      source,
      "keyboard",
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
    );
    state.keyboardLogicalSession = logical !== undefined;
    state.keyboardCommandSession = true;
    state.keyboardSourceId = source.registration.sourceId;
    state.lastKeyboardDirection = null;
    dependencies.pointer.activate(sessionId, null, null);
    const session = state.context.session;
    if (!session || session.sessionId !== sessionId) {
      return false;
    }

    const operation = session.operation;
    const intent: DropIntent = {
      targetId: command.targetId,
      position: command.position,
      operation,
    };
    dependencies.session.dispatch({ type: "TARGET_INTENT", sessionId, intent });
    if (state.context.session?.intent) {
      dependencies.session.dispatch({ type: "DROP_REQUESTED", sessionId });
    } else {
      dependencies.session.dispatch({ type: "CANCEL", sessionId });
    }
    return true;
  }

  function usesLogicalKeyboard(): boolean {
    return state.keyboardLogicalSession;
  }

  function targetForAnnouncement(targetId: string): KeyboardTargetEntry | TargetEntry | undefined {
    if (state.inputKind === "keyboard" && usesLogicalKeyboard()) {
      return registry.keyboardTargets.get(targetId) ?? registry.targets.get(targetId);
    }
    return registry.targets.get(targetId);
  }

  function spatialTargets(): Array<TargetEntry> {
    dependencies.geometry.refreshLayout();
    return [...registry.targets.values()].sort((left, right) => {
      const a = dependencies.geometry.measure(left.element);
      const b = dependencies.geometry.measure(right.element);
      if (a.top !== b.top) {
        return a.top - b.top;
      }
      if (a.left !== b.left) {
        return a.left - b.left;
      }
      return left.order - right.order;
    });
  }

  function eligibleKeyboardTargets(
    subject: DragSubject,
    operation: DragOperation,
  ): Array<TargetEntry> {
    const listed: Array<TargetEntry> = [];
    for (const entry of spatialTargets()) {
      const rect = dependencies.geometry.measure(entry.element);
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const { candidate } = dependencies.geometry.evaluateTarget(
        entry,
        x,
        y,
        subject,
        operation,
        "keyboard",
      );
      if (candidate.eligibility.accepted) {
        listed.push(entry);
      }
    }
    return listed;
  }

  function firstTargetAfterSource(
    listed: Array<TargetEntry>,
    source: SourceEntry | undefined,
  ): number {
    if (!source) {
      return listed.length > 0 ? 0 : -1;
    }
    const origin = dependencies.geometry.measure(source.element);
    for (let index = 0; index < listed.length; index += 1) {
      const entry = listed[index];
      if (entry && spatialCompare(dependencies.geometry.measure(entry.element), origin) > 0) {
        return index;
      }
    }
    return -1;
  }

  function firstTargetBeforeSource(
    listed: Array<TargetEntry>,
    source: SourceEntry | undefined,
  ): number {
    if (!source) {
      return listed.length - 1;
    }
    const origin = dependencies.geometry.measure(source.element);
    for (let index = listed.length - 1; index >= 0; index -= 1) {
      const entry = listed[index];
      if (entry && spatialCompare(dependencies.geometry.measure(entry.element), origin) < 0) {
        return index;
      }
    }
    return -1;
  }

  function applyKeyboardIntent(entry: TargetEntry, session: DragSession): void {
    const rect = dependencies.geometry.measure(entry.element);
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    state.pointerPosition = { x, y };
    const { candidate } = dependencies.geometry.evaluateTarget(
      entry,
      x,
      y,
      session.subject,
      session.operation,
      "keyboard",
    );
    if (candidate.eligibility.accepted) {
      state.rejectedTargetId = null;
      state.rejectedReason = undefined;
      dependencies.session.dispatch({
        type: "TARGET_INTENT",
        sessionId: session.sessionId,
        intent: candidate.eligibility.intent,
      });
    }
  }

  function focusedSource(): SourceEntry | null {
    const active = connection.connectedDocument?.activeElement;
    if (!isDomInstance(active, Element)) {
      return null;
    }
    const id = registry.sourcesByElement.get(active);
    if (id === undefined) {
      return null;
    }
    const entry = registry.sources.get(id);
    if (!entry || entry.registration.disabled) {
      return null;
    }
    return entry;
  }

  function onKeyDown(event: Event): void {
    if (!isDomInstance(event, KeyboardEvent)) {
      return;
    }

    if (event.key === "Escape") {
      if (dependencies.pointer.hasPointerCandidate()) {
        event.preventDefault();
        dependencies.pointer.abandonUnarmedGesture();
        return;
      }
      if (state.context.session) {
        event.preventDefault();
        dependencies.session.dispatch({
          type: "ESCAPE",
          sessionId: state.context.session.sessionId,
        });
      }
      return;
    }

    if (state.phase === "idle") {
      if (event.key !== " " && event.key !== "Enter") {
        return;
      }
      const source = focusedSource();
      if (!source || source.registration.keyboardOrder === undefined) {
        return;
      }
      event.preventDefault();
      const rect = dependencies.geometry.measure(source.element);
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const sessionId = dependencies.session.beginSession(source, "keyboard", x, y);
      dependencies.pointer.activate(sessionId, null, null);
      state.keyboardSourceId = source.registration.sourceId;
      keyboardTargetIndex = -1;
      return;
    }

    if (state.phase !== "dragging" || state.inputKind !== "keyboard" || !state.context.session) {
      return;
    }

    const session = state.context.session;
    const source = state.keyboardSourceId
      ? registry.sources.get(state.keyboardSourceId)
      : undefined;

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (session.intent) {
        dependencies.session.dispatch({ type: "DROP_REQUESTED", sessionId: session.sessionId });
      } else {
        dependencies.session.dispatch({ type: "CANCEL", sessionId: session.sessionId });
      }
      return;
    }

    if (usesLogicalKeyboard()) {
      onLogicalKeyboardMove(event, session, source);
      return;
    }

    const listed = eligibleKeyboardTargets(session.subject, session.operation);
    if (listed.length === 0) {
      return;
    }

    let next: number;
    if (event.key === "Home") {
      event.preventDefault();
      next = 0;
    } else if (event.key === "End") {
      event.preventDefault();
      next = listed.length - 1;
    } else if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      event.preventDefault();
      if (keyboardTargetIndex < 0) {
        next = firstTargetAfterSource(listed, source);
        if (next < 0) {
          return;
        }
      } else if (keyboardTargetIndex >= listed.length - 1) {
        return;
      } else {
        next = keyboardTargetIndex + 1;
      }
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      event.preventDefault();
      if (keyboardTargetIndex < 0) {
        next = firstTargetBeforeSource(listed, source);
        if (next < 0) {
          return;
        }
      } else if (keyboardTargetIndex <= 0) {
        return;
      } else {
        next = keyboardTargetIndex - 1;
      }
    } else {
      return;
    }

    const entry = listed[next];
    if (!entry) {
      return;
    }
    keyboardTargetIndex = next;
    applyKeyboardIntent(entry, session);
  }

  function eligibleLogicalTargets(
    subject: DragSubject,
    operation: DragOperation,
  ): Array<KeyboardTargetEntry> {
    return [...registry.keyboardTargets.values()]
      .sort((left, right) => {
        if (left.registration.order !== right.registration.order) {
          return left.registration.order - right.registration.order;
        }
        return left.order - right.order;
      })
      .filter((entry) => {
        if (entry.registration.disabled) {
          return false;
        }
        return entry.registration.acceptedKinds.includes(subject.kind);
      });
  }

  function applyLogicalKeyboardIntent(
    entry: KeyboardTargetEntry,
    session: DragSession,
    direction: KeyboardDropDirection,
  ): void {
    state.lastKeyboardDirection = direction;
    const position = entry.registration.resolvePosition({
      direction,
      subject: session.subject,
      operation: session.operation,
    });
    if (position === null) {
      state.rejectedTargetId = null;
      state.rejectedReason = undefined;
      if (session.intent) {
        dependencies.session.dispatch({ type: "TARGET_CLEARED", sessionId: session.sessionId });
      } else {
        dependencies.presentation.publishDomState();
      }
      return;
    }
    const intent: DropIntent = {
      targetId: entry.registration.targetId,
      position,
      operation: session.operation,
    };
    const eligibility = eligibilityFromCanDrop(
      entry.registration.canDrop(intent, session.subject),
      intent,
    );
    if (eligibility.accepted) {
      state.rejectedTargetId = null;
      state.rejectedReason = undefined;
      dependencies.session.dispatch({
        type: "TARGET_INTENT",
        sessionId: session.sessionId,
        intent: eligibility.intent,
      });
    } else {
      state.rejectedTargetId = entry.registration.targetId;
      state.rejectedReason = eligibility.accepted === false ? eligibility.reason : undefined;
      if (session.intent) {
        dependencies.session.dispatch({ type: "TARGET_CLEARED", sessionId: session.sessionId });
      } else {
        dependencies.presentation.publishDomState();
      }
    }
  }

  function onLogicalKeyboardMove(
    event: KeyboardEvent,
    session: DragSession,
    source: SourceEntry | undefined,
  ): void {
    const listed = eligibleLogicalTargets(session.subject, session.operation);
    if (listed.length === 0) {
      return;
    }

    const origin = source?.registration.keyboardOrder;
    let next: number;
    let direction: KeyboardDropDirection;

    if (event.key === "Home") {
      event.preventDefault();
      next = 0;
      direction = "first";
    } else if (event.key === "End") {
      event.preventDefault();
      next = listed.length - 1;
      direction = "last";
    } else if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      event.preventDefault();
      direction = "next";
      if (keyboardTargetIndex < 0) {
        next = listed.findIndex(
          (entry) => origin === undefined || entry.registration.order > origin,
        );
        if (next < 0) {
          return;
        }
      } else if (keyboardTargetIndex >= listed.length - 1) {
        return;
      } else {
        next = keyboardTargetIndex + 1;
      }
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      event.preventDefault();
      direction = "previous";
      if (keyboardTargetIndex < 0) {
        next = -1;
        for (let index = listed.length - 1; index >= 0; index -= 1) {
          const entry = listed[index];
          if (entry && (origin === undefined || entry.registration.order < origin)) {
            next = index;
            break;
          }
        }
        if (next < 0) {
          return;
        }
      } else if (keyboardTargetIndex <= 0) {
        return;
      } else {
        next = keyboardTargetIndex - 1;
      }
    } else {
      return;
    }

    const entry = listed[next];
    if (!entry) {
      return;
    }
    keyboardTargetIndex = next;
    applyLogicalKeyboardIntent(entry, session, direction);
  }

  function resetKeyboard(): void {
    state.keyboardSourceId = null;
    keyboardTargetIndex = -1;
    state.keyboardLogicalSession = false;
    state.keyboardCommandSession = false;
    state.lastKeyboardDirection = null;
  }

  return {
    targetForAnnouncement,
    resetKeyboard,
    matchingLogicalKeyboard,
    usesLogicalKeyboard,
    onKeyDown,
    requestKeyboardDrop,
  };
}
