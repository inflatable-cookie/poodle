import { isCrossWindowDragReceipt } from "../../cross-window-drag";
import type {
  CrossWindowDragReceipt,
  CrossWindowDragSourceBridge,
  CrossWindowDragTransport,
} from "../../cross-window-drag";
import { canExportAnything, validateFileExport } from "../../external-file-drag";
import type {
  DragExportBridge,
  DragExportSnapshot,
  DragExportState,
  DragExportTerminal,
  PreparedFileExport,
} from "../../external-file-drag";
import type { DragInputKind, DragSourceRegistration } from "./types";
import type { DragCancelReason, DragOperation } from "../../drag-drop";
import type { DragRegistry, DragState, SourceEntry } from "./state";
import { isDomInstance } from "../native-types";
import type { CrossWindowDataTransferAdapter } from "../cross-window-data-transfer";
import type { createPointerSensor } from "./pointer";
import type { createSessionDriver } from "./session";
import type { createDragPresentation } from "./presentation";

/**
 * One source's live host transaction.
 *
 * Held beside the kernel session rather than inside it: the kernel owns
 * lifecycle and knows nothing about transports, and a receipt is the one thing
 * that must survive independently of which phase the session happens to be in
 * when the host answers.
 */
interface CrossWindowSourceTransaction {
  readonly sessionId: string;
  readonly sourceId: string;
  readonly bridge: CrossWindowDragSourceBridge;
  readonly abort: AbortController;
  receipt: CrossWindowDragReceipt | null;
  transport: CrossWindowDragTransport | null;
  stopTerminal: (() => void) | null;
  /** The host already delivered its authoritative terminal for this receipt. */
  settled: boolean;
}

/**
 * One source's live export transaction.
 *
 * Held beside the kernel session for the same reason the cross-window
 * transaction is: the kernel owns lifecycle and knows nothing about hosts, and
 * a prepared receipt has to survive independently of which phase the session
 * is in when the host answers.
 */
interface FileExportTransaction {
  readonly sessionId: string;
  readonly sourceId: string;
  readonly bridge: DragExportBridge;
  readonly abort: AbortController;
  prepared: PreparedFileExport | null;
  stopTerminal: (() => void) | null;
  /** The host already delivered its authoritative terminal for this receipt. */
  settled: boolean;
}

/**
 * A source leaves this window one way or no ways.
 *
 * Cross-window transfer and file export both own the pre-drag preparation
 * and both own the native gesture; a source declaring both would need a
 * precedence rule, and any rule would be a silent choice made for the
 * consumer. Loud is better.
 */
export function assertOneExternalBridge(registration: DragSourceRegistration): void {
  if (registration.crossWindowSourceBridge && registration.fileExportBridge) {
    throw new Error(
      `Drag source "${registration.sourceId}" declares both crossWindowSourceBridge and fileExportBridge`,
    );
  }
}

/** Cancel a host receipt without letting sync throws or async rejections escape. */
export function safeCancel(invoke: () => void | Promise<void>): void {
  try {
    void Promise.resolve(invoke()).catch(() => {
      // A host that rejects on cleanup cannot break the local session.
    });
  } catch {
    // A host that throws on cleanup cannot break the local session.
  }
}

/** Give a receipt back to the host that issued it. Never a delete order. */
function returnPreparedExport(
  bridge: DragExportBridge,
  prepared: PreparedFileExport,
  reason: DragCancelReason,
): void {
  safeCancel(() => bridge.cancel(prepared, reason));
}

/** `effectAllowed` is presentation for the OS; the operation stays semantic. */
export function nativeEffectFor(operation: DragOperation): "move" | "copy" | "link" {
  return operation;
}

/**
 * Whether this host can carry the input kind in hand.
 *
 * Capability is resolved before the affordance claims support, and it is
 * per input class rather than per bridge: a host that follows a mouse
 * across windows may have no way to see a touch contact outside the source
 * window, and saying otherwise would arm a gesture that can never leave.
 * A `false` answer is not a failure — the source falls back to the internal
 * transport's immediate preparation and stays a perfectly good local drag.
 */
