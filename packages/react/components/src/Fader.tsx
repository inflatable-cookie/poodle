import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import { audioValueText, createFaderContext, faderPointToNorm, faderTransition, faderVisualState, normalizeAudioValue, type AudioAutomationState, type AudioValueEffect, type AudioValueFormat, type AudioValueLaw, type FaderContext } from "@inflatable-cookie/poodle-core/internal";
import "@inflatable-cookie/poodle-core/styles/fader.css";
import { FaderVisual } from "./audio/FaderVisual";
import { useAudioPresentation, type AudioPresentationProps } from "./audio/useAudioPresentation";

export interface FaderProps extends AudioPresentationProps {
  value?: number; min?: number; max?: number; law?: AudioValueLaw;
  orientation?: "horizontal" | "vertical"; detents?: number[]; detentSnap?: number;
  defaultValue?: number; keyboardStep?: number; format?: AudioValueFormat;
  automation?: AudioAutomationState; disabled?: boolean; ariaLabel?: string | null;
  onValueChange?: (value: number) => void; onValueCommit?: (value: number) => void;
  onGestureBegin?: () => void; onGestureEnd?: () => void;
}

export function Fader({ size, sizeRole, density, value, min = 0, max = 1, law = { type: "linear" }, orientation = "vertical", detents = [], detentSnap = 0.015, defaultValue = 0, keyboardStep = 0.01, format = { type: "number", decimals: 2 }, automation = "none", disabled = false, ariaLabel = null, onValueChange, onValueCommit, onGestureBegin, onGestureEnd }: FaderProps) {
  const presentation = useAudioPresentation({ size, sizeRole, density });
  const [uncontrolled, setUncontrolled] = useState(0);
  const [machine, setMachine] = useState(createFaderContext);
  const [entryDraft, setEntryDraft] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const entry = useRef<HTMLInputElement>(null);
  const activePointer = useRef<number | null>(null);
  const skipEntryBlur = useRef(false);
  const cancelOnUnmount = useRef<(pointerId?: number | null) => void>(() => {});
  const effectBatches = useRef<AudioValueEffect[][]>([]);
  const drainingEffects = useRef(false);
  /**
   * The machine state this adapter last produced, written before any host
   * callback runs. Terminal cleanup reads it rather than a render's `context`,
   * because a host that unmounts the control from inside `onGestureBegin` or
   * `onValueChange` tears down before React commits the render that opened the
   * gesture.
   */
  const live = useRef<FaderContext | null>(null);
  const currentValue = value ?? uncontrolled;
  const context: FaderContext = { ...machine, value: currentValue, min, max, law, orientation, detents, detentSnap, defaultValue, keyboardStep, format, automation, disabled };
  const visualState = faderVisualState(context);
  const valueText = audioValueText(context);
  const detentNorms = detents.map((detent) => normalizeAudioValue(detent, min, max, law));
  useEffect(() => { if (context.entryOpen) { entry.current?.focus(); entry.current?.select(); } }, [context.entryOpen]);
  function dispatch(effect: AudioValueEffect) {
    if (effect.type === "emitValueChange") { if (value === undefined) setUncontrolled(effect.value); onValueChange?.(effect.value); }
    else if (effect.type === "emitValueCommit") { if (value === undefined) setUncontrolled(effect.value); onValueCommit?.(effect.value); }
    else if (effect.type === "beginGesture") onGestureBegin?.();
    else if (effect.type === "endGesture") onGestureEnd?.();
    else if (effect.type === "requestEntryFocus") { skipEntryBlur.current = false; setEntryDraft(valueText); }
  }
  /**
   * Effect batches drain in order even when a host tears the control down from
   * inside one of them. A teardown that lands mid-batch queues its terminal
   * instead of interleaving, so no callback from the accepted transition can
   * run after the terminal that teardown triggered.
   */
  function run(effects: AudioValueEffect[]) {
    effectBatches.current.push(effects);
    if (drainingEffects.current) return;
    drainingEffects.current = true;
    try {
      for (let batch = effectBatches.current.shift(); batch; batch = effectBatches.current.shift()) {
        for (const effect of batch) dispatch(effect);
      }
    } finally {
      drainingEffects.current = false;
    }
  }
  function commit(result: { context: FaderContext; effects: Parameters<typeof run>[0] }) {
    live.current = result.context;
    setMachine(result.context);
    run(result.effects);
  }
  function send(event: Parameters<typeof faderTransition>[1]) { commit(faderTransition(context, event)); }
  /** Terminals resolve from the live snapshot, never from a render. */
  function terminate(type: "DRAG_END" | "DRAG_CANCEL") { commit(faderTransition(live.current ?? context, { type })); }
  function pointNorm(event: PointerEvent<HTMLDivElement>) { return faderPointToNorm({ x: event.clientX, y: event.clientY }, root.current!.getBoundingClientRect(), orientation); }
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    // One primary pointer owns the gesture. A second pointer-down cannot
    // replace the active pointer or open a second gesture.
    if (event.button !== 0 || disabled || activePointer.current !== null || !root.current) return;
    event.preventDefault(); activePointer.current = event.pointerId; root.current.setPointerCapture(event.pointerId);
    const valueNorm = pointNorm(event);
    const begun = faderTransition(context, { type: "DRAG_BEGIN", position: valueNorm, fine: event.shiftKey });
    const moved = faderTransition(begun.context, { type: "DRAG_SET_NORM", valueNorm, fine: event.shiftKey });
    commit({ context: moved.context, effects: [...begun.effects, ...moved.effects] });
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) { if (activePointer.current === event.pointerId) send({ type: "DRAG_SET_NORM", valueNorm: pointNorm(event), fine: event.shiftKey }); }
  function pointerUp(event: PointerEvent<HTMLDivElement>) { if (activePointer.current === event.pointerId) { activePointer.current = null; terminate("DRAG_END"); } }
  /**
   * Pointer cancel, lost capture, and teardown all close the gesture the same
   * way, so a captured gesture can never outlive its pointer or its component.
   * A stale pointer id is ignored, and the machine makes a repeat inert.
   */
  function cancelGesture(pointerId: number | null = null) {
    if (activePointer.current === null || (pointerId !== null && activePointer.current !== pointerId)) return;
    activePointer.current = null; terminate("DRAG_CANCEL");
  }
  cancelOnUnmount.current = cancelGesture;
  useEffect(() => () => cancelOnUnmount.current(), []);
  function keydown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter") { event.preventDefault(); send({ type: "ENTRY_OPEN" }); return; }
    const directions: Record<string, -1 | 1> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -1, PageUp: 1 };
    const direction = directions[event.key];
    if (direction) { event.preventDefault(); send({ type: "KEY_NUDGE", direction, multiplier: event.key.startsWith("Page") ? 10 : 1, fine: event.shiftKey }); }
    else if (event.key === "Home" || event.key === "End") { event.preventDefault(); send({ type: "KEY_BOUND", bound: event.key === "Home" ? "min" : "max" }); }
  }
  function wheel(event: WheelEvent<HTMLDivElement>) { event.preventDefault(); send({ type: "WHEEL", direction: event.deltaY < 0 ? 1 : -1, fine: event.shiftKey }); }
  return <div ref={root} className="poodle-fader" data-size={presentation.size} data-density={presentation.density} role="slider" tabIndex={disabled ? undefined : 0} aria-label={ariaLabel ?? undefined} aria-orientation={orientation} aria-valuemin={min} aria-valuemax={max} aria-valuenow={currentValue} aria-valuetext={valueText} aria-disabled={disabled} data-scope="fader" data-part="root" data-orientation={orientation} data-state={visualState.drag === "none" ? "idle" : visualState.drag} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={(event) => cancelGesture(event.pointerId)} onLostPointerCapture={(event) => cancelGesture(event.pointerId)} onMouseEnter={() => send({ type: "HOVER", value: true })} onMouseLeave={() => send({ type: "HOVER", value: false })} onFocus={() => send({ type: "FOCUS", value: true })} onBlur={() => send({ type: "FOCUS", value: false })} onWheel={wheel} onDoubleClick={(event) => { event.preventDefault(); send({ type: "RESET" }); }} onKeyDown={keydown}>
    <FaderVisual visualState={visualState} orientation={orientation} detents={detentNorms} />
    {context.entryOpen && <input ref={entry} className="poodle-fader__entry" aria-label={`${ariaLabel ?? "Fader"} value`} value={entryDraft} onChange={(event) => setEntryDraft(event.currentTarget.value)} onKeyDown={(event) => {
      if (event.key === "Enter") { event.preventDefault(); skipEntryBlur.current = true; send({ type: "ENTRY_COMMIT", text: entryDraft }); root.current?.focus(); }
      else if (event.key === "Escape") { event.preventDefault(); skipEntryBlur.current = true; send({ type: "ENTRY_CANCEL" }); root.current?.focus(); }
    }} onBlur={() => { if (skipEntryBlur.current) skipEntryBlur.current = false; else send({ type: "ENTRY_COMMIT", text: entryDraft }); }} />}
  </div>;
}
