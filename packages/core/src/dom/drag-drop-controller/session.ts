import { dragSessionTransition } from "../../drag-drop";
import type {
  DragCancelReason,
  DragDropCommitResult,
  DragSessionEffect,
  DragSessionEvent,
  DragSessionPhase,
  DragSubject,
  DragTerminalOutcome,
  DropIntent,
} from "../../drag-drop";
import type { DragConnection, DragRegistry, DragState, SourceEntry } from "./state";
import { crossWindowCarries, exportCarries } from "./external-sources";
import type { createExternalSources } from "./external-sources";
import { inboundOutcomeFor } from "./inbound-files";
import type { createInboundFiles } from "./inbound-files";
import { focusHost, isDisabled } from "./dom-helpers";
import type { DragInputKind, DropTargetRegistration } from "./types";
import { eligibilityFromCanDrop } from "./geometry";
import type { createDropGeometry } from "./geometry";
import type { createDragPresentation } from "./presentation";
import type { createCrossWindowTarget } from "./cross-window-target";
import type { createPointerSensor } from "./pointer";
import type { createKeyboardSensor } from "./keyboard";

let sessionSeq = 0;

export function defaultSessionId(): string {
  sessionSeq += 1;
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid ?? `poodle-drag-${sessionSeq}`;
}

function isPendingDropCommit(
  result: DragDropCommitResult | Promise<DragDropCommitResult>,
): result is Promise<DragDropCommitResult> {
  return Boolean(result) && "then" in result && typeof result.then === "function";
}

/** The cancel reason to hand the host, taken from the terminal that ran. */
function releaseReasonFor(outcome: DragTerminalOutcome | undefined): DragCancelReason {
  return outcome?.status === "cancelled" ? outcome.reason : "explicit";
}