export function crossWindowCarries(
  bridge: CrossWindowDragSourceBridge,
  kind: DragInputKind,
): boolean {
  if (kind === "keyboard") {
    return bridge.capabilities.keyboardTargetPicker;
  }
  if (kind === "touch") {
    return bridge.capabilities.touch;
  }
  return bridge.capabilities.pointer;
}

/**
 * The transport Poodle is actually using, never what the host would prefer.
 *
 * A web page cannot observe a pointer in another window, so mouse and pen
 * transfer is the browser's own drag with the receipt in a bounded envelope.
 * `window-capture` is left for touch, where a host that advertises the
 * capability is claiming an out-of-window observation the page itself does
 * not have; keyboard has no pointer at all.
 */
function crossWindowTransport(kind: DragInputKind): CrossWindowDragTransport {
  if (kind === "keyboard") {
    return "keyboard-picker";
  }
  if (kind === "touch") {
    return "window-capture";
  }
  return "data-transfer";
}

/** Mouse and pen hand the gesture to the browser rather than to the sensor. */
function crossWindowUsesNativeDrag(
  bridge: CrossWindowDragSourceBridge,
  kind: DragInputKind,
): boolean {
  return (kind === "mouse" || kind === "pen") && bridge.capabilities.pointer;
}

/**
 * Whether an export can be armed for the input kind in hand.
 *
 * A file drag-out is the operating system's own pointer gesture. There is no
 * keyboard or touch route out of the window — a page cannot hand a touch
 * contact to the desktop, and "move to…" has no meaning when the destination
 * is the Finder — so those kinds keep the ordinary local transport instead of
 * arming an export that could never start. An adapter that can carry neither
 * files nor an agreed custom type is inert the same way.
 */
export function exportCarries(bridge: DragExportBridge, kind: DragInputKind): boolean {
  return (kind === "mouse" || kind === "pen") && canExportAnything(bridge.capabilities);
}

