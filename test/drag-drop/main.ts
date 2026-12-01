import { requireValue } from "../fixtures/require-value";
import { requireMountElement } from "../browser-probe/mount-element";
import { createDragDropController } from "@inflatable-cookie/poodle-core";
import type { DragDropCommitResult } from "@inflatable-cookie/poodle-core";
import "@inflatable-cookie/poodle-core/styles/drag-drop.css";

const root = requireMountElement("root");
const source = requireValue(
  document.querySelector<HTMLButtonElement>("#source"),
  "source fixture button",
);
const target = requireMountElement("target");
const linkSource = document.querySelector<HTMLAnchorElement>("#link-source");
if (!linkSource) {
  throw new Error("Missing fixture element: linkSource");
}
const probe = requireMountElement("probe");
const overlay = requireMountElement("overlay");
const live = requireMountElement("live");
const shift = document.querySelector<HTMLButtonElement>("#shift");
if (!shift) {
  throw new Error("Missing fixture element: shift");
}
const outerScroll = requireMountElement("outer-scroll");
const innerScroll = requireMountElement("inner-scroll");
const nestedSource = document.querySelector<HTMLButtonElement>("#nested-source");
if (!nestedSource) {
  throw new Error("Missing fixture element: nestedSource");
}
const nestedTarget = requireMountElement("nested-target");

source.addEventListener("gotpointercapture", (event) => {
  const pointer = event;
  probe.dataset.captured = "true";
  probe.dataset.captureId = String(pointer.pointerId);
});
source.addEventListener("lostpointercapture", () => {
  probe.dataset.captured = "false";
});

const controller = createDragDropController();
controller.connect(root);

controller.registerSource(source, {
  sourceId: "alpha",
  subject: { kind: "item", id: "alpha" },
  allowedOperations: ["move"],
  label: "Alpha",
  keyboardOrder: 0,
});

controller.registerSource(linkSource, {
  sourceId: "link-alpha",
  subject: { kind: "item", id: "link-alpha" },
  allowedOperations: ["move"],
  label: "Link source",
});

controller.registerTarget(target, {
  targetId: "list",
  acceptedKinds: ["item"],
  label: "List",
  resolvePosition: () => "inside",
  canDrop: (intent) => ({ accepted: true, intent }),
  onDrop: (intent): DragDropCommitResult => {
    probe.dataset.drop = `${intent.targetId}:${intent.position}:${intent.operation}`;
    return { status: "committed" };
  },
});

function paint(): void {
  const snapshot = controller.getSnapshot();
  probe.dataset.phase = snapshot.phase;
  probe.dataset.target = snapshot.targetId ?? "";
  probe.dataset.posture = snapshot.targetPosture ?? "";
  probe.dataset.outerScroll = String(outerScroll.scrollTop);
  probe.dataset.innerScroll = String(innerScroll.scrollTop);
  const captured = [0, 1, 2, 3, 4, 5, 6, 7].some((id) => source.hasPointerCapture(id));
  probe.dataset.captured = captured ? "true" : "false";
  probe.textContent = `${snapshot.phase} ${snapshot.targetId ?? ""} ${snapshot.announcement ?? ""}`;

  overlay.replaceChildren();
  if (snapshot.preview) {
    const preview = document.createElement("div");
    preview.className = "poodle-drag-preview";
    preview.dataset.testid = "preview";
    preview.textContent = snapshot.preview.label;
    preview.style.left = `${snapshot.preview.x}px`;
    preview.style.top = `${snapshot.preview.y}px`;
    overlay.append(preview);
  }
  live.textContent = snapshot.announcement ?? "";
}

controller.subscribe(paint);
paint();

controller.registerSource(nestedSource, {
  sourceId: "nested-alpha",
  subject: { kind: "item", id: "nested-alpha" },
  allowedOperations: ["move"],
  label: "Nested Alpha",
  keyboardOrder: 0,
});

controller.registerTarget(nestedTarget, {
  targetId: "nested-list",
  acceptedKinds: ["item"],
  label: "Nested list",
  autoScroll: true,
  resolvePosition: () => "inside",
  canDrop: (intent) => ({ accepted: true, intent }),
  onDrop: (intent): DragDropCommitResult => {
    probe.dataset.drop = `${intent.targetId}:${intent.position}:${intent.operation}`;
    return { status: "committed" };
  },
});

shift.addEventListener("click", () => {
  target.style.minHeight = "160px";
  target.style.width = "280px";
});

declare global {
  interface Window {
    __poodleDrag: typeof controller;
  }
}
window.__poodleDrag = controller;
