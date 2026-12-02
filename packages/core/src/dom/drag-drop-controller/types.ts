import type {
  DragAnnouncementKind,
  DragDropCommitResult,
  DragOperation,
  DragSession,
  DragSessionPhase,
  DragSubject,
  DragTerminalOutcome,
  DropEligibility,
  DropIntent,
  DropPosition,
  ResolvedDropPosition,
} from "../../drag-drop";
import type {
  CrossWindowDragSourceBridge,
  CrossWindowDragTargetBridge,
} from "../../cross-window-drag";
import type {
  DragExportBridge,
  DragExportSnapshot,
  DragExportState,
  InboundFileBatch,
  InboundFileConstraints,
  InboundFileHostBridge,
} from "../../external-file-drag";

export type DragInputKind = "mouse" | "pen" | "touch" | "keyboard";

export interface DragPointerPosition {
  readonly x: number;
  readonly y: number;
}

export interface DragActivationDistance {
  readonly distance: number;
}

export interface DragActivationHold {
  readonly holdMs: number;
  readonly tolerance: number;
}

export interface DragActivationConstraints {
  readonly mouse?: DragActivationDistance;
  readonly pen?: DragActivationDistance;
  readonly touch?: DragActivationHold;
}

export interface DragPositionResolverInput {
  readonly x: number;
  readonly y: number;
  readonly rect: DOMRectReadOnly;
  readonly subject: DragSubject;
  readonly operation: DragOperation;
  readonly inputKind: DragInputKind;
}

export interface DragSourceRegistration {
  readonly sourceId: string;
  readonly subject: DragSubject;
  readonly allowedOperations: ReadonlyArray<DragOperation>;
  readonly operation?: DragOperation;
  readonly disabled?: boolean;
  readonly label: string;
  readonly instructions?: string;
  readonly handle?: Element | string;
  readonly activation?: DragActivationConstraints;
  /** When set, Space/Enter pick up this focused source. Also the origin for ordered logical keyboard traversal. */
  readonly keyboardOrder?: number;
  /**
   * This source narrates its own sessions, so the provider's live region says
   * nothing about them.
   *
   * A component with a contract-mandated live region of its own — the model
   * catalogue announces "Moved X to position 3 of 4" — has no way to silence
   * the provider it *joined*: `describeAnnouncement` belongs to whoever
   * created the controller, and a joined component did not. Without this,
   * one drop is read out twice, in two different sentences, from two regions.
   *
   * Scoped to sessions from this source. An inbound file batch or an incoming
   * cross-window projection has no local source and is unaffected.
   */
  readonly ownsAnnouncements?: boolean;
  /**
   * Host preparation for a drag that may leave this window.
   *
   * Optional and per source, because a lease belongs to the subject being
   * dragged. Preparation runs on the accepted pre-drag gesture, before
   * activation, and the source cannot advertise or start a cross-window
   * gesture until its own receipt is armed. A source without one keeps the
   * internal transport's immediate preparation, and so does a source whose
   * bridge does not advertise the capability for the input kind in hand.
   */
  readonly crossWindowSourceBridge?: CrossWindowDragSourceBridge;
  /**
   * Host preparation for a drag that may leave for the operating system.
   *
   * Optional and per source, because what gets exported belongs to the
   * subject being dragged. Preparation runs on the accepted pre-drag gesture,
   * before activation, so a host that has to render or write a file has
   * somewhere to do it that is not inside a synchronous native drag start,
   * and the source cannot advertise or start a native drag until its own
   * receipt is armed.
   *
   * Mutually exclusive with {@link crossWindowSourceBridge}: one gesture can
   * only leave one way, and a source that declared both would need a silent
   * precedence rule nobody asked for.
   */
  readonly fileExportBridge?: DragExportBridge;
  readonly onDragStart?: (session: DragSession) => void;
  readonly onDragEnd?: (outcome: DragTerminalOutcome) => void;
}

export interface DropTargetRegistration {
  readonly targetId: string;
  readonly acceptedKinds: ReadonlyArray<string>;
  readonly disabled?: boolean;
  readonly priority?: number;
  readonly label: string;
  readonly resolvePosition: (input: DragPositionResolverInput) => ResolvedDropPosition | null;
  readonly canDrop: (intent: DropIntent, subject: DragSubject) => boolean | DropEligibility;
  readonly onDrop: (
    intent: DropIntent,
    context: DropCommitContext,
  ) => DragDropCommitResult | Promise<DragDropCommitResult>;
  /**
   * What this target will take when the subject is an external file batch.
   *
   * Checked *before* eligibility, on every hover and again at drop, so a
   * refusal is a refusal with a reason rather than something `canDrop` has to
   * discover. A target that accepts {@link INBOUND_FILE_SUBJECT_KIND} without
   * declaring constraints takes whatever the window's inbound transport
   * itself allows.
   */
  readonly inboundFiles?: InboundFileConstraints;
  /** When true, this element is an auto-scroll owner in addition to overflow ancestors. */
  readonly autoScroll?: boolean;
}

