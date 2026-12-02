import fs from "node:fs";
import path from "node:path";
import { CENSUS_AXES, PLATFORM_LANGUAGE } from "./census-schema";
import type { CensusAxis, ManifestEntry, ManifestNotApplicable } from "./census-schema";
import { deriveLiveRoster } from "./component-roster";
import { headingBody } from "./markdown";
import { read, ROOT } from "./repository";

/** The component itself is a static display surface; any interactions belong
 * to composed children. These contract-backed boundaries stay local so they
 * do not relax the census rules for other styled-only components. */
const STATIC_DISPLAY_NOT_APPLICABLE = {
  Spacer: [
    {
      axis: "keyboard_focus",
      reason:
        "The contract defines Spacer as decorative layout scaffolding that is never focusable and has no keyboard behavior.",
      contractRef: "docs/contracts/components/spacer.md#6. Accessibility",
    },
  ],
  Skeleton: [
    {
      axis: "keyboard_focus",
      reason:
        "The contract defines Skeleton placeholders as decorative and never focusable, with no keyboard interaction.",
      contractRef: "docs/contracts/components/skeleton.md#6. Accessibility",
    },
  ],
  Avatar: [
    {
      axis: "events",
      reason: "Avatar is a styled-only display component with no component-owned events.",
      contractRef: "docs/contracts/components/avatar.md#Behavior Machine",
    },
    {
      axis: "pointer",
      reason: "Avatar renders identity content and has no pointer interaction or focusable child.",
      contractRef: "docs/contracts/components/avatar.md#1. Purpose",
    },
    {
      axis: "keyboard_focus",
      reason: "Avatar is styled-only and has no keyboard behavior or component-owned focus stop.",
      contractRef: "docs/contracts/components/avatar.md#Behavior Machine",
    },
  ],
  Icon: [
    {
      axis: "keyboard_focus",
      reason: "Icon is not focusable; it is visual content announced through its parent context.",
      contractRef: "docs/contracts/components/icon.md#6. Accessibility",
    },
  ],
  MetaBar: [
    {
      axis: "events",
      reason: "MetaBar lays out caller-owned children and dispatches no component-owned events.",
      contractRef: "docs/contracts/components/meta-bar.md#4. Behavior",
    },
    {
      axis: "pointer",
      reason: "MetaBar is a layout-only container; pointer interaction belongs to child content.",
      contractRef: "docs/contracts/components/meta-bar.md#6. Accessibility",
    },
    {
      axis: "keyboard_focus",
      reason:
        "MetaBar has no keyboard behavior or focus stop; interactive children keep their own focus targets.",
      contractRef: "docs/contracts/components/meta-bar.md#6. Accessibility",
    },
  ],
  MetaItem: [
    {
      axis: "events",
      reason:
        "MetaItem displays caller-owned value content and dispatches no component-owned events.",
      contractRef: "docs/contracts/components/meta-item.md#6. Accessibility",
    },
    {
      axis: "pointer",
      reason: "MetaItem is a display wrapper; pointer interaction belongs to its value content.",
      contractRef: "docs/contracts/components/meta-item.md#6. Accessibility",
    },
    {
      axis: "keyboard_focus",
      reason:
        "MetaItem has no keyboard behavior; an interactive value remains its own focus target.",
      contractRef: "docs/contracts/components/meta-item.md#9. Keyboard",
    },
  ],
  AudioMeter: [
    {
      axis: "events",
      reason: "The display emits no user events; hosts advance contexts with PUSH_FRAME.",
      contractRef: "docs/contracts/components/audio-meter.md#5. Events",
    },
    {
      axis: "pointer",
      reason:
        "AudioMeter is a temporal level display with no pointer interaction; clip reset is host-owned.",
      contractRef: "docs/contracts/components/audio-meter.md#6. Accessibility",
    },
    {
      axis: "keyboard_focus",
      reason: "The root exposes meter semantics and is not keyboard-focusable.",
      contractRef: "docs/contracts/components/audio-meter.md#6. Accessibility",
    },
  ],
  GainReductionMeter: [
    {
      axis: "events",
      reason:
        "Hosts own feed cadence and bindable context observation; the meter has no callbacks.",
      contractRef: "docs/contracts/components/gain-reduction-meter.md#5. Callbacks",
    },
    {
      axis: "pointer",
      reason: "GainReductionMeter is an inverted level display with no pointer interaction.",
      contractRef: "docs/contracts/components/gain-reduction-meter.md#6. Accessibility",
    },
    {
      axis: "keyboard_focus",
      reason:
        "The root exposes meter semantics from zero to maximum reduction and is not a focus stop.",
      contractRef: "docs/contracts/components/gain-reduction-meter.md#6. Accessibility",
    },
  ],
  ValueReadout: [
    {
      axis: "events",
      reason: "ValueReadout is display-only and emits no component events.",
      contractRef: "docs/contracts/components/value-readout.md#5. Events",
    },
    {
      axis: "pointer",
      reason: "ValueReadout is a formatted read-only output with no pointer interaction.",
      contractRef: "docs/contracts/components/value-readout.md#5. Events",
    },
    {
      axis: "keyboard_focus",
      reason: "The output carries an optional accessible name and is not a keyboard focus stop.",
      contractRef: "docs/contracts/components/value-readout.md#6. Accessibility",
    },
  ],
  IconProvider: [
    {
      axis: "pointer",
      reason:
        "IconProvider renders no element and produces no visual output; pointer interaction belongs to descendant content.",
      contractRef: "docs/contracts/components/icon-provider.md#6. Accessibility",
    },
    {
      axis: "keyboard_focus",
      reason:
        "IconProvider emits no element and takes no focus; descendants keep their own focus targets.",
      contractRef: "docs/contracts/components/icon-provider.md#Keyboard",
    },
  ],
  MetricTile: [
    {
      axis: "events",
      reason: "MetricTile is a non-interactive display component with no component-owned events.",
      contractRef: "docs/contracts/components/metric-tile.md#5. Events",
    },
    {
      axis: "pointer",
      reason:
        "MetricTile declares no click behavior and no pointer interaction; it is a label-value display surface.",
      contractRef: "docs/contracts/components/metric-tile.md#1. Purpose",
    },
  ],
  StateTile: [
    {
      axis: "events",
      reason: "StateTile is wholly static with no internal state or event surface.",
      contractRef: "docs/contracts/components/state-tile.md#Controlled And Uncontrolled",
    },
    {
      axis: "pointer",
      reason:
        "StateTile renders label, value, trend text and a host-owned sparkline slot with no pointer interaction of its own.",
      contractRef: "docs/contracts/components/state-tile.md#7. Accessibility",
    },
    {
      axis: "keyboard_focus",
      reason:
        "StateTile has no focus stop and no keyboard behavior; a host wrapper owns any promoted semantics.",
      contractRef: "docs/contracts/components/state-tile.md#7. Accessibility",
    },
  ],
  MediaPreview: [
    {
      axis: "events",
      reason:
        "MediaPreview declares no component-owned events; state posture is delegated to MediaThumbnail.",
      contractRef: "docs/contracts/components/media-preview.md#6. Events",
    },
    {
      axis: "pointer",
      reason:
        "MediaPreview is a styled-only composition; pointer interaction belongs to composed media and body content.",
      contractRef: "docs/contracts/components/media-preview.md#Behavior Machine",
    },
    {
      axis: "keyboard_focus",
      reason:
        "MediaPreview owns no focus stop or keyboard behavior; nested controls keep their own targets.",
      contractRef: "docs/contracts/components/media-preview.md#Behavior Machine",
    },
  ],
  EmptyState: [
    {
      axis: "events",
      reason:
        "EmptyState dispatches no component-owned events; action behavior belongs to slotted host buttons.",
      contractRef: "docs/contracts/components/empty-state.md#5. Events",
    },
  ],
  ErrorBoundary: [
    {
      axis: "events",
      reason:
        "The boundary dispatches no component-owned events: the error state is an EmptyState and the retry press is a host-reset action.",
      contractRef: "docs/contracts/components/error-boundary.md#Composition",
    },
  ],
  EmbedPreview: [
    {
      axis: "events",
      reason: "EmbedPreview is a pure display component with no component-owned events.",
      contractRef: "docs/contracts/components/embed-preview.md#5. Events",
    },
  ],
  InlineListSection: [
    {
      axis: "events",
      reason:
        "The section dispatches no component-owned events; item content, row actions, and status pills stay host-owned.",
      contractRef: "docs/contracts/components/inline-list-section.md#Rules",
    },
  ],
  DetailSection: [
    {
      axis: "events",
      reason:
        "DetailSection is a grouping composite with no component-owned events; slotted actions own theirs.",
      contractRef: "docs/contracts/components/detail-section.md#5. Events",
    },
  ],
  ListGrid: [
    {
      axis: "events",
      reason: "ListGrid is a styled-only layout primitive with no component-owned events.",
      contractRef: "docs/contracts/components/list-grid.md#Behavior Machine",
    },
    {
      axis: "pointer",
      reason: "ListGrid renders layout only and has no pointer interaction; grid items own theirs.",
      contractRef: "docs/contracts/components/list-grid.md#2. Accessibility",
    },
    {
      axis: "keyboard_focus",
      reason: "ListGrid is styled-only and never a focus stop; it has no keyboard behavior.",
      contractRef: "docs/contracts/components/list-grid.md#Behavior Machine",
    },
  ],
  FieldSet: [
    {
      axis: "events",
      reason:
        "FieldSet groups controls and owns no callbacks or events; validation and submission stay host-owned.",
      contractRef: "docs/contracts/components/field-set.md#1. Purpose",
    },
    {
      axis: "pointer",
      reason:
        "FieldSet owns grouping layout only; pointer interaction belongs to the grouped controls.",
      contractRef: "docs/contracts/components/field-set.md#5. Accessibility",
    },
    {
      axis: "keyboard_focus",
      reason:
        "FieldSet adds no keyboard behavior and is not a focus stop; grouped controls keep their own focus targets.",
      contractRef: "docs/contracts/components/field-set.md#5. Accessibility",
    },
  ],
  UiPresentationProvider: [
    {
      axis: "pointer",
      reason:
        "The provider is not a hit target and intercepts no input; descendants own their pointer behavior.",
      contractRef: "docs/contracts/components/ui-presentation-provider.md#7. Layout",
    },
  ],
  MotionPolicyProvider: [
    {
      axis: "pointer",
      reason: "The provider adds no hit target; descendants keep their own pointer behavior.",
      contractRef: "docs/contracts/components/motion-policy-provider.md#7. Layout And Composition",
    },
    {
      axis: "events",
      reason:
        "The provider emits no component event; changing the policy rebuilds descendants without a semantic callback.",
      contractRef: "docs/contracts/components/motion-policy-provider.md#5. Events",
    },
  ],
  AgentMessage: [
    {
      axis: "events",
      reason:
        "The only declared event, onLinkClick, has no native element to attach to: inline nodes flatten to text, a recorded accepted delta.",
      contractRef: "docs/contracts/components/agent-message.md#12. Known Deltas",
    },
    {
      axis: "pointer",
      reason:
        "Link activation is the message's only pointer interaction and the natives draw no link, a recorded accepted delta.",
      contractRef: "docs/contracts/components/agent-message.md#12. Known Deltas",
    },
  ],
  PasswordRequirements: [
    {
      axis: "events",
      reason:
        "Callers own policy fetch and retry behavior; the checklist dispatches no component-owned events.",
      contractRef: "docs/contracts/components/password-requirements.md#5. Boundary",
    },
    {
      axis: "pointer",
      reason:
        "The checklist is display-only with no pointer surface; status reads through wording and indicator.",
      contractRef: "docs/contracts/components/password-requirements.md#6. Accessibility",
    },
  ],
} satisfies Record<string, Array<ManifestNotApplicable>>;

