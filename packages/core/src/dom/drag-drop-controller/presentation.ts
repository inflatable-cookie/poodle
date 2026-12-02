import type {
  DragAnnouncementEvent,
  DragDropControllerOptions,
  DragDropSnapshot,
  DragDropTargetPosture,
} from "./types";
import { dropCommitDestination } from "../../drag-drop";
import type {
  DragAnnouncementKind,
  DragSession,
  DragSessionPhase,
  DragTerminalOutcome,
} from "../../drag-drop";
import type { DragRegistry, DragState, SourceEntry } from "./state";
import { isFocusableHost } from "./dom-helpers";
import { canExportAnything } from "../../external-file-drag";
import type { createExternalSources } from "./external-sources";
import type { createInboundFiles } from "./inbound-files";
import type { createKeyboardSensor } from "./keyboard";

const ANNOUNCE_THROTTLE_MS = 400;

const PREVIEW_OFFSET = 12;

const SOURCE_ATTR = "data-poodle-drag-source";

export const TARGET_ATTR = "data-poodle-drop-target";

export const POSITION_ATTR = "data-poodle-drop-position";

const EXPORT_ATTR = "data-poodle-drag-export";

function freezeSnapshot(snapshot: DragDropSnapshot): DragDropSnapshot {
  if (snapshot.session) {
    Object.freeze(snapshot.session);
  }
  if (snapshot.pointer) {
    Object.freeze(snapshot.pointer);
  }
  if (snapshot.preview) {
    Object.freeze(snapshot.preview);
  }
  if (snapshot.fileExport) {
    Object.freeze(snapshot.fileExport);
  }
  if (snapshot.inboundFiles) {
    Object.freeze(snapshot.inboundFiles);
  }
  return Object.freeze(snapshot);
}

function emptySnapshot(phase: DragSessionPhase, session: DragSession | null): DragDropSnapshot {
  return freezeSnapshot({
    fileExport: null,
    inboundFiles: null,
    phase,
    session: session
      ? Object.freeze({ ...session, allowedOperations: [...session.allowedOperations] })
      : null,
    inputKind: null,
    pointer: null,
    sourceId: session?.sourceId ?? null,
    targetId: session?.intent?.targetId ?? null,
    targetPosture: null,
    rejectedReason: undefined,
    preview: null,
    announcement: null,
  });
}

function defaultAnnouncement(event: DragAnnouncementEvent): string {
  // The export's own terminal wording comes first: to the kernel a drag that
  // left this window committed nothing locally, which is true and is not what
  // happened as far as the person doing it is concerned.
  if (event.kind === "cancelled" && event.exportState === "ended") {
    return `Finished exporting ${event.sourceLabel}`;
  }
  if (event.exportState === "failed" && (event.kind === "cancelled" || event.kind === "failed")) {
    return event.reason
      ? `Export failed for ${event.sourceLabel}: ${event.reason}`
      : `Export failed for ${event.sourceLabel}`;
  }
  if (event.kind === "cancelled" && event.exportState === "unavailable") {
    return `${event.sourceLabel} cannot be exported`;
  }
  if (event.kind === "cancelled" && event.exportState === "cancelled") {
    return `Cancelled exporting ${event.sourceLabel}`;
  }

  switch (event.kind) {
    case "pickup":
      return `Picked up ${event.sourceLabel}`;
    case "intentChanged":
      return event.targetLabel
        ? `${event.sourceLabel}, ${event.position ?? "over"} ${event.targetLabel}`
        : `${event.sourceLabel} over a drop target`;
    case "intentCleared":
      return `${event.sourceLabel}, no drop target`;
    case "dropped":
      return event.targetLabel
        ? `Dropped ${event.sourceLabel} on ${event.targetLabel}`
        : `Dropped ${event.sourceLabel}`;
    case "rejected":
      return event.reason ? `Drop rejected: ${event.reason}` : "Drop rejected";
    case "failed":
      return event.reason ? `Drop failed: ${event.reason}` : "Drop failed";
    case "cancelled":
      return `Cancelled dragging ${event.sourceLabel}`;
  }
}

export function restoreSourceDom(entry: SourceEntry): void {
  const element = entry.element;
  element.removeAttribute(SOURCE_ATTR);
  if (entry.addedTabIndex) {
    if (entry.authoredTabIndex === null) {
      element.removeAttribute("tabindex");
    } else {
      element.setAttribute("tabindex", entry.authoredTabIndex);
    }
  }
  if (entry.addedAriaLabel) {
    if (entry.authoredAriaLabel === null) {
      element.removeAttribute("aria-label");
    } else {
      element.setAttribute("aria-label", entry.authoredAriaLabel);
    }
  }
  if (entry.authoredAriaDescription === null) {
    element.removeAttribute("aria-description");
  } else {
    element.setAttribute("aria-description", entry.authoredAriaDescription);
  }
  if (entry.authoredDraggable === null) {
    element.removeAttribute("draggable");
  } else {
    element.setAttribute("draggable", entry.authoredDraggable);
  }
}