export function createExternalSources(
  state: DragState,
  registry: DragRegistry,
  dependencies: {
    pointer: Pick<
      ReturnType<typeof createPointerSensor>,
      | "gestureCanContinueLocally"
      | "tryActivatePointerGesture"
      | "sourceFromEvent"
      | "activate"
      | "releasePointerHardware"
      | "clearGesture"
    >;
    session: Pick<ReturnType<typeof createSessionDriver>, "dispatch" | "currentPhase">;
    presentation: Pick<
      ReturnType<typeof createDragPresentation>,
      "announce" | "applySourceDom" | "notify"
    >;
    crossWindowCodec: CrossWindowDataTransferAdapter;
  },
) {
  const { crossWindowCodec } = dependencies;
  let crossWindowSource: CrossWindowSourceTransaction | null = null;

  /** The native gesture handed to the browser for a `data-transfer` source. */
  let nativeDragSessionId: string | null = null;

  let fileExport: FileExportTransaction | null = null;

  /**
   * The export's visible state, and the source it belongs to.
   *
   * Deliberately outlives the transaction: `ended`, `cancelled`, and `failed`
   * are states a surface has to be able to show *after* the session is gone,
   * and a projection cleared on cleanup would flash the terminal state for one
   * frame and then claim the source was idle.
   */
  let exportState: DragExportState = "idle";

  let exportSourceId: string | null = null;

  let exportReason: string | null = null;

  let exportDetail: {
    form: PreparedFileExport["form"];
    fileCount: number;
    displayName: string | null;
  } | null = null;

  /**
   * The host preparation produced nothing usable; the drag need not end.
   *
   * A decline or failure refuses only the transfer or export. While the pointer
   * gesture that asked is still live, the same session continues on the local
   * transport, so a host that says "not this one" does not also break
   * same-window reorder. With no such gesture (a keyboard pickup, or a source
   * since disabled or removed) nothing can carry the session and it cancels.
   * Shared by both host bridges.
   */
  function endExternalPreparation(
    sessionId: string,
    type: "PREPARE_DECLINED" | "PREPARE_FAILED",
  ): void {
    if (!dependencies.pointer.gestureCanContinueLocally(sessionId)) {
      dependencies.session.dispatch({ type, sessionId });
      return;
    }
    const reason = type === "PREPARE_DECLINED" ? "preparation-declined" : "preparation-failed";
    // The drag goes on, but a refused export is still news. Said while the
    // transaction is held, which is what gives it the export's own wording.
    if (fileExport?.sessionId === sessionId) {
      dependencies.presentation.announce("cancelled", { status: "cancelled", reason });
    }
    releaseSourceTransaction(sessionId, reason);
    dependencies.session.dispatch({ type, sessionId, transport: "local" });
    dependencies.pointer.tryActivatePointerGesture(sessionId);
  }

  /**
   * Ask the host for a lease, without letting the answer arm the wrong
   * session.
   *
   * Every guard here is the same guard: the completion is bound to the session
   * it was created for. A receipt that arrives after supersession is handed
   * straight back to the host rather than dropped on the floor, because the
   * host allocated something for it.
   */
  function beginCrossWindowPreparation(
    sessionId: string,
    source: SourceEntry,
    bridge: CrossWindowDragSourceBridge,
  ): void {
    const abort = new AbortController();
    const transaction: CrossWindowSourceTransaction = {
      sessionId,
      sourceId: source.registration.sourceId,
      bridge,
      abort,
      receipt: null,
      transport: null,
      stopTerminal: null,
      settled: false,
    };
    crossWindowSource = transaction;

    const operation = source.registration.operation ?? source.registration.allowedOperations[0];
    if (operation === undefined) {
      endExternalPreparation(sessionId, "PREPARE_FAILED");
      return;
    }

    let pending: Promise<CrossWindowDragReceipt | null>;
    try {
      pending = bridge.prepare(
        {
          sessionId,
          sourceId: source.registration.sourceId,
          subject: source.registration.subject,
          operation,
          allowedOperations: source.registration.allowedOperations,
        },
        abort.signal,
      );
    } catch {
      endExternalPreparation(sessionId, "PREPARE_FAILED");
      return;
    }

    void Promise.resolve(pending).then(
      (receipt) => {
        const stale = crossWindowSource !== transaction || abort.signal.aborted;
        if (stale) {
          // The host still allocated something for a session that no longer
          // exists. Hand it back rather than leaking it.
          if (receipt && isCrossWindowDragReceipt(receipt)) {
            safeCancel(() => bridge.cancel(receipt, "superseded"));
          }
          return;
        }
        if (receipt === null) {
          endExternalPreparation(sessionId, "PREPARE_DECLINED");
          return;
        }
        if (!isCrossWindowDragReceipt(receipt)) {
          endExternalPreparation(sessionId, "PREPARE_FAILED");
          return;
        }
        transaction.receipt = receipt;
        // Armed: only now may the element advertise the browser's own drag.
        const advertised = registry.sources.get(transaction.sourceId);
        if (advertised) {
          dependencies.presentation.applySourceDom(advertised);
        }
        dependencies.session.dispatch({ type: "PREPARED", sessionId });
        dependencies.pointer.tryActivatePointerGesture(sessionId);
      },
      () => {
        if (crossWindowSource !== transaction || abort.signal.aborted) {
          return;
        }
        endExternalPreparation(sessionId, "PREPARE_FAILED");
      },
    );
  }

  /**
   * The gesture is live: install the one authoritative terminal subscription.
   *
   * `start` is called once per receipt. Its callback is the only thing in this
   * controller that can end a cross-window session with a drop result — native
   * `dragend`, pointer release, and `dropEffect` cannot, which is the whole
   * reason the host owns this subscription rather than the DOM.
   */
  function startCrossWindowTransport(sessionId: string, transport: CrossWindowDragTransport): void {
    const transaction = crossWindowSource;
    if (!transaction || transaction.sessionId !== sessionId) {
      return;
    }
    if (transaction.transport !== null || transaction.receipt === null) {
      return;
    }

    transaction.transport = transport;
    const receipt = transaction.receipt;
    let stop: () => void;
    try {
      stop = transaction.bridge.start(receipt, transport, (outcome) => {
        if (crossWindowSource !== transaction || transaction.settled) {
          return;
        }
        transaction.settled = true;
        dependencies.session.dispatch({ type: "HOST_TERMINAL", sessionId, outcome });
      });
    } catch {
      dependencies.session.dispatch({ type: "TRANSPORT_LOST", sessionId });
      return;
    }

    // A terminal delivered inside start can release the transaction before
    // the subscription cleanup is available.
    if (crossWindowSource === transaction) {
      transaction.stopTerminal = stop;
    } else {
      safeCancel(stop);
    }
  }

  /**
   * Release the host transaction exactly once, on the single terminal.
   *
   * `cancel` runs only while the receipt is still live — a host that already
   * reported its own terminal has closed the transaction, and telling it to
   * cancel afterwards would be a second command against one session id.
   */
  function releaseCrossWindowSource(reason: DragCancelReason): void {
    const transaction = crossWindowSource;
    if (!transaction) {
      return;
    }
    crossWindowSource = null;
    nativeDragSessionId = null;
    const advertised = registry.sources.get(transaction.sourceId);
    if (advertised) {
      dependencies.presentation.applySourceDom(advertised);
    }

    if (!transaction.abort.signal.aborted) {
      transaction.abort.abort(reason);
    }

    const stop = transaction.stopTerminal;
    transaction.stopTerminal = null;
    if (stop) {
      try {
        stop();
      } catch {
        // Host cleanup cannot break local cleanup.
      }
    }

    if (transaction.receipt && !transaction.settled) {
      const receipt = transaction.receipt;
      safeCancel(() => transaction.bridge.cancel(receipt, reason));
    }
  }

  /** Release whichever outgoing host transaction this session holds. */
  function releaseSourceTransaction(sessionId: string, reason: DragCancelReason): void {
    if (crossWindowSource?.sessionId === sessionId) {
      releaseCrossWindowSource(reason);
    }
    if (fileExport?.sessionId === sessionId) {
      releaseFileExport(reason);
    }
  }

  function setExportState(state: DragExportState, reason: string | null = null): void {
    exportState = state;
    exportReason = reason;
    const entry = exportSourceId === null ? undefined : registry.sources.get(exportSourceId);
    if (entry) {
      dependencies.presentation.applySourceDom(entry);
    }
    dependencies.presentation.notify();
  }

  /**
   * Ask the host to prepare an artifact, without letting the answer arm the
   * wrong session.
   *
   * Every guard is the same guard as the cross-window one: the completion is
   * bound to the session it was created for, and anything the host allocated
   * for a session that no longer exists is handed straight back rather than
   * left for a cleanup nobody will run.
   */
  function beginFileExportPreparation(
    sessionId: string,
    source: SourceEntry,
    bridge: DragExportBridge,
  ): void {
    const abort = new AbortController();
    const transaction: FileExportTransaction = {
      sessionId,
      sourceId: source.registration.sourceId,
      bridge,
      abort,
      prepared: null,
      stopTerminal: null,
      settled: false,
    };
    fileExport = transaction;
    exportSourceId = transaction.sourceId;
    exportDetail = null;
    setExportState("preparing");

    const operation = source.registration.operation ?? source.registration.allowedOperations[0];
    if (operation === undefined) {
      setExportState("failed", "no allowed operation");
      endExternalPreparation(sessionId, "PREPARE_FAILED");
      return;
    }

    let pending: Promise<PreparedFileExport | null>;
    try {
      pending = bridge.prepare(
        {
          sessionId,
          sourceId: source.registration.sourceId,
          subject: source.registration.subject,
          operation,
          allowedOperations: source.registration.allowedOperations,
        },
        abort.signal,
      );
    } catch (error) {
      setExportState("failed", error instanceof Error ? error.message : String(error));
      endExternalPreparation(sessionId, "PREPARE_FAILED");
      return;
    }

    void Promise.resolve(pending).then(
      (prepared) => {
        if (fileExport !== transaction || abort.signal.aborted) {
          // The host still made something for a session that is gone. Hand it
          // back; it is not Poodle's to keep and not Poodle's to delete.
          if (prepared) {
            returnPreparedExport(bridge, prepared, "superseded");
          }
          return;
        }
        if (prepared === null) {
          setExportState("unavailable", "host declined");
          endExternalPreparation(sessionId, "PREPARE_DECLINED");
          return;
        }

        const validation = validateFileExport(prepared, bridge.capabilities);
        if (validation.accepted === false) {
          // Allocated but unusable: the host is told, so a temporary file it
          // made for a drag that will never start does not simply leak.
          returnPreparedExport(bridge, prepared, "preparation-failed");
          setExportState("failed", validation.reason);
          endExternalPreparation(sessionId, "PREPARE_FAILED");
          return;
        }

        transaction.prepared = prepared;
        exportDetail = {
          form: prepared.form,
          fileCount: prepared.fileCount ?? 1,
          displayName: prepared.displayName ?? null,
        };
        setExportState("armed");
        // Armed: only now may the element advertise a native drag.
        const advertised = registry.sources.get(transaction.sourceId);
        if (advertised) {
          dependencies.presentation.applySourceDom(advertised);
        }
        dependencies.session.dispatch({ type: "PREPARED", sessionId });
        dependencies.pointer.tryActivatePointerGesture(sessionId);
      },
      (error: unknown) => {
        if (fileExport !== transaction || abort.signal.aborted) {
          return;
        }
        setExportState("failed", error instanceof Error ? error.message : String(error));
        endExternalPreparation(sessionId, "PREPARE_FAILED");
      },
    );
  }

  /**
   * The native drag is starting: install the one authoritative terminal.
   *
   * `start` runs once per receipt. Its callback is the only thing that can end
   * an export — there is no `dragend` to misread, because the browser's own
   * drag was refused so the host could run the operating system's instead.
   */
  function startFileExport(sessionId: string): void {
    const transaction = fileExport;
    if (!transaction || transaction.sessionId !== sessionId) {
      return;
    }
    if (transaction.stopTerminal !== null || transaction.prepared === null) {
      return;
    }

    const prepared = transaction.prepared;
    setExportState("dragging");

    let stop: (() => void) | null;
    try {
      stop = transaction.bridge.start(prepared, (terminal) => {
        if (fileExport !== transaction || transaction.settled) {
          return;
        }
        transaction.settled = true;
        applyExportTerminal(sessionId, terminal);
      });
    } catch (error) {
      setExportState("failed", error instanceof Error ? error.message : String(error));
      // The gesture is over and the visible result is *failed*, not cancelled:
      // `releaseFileExport` leaves an already-recorded failure alone.
      dependencies.session.dispatch({ type: "TRANSPORT_LOST", sessionId });
      return;
    }

    // A host may answer inside `start` — the contract lets it terminate
    // whenever its work resolves, and "immediately" is a legal whenever. By
    // now the session may already be over, and storing the subscription on a
    // transaction nobody will release again would leave it installed forever.
    if (fileExport !== transaction || transaction.settled) {
      try {
        stop?.();
      } catch {
        // Host cleanup cannot break local cleanup.
      }
      return;
    }

    transaction.stopTerminal = stop;
  }

  /**
   * The host's terminal, mapped into the kernel without inventing a result.
   *
   * `ended` is the interesting one. The gesture finished, and no Poodle target
   * took anything — which is exactly a kernel cancellation, and exactly not
   * what the user did. The kernel records the truth it can check; the export
   * state records the truth the host reported, and the announcement uses that
   * one. Neither claims a destination consumed the file, because nothing on
   * this side of the boundary can know that.
   */
  function applyExportTerminal(sessionId: string, terminal: DragExportTerminal): void {
    if (terminal.status === "ended") {
      setExportState("ended");
      dependencies.session.dispatch({
        type: "HOST_TERMINAL",
        sessionId,
        outcome: { status: "cancelled", reason: "explicit" },
      });
      return;
    }
    if (terminal.status === "cancelled") {
      setExportState("cancelled", terminal.reason);
      dependencies.session.dispatch({
        type: "HOST_TERMINAL",
        sessionId,
        outcome: { status: "cancelled", reason: terminal.reason },
      });
      return;
    }
    setExportState("failed", terminal.reason ?? null);
    dependencies.session.dispatch({
      type: "HOST_TERMINAL",
      sessionId,
      outcome:
        terminal.reason === undefined
          ? { status: "failed" }
          : { status: "failed", reason: terminal.reason },
    });
  }

  /**
   * Release the export transaction exactly once, on the single terminal.
   *
   * `cancel` runs only while the receipt is still live: a host that already
   * reported its own terminal has closed the transaction, and telling it to
   * cancel afterwards would be a second command against one receipt. Nothing
   * here deletes an artifact — retention is the host's, always.
   */
  function releaseFileExport(reason: DragCancelReason): void {
    const transaction = fileExport;
    if (!transaction) {
      return;
    }
    fileExport = null;
    const advertised = registry.sources.get(transaction.sourceId);
    if (advertised) {
      dependencies.presentation.applySourceDom(advertised);
    }

    if (!transaction.abort.signal.aborted) {
      transaction.abort.abort(reason);
    }

    const stop = transaction.stopTerminal;
    transaction.stopTerminal = null;
    if (stop) {
      try {
        stop();
      } catch {
        // Host cleanup cannot break local cleanup.
      }
    }

    if (transaction.prepared && !transaction.settled) {
      returnPreparedExport(transaction.bridge, transaction.prepared, reason);
      // A failure already said what happened. Overwriting it here would turn
      // "the host could not start this" into "the user cancelled", which is
      // both wrong and the only thing the surface had to show.
      if (exportState !== "failed") {
        setExportState("cancelled", reason);
      }
    }
  }

  /**
   * The one moment a cross-window envelope can be written.
   *
   * A native drag is refused unless this source's own receipt is already
   * armed: an unarmed gesture would leave the window advertising a transfer
   * the host never agreed to, and `DataTransfer` cannot be written later.
   * Every other native drag stays refused exactly as before, so an ordinary
   * source never starts a second, browser-owned gesture beside the sensor's.
   */
  function onNativeDragStart(event: Event): void {
    if (!isDomInstance(event, DragEvent)) {
      return;
    }
    const source = dependencies.pointer.sourceFromEvent(event);
    if (!source) {
      return;
    }

    const session = state.context.session;
    const exporting = fileExport;
    if (
      exporting !== null &&
      exporting.prepared !== null &&
      exporting.sourceId === source.registration.sourceId &&
      session?.sessionId === exporting.sessionId &&
      (state.phase === "armed" || state.phase === "dragging")
    ) {
      // The *host* runs the operating system's drag, so the browser's own must
      // not also run: this is the documented shell pattern (prevent the web
      // drag, then start the native one), and two live drags for one gesture
      // would leave the page's `dragend` looking like an outcome.
      event.preventDefault();
      if (state.phase === "armed") {
        dependencies.pointer.activate(exporting.sessionId, null, null);
      }
      if (dependencies.session.currentPhase() !== "dragging") {
        return;
      }
      startFileExport(exporting.sessionId);
      // Nothing local owns the gesture now, and no pointer event will arrive
      // to release capture: the host's terminal is the only way out.
      dependencies.pointer.releasePointerHardware();
      dependencies.pointer.clearGesture();
      return;
    }

    const transaction = crossWindowSource;
    const armed =
      transaction !== null &&
      transaction.receipt !== null &&
      transaction.sourceId === source.registration.sourceId &&
      session?.sessionId === transaction.sessionId &&
      (state.phase === "armed" || state.phase === "dragging") &&
      (state.inputKind === "mouse" || state.inputKind === "pen") &&
      crossWindowUsesNativeDrag(transaction.bridge, state.inputKind) &&
      event.dataTransfer !== null;

    if (!armed || !transaction || !session || !transaction.receipt || !event.dataTransfer) {
      event.preventDefault();
      return;
    }

    try {
      crossWindowCodec.write(event.dataTransfer, transaction.receipt);
    } catch {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = nativeEffectFor(session.operation);

    if (state.phase === "armed") {
      dependencies.pointer.activate(transaction.sessionId, null, null);
    }
    if (dependencies.session.currentPhase() !== "dragging" || crossWindowSource !== transaction) {
      event.preventDefault();
      return;
    }

    nativeDragSessionId = transaction.sessionId;

    // The browser owns the gesture from here: our capture, touch-action, and
    // move coalescing would only fight it, and no pointer event will arrive to
    // release them.
    dependencies.pointer.releasePointerHardware();
    dependencies.pointer.clearGesture();
    startCrossWindowTransport(transaction.sessionId, "data-transfer");
    if (
      dependencies.session.currentPhase() !== "dragging" ||
      state.context.session?.sessionId !== transaction.sessionId
    ) {
      event.preventDefault();
    }
  }

  /**
   * The native transport closed. It is not a result.
   *
   * `dropEffect` at this point reports what the OS believes happened, which is
   * exactly the thing that must not become a commit: the host still owns the
   * lease and its terminal subscription is the only authority on the outcome.
   * A session whose host has already answered is long gone by now, so there is
   * nothing left to do but drop the local gesture state.
   */
  function onNativeDragEnd(event: Event): void {
    if (!isDomInstance(event, DragEvent)) {
      return;
    }
    if (nativeDragSessionId === null) {
      return;
    }
    if (state.context.session?.sessionId !== nativeDragSessionId) {
      nativeDragSessionId = null;
      return;
    }
    nativeDragSessionId = null;
    dependencies.pointer.releasePointerHardware();
    dependencies.pointer.clearGesture();
  }

  function waitsForNativeDragStart(sessionId: string, kind: DragInputKind): boolean {
    return (
      fileExport?.sessionId === sessionId ||
      (crossWindowSource?.sessionId === sessionId && crossWindowTransport(kind) === "data-transfer")
    );
  }

  function startSensorTransport(sessionId: string, kind: DragInputKind): void {
    if (crossWindowSource?.sessionId === sessionId) {
      const transport = crossWindowTransport(kind);
      if (transport !== "data-transfer") {
        startCrossWindowTransport(sessionId, transport);
      }
    }
  }

  function isArmedSource(sourceId: string): boolean {
    return (
      (crossWindowSource !== null &&
        crossWindowSource.sourceId === sourceId &&
        crossWindowSource.receipt !== null) ||
      (fileExport !== null && fileExport.sourceId === sourceId && fileExport.prepared !== null)
    );
  }

  function exportStateFor(sessionId: string | undefined): DragExportState | undefined {
    return fileExport !== null && sessionId === fileExport.sessionId ? exportState : undefined;
  }

  function exportStateForSource(sourceId: string): DragExportState {
    return exportSourceId === sourceId ? exportState : "idle";
  }

  function exportSnapshot(): DragExportSnapshot | null {
    return exportSourceId === null
      ? null
      : {
          state: exportState,
          form: exportDetail?.form ?? null,
          fileCount: exportDetail?.fileCount ?? 0,
          displayName: exportDetail?.displayName ?? null,
          reason: exportReason,
        };
  }

  return {
    exportSnapshot,
    exportStateFor,
    beginCrossWindowPreparation,
    beginFileExportPreparation,
    releaseSourceTransaction,
    waitsForNativeDragStart,
    startSensorTransport,
    onNativeDragStart,
    onNativeDragEnd,
    isArmedSource,
    exportStateForSource,
    releaseCrossWindowSource,
    releaseFileExport,
  };
}
