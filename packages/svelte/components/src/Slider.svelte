<script lang="ts">
  import "@inflatable-cookie/poodle-core/styles/slider.css";
  import {
    createSliderControlContext, layoutSliderBlock, measureInlineAdvance,
    normalizeSliderValue, resolveSliderVisibleValue, safeSliderMax,
    sliderBlockDockingFits, sliderControlTransition, sliderFamilyCapsuleSpan, sliderFamilyResolvedFont, sliderFamilyValueDockedToMarker,
    sliderFamilyValueNorm, sliderTransition, sliderVisualState,
    type AudioValueLaw, type SliderContext, type SliderControlContext,
    type SliderDirection, type SliderPolarity, type SliderVariant,
  } from "@inflatable-cookie/poodle-core/internal";
  import { onDestroy } from "svelte";

  import { joinStyles } from "./internal";
  import { getUiPresentation, resolveSemanticControlSize } from "./presentation";

  import type { ControlDensity, ControlSize, Orientation, SemanticControlSizeRole } from "./types";

  interface Props {
    size?: ControlSize | null;
    sizeRole?: SemanticControlSizeRole;
    density?: ControlDensity | null;
    value?: number;
    min?: number;
    max?: number;
    step?: number;
    variant?: SliderVariant;
    direction?: SliderDirection;
    polarity?: SliderPolarity;
    centerValue?: number | null;
    law?: AudioValueLaw;
    orientation?: Orientation;
    disabled?: boolean;
    ariaLabel?: string | null;
    valueText?: string | null;
    visibleLabel?: string | null;
    formatVisibleValue?: ((value: number) => string) | undefined;
    onValueChange?: ((value: number) => void) | undefined;
    onValueCommit?: ((value: number) => void) | undefined;
  }

  let {
    size = null,
    sizeRole = "control",
    density = null,
    value = $bindable(0),
    min = 0,
    max = 100,
    step = 1,
    variant = "block",
    direction = "ltr",
    polarity = "unipolar",
    centerValue = null,
    law = { type: "linear" },
    orientation = "horizontal",
    disabled = false,
    ariaLabel = null,
    valueText = null,
    visibleLabel = null,
    formatVisibleValue = undefined,
    onValueChange = undefined,
    onValueCommit = undefined,
  }: Props = $props();

  const uiPresentation = getUiPresentation();

  const resolvedSize = $derived(size ?? resolveSemanticControlSize($uiPresentation.sizeScale, sizeRole));
  const resolvedDensity = $derived(density ?? $uiPresentation.density);
  const machineContext = $derived<SliderContext>({ value, min, max, step, disabled });
  let controlMachine = $state(createSliderControlContext());
  let root: HTMLDivElement;
  let capsule = $state<HTMLSpanElement | undefined>(undefined);
  let capsuleSpan = $state(0);
  let activePointer: number | null = null;
  const controlContext = $derived<SliderControlContext>({ ...controlMachine, value, min, max, step, disabled, law, polarity, centerValue });
  const visualState = $derived(sliderVisualState(controlContext));
  const safeMax = $derived(safeSliderMax(min, max));
  const displayValue = $derived(normalizeSliderValue(machineContext, value));
  const sliderStyle = $derived(joinStyles([
    `--poodle-slider-percent: ${visualState.valueNorm * 100}%`,
    `--poodle-slider-fill-start: ${visualState.fillStartNorm * 100}%`,
    `--poodle-slider-fill-span: ${visualState.fillSpanNorm * 100}%`,
    `--poodle-slider-center: ${visualState.centerNorm * 100}%`,
  ]));
  const block = $derived(variant === "block");
  const visibleValueText = $derived(resolveSliderVisibleValue(displayValue, min, step, formatVisibleValue));
  const visibleLabelText = $derived(visibleLabel && visibleLabel !== "" ? visibleLabel : null);
  const blockLayout = $derived.by(() => {
    if (!block) return { labelInline: false, valueInline: false };
    const font = capsule ? sliderFamilyResolvedFont(capsule) : "14px sans-serif";
    return layoutSliderBlock({
      capsuleSpan,
      label: visibleLabelText,
      valueText: visibleValueText,
      measure: (text) => measureInlineAdvance(text, font),
    });
  });
  const valueDockCandidate = $derived.by(() => {
    if (!block || orientation !== "horizontal" || !capsule || capsuleSpan <= 0 || visibleValueText == null) return false;
    const font = sliderFamilyResolvedFont(capsule);
    const valueAdvance = measureInlineAdvance(visibleValueText, font);
    // 12px end inset + 4px breathing room between the glyph and marker.
    return sliderFamilyValueDockedToMarker({ valueNorm: visualState.valueNorm, span: capsuleSpan, advance: valueAdvance });
  });
  const valueDockedToMarker = $derived.by(() => {
    if (!valueDockCandidate || !capsule || capsuleSpan <= 0 || visibleValueText == null) return false;
    const font = sliderFamilyResolvedFont(capsule);
    return sliderBlockDockingFits({
      span: capsuleSpan,
      labelAdvance: visibleLabelText ? measureInlineAdvance(visibleLabelText, font) : 0,
      valueAdvance: measureInlineAdvance(visibleValueText, font),
      valueNorm: visualState.valueNorm,
      markerInterior: visualState.fillTone === "negative" ? 1 : -1,
    });
  });

  function send(type: "INPUT" | "COMMIT", event: Event): void {
    const raw = Number((event.currentTarget as HTMLInputElement).value);
    const result = sliderTransition(machineContext, { type, raw });

    for (const effect of result.effects) {
      value = effect.value;

      if (effect.type === "emitValueChange") {
        onValueChange?.(effect.value);
      } else if (effect.type === "emitValueCommit") {
        onValueCommit?.(effect.value);
      }
    }
  }

  function runControl(event: Parameters<typeof sliderControlTransition>[1]): void {
    const result = sliderControlTransition(controlContext, event);
    controlMachine = result.context;
    for (const effect of result.effects) {
      value = effect.value;
      if (effect.type === "emitValueChange") onValueChange?.(effect.value);
      else onValueCommit?.(effect.value);
    }
  }

  function pointNorm(event: PointerEvent): number {
    const rect = block && capsule ? capsule.getBoundingClientRect() : root.getBoundingClientRect();
    return sliderFamilyValueNorm({
      rect,
      orientation,
      direction,
      clientX: event.clientX,
      clientY: event.clientY,
    });
  }

  function pointerDown(event: PointerEvent): void {
    if (event.button !== 0 || disabled) return;
    const target = block ? (event.currentTarget as HTMLElement) : root;
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    activePointer = event.pointerId;
    target.setPointerCapture(event.pointerId);
    runControl({ type: "POINTER_BEGIN", valueNorm: pointNorm(event) });
  }
  function pointerMove(event: PointerEvent): void {
    if (activePointer === event.pointerId) {
      event.stopPropagation();
      runControl({ type: "POINTER_MOVE", valueNorm: pointNorm(event) });
    }
  }
  function terminate(pointerId: number | null = null): void {
    if (activePointer === null || (pointerId !== null && activePointer !== pointerId)) return;
    activePointer = null;
    runControl({ type: "POINTER_END" });
  }
  function pointerEnd(event: PointerEvent): void {
    event.stopPropagation();
    terminate(event.pointerId);
  }
  function controlKey(event: KeyboardEvent): void {
    if (disabled) return;
    const keyDirection = ({ ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 } as Record<string, -1 | 1>)[event.key];
    const raw = event.key === "Home" ? min : event.key === "End" ? safeMax : keyDirection ? value + keyDirection * step : null;
    if (raw == null) return;
    event.preventDefault();
    const changed = sliderTransition(machineContext, { type: "INPUT", raw });
    const committed = sliderTransition(changed.context, { type: "COMMIT", raw: changed.context.value });
    for (const effect of [...changed.effects, ...committed.effects]) {
      value = effect.value;
      if (effect.type === "emitValueChange") onValueChange?.(effect.value); else onValueCommit?.(effect.value);
    }
  }

  $effect(() => {
    if (!block || !capsule) return;
    const observer = new ResizeObserver(() => {
      const rect = capsule?.getBoundingClientRect();
      capsuleSpan = !rect ? 0 : sliderFamilyCapsuleSpan(rect, orientation);
    });
    observer.observe(capsule);
    const rect = capsule.getBoundingClientRect();
    capsuleSpan = sliderFamilyCapsuleSpan(rect, orientation);
    return () => observer.disconnect();
  });

  $effect(() => {
    if (disabled) terminate();
  });

  onDestroy(() => terminate());
