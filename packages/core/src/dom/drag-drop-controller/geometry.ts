import { asDropResolveResult, resolveDropTarget } from "../../drag-drop";
import type {
  DragOperation,
  DragSubject,
  DropEligibility,
  DropIntent,
  DropTargetCandidate,
} from "../../drag-drop";
import { isDomInstance } from "../native-types";
import { resolveAutoScroll } from "../drag-drop-auto-scroll";
import type {
  AutoScrollCandidate,
  AutoScrollMetrics,
  AutoScrollRect,
} from "../drag-drop-auto-scroll";
import { collectScrollParents } from "../anchor";
import type { DragConnection, DragRegistry, DragState, SourceEntry, TargetEntry } from "./state";
import type { DragInputKind } from "./types";
import type { createSessionDriver } from "./session";
import type { createInboundFiles } from "./inbound-files";
import type { createDragPresentation } from "./presentation";

interface TargetEvaluation {
  candidate: DropTargetCandidate;
  rejected?: { reason?: string };
}

export interface CachedRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

function copyRect(rect: DOMRectReadOnly): CachedRect {
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    left: rect.left,
  };
}

function containsPoint(rect: CachedRect, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

export function eligibilityFromCanDrop(
  result: boolean | DropEligibility,
  intent: DropIntent,
): DropEligibility {
  if (typeof result === "boolean") {
    return result ? { accepted: true, intent } : { accepted: false };
  }
  return result;
}

const SCROLL_OVERFLOW = /(auto|scroll|overlay)/;

function hitElementFromPoint(doc: Document, x: number, y: number): Element | null {
  const stack =
    typeof doc.elementsFromPoint === "function"
      ? doc.elementsFromPoint(x, y)
      : [doc.elementFromPoint(x, y)];
  for (const node of stack) {
    if (!isDomInstance(node, Element)) {
      continue;
    }
    if (
      node.classList.contains("poodle-drag-overlay") ||
      node.classList.contains("poodle-drag-preview")
    ) {
      continue;
    }
    const style = node.ownerDocument.defaultView?.getComputedStyle(node);
    if (style?.pointerEvents === "none") {
      continue;
    }
    return node;
  }
  return null;
}

function isScrollOwner(element: Element): element is HTMLElement {
  if (!isDomInstance(element, HTMLElement)) {
    return false;
  }
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  if (!style) {
    return false;
  }
  return SCROLL_OVERFLOW.test(`${style.overflowY} ${style.overflowX} ${style.overflow}`);
}

function axisAllowsScroll(axisValue: string, shorthand: string): boolean {
  const value = axisValue === "" || axisValue === "visible" ? shorthand : axisValue;
  return SCROLL_OVERFLOW.test(value);
}

function measureScrollMetrics(element: HTMLElement): AutoScrollMetrics {
  const rect = element.getBoundingClientRect();
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  const overflowX = style ? axisAllowsScroll(style.overflowX, style.overflow) : true;
  const overflowY = style ? axisAllowsScroll(style.overflowY, style.overflow) : true;
  return {
    scrollTop: element.scrollTop,
    scrollLeft: element.scrollLeft,
    scrollHeight: element.scrollHeight,
    scrollWidth: element.scrollWidth,
    clientHeight: element.clientHeight,
    clientWidth: element.clientWidth,
    rect: { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left },
    overflowX,
    overflowY,
  };
}

function scrollOwnerDepth(element: Element): number {
  let depth = isScrollOwner(element) ? 1 : 0;
  let current: HTMLElement | null = element.parentElement;
  while (current) {
    if (isScrollOwner(current)) {
      depth += 1;
    }
    current = current.parentElement;
  }
  return depth;
}

function applyAutoScroll(
  id: string,
  dx: number,
  dy: number,
  owners: Array<AutoScrollCandidate & { element: HTMLElement }>,
): boolean {
  const owner = owners.find((entry) => entry.id === id);
  if (!owner) {
    return false;
  }
  const beforeTop = owner.element.scrollTop;
  const beforeLeft = owner.element.scrollLeft;
  if (dy !== 0) {
    owner.element.scrollTop = beforeTop + dy;
  }
  if (dx !== 0) {
    owner.element.scrollLeft = beforeLeft + dx;
  }
  return owner.element.scrollTop !== beforeTop || owner.element.scrollLeft !== beforeLeft;
}

export function createDropGeometry(
  state: DragState,
  registry: DragRegistry,
  connection: DragConnection,
  dependencies: {
    session: Pick<ReturnType<typeof createSessionDriver>, "currentSource" | "dispatch">;
    inboundFiles: Pick<ReturnType<typeof createInboundFiles>, "inboundRefusal">;
    presentation: Pick<
      ReturnType<typeof createDragPresentation>,
      "announce" | "targetPostureChanged" | "publishDomState"
    >;
  },
) {
  const rects = new Map<Element, CachedRect>();

  let layoutDirty = true;

  let autoScrollFrame: number | null = null;

  let autoScrollRunning = false;

  let lastAutoScrollTs: number | null = null;

  const scrollOwnerIds = new WeakMap<Element, string>();

  let scrollOwnerSeq = 0;

  function measure(element: Element): CachedRect {
    const cached = rects.get(element);
    if (!layoutDirty && cached) {
      return cached;
    }
    const next = copyRect(element.getBoundingClientRect());
    rects.set(element, next);
    return next;
  }

  function refreshLayout(): void {
    if (!layoutDirty) {
      return;
    }
    rects.clear();
    for (const source of registry.sources.values()) {
      measure(source.element);
    }
    for (const target of registry.targets.values()) {
      measure(target.element);
    }
    layoutDirty = false;
  }

  function targetDepth(element: Element): number {
    let depth = 0;
    let current: Element | null = element.parentElement;
    while (current) {
      if (registry.targetsByElement.has(current)) {
        depth += 1;
      }
      current = current.parentElement;
    }
    return depth;
  }

  function scrollOwnerId(element: Element): string {
    const existing = scrollOwnerIds.get(element);
    if (existing) {
      return existing;
    }
    scrollOwnerSeq += 1;
    const id = `scroll-${scrollOwnerSeq}`;
    scrollOwnerIds.set(element, id);
    return id;
  }

  function considerScrollOwner(
    element: Element | null,
    seen: Set<Element>,
    list: Array<AutoScrollCandidate & { element: HTMLElement }>,
    explicit = false,
  ): void {
    if (!isDomInstance(element, HTMLElement) || seen.has(element)) {
      return;
    }
    if (!explicit && !isScrollOwner(element)) {
      return;
    }
    seen.add(element);
    list.push({
      id: scrollOwnerId(element),
      depth: scrollOwnerDepth(element),
      metrics: measureScrollMetrics(element),
      element,
    });
  }

  function collectAutoScrollCandidates(): Array<AutoScrollCandidate & { element: HTMLElement }> {
    const seen = new Set<Element>();
    const list: Array<AutoScrollCandidate & { element: HTMLElement }> = [];
    const origins: Array<Element | null> = [];

    if (connection.connectedDocument && state.pointerPosition) {
      origins.push(
        hitElementFromPoint(
          connection.connectedDocument,
          state.pointerPosition.x,
          state.pointerPosition.y,
        ),
      );
    }
    origins.push(connection.connectedRoot);
    for (const target of registry.targets.values()) {
      if (target.registration.autoScroll) {
        origins.push(target.element);
      }
    }

    for (const origin of origins) {
      const explicit =
        isDomInstance(origin, Element) &&
        [...registry.targets.values()].some(
          (target) => target.registration.autoScroll && target.element === origin,
        );
      considerScrollOwner(origin, seen, list, explicit);
      if (isDomInstance(origin, Element)) {
        for (const parent of collectScrollParents(origin)) {
          considerScrollOwner(parent, seen, list);
        }
      }
    }

    const scrolling = connection.connectedDocument?.scrollingElement ?? null;
    considerScrollOwner(scrolling, seen, list);
    return list;
  }

  function isExplicitAutoScrollTree(element: HTMLElement): boolean {
    for (const target of registry.targets.values()) {
      if (!target.registration.autoScroll) {
        continue;
      }
      if (
        target.element === element ||
        element.contains(target.element) ||
        target.element.contains(element)
      ) {
        return true;
      }
    }
    return false;
  }

  function rectOverflowsClip(rect: CachedRect, clip: AutoScrollRect): boolean {
    // Ignore a focus-ring's worth of ink (~width-focus + offset) so a tab
    // strip does not start auto-scrolling from outline overflow.
    const slop = 4;
    return (
      rect.top < clip.top - slop ||
      rect.bottom > clip.bottom + slop ||
      rect.left < clip.left - slop ||
      rect.right > clip.right + slop
    );
  }

  /**
   * Page-level (and other ancestor) auto-scroll is for revealing clipped
   * sources or drop targets. A tab strip fully visible in a catalogue scroller
   * must not shove the strip away from the pointer.
   */
  function candidateRevealsClippedWork(
    owner: AutoScrollCandidate & { element: HTMLElement },
    source: SourceEntry | undefined,
  ): boolean {
    if (isExplicitAutoScrollTree(owner.element)) {
      return true;
    }
    const clip = owner.metrics.rect;
    const kind = state.context.session?.subject.kind;
    if (source && rectOverflowsClip(measure(source.element), clip)) {
      return true;
    }
    if (!kind) {
      return false;
    }
    for (const target of registry.targets.values()) {
      if (!target.registration.acceptedKinds.includes(kind)) {
        continue;
      }
      if (rectOverflowsClip(measure(target.element), clip)) {
        return true;
      }
    }
    return false;
  }

  function stopAutoScroll(): void {
    autoScrollRunning = false;
    lastAutoScrollTs = null;
    if (autoScrollFrame !== null && connection.connectedWindow) {
      connection.connectedWindow.cancelAnimationFrame(autoScrollFrame);
    }
    autoScrollFrame = null;
  }

  function startAutoScroll(): void {
    if (state.phase !== "dragging" || state.inputKind === "keyboard") {
      return;
    }
    autoScrollRunning = true;
    scheduleAutoScroll();
  }

  function scheduleAutoScroll(): void {
    if (!autoScrollRunning || autoScrollFrame !== null || !connection.connectedWindow) {
      return;
    }
    autoScrollFrame = -1;
    let sync = true;
    const frame = connection.connectedWindow.requestAnimationFrame((now) => {
      if (autoScrollFrame === -1 || autoScrollFrame === frame) {
        autoScrollFrame = null;
      }
      const keepGoing = onAutoScrollFrame(now);
      if (!sync && keepGoing) {
        scheduleAutoScroll();
      }
    });
    sync = false;
    if (autoScrollFrame === -1) {
      autoScrollFrame = frame;
    }
  }

  function onAutoScrollFrame(now: number): boolean {
    if (!autoScrollRunning || state.phase !== "dragging" || !state.pointerPosition) {
      stopAutoScroll();
      return false;
    }
    const dt = lastAutoScrollTs === null ? 16 : Math.min(Math.max(now - lastAutoScrollTs, 0), 64);
    if (dt === 0) {
      return true;
    }
    lastAutoScrollTs = now;
    refreshLayout();
    const owners = collectAutoScrollCandidates().filter((owner) =>
      candidateRevealsClippedWork(owner, dependencies.session.currentSource()),
    );
    const intent = resolveAutoScroll(owners, state.pointerPosition, dt);
    if (!intent || !applyAutoScroll(intent.id, intent.dx, intent.dy, owners)) {
      lastAutoScrollTs = null;
      return false;
    }
    layoutDirty = true;
    hitTest(state.pointerPosition.x, state.pointerPosition.y);
    return true;
  }

  function evaluateTarget(
    entry: TargetEntry,
    x: number,
    y: number,
    subject: DragSubject,
    operation: DragOperation,
    kind: DragInputKind,
  ): TargetEvaluation {
    const rect = measure(entry.element);
    const inside = containsPoint(rect, x, y);
    const resolved = inside
      ? asDropResolveResult(
          entry.registration.resolvePosition({
            x,
            y,
            // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The cached copy carries every DOMRect coordinate in the existing resolver contract.
            rect: rect as DOMRectReadOnly,
            subject,
            operation,
            inputKind: kind,
          }),
        )
      : null;
    const position = resolved?.position ?? null;

    let eligibility: DropEligibility = { accepted: false };
    if (
      position !== null &&
      !entry.registration.disabled &&
      entry.registration.acceptedKinds.includes(subject.kind)
    ) {
      const intent: DropIntent = {
        targetId: entry.registration.targetId,
        position,
        operation,
        destination: resolved?.destination,
      };
      // External data is validated before the target is asked, so a consumer
      // resolver never has to defend itself against a hostile batch.
      const refusal = dependencies.inboundFiles.inboundRefusal(
        entry.registration.inboundFiles,
        subject,
      );
      eligibility =
        refusal === null
          ? eligibilityFromCanDrop(entry.registration.canDrop(intent, subject), intent)
          : { accepted: false, reason: refusal };
    }

    return {
      candidate: {
        targetId: entry.registration.targetId,
        depth: targetDepth(entry.element),
        order: entry.order,
        priority: entry.registration.priority,
        containsPoint: inside && position !== null,
        eligibility,
      },
      rejected:
        inside && position !== null && eligibility.accepted === false
          ? { reason: eligibility.reason }
          : undefined,
    };
  }

  function hitTest(x: number, y: number): void {
    const session = state.context.session;
    if (!session || state.phase !== "dragging" || state.inputKind === null) {
      return;
    }

    refreshLayout();
    const candidates: Array<DropTargetCandidate> = [];
    let rejected: { targetId: string; reason?: string } | null = null;

    for (const entry of registry.targets.values()) {
      const { candidate, rejected: local } = evaluateTarget(
        entry,
        x,
        y,
        session.subject,
        session.operation,
        state.inputKind,
      );
      candidates.push(candidate);
      if (local && rejected === null) {
        rejected = { targetId: entry.registration.targetId, reason: local.reason };
      }
    }

    const intent = resolveDropTarget(candidates);
    state.rejectedTargetId = intent ? null : (rejected?.targetId ?? null);
    state.rejectedReason = intent ? undefined : rejected?.reason;

    if (intent) {
      dependencies.session.dispatch({
        type: "TARGET_INTENT",
        sessionId: session.sessionId,
        intent,
      });
    } else if (session.intent) {
      dependencies.session.dispatch({ type: "TARGET_CLEARED", sessionId: session.sessionId });
      if (state.rejectedTargetId) {
        dependencies.presentation.announce("rejected", {
          status: "rejected",
          reason: state.rejectedReason,
        });
      }
    } else if (dependencies.presentation.targetPostureChanged()) {
      dependencies.presentation.publishDomState();
      if (state.rejectedTargetId) {
        dependencies.presentation.announce("rejected", {
          status: "rejected",
          reason: state.rejectedReason,
        });
      }
    } else if (state.rejectedTargetId) {
      dependencies.presentation.announce("rejected", {
        status: "rejected",
        reason: state.rejectedReason,
      });
    }
  }

  function markLayoutDirty(): void {
    layoutDirty = true;
  }

  function forgetLayout(element: Element): void {
    rects.delete(element);
    layoutDirty = true;
  }

  return {
    stopAutoScroll,
    hitTest,
    startAutoScroll,
    measure,
    refreshLayout,
    evaluateTarget,
    markLayoutDirty,
    scheduleAutoScroll,
    forgetLayout,
  };
}