const STATIC_DISPLAY_NOT_APPLICABLE_MAP: ReadonlyMap<
  string,
  Array<ManifestNotApplicable>
> = new Map(Object.entries(STATIC_DISPLAY_NOT_APPLICABLE));

const SUBSTRATE_RULES: Array<{ substrate: string; pattern: RegExp }> = [
  {
    substrate: "layout-primitive",
    pattern: /layout primitive|neutral \w+ container|non-interactive/i,
  },
  {
    substrate: "overlay-dismissal",
    pattern:
      /\boverlay\b|\bpopover\b|\bdialog\b|\btooltip\b|\bmenu\b|\bdismiss|\bdropdown\b|\bsheet\b|command palette/i,
  },
  {
    substrate: "drag-resize-reorder",
    pattern: /\bdrag\b|\bdrop\b|\bresize\b|\breorder\b|\bgrip\b|move control/i,
  },
  {
    substrate: "selection-navigation",
    pattern:
      /\bselect\b|\bradio\b|\btab\b|\btree\b|\bbreadcrumb\b|\bpagination\b|\bsegmented\b|\btoggle\b/i,
  },
  {
    substrate: "form-editing",
    pattern:
      /\binput\b|\beditor\b|\bsegment\b|\bslider\b|\bfader\b|\bknob\b|\bfield\b|\bduration\b|\bnumber\b|\btime\b/i,
  },
  {
    substrate: "feedback-status",
    pattern:
      /\bcallout\b|\bbanner\b|\btoast\b|\bstatus\b|\bspinner\b|\bskeleton\b|\bprogress\b|\bempty\b|\berror\b|\bconfirm\b|\brating\b/i,
  },
  {
    substrate: "workstation-shell",
    pattern:
      /\bdock\b|\bregion\b|\bpanel\b|\bshell\b|\bheader\b|\bsidebar\b|\bpalette\b|\bcenter\b|\bstepper\b/i,
  },
  {
    substrate: "agent-composites",
    pattern: /\bagent\b|\btranscript\b|tool call|\bplan\b|\bsubagent\b|\bdiscovery\b/i,
  },
  {
    substrate: "text-display",
    pattern:
      /\btext\b|\bcode\b|\bmarkdown\b|\blabel\b|\bavatar\b|\bicon\b|\bbadge\b|\btag\b|\bchip\b|\bdetail\b/i,
  },
  {
    substrate: "media-data",
    pattern:
      /\baudio\b|\bvideo\b|\bimage\b|\bplayer\b|\bupload\b|\bfile\b|\bcalendar\b|\bdate\b|\bchart\b|\bcolor\b/i,
  },
];