</script>

<!-- Block is the standalone capsule; embedded is the dense track-and-thumb composite. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div bind:this={root} class="poodle-slider" data-orientation={orientation} data-disabled={disabled} data-variant={variant} data-direction={direction === "rtl" ? direction : undefined} data-polarity={visualState.polarity} data-fill-tone={visualState.fillTone} data-state={visualState.pointerActive ? "active" : "idle"} data-value-docked={valueDockedToMarker ? "marker" : undefined} style={sliderStyle} data-size={resolvedSize} data-density={resolvedDensity} dir={direction === "rtl" ? direction : undefined}
  role="slider" tabindex={disabled ? undefined : 0}
  aria-label={ariaLabel ?? undefined} aria-valuemin={min} aria-valuemax={safeMax} aria-valuenow={visualState.value} aria-valuetext={valueText ?? undefined} aria-orientation={orientation} aria-disabled={disabled}
  onpointerdown={pointerDown} onpointermove={pointerMove} onpointerup={pointerEnd} onpointercancel={pointerEnd} onlostpointercapture={pointerEnd} onkeydown={controlKey}>
  {#if block}
    {#if orientation === "vertical" && blockLayout.valueInline}
      <span class="poodle-slider__external-value poodle-slider__external-value--upper" aria-hidden="true">{visibleValueText}</span>
    {/if}
    <div class="poodle-slider__rail">
    <span bind:this={capsule} class="poodle-slider__capsule" aria-hidden="true">
      <span class="poodle-slider__track">
        <span class="poodle-slider__fill"></span>
        <span class="poodle-slider__remainder"></span>
        {#if blockLayout.labelInline || blockLayout.valueInline}
          <!-- One stable text layout painted twice; the clip moves, the glyphs never do. -->
          {#if orientation === "vertical"}
            <span class="poodle-slider__inline poodle-slider__inline--selected">
              <span class="poodle-slider__inline-row poodle-slider__inline-row--vertical">
                <span class="poodle-slider__inline-label">{blockLayout.labelInline ? visibleLabelText : ""}</span>
              </span>
            </span>
            <span class="poodle-slider__inline poodle-slider__inline--remainder">
              <span class="poodle-slider__inline-row poodle-slider__inline-row--vertical">
                <span class="poodle-slider__inline-label">{blockLayout.labelInline ? visibleLabelText : ""}</span>
              </span>
            </span>
          {:else}
            <span class="poodle-slider__inline poodle-slider__inline--selected">
              <span class="poodle-slider__inline-row">
                <span class="poodle-slider__inline-label">{blockLayout.labelInline ? visibleLabelText : ""}</span>
                <span class="poodle-slider__inline-value">{blockLayout.valueInline ? visibleValueText : ""}</span>
              </span>
            </span>
            <span class="poodle-slider__inline poodle-slider__inline--remainder">
              <span class="poodle-slider__inline-row">
                <span class="poodle-slider__inline-label">{blockLayout.labelInline ? visibleLabelText : ""}</span>
                <span class="poodle-slider__inline-value">{blockLayout.valueInline ? visibleValueText : ""}</span>
              </span>
            </span>
          {/if}
        {/if}
        <span class="poodle-slider__center"></span>
      </span>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <span class="poodle-slider__hit" data-part="hit" onpointerdown={pointerDown} onpointermove={pointerMove} onpointerup={pointerEnd} onpointercancel={pointerEnd} onlostpointercapture={pointerEnd}><span class="poodle-slider__thumb"></span></span>
    </span>
    </div>
  {:else}
    <span class="poodle-slider__track" aria-hidden="true">
      <span class="poodle-slider__fill"></span>
      <span class="poodle-slider__center"></span>
    </span>
  {/if}
</div>