export function createSessionDriver(
  state: DragState,
  registry: DragRegistry,
  connection: DragConnection,
  dependencies: {
    presentation: Pick<ReturnType<typeof createDragPresentation>, "publishDomState" | "announce">;
    crossWindowTarget: Pick<
      ReturnType<typeof createCrossWindowTarget>,
      | "ownsCrossWindowTarget"
      | "releaseCrossWindowTarget"
      | "requestCrossWindowCommit"
      | "projectedRegistration"
    >;
    externalSources: Pick<
      ReturnType<typeof createExternalSources>,
      "beginCrossWindowPreparation" | "beginFileExportPreparation" | "releaseSourceTransaction"
    >;
    geometry: Pick<
      ReturnType<typeof createDropGeometry>,
      "stopAutoScroll" | "refreshLayout" | "evaluateTarget"
    >;
    pointer: Pick<
      ReturnType<typeof createPointerSensor>,
      "releasePointerHardware" | "clearGesture" | "hasPointerGesture"
    >;
    inboundFiles: Pick<
      ReturnType<typeof createInboundFiles>,
      "ownsInboundBatch" | "releaseInboundFiles" | "inboundBatchFor"
    >;
    keyboard: Pick<
      ReturnType<typeof createKeyboardSensor>,
      "resetKeyboard" | "matchingLogicalKeyboard" | "usesLogicalKeyboard"
    >;
    createSessionId: () => string;
  },
) {
  const { createSessionId } = dependencies;
  let lastOutcome: DragTerminalOutcome | undefined;

  /**
   * Read the phase through a call so a guard earlier in the same function does
   * not narrow it. `dispatch` reassigns `phase`, which control-flow analysis
   * cannot see through.
   */
  function currentPhase(): DragSessionPhase {
    return state.phase;
  }

  function currentSource(): SourceEntry | undefined {
    const id = state.context.session?.sourceId;
    return id === undefined ? undefined : registry.sources.get(id);
  }

  function dispatch(event: DragSessionEvent): void {
    if (connection.destroyed) {
      return;
    }

    const queue: Array<DragSessionEvent> = [event];
    let changed = false;

    while (queue.length > 0) {
      const next = queue.shift();
      if (next === undefined) {
        break;
      }

      const result = dragSessionTransition(state.phase, state.context, next);
      const inert =
        result.state === state.phase &&
        result.context === state.context &&
        result.effects.length === 0;
      if (inert) {
        continue;
      }

      state.phase = result.state;
      state.context = result.context;
      changed = true;

      for (const effect of result.effects) {
        for (const follow of runEffect(effect)) {
          queue.push(follow);
        }
      }

      if (state.phase === "ended" || state.phase === "cancelled") {
        const sessionId = state.context.session?.sessionId ?? next.sessionId;
        queue.push({ type: "RESET", sessionId });
      }
    }

    if (state.phase === "idle") {
      state.rejectedReason = undefined;
      state.rejectedTargetId = null;
      if (!hasLocalGesture()) {
        state.inputKind = null;
        state.pointerPosition = null;
      }
    }

    if (changed) {
      dependencies.presentation.publishDomState();
    }
  }

  function runEffect(effect: DragSessionEffect): Array<DragSessionEvent> {
    switch (effect.type) {
      case "prepareSession": {
        // An incoming host projection has no local source to prepare — the
        // preparation already happened in the window the drag came from.
        if (dependencies.crossWindowTarget.ownsCrossWindowTarget(effect.sessionId)) {
          return [{ type: "PREPARED", sessionId: effect.sessionId }];
        }

        const source = registry.sources.get(effect.sourceId);
        if (!source || state.inputKind === null) {
          return [{ type: "PREPARED", sessionId: effect.sessionId }];
        }

        // Stays in `preparing` until the host answers: an armed receipt is the
        // precondition for advertising or starting either native gesture.
        const bridge = source.registration.crossWindowSourceBridge;
        if (bridge && crossWindowCarries(bridge, state.inputKind)) {
          dependencies.externalSources.beginCrossWindowPreparation(
            effect.sessionId,
            source,
            bridge,
          );
          return [];
        }

        const exportBridge = source.registration.fileExportBridge;
        if (exportBridge && exportCarries(exportBridge, state.inputKind)) {
          dependencies.externalSources.beginFileExportPreparation(
            effect.sessionId,
            source,
            exportBridge,
          );
          return [];
        }

        return [{ type: "PREPARED", sessionId: effect.sessionId }];
      }

      case "emitDragStart": {
        const source = registry.sources.get(effect.sourceId);
        const session = state.context.session;
        if (source && session) {
          source.registration.onDragStart?.(session);
        }
        return [];
      }

      case "requestDrop":
        requestDrop(effect.sessionId, effect.intent);
        return [];

      case "emitDropResult": {
        lastOutcome = effect.outcome;
        const source = currentSource();
        source?.registration.onDragEnd?.(effect.outcome);
        if (effect.outcome.status === "rejected") {
          state.rejectedReason = effect.outcome.reason;
        }
        return [];
      }

      case "announce":
        dependencies.presentation.announce(effect.kind, lastOutcome);
        return [];

      case "returnFocus":
        returnFocus(effect.subject);
        return [];

      case "cleanupSession":
        dependencies.geometry.stopAutoScroll();
        dependencies.pointer.releasePointerHardware();
        dependencies.externalSources.releaseSourceTransaction(
          effect.sessionId,
          releaseReasonFor(lastOutcome),
        );
        if (dependencies.crossWindowTarget.ownsCrossWindowTarget(effect.sessionId)) {
          dependencies.crossWindowTarget.releaseCrossWindowTarget();
        }
        if (dependencies.inboundFiles.ownsInboundBatch(effect.sessionId)) {
          dependencies.inboundFiles.releaseInboundFiles(inboundOutcomeFor(lastOutcome));
        }
        state.externalSourceLabel = null;
        dependencies.pointer.clearGesture();
        state.dropGeneration += 1;
        dependencies.keyboard.resetKeyboard();
        lastOutcome = undefined;
        return [];
    }
  }

  function returnFocus(subject: DragSubject): void {
    const source = currentSource();
    const surviving = source?.element;
    if (surviving?.isConnected) {
      focusHost(surviving);
      return;
    }

    for (const entry of registry.sources.values()) {
      if (
        entry.registration.subject.kind === subject.kind &&
        entry.registration.subject.id === subject.id
      ) {
        if (entry.element.isConnected) {
          focusHost(entry.element);
          return;
        }
      }
    }
  }

  function beginSession(
    source: SourceEntry,
    kind: DragInputKind,
    x: number,
    y: number,
    reuseSessionId?: string,
  ): string {
    const operation = source.registration.operation ?? source.registration.allowedOperations[0];
    if (operation === undefined) {
      throw new Error(`Source "${source.registration.sourceId}" has no allowed operations`);
    }

    // Pointer gestures and their preparation share one session identity.
    const sessionId = reuseSessionId ?? createSessionId();
    state.inputKind = kind;
    state.sessionOwnsAnnouncements = source.registration.ownsAnnouncements === true;
    state.keyboardLogicalSession =
      kind === "keyboard" && dependencies.keyboard.matchingLogicalKeyboard(source);
    state.pointerPosition = { x, y };
    dispatch({
      type: "PREPARE",
      sessionId,
      sourceId: source.registration.sourceId,
      subject: source.registration.subject,
      operation,
      allowedOperations: source.registration.allowedOperations,
    });
    return sessionId;
  }

  function liveDropRegistration(intent: DropIntent): {
    disabled?: boolean;
    canDrop: DropTargetRegistration["canDrop"];
    onDrop: DropTargetRegistration["onDrop"];
  } | null {
    if (
      state.keyboardCommandSession ||
      (state.inputKind === "keyboard" && dependencies.keyboard.usesLogicalKeyboard())
    ) {
      const logical = registry.keyboardTargets.get(intent.targetId);
      if (logical) {
        return logical.registration;
      }
      if (state.keyboardCommandSession) {
        const dom = registry.targets.get(intent.targetId);
        return dom?.registration ?? null;
      }
      return null;
    }
    const target = registry.targets.get(intent.targetId);
    if (!target) {
      return null;
    }
    return target.registration;
  }

  function commandTargetUnavailable(intent: DropIntent): boolean {
    const logical = registry.keyboardTargets.get(intent.targetId);
    if (logical) {
      return Boolean(logical.registration.disabled);
    }
    const dom = registry.targets.get(intent.targetId);
    if (!dom) {
      return true;
    }
    return Boolean(dom.registration.disabled) || isDisabled(dom.element);
  }

  function requestDrop(sessionId: string, intent: DropIntent): void {
    const generation = state.dropGeneration;
    const session = state.context.session;

    // An incoming host transaction revalidates semantically, not spatially:
    // the position came from the host's own geometry, and this window never
    // measured a pointer for it.
    if (dependencies.crossWindowTarget.ownsCrossWindowTarget(sessionId)) {
      dependencies.crossWindowTarget.requestCrossWindowCommit(sessionId, intent);
      return;
    }

    const registration = liveDropRegistration(intent);

    if (!session || session.sessionId !== sessionId || !registration || registration.disabled) {
      dispatch({ type: "DROP_REJECTED", sessionId, reason: "target-unavailable" });
      return;
    }

    let accepted: DropIntent = intent;
    if (state.keyboardCommandSession) {
      if (commandTargetUnavailable(intent)) {
        dispatch({ type: "DROP_REJECTED", sessionId, reason: "target-unavailable" });
        return;
      }
      const eligibility = eligibilityFromCanDrop(
        registration.canDrop(intent, session.subject),
        intent,
      );
      if (eligibility.accepted === false) {
        dispatch({ type: "DROP_REJECTED", sessionId, reason: eligibility.reason });
        return;
      }
      accepted = eligibility.intent;
    } else if (state.inputKind === "keyboard" && dependencies.keyboard.usesLogicalKeyboard()) {
      const logical = registry.keyboardTargets.get(intent.targetId);
      let position = intent.position;
      if (state.lastKeyboardDirection !== null) {
        const resolved = logical
          ? logical.registration.resolvePosition({
              direction: state.lastKeyboardDirection,
              subject: session.subject,
              operation: session.operation,
            })
          : intent.position;
        if (resolved === null) {
          dispatch({ type: "DROP_REJECTED", sessionId, reason: "target-unavailable" });
          return;
        }
        position = resolved;
      }
      const revalidated: DropIntent = {
        targetId: intent.targetId,
        position,
        operation: session.operation,
      };
      const eligibility = eligibilityFromCanDrop(
        registration.canDrop(revalidated, session.subject),
        revalidated,
      );
      if (eligibility.accepted === false) {
        dispatch({ type: "DROP_REJECTED", sessionId, reason: eligibility.reason });
        return;
      }
      accepted = eligibility.intent;
    } else {
      const target = registry.targets.get(intent.targetId);
      if (!target) {
        dispatch({ type: "DROP_REJECTED", sessionId, reason: "target-unavailable" });
        return;
      }
      dependencies.geometry.refreshLayout();
      const pointer = state.pointerPosition ?? { x: 0, y: 0 };
      const { candidate } = dependencies.geometry.evaluateTarget(
        target,
        pointer.x,
        pointer.y,
        session.subject,
        intent.operation,
        state.inputKind ?? "mouse",
      );
      const eligibility = candidate.eligibility;
      if (eligibility.accepted === false) {
        dispatch({
          type: "DROP_REJECTED",
          sessionId,
          reason: eligibility.reason,
        });
        return;
      }
      accepted = eligibility.intent;
    }

    try {
      const result = registration.onDrop(accepted, {
        subject: session.subject,
        inboundFiles: dependencies.inboundFiles.inboundBatchFor(sessionId),
      });
      if (isPendingDropCommit(result)) {
        void Promise.resolve(result).then(
          (commit) => {
            if (generation !== state.dropGeneration) {
              return;
            }
            applyCommit(sessionId, accepted, commit);
          },
          (error: unknown) => {
            if (generation !== state.dropGeneration) {
              return;
            }
            dispatch({
              type: "DROP_FAILED",
              sessionId,
              reason: error instanceof Error ? error.message : String(error),
            });
          },
        );
        return;
      }

      applyCommit(sessionId, accepted, result);
    } catch (error) {
      dispatch({
        type: "DROP_FAILED",
        sessionId,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  function applyCommit(sessionId: string, intent: DropIntent, commit: DragDropCommitResult): void {
    if (dependencies.crossWindowTarget.ownsCrossWindowTarget(sessionId)) {
      const projected = dependencies.crossWindowTarget.projectedRegistration(intent.targetId);
      if (!projected || projected.disabled) {
        dispatch({ type: "DROP_REJECTED", sessionId, reason: "target-unavailable" });
        return;
      }
      if (commit.status === "committed") {
        dispatch({ type: "DROP_COMMITTED", sessionId, intent });
      } else if (commit.status === "rejected") {
        dispatch({ type: "DROP_REJECTED", sessionId, reason: commit.reason });
      } else {
        dispatch({ type: "DROP_FAILED", sessionId, reason: commit.reason });
      }
      return;
    }

    const liveTarget = liveDropRegistration(intent);
    if (
      !liveTarget ||
      liveTarget.disabled ||
      (state.keyboardCommandSession && commandTargetUnavailable(intent))
    ) {
      dispatch({ type: "DROP_REJECTED", sessionId, reason: "target-unavailable" });
      return;
    }

    if (commit.status === "committed") {
      dispatch({ type: "DROP_COMMITTED", sessionId, intent });
      return;
    }
    if (commit.status === "rejected") {
      dispatch({ type: "DROP_REJECTED", sessionId, reason: commit.reason });
      return;
    }
    dispatch({ type: "DROP_FAILED", sessionId, reason: commit.reason });
  }

  function hasLocalGesture(): boolean {
    return dependencies.pointer.hasPointerGesture() || state.keyboardSourceId !== null;
  }

  return { dispatch, hasLocalGesture, currentPhase, applyCommit, beginSession, currentSource };
}
