import type {
  DragInputKind,
  DragPointerPosition,
  DragSourceRegistration,
  DropTargetRegistration,
  KeyboardDropDirection,
  KeyboardDropTargetRegistration,
} from "./types";
import type { DragSessionContext, DragSessionPhase } from "../../drag-drop";

export interface SourceEntry {
  element: Element;
  registration: DragSourceRegistration;
  order: number;
  authoredTabIndex: string | null;
  authoredAriaLabel: string | null;
  authoredAriaDescription: string | null;
  authoredDraggable: string | null;
  addedTabIndex: boolean;
  addedAriaLabel: boolean;
}

export interface TargetEntry {
  element: Element;
  registration: DropTargetRegistration;
  order: number;
}

export interface KeyboardTargetEntry {
  registration: KeyboardDropTargetRegistration;
  order: number;
}

export interface DragState {
  phase: DragSessionPhase;
  context: DragSessionContext;
  inputKind: DragInputKind | null;
  pointerPosition: DragPointerPosition | null;
  rejectedReason: string | undefined;
  rejectedTargetId: string | null;
  /** Whether the live session's source narrates itself. See `ownsAnnouncements`. */
  sessionOwnsAnnouncements: boolean;
  /**
   * The host's own name for a subject this window has no source for.
   *
   * Announcements need a name, and an incoming projection or file batch is the
   * only place one exists, so it is held for the session rather than looked up
   * in a registry that will never contain it.
   */
  externalSourceLabel: string | null;
  dropGeneration: number;
  lastKeyboardDirection: KeyboardDropDirection | null;
  keyboardSourceId: string | null;
  keyboardCommandSession: boolean;
  keyboardLogicalSession: boolean;
}

export function createDragState(): DragState {
  return {
    phase: "idle",
    context: { session: null },
    inputKind: null,
    pointerPosition: null,
    rejectedReason: undefined,
    rejectedTargetId: null,
    sessionOwnsAnnouncements: false,
    externalSourceLabel: null,
    dropGeneration: 0,
    lastKeyboardDirection: null,
    keyboardSourceId: null,
    keyboardCommandSession: false,
    keyboardLogicalSession: false,
  };
}

export interface DragRegistry {
  readonly sources: Map<string, SourceEntry>;
  readonly sourcesByElement: Map<Element, string>;
  readonly targets: Map<string, TargetEntry>;
  readonly targetsByElement: Map<Element, string>;
  readonly keyboardTargets: Map<string, KeyboardTargetEntry>;
}

export function createDragRegistry(): DragRegistry {
  return {
    sources: new Map<string, SourceEntry>(),
    sourcesByElement: new Map<Element, string>(),
    targets: new Map<string, TargetEntry>(),
    targetsByElement: new Map<Element, string>(),
    keyboardTargets: new Map<string, KeyboardTargetEntry>(),
  };
}

export interface DragConnection {
  destroyed: boolean;
  connectedRoot: Element | null;
  connectedDocument: Document | null;
  connectedWindow: Window | null;
}

export function createDragConnection(): DragConnection {
  return {
    destroyed: false,
    connectedRoot: null,
    connectedDocument: null,
    connectedWindow: null,
  };
}
