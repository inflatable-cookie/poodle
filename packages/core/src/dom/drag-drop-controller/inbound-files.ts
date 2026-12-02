import { INBOUND_FILE_SUBJECT_KIND, validateInboundFiles } from "../../external-file-drag";
import type {
  InboundFileBatch,
  InboundFileConstraints,
  InboundFileEvent,
  InboundFileHostBridge,
  InboundFileOutcome,
} from "../../external-file-drag";
import type { DragSubject, DragTerminalOutcome } from "../../drag-drop";
import type { DragState } from "./state";
import type { createSessionDriver } from "./session";
import type { createDropGeometry } from "./geometry";

/** The external file batch this window is currently being offered. */
interface InboundFileTransaction {
  readonly sessionId: string;
  readonly batchId: string;
  /** Replaced by the fully disclosed batch at drop, then revalidated. */
  batch: InboundFileBatch;
  released: boolean;
}

/** A name for a batch nothing in this window registered. */
function inboundLabel(batch: InboundFileBatch): string {
  if (batch.files.length === 1) {
    return batch.files[0]?.name ?? "1 file";
  }
  return `${batch.files.length} files`;
}

export function inboundOutcomeFor(outcome: DragTerminalOutcome | undefined): InboundFileOutcome {
  if (outcome?.status === "committed") {
    return "committed";
  }
  if (outcome?.status === "rejected") {
    return "rejected";
  }
  if (outcome?.status === "failed") {
    return "failed";
  }
  return "cancelled";
}

