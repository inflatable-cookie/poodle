import { isCrossWindowDragReceipt, sameCrossWindowDragReceipt } from "../../cross-window-drag";
import type {
  CrossWindowDragProjection,
  CrossWindowDragReceipt,
  CrossWindowDragTargetBridge,
  CrossWindowDragTargetEvent,
} from "../../cross-window-drag";
import type { DragInputKind, DropTargetRegistration } from "./types";
import { isDisabled } from "./dom-helpers";
import type {
  DragCancelReason,
  DragDropCommitResult,
  DropEligibility,
  DropIntent,
} from "../../drag-drop";
import { eligibilityFromCanDrop } from "./geometry";
import { isDomInstance } from "../native-types";
import { nativeEffectFor } from "./external-sources";
import type { CrossWindowDataTransferAdapter } from "../cross-window-data-transfer";
import type { DragConnection, DragRegistry, DragState } from "./state";
import type { createSessionDriver } from "./session";
import type { createDragPresentation } from "./presentation";

/** The incoming host transaction this window is currently projecting. */
interface CrossWindowTargetTransaction {
  readonly sessionId: string;
  readonly receipt: CrossWindowDragReceipt;
  projection: CrossWindowDragProjection;
  readonly abort: AbortController;
  /** A commit is in flight; a second drop cannot start another. */
  committing: boolean;
}

/** The host reports a device class; this window never observed the device. */
function projectedInputKind(kind: CrossWindowDragProjection["inputKind"]): DragInputKind {
  if (kind === "keyboard") {
    return "keyboard";
  }
  if (kind === "touch") {
    return "touch";
  }
  return "mouse";
}