/**
 * What a commit handler is given beside its intent.
 *
 * The subject was always reachable through the snapshot; the inbound batch was
 * not, and a file target that could not see the receipts it just accepted
 * would have to go looking for them. Both are reads: nothing here is a handle,
 * a path, or a `File`.
 */
export interface DropCommitContext {
  readonly subject: DragSubject;
  readonly inboundFiles: InboundFileBatch | null;
}

export type KeyboardDropDirection = "previous" | "next" | "first" | "last";

export interface KeyboardPositionResolverInput {
  readonly direction: KeyboardDropDirection;
  readonly subject: DragSubject;
  readonly operation: DragOperation;
}

export interface KeyboardDropTargetRegistration {
  readonly targetId: string;
  readonly acceptedKinds: ReadonlyArray<string>;
  readonly disabled?: boolean;
  readonly priority?: number;
  readonly label: string;
  readonly order: number;
  readonly resolvePosition: (input: KeyboardPositionResolverInput) => DropPosition | null;
  readonly canDrop: (intent: DropIntent, subject: DragSubject) => boolean | DropEligibility;
  readonly onDrop: (intent: DropIntent) => DragDropCommitResult | Promise<DragDropCommitResult>;
}

export interface KeyboardDropCommand {
  readonly sourceId: string;
  readonly targetId: string;
  readonly position: DropPosition;
}

export interface DragSourceHandle {
  update(registration: DragSourceRegistration): void;
  unregister(): void;
}

export interface DropTargetHandle {
  update(registration: DropTargetRegistration): void;
  unregister(): void;
}

export interface KeyboardDropTargetHandle {
  update(registration: KeyboardDropTargetRegistration): void;
  unregister(): void;
}

export interface DragPreviewSnapshot {
  readonly sourceId: string;
  readonly subject: DragSubject;
  readonly operation: DragOperation;
  readonly x: number;
  readonly y: number;
  readonly label: string;
}

export type DragDropTargetPosture = "accepted" | "rejected" | null;

export interface DragDropSnapshot {
  readonly phase: DragSessionPhase;
  readonly session: DragSession | null;
  readonly inputKind: DragInputKind | null;
  readonly pointer: DragPointerPosition | null;
  readonly sourceId: string | null;
  readonly targetId: string | null;
  readonly targetPosture: DragDropTargetPosture;
  readonly rejectedReason: string | undefined;
  readonly preview: DragPreviewSnapshot | null;
  readonly announcement: string | null;
  /**
   * The current native file export, or `null` when this session is not one.
   *
   * A source whose adapter can export nothing never prepares, so it has no
   * session state to read here; its `data-poodle-drag-export="unavailable"`
   * attribute is the at-rest presentation instead.
   */
  readonly fileExport: DragExportSnapshot | null;
  /** The external files this window is currently being offered, if any. */
  readonly inboundFiles: InboundFileBatch | null;
}

export interface DragAnnouncementEvent {
  readonly kind: DragAnnouncementKind;
  /**
   * The export's own state, when this session is a native file drag-out.
   *
   * The session kind and the artifact's state are different stories, and at a
   * terminal they can disagree: a drag that left for the operating system
   * ends with nothing committed *locally*, which is a cancellation to the
   * kernel and an ordinary ending to the user. Announcing "cancelled" for a
   * file the user successfully dragged onto their desktop would be a lie told
   * only to assistive technology.
   */
  readonly exportState?: DragExportState;
  readonly sourceLabel: string;
  readonly targetLabel?: string;
  readonly position?: DropPosition;
  readonly operation?: DragOperation;
  readonly reason?: string;
}

export interface DragDropCapabilities {
  readonly pointer: boolean;
  readonly touch: boolean;
  readonly keyboard: boolean;
}

export interface DragDropControllerOptions {
  readonly describeAnnouncement?: (event: DragAnnouncementEvent) => string | null;
  readonly createSessionId?: () => string;
  /**
   * Incoming host projection, commit, and accessible target picking for this
   * one document.
   *
   * Per window rather than per source: a projection arrives with no local
   * source at all, and outlives any one subject. It is installed when the
   * controller connects and torn down when it disconnects.
   */
  readonly crossWindowTargetBridge?: CrossWindowDragTargetBridge;
  /**
   * Inbound external files for this one document or window.
   *
   * Per window rather than per target, and *exclusive*: the bridge's
   * `capabilities.transport` names the one transport that owns inbound files
   * here. A webview's own file drag and a native host's file-drop capture can
   * both be live on some platforms, and a surface that listened to both would
   * take one user gesture as two drops.
   */
  readonly inboundFileBridge?: InboundFileHostBridge;
}

export interface DragDropController {
  readonly capabilities: DragDropCapabilities;
  connect(root: Element): () => void;
  registerSource(element: Element, registration: DragSourceRegistration): DragSourceHandle;
  registerTarget(element: Element, registration: DropTargetRegistration): DropTargetHandle;
  registerKeyboardTarget(registration: KeyboardDropTargetRegistration): KeyboardDropTargetHandle;
  requestKeyboardDrop(command: KeyboardDropCommand): boolean;
  getSnapshot(): DragDropSnapshot;
  subscribe(listener: () => void): () => void;
  invalidateLayout(): void;
  cancel(): void;
  destroy(): void;
}