function classifySubstrate(contract: string): string {
  const purpose = headingBody(contract, /^## 1\. /).body;
  const head = purpose.length > 0 ? purpose : contract.split("\n").slice(0, 25).join("\n");
  for (const rule of SUBSTRATE_RULES) {
    if (rule.pattern.test(head)) {
      return rule.substrate;
    }
  }
  return "general-composite";
}

function axisOrder(axis: CensusAxis): number {
  return CENSUS_AXES.indexOf(axis);
}

/** Derive the closed capability manifest from contract authority. Every portable
 * component requires semantic, accessibility, and visual proof; events, pointer,
 * and keyboard_focus are required unless the contract itself declares the
 * non-interactive boundary with an exact section reference. Platform state is
 * never a not-applicable reason. */
export function deriveCapabilityManifest(root = ROOT): Array<ManifestEntry> {
  const roster = deriveLiveRoster(root);
  const entries: Array<ManifestEntry> = [];
  for (const component of roster) {
    if (!component.portable) {
      continue;
    }
    const contractPath = `docs/contracts/components/${component.slug}.md`;
    const contract = read(root, contractPath);
    // MediaThumbnail has no event section but explicitly declares a passive
    // figure with no component-owned events.
    const staticFigureWithoutEvents =
      component.name === "MediaThumbnail" &&
      /\[Root\].*<figure>/.test(contract) &&
      /No component-owned events\./.test(contract);
    // AgentQuestionRecord has no Events/Keyboard headings. §2 and §6 declare
    // the answered record read-only and never a focus stop — the same N/A
    // partition #81 recorded for PaginationSummary, citing this contract.
    const readOnlyRecordWithoutInteraction =
      component.name === "AgentQuestionRecord" &&
      /This component has no interactive parts\./.test(contract) &&
      /Nothing inside is\s+focusable/.test(contract);
    // These two components declare only composition/layout and no component
    // interaction. Their children remain responsible for their own behavior.
    const layoutOnlyGroup =
      component.name === "DetailSectionGroup" &&
      /the component does not inject section chrome; it only owns layout/i.test(contract) &&
      /root element is a plain `<div>`/i.test(contract);
    const decorativeRegion =
      component.name === "Region" &&
      /Role: `presentation`/.test(contract) &&
      /Region is non-interactive and should not be keyboard-focusable\./.test(contract);
    const events = headingBody(
      contract,
      component.name === "DetailShell"
        ? /^## 6\. Events/
        : staticFigureWithoutEvents || component.name === "AppHeader"
          ? /^## 6\. Events/
          : /^## 5\. /,
    );
    const keyboard = headingBody(contract, /^### Keyboard/);
    const focus = headingBody(contract, /^### Focus/);
    const eventTableKeys = events.body
      .split("\n")
      .filter((line) => /^\s*\|/.test(line))
      .map((line) => line.split("|")[1]?.trim() ?? "")
      .filter((key) => key.length > 0 && !/^:?-{2,}:?$/.test(key));
    const hasDeclaredEvents = eventTableKeys.some(
      (key) => !/^(event|callback|none|[-—–])$/i.test(key),
    );
    const eventsNone =
      readOnlyRecordWithoutInteraction ||
      layoutOnlyGroup ||
      decorativeRegion ||
      (!hasDeclaredEvents &&
        (/^\|\s*none\s*\|/m.test(events.body) ||
          /^\s*None\.\s*$/m.test(events.body) ||
          /^No component-owned events are dispatched\./m.test(events.body) ||
          ((component.name === "AppHeader" || component.name === "DetailShell") &&
            /^No component-owned events\./m.test(events.body)) ||
          (component.name === "PageHeader" &&
            /^No component-owned events beyond child action behavior\./m.test(events.body)) ||
          /layout primitive only|no events/i.test(events.body) ||
          staticFigureWithoutEvents));
    const keyboardRows = keyboard.body
      .split("\n")
      .filter((line) => /^\s*\|/.test(line))
      .map((line) => {
        const cells = line.split("|").slice(1);
        return { key: cells[0]?.trim() ?? "", behavior: cells[1]?.trim() ?? "" };
      })
      .filter(
        ({ key }) => key.length > 0 && !/^:?-{2,}:?$/.test(key) && !/^(key|keys)$/i.test(key),
      );
    const tabBehavior = keyboardRows.find(({ key }) => /^`?Tab`?$/i.test(key))?.behavior ?? "";
    const tabNotFocusable = /not focusable/i.test(tabBehavior);
    const hasKeyboardBehavior = keyboardRows.some(
      ({ key, behavior }) =>
        !/^none$/i.test(key) && !/not focusable|host focus behavior is unaffected/i.test(behavior),
    );
    const keyboardNone =
      readOnlyRecordWithoutInteraction ||
      layoutOnlyGroup ||
      decorativeRegion ||
      (!hasKeyboardBehavior &&
        (keyboardRows.some(({ key }) => /^none$/i.test(key)) ||
          tabNotFocusable ||
          /no keyboard behavior/i.test(keyboard.body) ||
          staticFigureWithoutEvents));
    const focusNeutral =
      /not focusable/i.test(focus.body) ||
      staticFigureWithoutEvents ||
      readOnlyRecordWithoutInteraction ||
      layoutOnlyGroup ||
      decorativeRegion;
    const required: Array<CensusAxis> = ["semantic", "accessibility", "visual"];
    const notApplicable: Array<ManifestNotApplicable> = [];
    if (eventsNone) {
      notApplicable.push({
        axis: "events",
        reason: readOnlyRecordWithoutInteraction
          ? "Contract declares the record has no interactive parts and no inputs, so it has no callbacks or events to prove."
          : layoutOnlyGroup
            ? "Contract assigns only responsive section layout to this group; child sections own any callbacks or events."
            : decorativeRegion
              ? "Contract defines a decorative placeholder with no child content or component callbacks."
              : "Contract declares no component callbacks or events.",
        contractRef: readOnlyRecordWithoutInteraction
          ? `${contractPath}#2. Read-Only By Construction`
          : layoutOnlyGroup
            ? `${contractPath}#4. Behavior Rules`
            : decorativeRegion
              ? `${contractPath}#3. Composition`
              : `${contractPath}#${events.heading || "Events"}`,
      });
    } else {
      required.push("events");
    }
    if (eventsNone && keyboardNone) {
      notApplicable.push({
        axis: "pointer",
        reason: staticFigureWithoutEvents
          ? "The contract defines a passive figure with no component-owned events, so it has no pointer interaction to prove."
          : readOnlyRecordWithoutInteraction
            ? "Contract declares the record has no interactive parts, so it has no pointer interaction to prove."
            : layoutOnlyGroup
              ? "The contract assigns only section layout to this plain container; pointer interactions belong to its children."
              : decorativeRegion
                ? "The contract defines a decorative placeholder with no child content, so it has no pointer interaction to prove."
                : "Contract declares the non-interactive boundary: no events and not focusable, so no pointer interaction exists to prove.",
        contractRef: staticFigureWithoutEvents
          ? `${contractPath}#3. Anatomy`
          : readOnlyRecordWithoutInteraction
            ? `${contractPath}#2. Read-Only By Construction`
            : layoutOnlyGroup
              ? `${contractPath}#4. Behavior Rules`
              : decorativeRegion
                ? `${contractPath}#6. Accessibility`
                : `${contractPath}#${keyboard.heading || "Keyboard"}`,
      });
    } else {
      required.push("pointer");
    }
    if (keyboardNone && focusNeutral) {
      notApplicable.push({
        axis: "keyboard_focus",
        reason: staticFigureWithoutEvents
          ? "The contract defines a passive figure that is not a focus stop and has no keyboard behavior."
          : readOnlyRecordWithoutInteraction
            ? "Contract states nothing inside is focusable, so the record never appears in the tab order."
            : layoutOnlyGroup
              ? "The contract defines a plain layout container, not a focus stop; child controls own keyboard behavior."
              : decorativeRegion
                ? "The contract states the decorative placeholder is non-interactive and not keyboard-focusable."
                : "Contract declares the component not focusable with no keyboard behavior.",
        contractRef: staticFigureWithoutEvents
          ? `${contractPath}#3. Anatomy`
          : readOnlyRecordWithoutInteraction
            ? `${contractPath}#6. Accessibility`
            : layoutOnlyGroup || decorativeRegion
              ? `${contractPath}#6. Accessibility`
              : `${contractPath}#${keyboard.heading || "Keyboard"}`,
      });
    } else if (keyboardNone && tabNotFocusable) {
      notApplicable.push({
        axis: "keyboard_focus",
        reason:
          "Contract states the component is not focusable and Tab leaves host focus behavior unaffected.",
        contractRef: `${contractPath}#${keyboard.heading || "Keyboard"}`,
      });
    } else {
      required.push("keyboard_focus");
    }
    for (const item of STATIC_DISPLAY_NOT_APPLICABLE_MAP.get(component.name) ?? []) {
      const requiredIndex = required.indexOf(item.axis);
      if (requiredIndex >= 0) {
        required.splice(requiredIndex, 1);
        notApplicable.push(item);
      }
    }
    required.sort((a, b) => axisOrder(a) - axisOrder(b));
    notApplicable.sort((a, b) => axisOrder(a.axis) - axisOrder(b.axis));
    entries.push({
      component: component.name,
      portable: true,
      contract: contractPath,
      substrate: classifySubstrate(contract),
      required,
      notApplicable,
    });
  }
  entries.sort((a, b) => (a.component < b.component ? -1 : 1));
  return entries;
}

export function validateCapabilityManifest(entries: Array<ManifestEntry>): void {
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.component)) {
      throw new Error(`Capability manifest duplicates ${entry.component}.`);
    }
    seen.add(entry.component);
    const combined = [...entry.required, ...entry.notApplicable.map((item) => item.axis)];
    if (
      combined.length !== CENSUS_AXES.length ||
      new Set(combined).size !== CENSUS_AXES.length ||
      !CENSUS_AXES.every((axis) => combined.includes(axis))
    ) {
      throw new Error(
        `Capability manifest for ${entry.component} must partition the closed axes (required plus not-applicable).`,
      );
    }
    for (const item of entry.notApplicable) {
      if (item.reason.trim().length === 0) {
        throw new Error(`Not-applicable ${item.axis} for ${entry.component} needs a reason.`);
      }
      if (PLATFORM_LANGUAGE.test(item.reason) || PLATFORM_LANGUAGE.test(item.contractRef)) {
        throw new Error(
          `Not-applicable ${item.axis} for ${entry.component} cites platform state; the A2 hold cannot widen into a component exemption.`,
        );
      }
    }
  }
}

export function validateManifestRefs(entries: Array<ManifestEntry>, root: string): void {
  for (const entry of entries) {
    if (!fs.existsSync(path.join(root, entry.contract))) {
      throw new Error(
        `Capability manifest contract missing for ${entry.component}: ${entry.contract}.`,
      );
    }
    for (const item of entry.notApplicable) {
      const [reference, anchor] = item.contractRef.split("#");
      if (reference === undefined) {
        throw new Error(`Not-applicable reference missing: ${item.contractRef}.`);
      }
      const absolute = path.join(root, reference);
      if (!fs.existsSync(absolute)) {
        throw new Error(`Not-applicable reference missing: ${item.contractRef}.`);
      }
      if (anchor !== undefined) {
        const source = fs.readFileSync(absolute, "utf8");
        if (!source.includes(anchor)) {
          throw new Error(`Not-applicable reference unresolved: ${item.contractRef}.`);
        }
      }
    }
  }
}