export function createInboundFiles(
  state: DragState,
  dependencies: {
    session: Pick<
      ReturnType<typeof createSessionDriver>,
      "hasLocalGesture" | "dispatch" | "currentPhase"
    >;
    geometry: Pick<ReturnType<typeof createDropGeometry>, "hitTest">;
    inboundFileBridge: InboundFileHostBridge | undefined;
    createSessionId: () => string;
  },
) {
  const { inboundFileBridge, createSessionId } = dependencies;
  let inbound: InboundFileTransaction | null = null;

  /**
   * Every batch id this installation has answered, for the whole of its
   * lifetime.
   *
   * A release is the *end* of an id, not the end of an observation of it: a
   * host that re-publishes `entered` for a batch that already committed, was
   * refused, or was cancelled would otherwise open a second session over one
   * batch and release it twice. The tombstone belongs to the subscription —
   * a later installation, or a reconnect, is a different host relationship
   * and may legitimately reuse the same opaque text.
   *
   * Deliberately not a bounded tail. Once-per-id is an exactness rule, and a
   * cap is a false negative with a counter on it: the id evicted to make room
   * is exactly the one a repeating host is most likely to send again. One
   * entry appears per *answered batch* — one per external drag gesture, not
   * one per event — and the host growing it is the window's own adapter, so
   * the cost is proportional to work that host already did. The announcement
   * log is bounded because pointer motion writes to it; this is not that.
   */
  let inboundAnswered = new Set<string>();

  /**
   * Why this target cannot take the live batch, or `null` when it can.
   *
   * Runs before the consumer's own eligibility resolver, on every hover and
   * again at drop: type, count, size, name shape, and host-issued identity are
   * all untrusted external input, and a target should be answering "do I want
   * this" rather than "is this even real". The refusal reason is presentation
   * text, so a surface can say *why* it said no.
   */
  function inboundRefusal(
    constraints: InboundFileConstraints | undefined,
    subject: DragSubject,
  ): string | null {
    if (subject.kind !== INBOUND_FILE_SUBJECT_KIND) {
      return null;
    }
    const live = inbound;
    if (!inboundFileBridge || !live || live.batch.batchId !== subject.id) {
      return "external-files-unavailable";
    }
    const validation = validateInboundFiles(
      live.batch,
      constraints ?? {},
      inboundFileBridge.capabilities,
    );
    return validation.accepted === false ? validation.reason : null;
  }

  /**
   * Answer a batch this window never took ownership of.
   *
   * The contract is that *every observed batch reaches exactly one release* —
   * a batch this window silently ignored would leave the host holding
   * material for a gesture nobody will ever finish. Refusing is still an
   * answer, and it is the only one this path can honestly give.
   */
  function refuseInboundBatch(
    batchId: string,
    outcome: InboundFileOutcome,
    answered = inboundAnswered,
  ): void {
    // Exactly once, for the lifetime of this installation. Every path that
    // ends a batch comes through here, so this is the only place the rule
    // needs to hold.
    if (answered.has(batchId)) {
      return;
    }
    answered.add(batchId);

    try {
      inboundFileBridge?.release(batchId, outcome);
    } catch {
      // A host that throws on release cannot break this window.
    }
  }

  /**
   * Tell the host the batch is finished with, exactly once.
   *
   * A notification, not a command: the host decides whether the copy it made
   * survives a rejection, and when a committed one is cleaned up. Poodle holds
   * no files and removes none.
   */
  function releaseInboundFiles(outcome: InboundFileOutcome): void {
    const live = inbound;
    if (!live) {
      return;
    }
    inbound = null;
    if (live.released) {
      return;
    }
    live.released = true;
    refuseInboundBatch(live.batchId, outcome);
  }

  /**
   * Drive one external file gesture through the ordinary session.
   *
   * The host supplies the coordinates because a native file drag delivers no
   * pointer events to the surface it is over; everything after that is the
   * normal path — hit-testing, nested arbitration, eligibility, revalidation,
   * commit, announcement, and one terminal. There is no separate file-drop
   * callback, and a local gesture always wins: the user's own pointer owns
   * this controller, and an inbound batch arriving mid-drag would otherwise
   * supersede a drag they are still making.
   */
  function onInboundFileEvent(event: InboundFileEvent): void {
    if (!inboundFileBridge) {
      return;
    }
    if (event.type === "entered") {
      // The same batch again is one observation, not two: it is already
      // owned, and answering it here would be a second release.
      if (inbound?.batchId === event.batch.batchId) {
        return;
      }

      // An id this installation already answered stays answered. A host that
      // re-publishes a committed, refused, or cancelled batch is repeating
      // itself, not offering a new one, and taking it again would release the
      // same id twice.
      if (inboundAnswered.has(event.batch.batchId)) {
        return;
      }

      // A local gesture, or a batch already in flight, owns this controller.
      // The newcomer is still answered rather than dropped on the floor.
      if (inbound !== null || dependencies.session.hasLocalGesture() || state.phase !== "idle") {
        refuseInboundBatch(event.batch.batchId, "rejected");
        return;
      }

      // The window's own limits are checked before a session exists at all; a
      // batch this transport cannot carry never becomes one.
      const validation = validateInboundFiles(event.batch, {}, inboundFileBridge.capabilities);
      if (validation.accepted === false) {
        refuseInboundBatch(event.batch.batchId, "rejected");
        return;
      }

      const sessionId = createSessionId();
      inbound = {
        sessionId,
        batchId: event.batch.batchId,
        batch: event.batch,
        released: false,
      };
      state.externalSourceLabel = inboundLabel(event.batch);
      // An external session has no local source, so nobody narrates it but us.
      state.sessionOwnsAnnouncements = false;
      state.inputKind = "mouse";
      state.pointerPosition = { x: event.x, y: event.y };

      dependencies.session.dispatch({
        type: "PREPARE",
        sessionId,
        sourceId: `poodle-inbound:${event.batch.batchId}`,
        subject: { kind: INBOUND_FILE_SUBJECT_KIND, id: event.batch.batchId },
        // External files are always a copy: the operating system keeps its own.
        operation: "copy",
        allowedOperations: ["copy"],
      });
      if (state.context.session?.sessionId !== sessionId) {
        releaseInboundFiles("cancelled");
        return;
      }
      dependencies.session.dispatch({ type: "ACTIVATE", sessionId });
      if (dependencies.session.currentPhase() !== "dragging") {
        releaseInboundFiles("cancelled");
        return;
      }
      dependencies.geometry.hitTest(event.x, event.y);
      return;
    }

    const live = inbound;
    if (!live) {
      return;
    }

    if (event.type === "cancelled") {
      if (live.batchId !== event.batchId) {
        return;
      }
      if (state.context.session?.sessionId === live.sessionId && state.phase !== "idle") {
        dependencies.session.dispatch({
          type: "HOST_TERMINAL",
          sessionId: live.sessionId,
          outcome: { status: "cancelled", reason: "transport-lost" },
        });
        return;
      }
      releaseInboundFiles("cancelled");
      return;
    }

    const batchId = event.type === "moved" ? event.batchId : event.batch.batchId;
    if (live.batchId !== batchId) {
      return;
    }
    if (
      state.context.session?.sessionId !== live.sessionId ||
      dependencies.session.currentPhase() !== "dragging"
    ) {
      return;
    }

    state.pointerPosition = { x: event.x, y: event.y };

    if (event.type === "moved") {
      dependencies.geometry.hitTest(event.x, event.y);
      return;
    }

    // The drop discloses the names and sizes hover could not see. The batch is
    // replaced *before* the hit test, so every rule that deferred at hover is
    // answered here, and hover acceptance cannot carry a file the target would
    // now refuse.
    live.batch = event.batch;
    dependencies.geometry.hitTest(event.x, event.y);
    if (!state.context.session?.intent) {
      dependencies.session.dispatch({ type: "CANCEL", sessionId: live.sessionId });
      return;
    }
    dependencies.session.dispatch({ type: "DROP_REQUESTED", sessionId: live.sessionId });
  }

  function ownsInboundBatch(sessionId: string): boolean {
    return inbound?.sessionId === sessionId;
  }

  function currentInboundBatch(): InboundFileBatch | null {
    return inbound?.batch ?? null;
  }

  function inboundBatchFor(sessionId: string): InboundFileBatch | null {
    return inbound?.sessionId === sessionId ? inbound.batch : null;
  }

  function beginInboundSubscription(): Set<string> {
    const answered = new Set<string>();
    inboundAnswered = answered;
    return answered;
  }

  return {
    currentInboundBatch,
    ownsInboundBatch,
    releaseInboundFiles,
    inboundRefusal,
    inboundBatchFor,
    beginInboundSubscription,
    onInboundFileEvent,
    refuseInboundBatch,
  };
}