export function createCrossWindowTarget(
  state: DragState,
  registry: DragRegistry,
  connection: DragConnection,
  dependencies: {
    session: Pick<
      ReturnType<typeof createSessionDriver>,
      "dispatch" | "hasLocalGesture" | "currentPhase" | "applyCommit"
    >;
    presentation: Pick<ReturnType<typeof createDragPresentation>, "publishDomState">;
    createSessionId: () => string;
    crossWindowTargetBridge: CrossWindowDragTargetBridge | undefined;
    crossWindowCodec: CrossWindowDataTransferAdapter;
  },
) {
  const { createSessionId, crossWindowTargetBridge, crossWindowCodec } = dependencies;
  let crossWindowTarget: CrossWindowTargetTransaction | null = null;

  function releaseCrossWindowTarget(): void {
    const transaction = crossWindowTarget;
    if (!transaction) {
      return;
    }
    crossWindowTarget = null;
    if (!transaction.abort.signal.aborted) {
      transaction.abort.abort();
    }
  }

  /**
   * The live registration a projected target id names, if it still exists.
   *
   * A projection can name a DOM target or, on the keyboard route, a logical
   * one. It cannot name both and it cannot name two, which is what keeps one
   * host gesture from producing two simultaneous drops.
   */
  function projectedRegistration(targetId: string): {
    disabled?: boolean;
    acceptedKinds: ReadonlyArray<string>;
    canDrop: DropTargetRegistration["canDrop"];
    label: string;
  } | null {
    const dom = registry.targets.get(targetId);
    if (dom) {
      if (isDisabled(dom.element)) {
        return null;
      }
      return dom.registration;
    }
    const logical = registry.keyboardTargets.get(targetId);
    return logical ? logical.registration : null;
  }

  /**
   * Re-run this window's own gates over a host-supplied projection.
   *
   * The host decided *which* target the gesture is over; it does not decide
   * whether that target will take it. Kind, disabled posture, and `canDrop`
   * are consumer state the host cannot see, and they are checked here on every
   * projection and again at commit — hover acceptance never authorizes a
   * durable move.
   */
  function applyProjection(projection: CrossWindowDragProjection): void {
    const session = state.context.session;
    if (!session || state.phase !== "dragging") {
      return;
    }

    if (projection.targetId === null || projection.position === null) {
      state.rejectedTargetId = null;
      state.rejectedReason = undefined;
      if (session.intent) {
        dependencies.session.dispatch({ type: "TARGET_CLEARED", sessionId: session.sessionId });
      } else {
        dependencies.presentation.publishDomState();
      }
      return;
    }

    const registration = projectedRegistration(projection.targetId);
    const intent: DropIntent = {
      targetId: projection.targetId,
      position: projection.position,
      operation: projection.operation,
    };

    let eligibility: DropEligibility = { accepted: false };
    if (
      registration &&
      !registration.disabled &&
      registration.acceptedKinds.includes(projection.subject.kind)
    ) {
      eligibility = eligibilityFromCanDrop(
        registration.canDrop(intent, projection.subject),
        intent,
      );
    }

    if (eligibility.accepted) {
      state.rejectedTargetId = null;
      state.rejectedReason = undefined;
      dependencies.session.dispatch({
        type: "TARGET_INTENT",
        sessionId: session.sessionId,
        intent: eligibility.intent,
      });
      return;
    }

    state.rejectedTargetId = registration ? projection.targetId : null;
    state.rejectedReason = eligibility.accepted === false ? eligibility.reason : undefined;
    if (session.intent) {
      dependencies.session.dispatch({ type: "TARGET_CLEARED", sessionId: session.sessionId });
    } else {
      dependencies.presentation.publishDomState();
    }
  }

  /**
   * Begin, update, or refuse the one incoming host transaction.
   *
   * A local gesture always wins: the user's own pointer or keyboard owns this
   * controller, and a projection arriving mid-drag would otherwise supersede a
   * drag the user is still making. The host is free to project again once the
   * local gesture ends.
   */
  function onCrossWindowTargetEvent(event: CrossWindowDragTargetEvent): void {
    if (connection.destroyed || !connection.connectedRoot) {
      return;
    }

    if (event.type === "projection") {
      const projection = event.projection;
      if (!isCrossWindowDragReceipt(projection.receipt)) {
        return;
      }

      const live = crossWindowTarget;
      if (live && sameCrossWindowDragReceipt(live.receipt, projection.receipt)) {
        if (state.context.session?.sessionId !== live.sessionId) {
          return;
        }
        live.projection = projection;
        applyProjection(projection);
        return;
      }

      if (live) {
        releaseCrossWindowTargetSession("superseded");
      }
      if (dependencies.session.hasLocalGesture() || state.phase !== "idle") {
        return;
      }

      const sessionId = createSessionId();
      const transaction: CrossWindowTargetTransaction = {
        sessionId,
        receipt: projection.receipt,
        projection,
        abort: new AbortController(),
        committing: false,
      };
      crossWindowTarget = transaction;
      state.externalSourceLabel = projection.sourceLabel;
      // An external session has no local source, so nobody narrates it but us.
      state.sessionOwnsAnnouncements = false;
      state.inputKind = projectedInputKind(projection.inputKind);
      // No local pointer was ever observed, so there is no local preview: a
      // cross-window drag's preview belongs to whoever owns the cursor.
      state.pointerPosition = null;

      dependencies.session.dispatch({
        type: "PREPARE",
        sessionId,
        sourceId: projection.sourceId,
        subject: projection.subject,
        operation: projection.operation,
        allowedOperations: [projection.operation],
      });
      if (state.context.session?.sessionId !== sessionId) {
        releaseCrossWindowTarget();
        return;
      }
      dependencies.session.dispatch({ type: "ACTIVATE", sessionId });
      if (dependencies.session.currentPhase() !== "dragging") {
        releaseCrossWindowTarget();
        return;
      }
      applyProjection(projection);
      maybePickTarget(transaction);
      return;
    }

    const live = crossWindowTarget;
    if (!live || !sameCrossWindowDragReceipt(live.receipt, event.receipt)) {
      return;
    }

    if (event.type === "left") {
      state.rejectedTargetId = null;
      state.rejectedReason = undefined;
      if (state.context.session?.sessionId === live.sessionId && state.context.session.intent) {
        dependencies.session.dispatch({ type: "TARGET_CLEARED", sessionId: live.sessionId });
      } else {
        dependencies.presentation.publishDomState();
      }
      return;
    }

    releaseCrossWindowTargetSession(event.reason);
  }

  /** End the incoming session with the host's reason, exactly once. */
  function releaseCrossWindowTargetSession(reason: DragCancelReason): void {
    const live = crossWindowTarget;
    if (!live) {
      return;
    }
    if (state.context.session?.sessionId === live.sessionId && state.phase !== "idle") {
      dependencies.session.dispatch({
        type: "HOST_TERMINAL",
        sessionId: live.sessionId,
        outcome: { status: "cancelled", reason },
      });
      return;
    }
    releaseCrossWindowTarget();
  }

  /**
   * The accessible cross-window route.
   *
   * The picker is how a keyboard transfer resolves its destination: the host
   * owns the chooser, returns a projection, and Poodle runs the same
   * revalidation, commit, announcement, and terminal path the pointer takes.
   * A `null` choice leaves the session with no intent rather than inventing
   * one, and a target that goes stale between the choice and the commit is
   * refused by ordinary revalidation.
   */
  function maybePickTarget(transaction: CrossWindowTargetTransaction): void {
    const bridge = crossWindowTargetBridge;
    if (!bridge || transaction.projection.inputKind !== "keyboard") {
      return;
    }
    if (!bridge.capabilities.keyboardTargetPicker) {
      return;
    }
    if (!bridge.pickTarget) {
      return;
    }

    void Promise.resolve(bridge.pickTarget(transaction.receipt, transaction.abort.signal)).then(
      (projection) => {
        if (crossWindowTarget !== transaction || transaction.abort.signal.aborted) {
          return;
        }
        if (
          state.context.session?.sessionId !== transaction.sessionId ||
          state.phase !== "dragging"
        ) {
          return;
        }
        if (projection === null) {
          return;
        }
        if (!sameCrossWindowDragReceipt(projection.receipt, transaction.receipt)) {
          return;
        }
        transaction.projection = projection;
        applyProjection(projection);
        if (state.context.session?.intent) {
          dependencies.session.dispatch({
            type: "DROP_REQUESTED",
            sessionId: transaction.sessionId,
          });
        }
      },
      () => {
        if (crossWindowTarget !== transaction) {
          return;
        }
        releaseCrossWindowTargetSession("transport-lost");
      },
    );
  }

  /**
   * `dragover` is the only place the browser will let us claim the drop, and
   * the only place it hides the body. The declared type says the drag carries
   * our envelope; the live projection says whether this window wants it. Both
   * are required, because either alone would accept a drop it cannot honour.
   */
  function onNativeDragOver(event: Event): void {
    if (!isDomInstance(event, DragEvent) || !event.dataTransfer) {
      return;
    }
    const live = crossWindowTarget;
    if (!live || state.context.session?.sessionId !== live.sessionId) {
      return;
    }
    if (!crossWindowCodec.accepts(event.dataTransfer)) {
      return;
    }
    if (!state.context.session.intent) {
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = nativeEffectFor(state.context.session.operation);
  }

  /**
   * The drop envelope has to name the transaction this window is projecting.
   *
   * A receipt that is absent, malformed, or simply different is a drag this
   * window never agreed to take, and hover acceptance does not carry over to
   * it: the intent is cleared and no commit runs. The host's own terminal
   * still ends the session, because the host is the only thing that knows what
   * became of its lease.
   */
  function onNativeDrop(event: Event): void {
    if (!isDomInstance(event, DragEvent) || !event.dataTransfer) {
      return;
    }
    const live = crossWindowTarget;
    if (!live || state.context.session?.sessionId !== live.sessionId) {
      return;
    }
    if (!crossWindowCodec.accepts(event.dataTransfer)) {
      return;
    }

    event.preventDefault();
    const receipt = crossWindowCodec.read(event.dataTransfer);
    if (!receipt || !sameCrossWindowDragReceipt(receipt, live.receipt)) {
      state.rejectedTargetId = null;
      state.rejectedReason = undefined;
      if (state.context.session.intent) {
        dependencies.session.dispatch({ type: "TARGET_CLEARED", sessionId: live.sessionId });
      }
      return;
    }

    if (!state.context.session.intent || live.committing) {
      return;
    }
    dependencies.session.dispatch({ type: "DROP_REQUESTED", sessionId: live.sessionId });
  }

  /**
   * Ask the host to make the projected drop durable, after this window has
   * re-checked its own gates one last time.
   */
  function requestCrossWindowCommit(sessionId: string, intent: DropIntent): void {
    const bridge = crossWindowTargetBridge;
    const session = state.context.session;
    const transaction = crossWindowTarget;
    if (!bridge || !session || transaction?.sessionId !== sessionId) {
      dependencies.session.dispatch({
        type: "DROP_REJECTED",
        sessionId,
        reason: "target-unavailable",
      });
      return;
    }

    const registration = projectedRegistration(intent.targetId);
    if (
      !registration ||
      registration.disabled ||
      !registration.acceptedKinds.includes(session.subject.kind)
    ) {
      dependencies.session.dispatch({
        type: "DROP_REJECTED",
        sessionId,
        reason: "target-unavailable",
      });
      return;
    }

    const eligibility = eligibilityFromCanDrop(
      registration.canDrop(intent, session.subject),
      intent,
    );
    if (eligibility.accepted === false) {
      dependencies.session.dispatch({
        type: "DROP_REJECTED",
        sessionId,
        reason: eligibility.reason,
      });
      return;
    }

    const generation = state.dropGeneration;
    transaction.committing = true;
    let pending: Promise<DragDropCommitResult>;
    try {
      pending = bridge.commit(
        {
          receipt: transaction.receipt,
          subject: session.subject,
          intent: eligibility.intent,
        },
        transaction.abort.signal,
      );
    } catch (error) {
      dependencies.session.dispatch({
        type: "DROP_FAILED",
        sessionId,
        reason: error instanceof Error ? error.message : String(error),
      });
      return;
    }

    void Promise.resolve(pending).then(
      (commit) => {
        if (generation !== state.dropGeneration) {
          return;
        }
        dependencies.session.applyCommit(sessionId, eligibility.intent, commit);
      },
      (error: unknown) => {
        if (generation !== state.dropGeneration) {
          return;
        }
        dependencies.session.dispatch({
          type: "DROP_FAILED",
          sessionId,
          reason: error instanceof Error ? error.message : String(error),
        });
      },
    );
  }

  function ownsCrossWindowTarget(sessionId: string): boolean {
    return crossWindowTarget?.sessionId === sessionId;
  }

  return {
    ownsCrossWindowTarget,
    releaseCrossWindowTarget,
    requestCrossWindowCommit,
    projectedRegistration,
    onNativeDragOver,
    onNativeDrop,
    onCrossWindowTargetEvent,
  };
}