export function createDragPresentation(
  state: DragState,
  registry: DragRegistry,
  dependencies: {
    externalSources: Pick<
      ReturnType<typeof createExternalSources>,
      "exportSnapshot" | "exportStateFor" | "isArmedSource" | "exportStateForSource"
    >;
    inboundFiles: Pick<ReturnType<typeof createInboundFiles>, "currentInboundBatch">;
    keyboard: Pick<ReturnType<typeof createKeyboardSensor>, "targetForAnnouncement">;
    describeAnnouncement: DragDropControllerOptions["describeAnnouncement"];
  },
) {
  const { describeAnnouncement } = dependencies;
  let announcement: string | null = null;

  let lastAnnounceAt = 0;

  let pendingIntentAnnouncement: DragAnnouncementEvent | null = null;

  let announceTimer: ReturnType<typeof setTimeout> | null = null;

  const listeners = new Set<() => void>();

  let snapshot = emptySnapshot("idle", null);

  function notify(): void {
    snapshot = buildSnapshot();
    for (const listener of listeners) {
      listener();
    }
  }

  function projectAttributes(): void {
    const session = state.context.session;
    const activeSourceId = session?.sourceId ?? null;
    const acceptedId =
      state.phase === "dragging" || state.phase === "dropping"
        ? (session?.intent?.targetId ?? null)
        : null;

    for (const [id, source] of registry.sources) {
      if (
        activeSourceId === id &&
        (state.phase === "preparing" ||
          state.phase === "armed" ||
          state.phase === "dragging" ||
          state.phase === "dropping")
      ) {
        source.element.setAttribute(SOURCE_ATTR, state.phase);
      } else {
        source.element.removeAttribute(SOURCE_ATTR);
      }
      applyExportAttribute(source);
    }

    for (const [id, target] of registry.targets) {
      if (acceptedId === id) {
        target.element.setAttribute(TARGET_ATTR, "accepted");
        const position = session?.intent?.position;
        if (position !== undefined) {
          target.element.setAttribute(POSITION_ATTR, position);
        } else {
          target.element.removeAttribute(POSITION_ATTR);
        }
      } else if (state.rejectedTargetId === id) {
        target.element.setAttribute(TARGET_ATTR, "rejected");
        target.element.removeAttribute(POSITION_ATTR);
      } else {
        target.element.removeAttribute(TARGET_ATTR);
        target.element.removeAttribute(POSITION_ATTR);
      }
    }
  }

  function buildSnapshot(): DragDropSnapshot {
    const session = state.context.session
      ? Object.freeze({
          ...state.context.session,
          allowedOperations: Object.freeze([...state.context.session.allowedOperations]),
          subject: Object.freeze({ ...state.context.session.subject }),
          intent: state.context.session.intent
            ? Object.freeze({
                ...state.context.session.intent,
                destination: state.context.session.intent.destination
                  ? Object.freeze({ ...state.context.session.intent.destination })
                  : undefined,
              })
            : null,
        })
      : null;

    const source = session ? registry.sources.get(session.sourceId) : undefined;
    const dragging = state.phase === "dragging" || state.phase === "dropping";
    const preview =
      dragging && session && state.pointerPosition
        ? Object.freeze({
            sourceId: session.sourceId,
            subject: session.subject,
            operation: session.operation,
            x: state.pointerPosition.x + PREVIEW_OFFSET,
            y: state.pointerPosition.y + PREVIEW_OFFSET,
            label: source?.registration.label ?? state.externalSourceLabel ?? session.subject.id,
          })
        : null;

    let targetPosture: DragDropTargetPosture = null;
    if (dragging && session?.intent) {
      targetPosture = "accepted";
    } else if (dragging && state.rejectedTargetId) {
      targetPosture = "rejected";
    }

    return freezeSnapshot({
      phase: state.phase,
      session,
      fileExport: dependencies.externalSources.exportSnapshot(),
      inboundFiles: dependencies.inboundFiles.currentInboundBatch(),
      inputKind: state.inputKind,
      pointer: state.pointerPosition ? Object.freeze({ ...state.pointerPosition }) : null,
      sourceId: session?.sourceId ?? null,
      targetId: session?.intent?.targetId ?? state.rejectedTargetId,
      targetPosture,
      rejectedReason: state.rejectedReason,
      preview,
      announcement,
    });
  }

  function announce(kind: DragAnnouncementKind, outcome?: DragTerminalOutcome): void {
    const session = state.context.session;
    const commit = session?.intent ? dropCommitDestination(session.intent) : null;
    const source = session ? registry.sources.get(session.sourceId) : undefined;
    const target = commit
      ? dependencies.keyboard.targetForAnnouncement(commit.targetId)
      : undefined;
    const reason =
      outcome &&
      (outcome.status === "rejected" ||
        outcome.status === "failed" ||
        outcome.status === "cancelled")
        ? "reason" in outcome
          ? outcome.reason
          : undefined
        : state.rejectedReason;

    const event: DragAnnouncementEvent = {
      kind,
      exportState: dependencies.externalSources.exportStateFor(session?.sessionId),
      sourceLabel:
        source?.registration.label ?? state.externalSourceLabel ?? session?.subject.id ?? "item",
      targetLabel: target?.registration.label,
      position: commit?.position,
      operation: session?.operation,
      reason,
    };

    const throttle =
      state.inputKind !== "keyboard" && (kind === "intentChanged" || kind === "rejected");
    if (throttle) {
      pendingIntentAnnouncement = event;
      const now = Date.now();
      const wait = Math.max(0, ANNOUNCE_THROTTLE_MS - (now - lastAnnounceAt));
      if (announceTimer !== null) {
        return;
      }
      announceTimer = setTimeout(() => {
        announceTimer = null;
        const pending = pendingIntentAnnouncement;
        pendingIntentAnnouncement = null;
        if (pending) {
          publishAnnouncement(pending);
        }
      }, wait);
      return;
    }

    clearAnnouncementTimer();
    publishAnnouncement(event);
  }

  function publishAnnouncement(event: DragAnnouncementEvent): void {
    // A source that narrates its own sessions has already said what happened,
    // in its own words, in its own region. The decision is taken once when the
    // session begins and held for its whole life: a throttled intent and a
    // terminal that arrives after the session is cleared must answer the same
    // way as the pickup did.
    if (state.sessionOwnsAnnouncements) {
      return;
    }
    const text = describeAnnouncement ? describeAnnouncement(event) : defaultAnnouncement(event);
    if (text === null) {
      return;
    }
    announcement = text;
    lastAnnounceAt = Date.now();
    notify();
  }

  function applySourceDom(entry: SourceEntry): void {
    const element = entry.element;
    if (
      !entry.addedTabIndex &&
      entry.authoredTabIndex === null &&
      isFocusableHost(element) &&
      element.tabIndex < 0
    ) {
      entry.addedTabIndex = true;
      element.tabIndex = 0;
    }
    if (
      !entry.addedAriaLabel &&
      entry.authoredAriaLabel === null &&
      !element.getAttribute("aria-label") &&
      !element.textContent?.trim()
    ) {
      entry.addedAriaLabel = true;
      element.setAttribute("aria-label", entry.registration.label);
    }
    if (entry.registration.instructions) {
      element.setAttribute("aria-description", entry.registration.instructions);
    } else if (entry.authoredAriaDescription === null) {
      element.removeAttribute("aria-description");
    } else {
      element.setAttribute("aria-description", entry.authoredAriaDescription);
    }
    // The browser's own drag is the web's only cross-window transport, and a
    // source may not advertise one before its receipt is armed: `draggable`
    // is the advertisement, and a browser that starts a drag on it while the
    // host is still deciding would take the gesture away from a transfer
    // nobody agreed to. Every other source stays non-draggable — the sensor
    // owns the gesture and a parallel native drag would fight it.
    element.setAttribute(
      "draggable",
      dependencies.externalSources.isArmedSource(entry.registration.sourceId) ? "true" : "false",
    );
    applyExportAttribute(entry);
  }

  /**
   * The export's state as a styling and inspection hook.
   *
   * Per source rather than per session, because the two states a surface most
   * needs to show are outside any session: `unavailable`, before a gesture
   * exists at all, and the terminal one, after it is over. A source with no
   * export bridge carries no attribute.
   */
  function applyExportAttribute(entry: SourceEntry): void {
    const bridge = entry.registration.fileExportBridge;
    if (!bridge) {
      entry.element.removeAttribute(EXPORT_ATTR);
      return;
    }
    if (!canExportAnything(bridge.capabilities)) {
      entry.element.setAttribute(EXPORT_ATTR, "unavailable");
      return;
    }
    entry.element.setAttribute(
      EXPORT_ATTR,
      dependencies.externalSources.exportStateForSource(entry.registration.sourceId),
    );
  }

  function publishDomState(): void {
    projectAttributes();
    notify();
  }

  function targetPostureChanged(): boolean {
    return (
      snapshot.targetPosture !== (state.rejectedTargetId ? "rejected" : null) ||
      snapshot.rejectedReason !== state.rejectedReason ||
      snapshot.targetId !== state.rejectedTargetId
    );
  }

  function clearAnnouncementTimer(): void {
    if (announceTimer !== null) {
      clearTimeout(announceTimer);
      announceTimer = null;
      pendingIntentAnnouncement = null;
    }
  }

  function getSnapshot(): DragDropSnapshot {
    return snapshot;
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function clearListeners(): void {
    listeners.clear();
  }

  return {
    publishDomState,
    announce,
    applySourceDom,
    notify,
    targetPostureChanged,
    clearAnnouncementTimer,
    getSnapshot,
    subscribe,
    clearListeners,
  };
}
