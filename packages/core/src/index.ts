// Public root of @inflatable-cookie/poodle-core: the documented headless
// behaviour subset plus the Spec 069 drag and file bridges. Adapter-only
// internals live on @inflatable-cookie/poodle-core/internal and are not part
// of the public custom-control contract.

export type { TransitionResult } from "./machine";

export { findNextEnabledIndex, firstEnabledIndex } from "./nav";

export { singleSelectTransition } from "./single-select";
export type {
  SingleSelectContext,
  SingleSelectEvent,
  SelectOption,
  SingleSelectEffect,
  SingleSelectResult,
} from "./single-select";

export { mergeTokens, splitTokenInput, tokenBackspaceRemoves } from "./token";
export type { TokenSplit } from "./token";

export { disclosureTransition } from "./disclosure";
export type {
  DisclosureContext,
  DisclosureEvent,
  DisclosureEffect,
  DisclosureResult,
} from "./disclosure";

export { hoverTransition } from "./hover";
export type { HoverState, HoverContext, HoverEvent, HoverEffect, HoverResult } from "./hover";

export { popoverTransition } from "./popover";
export type {
  PopoverState,
  PopoverContext,
  PopoverEvent,
  PopoverEffect,
  PopoverResult,
  PopoverInitialFocus,
} from "./popover";

export { resolveOverlayPosition } from "./position";
export type {
  OverlayPlacement,
  OverlaySide,
  RectLike,
  ViewportSize,
  OverlayPosition,
} from "./position";

export { moveActiveOption, reconcileActiveOption } from "./active-option";
export type { ActiveOption, ActiveOptionMove } from "./active-option";

export { selectionTransition } from "./selection";
export type { SelectionOptions, SelectionEvent } from "./selection";

export { resolveTheme } from "./theme-resolver";
export type {
  ThemeSettings,
  ResolvedTheme,
  ThemeReport,
  ThemeRoles,
  ThemeRole,
  ThemeScheme,
  ThemeColorInput,
  ThemeColor,
} from "./theme-resolver";

export { themePresets } from "./theme-presets";
export type { ThemePreset } from "./theme-presets";

export { themeTokens } from "./theme-tokens";
export type { ThemeTokenPath } from "./theme-tokens";
export { applyCustomTheme, themeCssProperties } from "./theme-custom";

export { registerDismissLayer, layerContains } from "./dom/dismiss";
export type { DismissLayer } from "./dom/dismiss";

export { getFocusableElements, trapFocusKeydown } from "./dom/focus";

export { pointAnchor, observeAnchorMovement } from "./dom/anchor";
export type { VirtualAnchor, AnchorTarget, AnchorObservation } from "./dom/anchor";

export { createDragDropController } from "./dom/drag-drop-controller";
export type {
  DragDropControllerOptions,
  DragDropController,
  DragDropCapabilities,
  DragSourceRegistration,
  DropTargetRegistration,
  KeyboardDropTargetRegistration,
  KeyboardDropCommand,
  DragSourceHandle,
  DropTargetHandle,
  KeyboardDropTargetHandle,
  DragDropSnapshot,
  DragPreviewSnapshot,
  DragDropTargetPosture,
  DragAnnouncementEvent,
  DragInputKind,
  DragPointerPosition,
  DragActivationConstraints,
  DragActivationDistance,
  DragActivationHold,
  DragPositionResolverInput,
  DropCommitContext,
  KeyboardDropDirection,
  KeyboardPositionResolverInput,
} from "./dom/drag-drop-controller";

export type {
  DragOperation,
  DragSubject,
  DropPosition,
  StandardDropPosition,
  DropDestination,
  DropIntent,
  DropResolveResult,
  ResolvedDropPosition,
  DropEligibility,
  DragSessionPhase,
  DragCancelReason,
  DragTerminalOutcome,
  DragDropCommitResult,
  DragAnnouncementKind,
  DragSession,
} from "./drag-drop";

export type {
  CrossWindowDragCapabilities,
  CrossWindowDragReceipt,
  CrossWindowDragTransport,
  CrossWindowDragPrepareRequest,
  CrossWindowDragProjection,
  CrossWindowDragTargetEvent,
  CrossWindowDragCommitRequest,
  CrossWindowDragSourceBridge,
  CrossWindowDragTargetBridge,
} from "./cross-window-drag";

export type {
  DragExportCapabilities,
  DragExportForm,
  PreparedFileExport,
  DragExportPrepareRequest,
  DragExportTerminal,
  DragExportBridge,
  DragExportState,
  DragExportSnapshot,
  InboundFileTransport,
  InboundFileCapabilities,
  InboundFileReceipt,
  InboundFileBatch,
  InboundFileConstraints,
  InboundFileEvent,
  InboundFileOutcome,
  InboundFileHostBridge,
} from "./external-file-drag";

// Spec 069 drag and file bridges.
export {
  INBOUND_FILE_SUBJECT_KIND,
  INBOUND_FILE_PROTOCOL_VERSION,
  isInboundFileDomBridge,
} from "./external-file-drag";
export type { InboundFileDomBridge } from "./external-file-drag";

export { createInboundFileDataTransferBridge } from "./dom/inbound-file-data-transfer";
export type {
  InboundFileDataTransferBridge,
  InboundFileDataTransferOptions,
} from "./dom/inbound-file-data-transfer";

export {
  CROSS_WINDOW_DRAG_PROTOCOL_VERSION,
  CROSS_WINDOW_DRAG_MIME_TYPE,
  isCrossWindowDragReceipt,
  sameCrossWindowDragReceipt,
} from "./cross-window-drag";

export { createCrossWindowDataTransferAdapter } from "./dom/cross-window-data-transfer";
export type {
  CrossWindowDataTransferAdapter,
  CrossWindowDataTransferAdapterOptions,
  CrossWindowDataTransferLike,
} from "./dom/cross-window-data-transfer";
