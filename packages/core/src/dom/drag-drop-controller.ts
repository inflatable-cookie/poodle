/**
 * Same-document drag-and-drop web controller.
 *
 * Architecture: docs/knowledge/architecture/011-drag-and-drop-substrate.md.
 * Spec: docs/knowledge/specs/069-dependable-drag-and-drop-substrate.md.
 *
 * Owns pointer/keyboard sensors, cached geometry, effect execution, and
 * presentation snapshots. Session phase, arbitration, and exactly-once
 * terminals stay in `dragSessionTransition` / `resolveDropTarget`.
 */

export { createDragDropController } from "./drag-drop-controller/controller";
export type * from "./drag-drop-controller/types";
export type { DragDropCommitResult, ResolvedDropPosition } from "../drag-drop";
