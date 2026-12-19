export type PropDoc = {
  name: string;
  type: string;
  default?: string;
  required?: boolean;
  description: string;
};

export type SlotDoc = {
  name: string;
  description: string;
};

export type EventDoc = {
  name: string;
  payload: string;
  description: string;
};

export type ComponentDocs = {
  props: PropDoc[];
  slots?: SlotDoc[];
  events?: EventDoc[];
  usage?: string;
};

export const componentDocsMap: Record<string, ComponentDocs> = {
  accordion: {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "items", type: "AccordionItem[]", default: "[]", description: "Array of accordion panel items to render." },
      { name: "value", type: "string | string[] | null", default: "null", description: "Controlled open panel value(s)." },
      { name: "defaultValue", type: "string | string[] | null", default: "null", description: "Initial open panel value(s) for uncontrolled mode." },
      { name: "selectionMode", type: '"single" | "multiple"', default: '"single"', description: "Whether one or many panels can be open simultaneously." },
      { name: "collapsible", type: "boolean", default: "true", description: "Whether the open panel can be collapsed by clicking its trigger again." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the accordion region." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "onValueChange", type: "((value: string | string[] | null) => void) | undefined", default: "undefined", description: "Called when the open panel value changes." },
    ],
    slots: [
      { name: "children", description: "Snippet rendered inside each open panel. Receives item and isOpen." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Accordion } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { value: "one", title: "Section One", content: "Content for section one." },
    { value: "two", title: "Section Two", content: "Content for section two." },
  ];
</script>

<Accordion {items} selectionMode="single" collapsible onValueChange={(value) => console.log(value)}>
  {#snippet children(item)}
    <p>{item.label} content.</p>
  {/snippet}
</Accordion>`,
  },

  "agent-message": {
    props: [
      { name: "markdown", type: "string", default: '""', description: "Raw markdown for one transcript message." },
      { name: "role", type: "TranscriptRole", default: '"assistant"', description: "Whether the message belongs to the user or assistant." },
      { name: "isStreaming", type: "boolean", default: "false", description: "Shows the non-announced streaming caret while content is arriving." },
      { name: "linkTarget", type: "string | null", default: "null", description: "Target applied to links rendered from markdown." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when size is inherited." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "onLinkClick", type: "((href: string) => void) | undefined", default: "undefined", description: "Intercepts a rendered markdown link before navigation." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { AgentMessage } from "@inflatable-cookie/poodle-svelte/markdown";
</script>

<AgentMessage
  role="assistant"
  markdown="I updated the **theme tokens**."
  onLinkClick={(href) => console.log(href)}
/>`,
  },

  "agent-plan": {
    props: [
      { name: "plan", type: "string", default: '""', description: "Raw markdown for the proposed plan." },
      { name: "status", type: "AgentPlanStatus", default: '"pending"', description: "Current decision state." },
      { name: "dismissible", type: "boolean", default: "true", description: "Whether the pending plan includes a dismiss action." },
      { name: "dismissLabel", type: "string", default: '"Dismiss plan"', description: "Dismiss action label." },
      { name: "acceptLabel", type: "string", default: '"Accept plan"', description: "Accept action label." },
      { name: "reviseLabel", type: "string", default: '"Revise"', description: "Revision action label." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when size is inherited." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "onAccept", type: "(() => void) | undefined", default: "undefined", description: "Called when the operator accepts the pending plan." },
      { name: "onRevise", type: "(() => void) | undefined", default: "undefined", description: "Called when the operator requests revision." },
      { name: "onDismiss", type: "(() => void) | undefined", default: "undefined", description: "Called when the operator dismisses the plan." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { AgentPlan } from "@inflatable-cookie/poodle-svelte/markdown";
</script>

<AgentPlan
  plan="1. Update tokens\n2. Verify every runtime"
  onAccept={() => acceptPlan()}
  onRevise={() => focusComposer()}
/>`,
  },

  "agent-plan-record": {
    props: [
      { name: "plan", type: "string", required: true, description: "Raw markdown for the decided plan." },
      { name: "status", type: "AgentPlanSettledStatus", required: true, description: "Accepted, revised, or dismissed decision state." },
      { name: "decisionLabel", type: "string | undefined", default: "undefined", description: "Badge wording override." },
      { name: "decidedAt", type: "string | undefined", default: "undefined", description: "Host-formatted decision time." },
      { name: "summaryMaxLength", type: "number", default: "160", description: "Character budget for the collapsed summary, including its ellipsis." },
      { name: "expanded", type: "boolean", default: "false", description: "Bindable disclosure state." },
      { name: "expandLabel", type: "string", default: '"Show plan"', description: "Collapsed disclosure label." },
      { name: "collapseLabel", type: "string", default: '"Hide plan"', description: "Expanded disclosure label." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when size is inherited." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "onToggle", type: "((expanded: boolean) => void) | undefined", default: "undefined", description: "Called when the record disclosure changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { AgentPlanRecord } from "@inflatable-cookie/poodle-svelte/markdown";
</script>

<AgentPlanRecord
  plan="1. Update tokens\n2. Verify every runtime"
  status="accepted"
  decidedAt="Today at 10:42"
/>`,
  },

  "agent-question": {
    props: [
      { name: "questions", type: "AgentQuestionItem[]", default: "[]", description: "Ordered questions presented to the operator." },
      { name: "activeIndex", type: "number", default: "0", description: "Bindable index of the active question." },
      { name: "selections", type: "string[]", default: "[]", description: "Bindable option values selected for the active question." },
      { name: "override", type: "string", default: '""', description: "Free-text answer owned by the surrounding composer." },
      { name: "dismissible", type: "boolean", default: "false", description: "Whether the active question can be declined." },
      { name: "dismissLabel", type: "string", default: '"Skip this question"', description: "Decline action label." },
      { name: "progressLabel", type: "(current: number, total: number) => string", default: '"{current} of {total}"', description: "Formats batch progress." },
      { name: "showShortcuts", type: "boolean", default: "true", description: "Enables digit shortcuts for the first nine options." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when size is inherited." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "onSelectionChange", type: "((values: string[]) => void) | undefined", default: "undefined", description: "Called when selected option values change." },
      { name: "onSubmit", type: "((answer: AgentQuestionAnswer) => void) | undefined", default: "undefined", description: "Called with the resolved selection, override, or decline answer." },
      { name: "onDismiss", type: "((id: string) => void) | undefined", default: "undefined", description: "Called with the question id before a declined answer is submitted." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { AgentQuestion, type AgentQuestionItem } from "@inflatable-cookie/poodle-svelte";

  const questions: AgentQuestionItem[] = [{
    id: "runtime",
    prompt: "Which runtime should be verified first?",
    options: [{ value: "web", label: "Web" }, { value: "native", label: "Native" }],
  }];
</script>

<AgentQuestion {questions} onSubmit={(answer) => sendAnswer(answer)} />`,
  },

  "agent-question-record": {
    props: [
      { name: "question", type: "AgentQuestionItem", required: true, description: "Question that was presented." },
      { name: "answer", type: "AgentQuestionAnswer", required: true, description: "Resolved answer left in the transcript." },
      { name: "showOptions", type: "boolean", default: "true", description: "Shows the option list for selected answers." },
      { name: "declinedLabel", type: "string", default: '"Declined"', description: "Summary shown for a declined question." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when size is inherited." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { AgentQuestionRecord } from "@inflatable-cookie/poodle-svelte";

  const question = {
    id: "runtime",
    prompt: "Which runtime should be verified first?",
    options: [{ value: "web", label: "Web" }, { value: "native", label: "Native" }],
  };
  const answer = { questionId: "runtime", outcome: "selected" as const, values: ["web"], text: "" };
</script>

<AgentQuestionRecord {question} {answer} />`,
  },

  "agent-subagent": {
    props: [
      { name: "item", type: "AgentSubagentItem", required: true, description: "The child work this group renders; with no item the component renders nothing." },
      { name: "expanded", type: "boolean", default: "false", description: "Bindable disclosure state; the detail region shows while expanded." },
      { name: "detailLines", type: "string[]", default: "[]", description: "Recent activity lines shown when expanded." },
      { name: "expandLabel", type: "string", default: '"Show activity"', description: "Collapsed disclosure label." },
      { name: "collapseLabel", type: "string", default: '"Hide activity"', description: "Expanded disclosure label." },
      { name: "openChildLabel", type: "string", default: '"Open child work"', description: "Click-through action label." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when size is inherited." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "onToggle", type: "((expanded: boolean) => void) | undefined", default: "undefined", description: "Called when the disclosure is used." },
      { name: "onOpenChild", type: "(() => void) | undefined", default: "undefined", description: "Called when the click-through is used; unset hides the open action." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { AgentSubagent, type AgentSubagentItem } from "@inflatable-cookie/poodle-svelte";

  const item: AgentSubagentItem = {
    id: "child-1",
    label: "Scout",
    status: "running",
    activityLine: "Searching for stale conformance vectors",
  };
</script>

<AgentSubagent {item} detailLines={["Indexed 3 registries", "Comparing render outputs"]} onOpenChild={() => console.log("open child work")} />`,
  },

  "agent-transcript": {
    props: [
      { name: "items", type: "TranscriptItem[]", default: "[]", description: "Chronological messages, tool calls, records, changed files, and activity." },
      { name: "virtualized", type: "boolean", default: "true", description: "Windows transcript blocks using measured heights." },
      { name: "estimatedBlockHeight", type: "number", default: "120", description: "Fallback block height before measurement." },
      { name: "overscan", type: "number", default: "3", description: "Extra blocks rendered around the visible window." },
      { name: "autoScroll", type: "boolean", default: "true", description: "Follows appended content while pinned to the bottom." },
      { name: "pinThreshold", type: "number", default: "32", description: "Pixel distance from the bottom that counts as pinned." },
      { name: "jumpLabel", type: "string", default: '"Jump to latest"', description: "Label for the return-to-bottom control." },
      { name: "ariaLabel", type: "string", default: '"Conversation"', description: "Accessible label for the transcript region." },
      { name: "emptyLabel", type: "string", default: '"No messages yet"', description: "Empty transcript message." },
      { name: "expandedToolRuns", type: "string[]", default: "[]", description: "Bindable ids of expanded tool-call runs." },
      { name: "expandedToolCalls", type: "string[]", default: "[]", description: "Bindable ids of expanded individual tool calls." },
      { name: "expandedChangedFiles", type: "string[]", default: "[]", description: "Bindable ids of expanded changed-file cards." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when size is inherited." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "onToolRunToggle", type: "((id: string) => void) | undefined", default: "undefined", description: "Called when a grouped tool run opens or closes." },
      { name: "onToolCallToggle", type: "((id: string) => void) | undefined", default: "undefined", description: "Called when an individual tool output opens or closes." },
      { name: "onChangedFilesToggle", type: "((id: string) => void) | undefined", default: "undefined", description: "Called when a changed-file card opens or closes." },
      { name: "onOpenDiff", type: "((id: string) => void) | undefined", default: "undefined", description: "Requests the host diff view for a changed-file card." },
      { name: "onFileSelect", type: "((path: string) => void) | undefined", default: "undefined", description: "Requests a host action for one changed file." },
      { name: "onScrollStateChange", type: "((pinned: boolean) => void) | undefined", default: "undefined", description: "Reports whether the viewport remains pinned to the latest content." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { AgentTranscript } from "@inflatable-cookie/poodle-svelte/markdown";
  import type { TranscriptItem } from "@inflatable-cookie/poodle-svelte";

  const items: TranscriptItem[] = [
    { kind: "message", id: "m1", role: "assistant", markdown: "Checking the package surface." },
    { kind: "tool-call", id: "t1", label: "Ran command", status: "success", detail: "effigy docs:check" },
  ];
</script>

<AgentTranscript {items} ariaLabel="Release audit conversation" />`,
  },

  "changed-files": {
    props: [
      { name: "id", type: "string", required: true, description: "Stable card id used for disclosure and host callbacks." },
      { name: "files", type: "ChangedFile[]", default: "[]", description: "Changed paths with addition, deletion, and status metadata." },
      { name: "expanded", type: "boolean", default: "false", description: "Bindable card disclosure state." },
      { name: "expandedPaths", type: "string[]", default: "[]", description: "Bindable expanded directory paths in the file tree." },
      { name: "chipLimit", type: "number", default: "3", description: "Maximum file chips shown while collapsed." },
      { name: "showOpenDiff", type: "boolean", default: "true", description: "Shows the host-owned diff action." },
      { name: "openDiffLabel", type: "string", default: '"Open diff"', description: "Diff action label." },
      { name: "showFilesLabel", type: "string", default: '"Show files"', description: "Collapsed disclosure label." },
      { name: "hideFilesLabel", type: "string", default: '"Hide files"', description: "Expanded disclosure label." },
      { name: "countLabel", type: "(count: number) => string", default: '"{count} changed files"', description: "Formats the file-count label." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when size is inherited." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "onToggle", type: "((id: string) => void) | undefined", default: "undefined", description: "Called when the card disclosure changes." },
      { name: "onOpenDiff", type: "((id: string) => void) | undefined", default: "undefined", description: "Requests the host diff view." },
      { name: "onFileSelect", type: "((path: string) => void) | undefined", default: "undefined", description: "Requests a host action for one file." },
      { name: "onExpandedPathsChange", type: "((paths: string[]) => void) | undefined", default: "undefined", description: "Called when expanded directory paths change." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { ChangedFiles } from "@inflatable-cookie/poodle-svelte";

  const files = [
    { path: "src/app.ts", additions: 12, deletions: 3, status: "modified" as const },
  ];
</script>

<ChangedFiles id="release-files" {files} onOpenDiff={(id) => openDiff(id)} />`,
  },

  "tool-call": {
    props: [
      { name: "id", type: "string", required: true, description: "Stable row id used by disclosure state and callbacks." },
      { name: "label", type: "string", required: true, description: "Human-readable work label." },
      { name: "detail", type: "string | null", default: "null", description: "Single-line command or argument detail." },
      { name: "status", type: "ToolCallStatus", default: '"success"', description: "Running, success, or error state." },
      { name: "icon", type: "string | null", default: "null", description: "Icon-name override; otherwise inferred from the label." },
      { name: "output", type: "string | null", default: "null", description: "Full output revealed by the row disclosure." },
      { name: "outputLanguage", type: "string | null", default: "null", description: "Language hint for output syntax highlighting." },
      { name: "expanded", type: "boolean", default: "false", description: "Bindable output disclosure state." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when size is inherited." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "onToggle", type: "((id: string) => void) | undefined", default: "undefined", description: "Called when output opens or closes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { ToolCall } from "@inflatable-cookie/poodle-svelte";
</script>

<ToolCall
  id="check"
  label="Ran command"
  detail="effigy docs:check"
  output="Documentation checks passed."
/>`,
  },

  "tool-call-group": {
    props: [
      { name: "id", type: "string", required: true, description: "Stable id for the contiguous tool run." },
      { name: "calls", type: "TranscriptToolCall[]", default: "[]", description: "Tool calls in chronological order." },
      { name: "expanded", type: "boolean", default: "false", description: "Bindable grouped-run disclosure state." },
      { name: "expandedCalls", type: "string[]", default: "[]", description: "Bindable ids of calls whose output is expanded." },
      { name: "moreLabel", type: "(count: number) => string", default: '"+{count} previous tool calls"', description: "Formats the collapsed hidden-call count." },
      { name: "fewerLabel", type: "string", default: '"Show fewer tool calls"', description: "Expanded disclosure label." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when size is inherited." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "onToggle", type: "((id: string) => void) | undefined", default: "undefined", description: "Called when the grouped run opens or closes." },
      { name: "onCallToggle", type: "((id: string) => void) | undefined", default: "undefined", description: "Called when an individual call output opens or closes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { ToolCallGroup, type TranscriptToolCall } from "@inflatable-cookie/poodle-svelte";

  const calls: TranscriptToolCall[] = [
    { kind: "tool-call", id: "scan", label: "Searched", status: "success", detail: "package exports" },
    { kind: "tool-call", id: "check", label: "Ran command", status: "success", detail: "effigy docs:check" },
  ];
</script>

<ToolCallGroup id="release-audit" {calls} />`,
  },

  "alert-dialog": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "open", type: "boolean | null | undefined", default: "undefined", description: "Dialog visibility. When supplied, the host owns updates through onOpenChange." },
      { name: "title", type: "string", required: true, description: "Title displayed at the top of the alert dialog." },
      { name: "description", type: "string | null", default: "null", description: "Descriptive text shown below the title." },
      { name: "itemLabel", type: "string | null", default: "null", description: "Label for an optional detail line showing the affected item." },
      { name: "itemValue", type: "string | null", default: "null", description: "Value for the optional detail line (shown when itemLabel is also set)." },
      { name: "tone", type: "AlertDialogTone", default: '"danger"', description: "Visual tone of the dialog (e.g. danger, warning)." },
      { name: "confirmLabel", type: "string", default: '"Confirm"', description: "Label for the confirm action button." },
      { name: "cancelLabel", type: "string", default: '"Cancel"', description: "Label for the cancel action button." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the dialog." },
      { name: "workingLabel", type: "string", default: '"Working…"', description: "Label displayed while the built-in confirm flow is working." },
      { name: "onConfirm", type: "(() => void | Promise<void>) | null", default: "null", description: "Optional built-in confirm callback. Promise results keep the dialog open and working until resolved." },
      { name: "onCancel", type: "(() => void) | null", default: "null", description: "Optional built-in cancel callback used for cancel and dismiss paths." },
      { name: "onOpenChange", type: "((open: boolean) => void) | undefined", default: "undefined", description: "Called when the open state changes." },
    ],
    slots: [
      { name: "children", description: "Optional body content snippet rendered between description and the built-in action row." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { AlertDialog } from "@inflatable-cookie/poodle-svelte";

  let open = false;
</script>

<AlertDialog
  open={open}
  onOpenChange={(nextOpen) => (open = nextOpen)}
  title="Delete item?"
  description="This action cannot be undone."
  tone="danger"
  onConfirm={async () => {
    await deleteItem();
  }}
/>`,
  },

  "audio-player": {
    props: [
      { name: "src", type: "string", required: true, description: "URL of the audio file to play." },
      { name: "ariaLabel", type: "string", default: '"Audio player"', description: "Accessible label for the player." },
      { name: "showSpeedControl", type: "boolean", default: "false", description: "Whether to show playback speed controls." },
      { name: "size", type: 'ControlSize | null', default: "null", description: "Explicit semantic size override for transport controls." },
      { name: "sizeRole", type: 'SemanticControlSizeRole', default: '"control"', description: "Semantic size role used when inheriting from presentation context." },
      { name: "density", type: 'ControlDensity | null', default: "null", description: "Explicit density override for player spacing." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { AudioPlayer } from "@inflatable-cookie/poodle-svelte";
</script>

<AudioPlayer src="/audio/podcast-episode.mp3" showSpeedControl />`,
  },

  "block-editor": {
    props: [
      { name: "blocks", type: "EditorBlock[]", default: "[default block]", description: "Array of content blocks in the editor." },
      { name: "blockTypes", type: "BlockTypeDefinition[]", default: "[defaults]", description: "Available block type definitions." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the editor is disabled." },
      { name: "ariaLabel", type: "string", default: '"Block editor"', description: "Accessible label for the editor region." },
      { name: "mode", type: '"single" | "multi"', default: '"multi"', description: "Single posture hides multi-block controls by default; multi posture enables them." },
      { name: "allowReorder", type: "boolean | null", default: "null", description: "Explicit override for drag and move controls." },
      { name: "allowAdd", type: "boolean | null", default: "null", description: "Explicit override for add-block controls." },
      { name: "allowRemove", type: "boolean | null", default: "null", description: "Explicit override for remove controls." },
      { name: "allowTypeChange", type: "boolean | null", default: "null", description: "Explicit override for the type-change control." },
      { name: "size", type: 'ControlSize | null', default: "null", description: "Explicit semantic control size override for editor chrome and nested controls." },
      { name: "sizeRole", type: 'SemanticControlSizeRole', default: '"control"', description: "Semantic size role used when inheriting from presentation context." },
      { name: "density", type: 'ControlDensity | null', default: "null", description: "Explicit density override for editor shell and toolbar spacing." },
    ],
    slots: [
      { name: "block", description: "Custom block renderer snippet. Receives: block, index, disabled, update." },
      { name: "typePicker", description: "Optional snippet override for the built-in type-change control." },
      { name: "addPicker", description: "Optional snippet override for the built-in add-block control." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { BlockEditor } from "@inflatable-cookie/poodle-svelte";

  let blocks = [{ id: "intro", type: "paragraph", data: { text: "Start writing..." } }];
</script>

<BlockEditor {blocks} mode="single" onChange={(nextBlocks) => (blocks = nextBlocks)} />`,
  },

  box: {
    props: [
      { name: "padding", type: "SpaceScale", default: '"none"', description: "Inner padding using the design system space scale." },
      { name: "width", type: "string | null", default: "null", description: "Explicit CSS width." },
      { name: "height", type: "string | null", default: "null", description: "Explicit CSS height." },
      { name: "minWidth", type: "string | null", default: "null", description: "Minimum CSS width." },
      { name: "minHeight", type: "string | null", default: "null", description: "Minimum CSS height." },
      { name: "overflow", type: "OverflowMode", default: '"visible"', description: "CSS overflow behavior." },
      { name: "asRole", type: "string | null", default: "null", description: "Semantic ARIA role for the container." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the box." },
    ],
    slots: [
      { name: "children", description: "Content rendered inside the box." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Box } from "@inflatable-cookie/poodle-svelte";
</script>

<Box padding="md" width="100%">
  <p>Contained content with padding.</p>
</Box>`,
  },

  breadcrumbs: {
    props: [
      { name: "items", type: "BreadcrumbItem[]", default: "[]", description: "Array of breadcrumb navigation items." },
      { name: "ariaLabel", type: "string", default: '"Breadcrumb"', description: "Accessible label for the breadcrumb nav." },
      { name: "maxVisibleItems", type: "number | null", default: "null", description: "Maximum number of visible items before collapsing." },
      { name: "forceLastItemCurrent", type: "boolean", default: "true", description: "Treat the last visible item as the current page when it is not explicitly marked current." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override for list spacing." },
    ],
    slots: [],
    events: [
      { name: "onNavigate", payload: "(value: string) => void", description: "Called when a callback-driven breadcrumb item is activated." },
    ],
    usage: `<script lang="ts">
  import { Breadcrumbs } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { value: "home", label: "Home" },
    { value: "projects", label: "Projects" },
    { value: "poodle", label: "Poodle", current: true },
  ];
</script>

<Breadcrumbs {items} onNavigate={(value) => console.log(value)} />`,
  },

  "bulk-action-bar": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "selectionCount", type: "number", default: "0", description: "Number of currently selected items." },
      { name: "totalCount", type: "number | null", default: "null", description: "Total number of selectable items." },
      { name: "actions", type: "BulkAction[]", default: "[]", description: "Array of bulk action definitions." },
      { name: "loading", type: "boolean", default: "false", description: "Disables interactions and shows busy state for bulk workflows." },
      { name: "disabled", type: "boolean", default: "false", description: "Disables the whole bar without changing selection state." },
      { name: "showSelectAll", type: "boolean", default: "false", description: "Shows a select-all action before the bulk actions." },
      { name: "allSelected", type: "boolean", default: "false", description: "Lets the parent suppress the select-all affordance once everything is already selected." },
      { name: "selectAllLabel", type: "string", default: '"Select all"', description: "Label for the select-all button." },
    ],
    slots: [],
    events: [
      { name: "onAction", payload: "(id: string) => void", description: "Called when a bulk action is triggered." },
      { name: "onClear", payload: "() => void", description: "Called when the selection is cleared." },
      { name: "onSelectAll", payload: "() => void", description: "Called when the select-all control is triggered." },
    ],
    usage: `<script lang="ts">
  import { BulkActionBar } from "@inflatable-cookie/poodle-svelte";

  const actions = [
    { id: "delete", label: "Delete", tone: "danger" },
    { id: "archive", label: "Archive" },
  ];
</script>

<BulkActionBar
  selectionCount={3}
  totalCount={50}
  {actions}
  showSelectAll
  onAction={(id) => console.log(id)}
  onClear={() => console.log("clear")}
/>`,
  },

  button: {
    props: [
      { name: "variant", type: "ButtonVariant", default: '"secondary"', description: "Visual variant of the button." },
      { name: "tone", type: "ButtonTone", default: '"default"', description: "Color tone of the button." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "type", type: 'HTMLButtonElement["type"]', default: '"button"', description: "HTML button type attribute." },
      { name: "form", type: "string | null", default: "null", description: "External form id to associate with." },
      { name: "formaction", type: "string | null", default: "null", description: "Per-button form action override." },
      { name: "formenctype", type: '"application/x-www-form-urlencoded" | "multipart/form-data" | "text/plain" | null', default: "null", description: "Per-button form encoding override." },
      { name: "formmethod", type: '"get" | "post" | "dialog" | null', default: "null", description: "Per-button form method override." },
      { name: "formnovalidate", type: "boolean", default: "false", description: "Skips validation for this submit action." },
      { name: "formtarget", type: '"_self" | "_blank" | "_parent" | "_top" | string | null', default: "null", description: "Per-button form target override." },
      { name: "pressed", type: "boolean | null", default: "null", description: "Pressed state for toggle buttons. When non-null, button renders aria-pressed and calls onPressedChange." },
      { name: "defaultPressed", type: "boolean", default: "false", description: "Initial pressed state for uncontrolled toggle mode." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the button is disabled." },
      { name: "loading", type: "boolean", default: "false", description: "Whether the button shows a loading spinner." },
      { name: "leadingIcon", type: "string | null", default: "null", description: "Icon name displayed before the label." },
      { name: "trailingIcon", type: "string | null", default: "null", description: "Icon name displayed after the label." },
      { name: "chevron", type: "boolean", default: "false", description: "Whether to show a dropdown chevron." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the button." },
      { name: "ariaExpanded", type: "boolean | null", default: "null", description: "Disclosure state for expandable triggers." },
      { name: "controls", type: "string | null", default: "null", description: "ID of the element the button controls, such as an open disclosure surface; renders aria-controls when set." },
      { name: "describedBy", type: "string | null", default: "null", description: "ID of the element describing this button." },
      { name: "className", type: "string", default: '""', description: "Additional CSS class name." },
      { name: "style", type: "string | null", default: "null", description: "Inline style passthrough for dynamic sizing or CSS variables." },
    ],
    slots: [
      { name: "default", description: "Button label content." },
      { name: "leading", description: "Leading snippet content replacing the leadingIcon prop." },
      { name: "trailing", description: "Trailing snippet content replacing the trailingIcon prop." },
    ],
    events: [
      { name: "onClick", payload: "(event: MouseEvent) => void", description: "Called when the button is clicked." },
      { name: "onFocus", payload: "(event: FocusEvent) => void", description: "Called when the button receives focus." },
      { name: "onBlur", payload: "(event: FocusEvent) => void", description: "Called when the button loses focus." },
      { name: "onPressedChange", payload: "(pressed: boolean) => void", description: "Called when toggle state changes." },
    ],
    usage: `<script lang="ts">
  import { Button } from "@inflatable-cookie/poodle-svelte";
</script>

<Button variant="primary" tone="default" leadingIcon="plus" onClick={() => console.log("clicked")}>
  Create Item
</Button>`,
  },

  calendar: {
    props: [
      { name: "mode", type: '"single" | "range"', default: '"single"', description: "Selection mode. 'single' selects one date, 'range' selects a start/end pair." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "string | DateRangeValue | null", default: "null", description: "Bindable selected value. String in single mode, DateRangeValue in range mode." },
      { name: "defaultValue", type: "string | DateRangeValue | null", default: "null", description: "Initial value for uncontrolled mode." },
      { name: "visibleMonth", type: "string | null", default: "null", description: "Bindable visible month in YYYY-MM format." },
      { name: "weekStartsOn", type: "CalendarWeekStart", default: '"monday"', description: "Which day of the week the calendar starts on." },
      { name: "locale", type: "string", default: '"en-US"', description: "Locale for date formatting." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the calendar is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the calendar." },
      { name: "onValueChange", type: "((value: string | DateRangeValue) => void) | undefined", default: "undefined", description: "Called when the selected date or range changes." },
      { name: "onMonthChange", type: "((month: string) => void) | undefined", default: "undefined", description: "Called when the visible month changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Calendar } from "@inflatable-cookie/poodle-svelte";

  let selectedDate: string | null = null;
</script>

<Calendar bind:value={selectedDate} weekStartsOn="monday" locale="en-US" />

<!-- Range mode -->
<Calendar mode="range" ariaLabel="Select a date range" />`,
  },

  callout: {
    props: [
      { name: "tone", type: "StatusTone", default: '"neutral"', description: "Semantic tone and color treatment." },
      { name: "fill", type: "ToneFill", default: '"tint"', description: "Tint or solid tone surface treatment." },
      { name: "title", type: "string | null", default: "null", description: "Bold heading text." },
      { name: "message", type: "string | null", default: "null", description: "Body text rendered in a paragraph." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the callout region." },
      { name: "announceMode", type: '"none" | "polite" | "assertive"', default: '"none"', description: "ARIA live-region behavior." },
      { name: "dismissible", type: "boolean", default: "false", description: "Whether to show a dismiss control." },
      { name: "dismissLabel", type: "string", default: '"Dismiss message"', description: "Accessible label for the dismiss button." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override for spacing." },
    ],
    slots: [
      { name: "children", description: "Additional body content snippet rendered inside the callout content area." },
      { name: "icon", description: "Snippet override for the default tone-based icon." },
      { name: "actions", description: "Action snippet rendered on the right side of the callout." },
    ],
    events: [
      { name: "onDismiss", payload: "() => void", description: "Called when the dismiss control is activated." },
    ],
    usage: `<script lang="ts">
  import { Callout } from "@inflatable-cookie/poodle-svelte";
</script>

<Callout
  tone="warning"
  title="Heads up"
  message="This message can be dismissed."
  dismissible
  onDismiss={() => console.log("dismissed")}
/>`,
  },

  "remediation-banner": {
    props: [
      { name: "tone", type: "StatusTone", default: '"warning"', description: "Semantic tone for the surface and leading indicator." },
      { name: "fill", type: "ToneFill", default: '"tint"', description: "Tint or solid tone surface treatment." },
      { name: "title", type: "string", required: true, description: "Banner heading." },
      { name: "message", type: "string", required: true, description: "Recovery guidance." },
      { name: "announceMode", type: "AnnouncementMode", default: '"polite"', description: "Live-region urgency: none, polite, or assertive." },
      { name: "primaryAction", type: "RemediationAction | null", default: "null", description: "Primary recovery command." },
      { name: "secondaryAction", type: "RemediationAction | null", default: "null", description: "Optional secondary recovery command." },
      { name: "isDismissible", type: "boolean", default: "false", description: "Shows the dismiss control." },
      { name: "dismissLabel", type: "string", default: '"Dismiss"', description: "Accessible dismiss-control label." },
    ],
    slots: [],
    events: [
      { name: "onAction", payload: "(id: string) => void", description: "Called with the selected remediation action ID." },
      { name: "onDismiss", payload: "() => void", description: "Called when the dismiss control is activated." },
    ],
    usage: `<script lang="ts">
  import { RemediationBanner } from "@inflatable-cookie/poodle-svelte";

  const retry = { id: "retry", label: "Try again", variant: "primary", isDisabled: false } as const;
</script>

<RemediationBanner
  title="Save failed"
  message="Your edits are still local."
  tone="danger"
  primaryAction={retry}
  onAction={(id) => console.log(id)}
/>`,
  },

  "validation-summary": {
    props: [
      { name: "title", type: "string | null", default: "null", description: "Optional heading above the active entries." },
      { name: "entries", type: "ValidationSummaryEntry[]", default: "[]", description: "Tracked fields. Valid and inactive entries are filtered out." },
      { name: "announceMode", type: "AnnouncementMode", default: '"polite"', description: "Live-region urgency: none, polite, or assertive." },
      { name: "includePending", type: "boolean", default: "false", description: "Includes pending entries alongside invalid entries." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { ValidationSummary } from "@inflatable-cookie/poodle-svelte";

  const entries = [
    { fieldId: "email", label: "Email", message: "Enter a valid email.", validationState: "invalid" },
  ] as const;
</script>

<ValidationSummary title="Fix these fields" {entries} />`,
  },

  card: {
    props: [
      { name: "variant", type: "CardVariant", default: '"default"', description: "Visual variant of the card." },
      { name: "layout", type: '"vertical" | "horizontal" | "compact"', default: '"vertical"', description: "Layout direction of card content." },
      { name: "interactive", type: "boolean", default: "false", description: "Whether the card responds to hover and click." },
      { name: "selected", type: "boolean", default: "false", description: "Whether the card is in a selected state." },
      { name: "media", type: "boolean", default: "false", description: "Whether the card contains media and should apply the media-region treatment." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the card." },
    ],
    slots: [
      { name: "mediaContent", description: "Media content rendered at the top or side." },
      { name: "header", description: "Header content with title and metadata." },
      { name: "footer", description: "Footer content with actions or metadata." },
      { name: "children", description: "Main body content of the card." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Card } from "@inflatable-cookie/poodle-svelte";
</script>

<Card variant="default" layout="vertical">
  {#snippet header()}Project Alpha{/snippet}
  <p>A brief description of the project and its current status.</p>
  {#snippet footer()}Updated 2 hours ago{/snippet}
</Card>`,
  },

  "card-radio-group": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "items", type: "CardRadioItem[]", default: "[]", description: "Array of card radio option items." },
      { name: "value", type: "string | null", default: "null", description: "Currently selected item value." },
      { name: "columns", type: "1 | 2 | 3 | 4", default: "2", description: "Number of columns in the grid layout." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the radio group." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the entire group is disabled." },
      { name: "onValueChange", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when the selected card changes." },
    ],
    slots: [
      { name: "card", description: "Custom card renderer snippet. Receives: item, checked, disabled." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { CardRadioGroup } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { value: "basic", label: "Basic", description: "For personal use" },
    { value: "pro", label: "Pro", description: "For teams" },
  ];

  let plan = "basic";
</script>

<CardRadioGroup {items} bind:value={plan} columns={2} />`,
  },

  "card-toggle-group": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "items", type: "CardToggleItem[]", default: "[]", description: "Array of card toggle option items." },
      { name: "value", type: "string | null", default: "null", description: "Currently selected item value." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Initial uncontrolled value." },
      { name: "allowDeactivation", type: "boolean", default: "false", description: "Whether selecting the active card clears the value." },
      { name: "columns", type: "1 | 2 | 3 | 4", default: "2", description: "Number of columns in the grid layout." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the toggle group." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the entire group is disabled." },
      { name: "onValueChange", type: "((value: string | null) => void) | undefined", default: "undefined", description: "Called when the selected card changes." },
    ],
    slots: [
      { name: "card", description: "Custom card renderer snippet. Receives: item, selected, disabled." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { CardToggleGroup } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { value: "pending", label: "Pending", description: "Waiting for review", count: 42 },
    { value: "marked", label: "Marked", description: "Reviewed", count: 128 },
  ];

  let status = "pending";
</script>

<CardToggleGroup {items} bind:value={status} columns={2} />`,
  },

  checkbox: {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "id", type: "string | undefined", default: "undefined", description: "HTML id attribute for the checkbox input." },
      { name: "checked", type: "boolean | undefined", default: "undefined", description: "Bindable checked state. Leave undefined for uncontrolled mode." },
      { name: "defaultChecked", type: "boolean", default: "false", description: "Initial checked state for uncontrolled mode." },
      { name: "mixed", type: "boolean", default: "false", description: "Whether the checkbox is in an indeterminate state." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the checkbox is disabled." },
      { name: "readOnly", type: "boolean", default: "false", description: "Whether the checkbox is read-only." },
      { name: "label", type: "string | null", default: "null", description: "Label text displayed next to the checkbox." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label when no visible label is used." },
      { name: "describedBy", type: "string | null", default: "null", description: "ID of the element describing this checkbox." },
      { name: "selectedColor", type: "string | null", default: "null", description: "Optional selected-state color override used for the checked and mixed indicator fill/border." },
      { name: "onCheckedChange", type: "((checked: boolean) => void) | undefined", default: "undefined", description: "Called when the checked state changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Checkbox } from "@inflatable-cookie/poodle-svelte";

  let agreed = false;
</script>

<Checkbox label="I agree to the terms" bind:checked={agreed} selectedColor="#22c55e" />`,
  },

  code: {
    props: [
      { name: "source", type: "string", default: '""', description: "Source code string to display." },
      { name: "language", type: "string | null", default: "null", description: "Programming language for syntax highlighting." },
      { name: "showLineNumbers", type: "boolean", default: "false", description: "Whether to display line numbers." },
      { name: "highlightLines", type: "number[]", default: "[]", description: "Array of line numbers to highlight." },
      { name: "showCopyButton", type: "boolean", default: "true", description: "Whether to show the copy-to-clipboard button." },
      { name: "maxHeight", type: "string | null", default: "null", description: "Maximum height before scrolling." },
      { name: "inline", type: "boolean", default: "false", description: "Whether to render as an inline code element." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the code block." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Code } from "@inflatable-cookie/poodle-svelte";

  const source = \`function greet(name: string) {
  return \\\`Hello, \\\${name}!\\\`;
}\`;
</script>

<Code {source} language="typescript" showLineNumbers />`,
  },

  "collapse-toggle": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "collapsed", type: "boolean", default: "false", description: "Whether the target region is collapsed." },
      { name: "direction", type: "CollapseDirection", default: '"left"', description: "Direction the toggle chevron points when collapsed." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the toggle is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the toggle button." },
      { name: "onToggle", type: "((isCollapsed: boolean) => void) | null", default: "null", description: "Called when the collapsed state changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { CollapseToggle } from "@inflatable-cookie/poodle-svelte";

  let collapsed = false;
</script>

<CollapseToggle {collapsed} direction="left" ariaLabel="Toggle sidebar" onToggle={(next) => (collapsed = next)} />`,
  },

  collapsible: {
    props: [
      { name: "open", type: "boolean | null | undefined", default: "undefined", description: "Open state. When supplied, the host owns updates through onOpenChange." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "title", type: "string | null", default: "null", description: "Title displayed in the trigger." },
      { name: "description", type: "string | null", default: "null", description: "Description shown below the title." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the collapsible is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the collapsible region." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "onOpenChange", type: "((open: boolean) => void) | undefined", default: "undefined", description: "Called when the open state changes." },
    ],
    slots: [
      { name: "trigger", description: "Custom trigger snippet. Receives isOpen." },
      { name: "children", description: "Content snippet revealed when the collapsible is open." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Collapsible } from "@inflatable-cookie/poodle-svelte";
</script>

<Collapsible title="Advanced options" description="Configure additional settings">
  <p>Advanced configuration fields go here.</p>
</Collapsible>`,
  },

  "color-picker": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "string | undefined", default: "undefined", description: "Current color value in hex format. Omit for the internal default `#6366f1`, or supply/bind it and update through onChange." },
      { name: "swatches", type: "string[]", default: "[]", description: "Preset color swatches to display." },
      { name: "showInput", type: "boolean", default: "true", description: "Whether to show the hex input field." },
      { name: "showAlpha", type: "boolean", default: "false", description: "Whether to show the alpha channel slider." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the picker is disabled." },
      { name: "ariaLabel", type: "string", default: '"Color picker"', description: "Accessible label for the color picker." },
      { name: "open", type: "boolean | null | undefined", default: "undefined", description: "Picker popover visibility. Omit for uncontrolled mode; when supplied, the host owns updates through onOpenChange." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "defaultMode", type: "ColorInputMode", default: '"hex"', description: "Default color input mode." },
      { name: "onChange", type: "((value: string) => void) | null", default: "null", description: "Called when the selected color changes." },
      { name: "onOpenChange", type: "((open: boolean) => void) | null", default: "null", description: "Called when the picker open state changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { ColorPicker } from "@inflatable-cookie/poodle-svelte";

  let color = "#6366f1";
  const swatches = ["#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6"];
</script>

<ColorPicker
  value={color}
  onChange={(nextColor) => (color = nextColor)}
  {swatches}
  showAlpha
/>`,
  },


  "command-palette": {
    props: [
      { name: "open", type: "boolean", default: "false", description: "Whether the command palette is open." },
      { name: "title", type: "string", default: '"Command palette"', description: "Title displayed at the top of the palette." },
      { name: "description", type: "string | null", default: "null", description: "Description text below the title." },
      { name: "query", type: "string", default: '""', description: "Current search query." },
      { name: "items", type: "CommandActionItem[]", default: "[]", description: "Array of command items to display." },
      { name: "state", type: "DiscoveryState", default: '"ready"', description: "Loading state of the palette content." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the palette." },
      { name: "invocationHint", type: "string | null", default: "null", description: "Keyboard shortcut hint shown in the UI." },
      { name: "size", type: 'ControlSize | null', default: "null", description: "Explicit semantic size override for hint, close control, and nested search/results chrome." },
      { name: "sizeRole", type: 'SemanticControlSizeRole', default: '"control"', description: "Semantic size role used when inheriting from presentation context." },
      { name: "density", type: 'ControlDensity | null', default: "null", description: "Explicit density override for palette shell and nested result spacing." },
    ],
    slots: [],
    events: [
      { name: "onQueryChange", payload: "(value: string) => void", description: "Called when the search query changes." },
      { name: "onCommandSelect", payload: "(id: string) => void", description: "Called when a command is selected." },
      { name: "onOpenChange", payload: "(open: boolean) => void", description: "Called when the open state changes." },
      { name: "onActiveChange", payload: "(id: string | null) => void", description: "Called when the active (highlighted) item changes." },
    ],
    usage: `<script lang="ts">
  import { CommandPalette } from "@inflatable-cookie/poodle-svelte";

  let open = false;
  let query = "";
  const items = [
    { id: "new-file", title: "New File", shortcut: "Ctrl+N" },
    { id: "open-file", title: "Open File", shortcut: "Ctrl+O" },
  ];
</script>

<CommandPalette
  {open}
  {query}
  onOpenChange={(nextOpen) => (open = nextOpen)}
  onQueryChange={(nextQuery) => (query = nextQuery)}
  {items}
  onCommandSelect={(id) => handleCommand(id)}
/>`,
  },

  "confirm-action": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "title", type: "string", required: true, description: "Title of the confirmation dialog." },
      { name: "description", type: "string | null", default: "null", description: "Description text in the confirmation dialog." },
      { name: "tone", type: "AlertDialogTone", default: '"danger"', description: "Visual tone of the confirmation dialog." },
      { name: "triggerLabel", type: "string", default: '"Delete"', description: "Label for the trigger button." },
      { name: "confirmLabel", type: "string", default: '"Confirm"', description: "Label for the confirm button in the dialog." },
      { name: "cancelLabel", type: "string", default: '"Cancel"', description: "Label for the cancel button in the dialog." },
    ],
    slots: [
      { name: "trigger", description: "Snippet for a custom trigger element replacing the default button." },
      { name: "children", description: "Additional content rendered in the confirmation dialog body." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { ConfirmAction, Button } from "@inflatable-cookie/poodle-svelte";
</script>

<ConfirmAction
  title="Delete this record?"
  description="This action is permanent and cannot be undone."
  tone="danger"
  triggerLabel="Delete"
  onConfirm={() => deleteRecord()}
>
  {#snippet trigger()}
    <Button variant="ghost" tone="danger">Delete</Button>
  {/snippet}
</ConfirmAction>`,
  },

  "context-menu": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "items", type: "MenuItem[]", default: "[]", description: "Array of menu items to display. Items with a non-empty children array render as cascading submenu flyouts." },
      { name: "open", type: "boolean | null", default: "null", description: "Controlled open state." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "anchorPoint", type: "{ x: number; y: number } | null", default: "null", description: "Anchor position for programmatic opening." },
      { name: "trigger", type: "boolean", default: "true", description: "When false, the consumer owns invocation and supplies controlled open + anchorPoint; no tab-stop button is rendered." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the context menu." },
    ],
    slots: [
      { name: "default", description: "Trigger area that activates the context menu on right-click." },
    ],
    events: [
      { name: "onOpenChange", payload: "(open: boolean) => void", description: "Called when the open state changes." },
      { name: "onAction", payload: "(value: string) => void", description: "Called when a menu item is selected." },
    ],
    usage: `<script lang="ts">
  import { ContextMenu } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { value: "copy", label: "Copy" },
    { value: "paste", label: "Paste" },
    { type: "separator" },
    { value: "delete", label: "Delete", tone: "danger" },
  ];
</script>

<ContextMenu {items} onAction={(value) => handleAction(value)}>
  <div>Right-click me</div>
</ContextMenu>`,
  },

  "data-table": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "ariaLabel", type: "string", default: '"Data table"', description: "Accessible label for the table." },
      { name: "columns", type: "TableColumn[]", default: "[]", description: "Column definitions for the table." },
      { name: "rows", type: "TableRow[]", default: "[]", description: "Row data to display." },
      { name: "selectable", type: "boolean", default: "false", description: "Whether the selection column is shown." },
      { name: "selectedRowIds", type: "string[]", default: "[]", description: "Array of selected row IDs." },
      { name: "sortColumnId", type: "string | null", default: "null", description: "Currently sorted column ID." },
      { name: "sortDirection", type: "TableSortDirection", default: '"asc"', description: "Current sort direction." },
      { name: "rowActionLabel", type: "string", default: '"Open"', description: "Label for the row action button." },
      { name: "showRowActions", type: "boolean", default: "true", description: "Whether to show row action buttons." },
      { name: "rowActions", type: "TableRowAction[] | ((row: TableRow) => TableRowAction[])", default: "[]", description: "Richer per-row action model for single actions or action menus." },
      { name: "filters", type: "TableFilters", default: "{}", description: "Controlled filter values keyed by column ID." },
      { name: "pagination", type: "TablePagination | null", default: "null", description: "Controlled pagination state for the footer." },
      { name: "loading", type: "boolean", default: "false", description: "Shows loading rows when true and no rows are currently available." },
      { name: "loadingRows", type: "number", default: "5", description: "Number of skeleton rows to show in the loading posture." },
      { name: "emptyMessage", type: "string", default: '"No rows match the current view."', description: "Message shown when no rows are present." },
      { name: "hiddenColumnIds", type: "string[]", default: "[]", description: "Array of column IDs to hide." },
      { name: "showColumnVisibility", type: "boolean", default: "false", description: "Whether to show the column visibility toggle." },
      { name: "showExport", type: "boolean", default: "false", description: "Whether to show the CSV export button." },
      { name: "exportFilename", type: "string", default: '"export.csv"', description: "Default filename for CSV export." },
      { name: "limitOptions", type: "number[]", default: "[10, 20, 50, 100]", description: "Available page-size options when the limit selector is visible." },
      { name: "showLimitSelector", type: "boolean", default: "true", description: "Whether to show the per-page selector in the footer." },
      { name: "compact", type: "boolean", default: "false", description: "Tightens table spacing for denser operational tables." },
      { name: "striped", type: "boolean", default: "false", description: "Alternates row backgrounds for easier scanning." },
      { name: "stickyHeader", type: "boolean", default: "false", description: "Pins table headers while the table scrolls." },
    ],
    slots: [
      { name: "cell", description: "Snippet for custom cell rendering with `(column, row, value)`." },
      { name: "expandedRow", description: "Snippet for expanded detail content with `(row)`." },
      { name: "empty", description: "Snippet for custom empty-state content." },
    ],
    events: [
      { name: "onSortChange", payload: "({ columnId: string; direction: TableSortDirection }) => void", description: "Called when the sort column or direction changes." },
      { name: "onRowToggle", payload: "({ rowId: string; selected: boolean }) => void", description: "Called when a row selection is toggled." },
      { name: "onToggleAll", payload: "({ selected: boolean }) => void", description: "Called when the select-all checkbox is toggled." },
      { name: "onRowAction", payload: "({ rowId: string }) => void", description: "Called when a row action button is clicked." },
      { name: "onRowActionSelect", payload: "({ rowId: string; row: TableRow; action: TableRowAction }) => void", description: "Called when a rich row action is selected." },
      { name: "onColumnVisibilityChange", payload: "({ columnId: string; visible: boolean }) => void", description: "Called when column visibility changes." },
      { name: "onExportCsv", payload: "({ filename: string }) => void", description: "Called when CSV export is triggered." },
      { name: "onRowClick", payload: "({ rowId: string; row: TableRow }) => void", description: "Called when a non-interactive row surface is clicked." },
      { name: "onFilterChange", payload: "({ filters: TableFilters }) => void", description: "Called when a column filter value changes." },
      { name: "onPageChange", payload: "({ page: number }) => void", description: "Called when the requested page changes." },
      { name: "onLimitChange", payload: "({ limit: number }) => void", description: "Called when the requested page size changes." },
    ],
    usage: `<script lang="ts">
  import { DataTable } from "@inflatable-cookie/poodle-svelte";

  const columns = [
    { id: "name", label: "Name", sortable: true },
    { id: "email", label: "Email" },
    { id: "role", label: "Role" },
  ];

  const rows = [
    { id: "1", cells: { name: "Alice", email: "alice@example.com", role: "Admin" } },
    { id: "2", cells: { name: "Bob", email: "bob@example.com", role: "Editor" } },
  ];
</script>

<DataTable {columns} {rows} selectable showColumnVisibility showExport />`,
  },

  "date-picker": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "string | null", default: "null", description: "Selected date in ISO format. When supplied, the host owns updates through onValueChange." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Initial date for uncontrolled mode." },
      { name: "open", type: "boolean | null", default: "null", description: "Calendar popup visibility. When supplied, the host owns updates through onOpenChange." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "placeholder", type: "string", default: '"Select date"', description: "Placeholder text when no date is selected." },
      { name: "weekStartsOn", type: "CalendarWeekStart", default: '"monday"', description: "Which day the calendar week starts on." },
      { name: "locale", type: "string", default: '"en-US"', description: "Locale for date formatting." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the picker is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the date picker." },
      { name: "onValueChange", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when the selected date changes." },
      { name: "onOpenChange", type: "((open: boolean) => void) | undefined", default: "undefined", description: "Called when the calendar popup opens or closes." },
    ],
    slots: [
      { name: "default", description: "Custom trigger content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { DatePicker } from "@inflatable-cookie/poodle-svelte";

  let date: string | null = null;
</script>

<DatePicker
  value={date}
  onValueChange={(nextValue) => (date = nextValue)}
  placeholder="Pick a date"
/>`,
  },

  "date-range-picker": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "DateRangeValue | null", default: "null", description: "Selected date range. When supplied, the host owns updates through onValueChange." },
      { name: "defaultValue", type: "DateRangeValue", default: "{ start: null, end: null }", description: "Initial date range for uncontrolled mode." },
      { name: "open", type: "boolean | null", default: "null", description: "Picker visibility. When supplied, the host owns updates through onOpenChange." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "placeholder", type: "string", default: '"Select date range"', description: "Placeholder text when no range is selected." },
      { name: "weekStartsOn", type: "CalendarWeekStart", default: '"monday"', description: "Which day the calendar week starts on." },
      { name: "locale", type: "string", default: '"en-US"', description: "Locale for date formatting." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the picker is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the date range picker." },
      { name: "onValueChange", type: "((value: DateRangeValue) => void) | undefined", default: "undefined", description: "Called when the date range changes." },
      { name: "onOpenChange", type: "((open: boolean) => void) | undefined", default: "undefined", description: "Called when the picker opens or closes." },
    ],
    slots: [
      { name: "default", description: "Custom trigger content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { DateRangePicker } from "@inflatable-cookie/poodle-svelte";

  let range = { start: null, end: null };
</script>

<DateRangePicker
  value={range}
  onValueChange={(nextValue) => (range = nextValue)}
  placeholder="Select date range"
/>`,
  },

  "date-time-picker": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "DateTimeValue | null", default: "null", description: "Selected date-time value. When supplied, the host owns updates through onValueChange." },
      { name: "defaultValue", type: "DateTimeValue", default: "{ date: null, time: null }", description: "Initial date-time for uncontrolled mode." },
      { name: "open", type: "boolean | null", default: "null", description: "Picker visibility. When supplied, the host owns updates through onOpenChange." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "placeholder", type: "string", default: '"Select date and time"', description: "Placeholder text when no value is selected." },
      { name: "weekStartsOn", type: "CalendarWeekStart", default: '"monday"', description: "Which day the calendar week starts on." },
      { name: "locale", type: "string", default: '"en-US"', description: "Locale for date formatting." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the picker is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the date-time picker." },
      { name: "onValueChange", type: "((value: DateTimeValue) => void) | undefined", default: "undefined", description: "Called when the date-time value changes." },
      { name: "onOpenChange", type: "((open: boolean) => void) | undefined", default: "undefined", description: "Called when the picker opens or closes." },
    ],
    slots: [
      { name: "default", description: "Custom trigger content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { DateTimePicker } from "@inflatable-cookie/poodle-svelte";

  let dateTime = { date: null, time: null };
</script>

<DateTimePicker
  value={dateTime}
  onValueChange={(nextValue) => (dateTime = nextValue)}
  placeholder="Select date and time"
/>`,
  },

  "date-time-range-picker": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "DateTimeRangeValue | null", default: "null", description: "Selected date-time range. When supplied, the host owns updates through onValueChange." },
      { name: "defaultValue", type: "DateTimeRangeValue", default: "{ start: { date: null, time: null }, end: { date: null, time: null } }", description: "Initial date-time range for uncontrolled mode." },
      { name: "open", type: "boolean | null", default: "null", description: "Picker visibility. When supplied, the host owns updates through onOpenChange." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "placeholder", type: "string", default: '"Select date and time range"', description: "Placeholder text when no range is selected." },
      { name: "weekStartsOn", type: "CalendarWeekStart", default: '"monday"', description: "Which day the calendar week starts on." },
      { name: "locale", type: "string", default: '"en-US"', description: "Locale for date formatting." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the picker is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the date-time range picker." },
      { name: "onValueChange", type: "((value: DateTimeRangeValue) => void) | undefined", default: "undefined", description: "Called when the date-time range changes." },
      { name: "onOpenChange", type: "((open: boolean) => void) | undefined", default: "undefined", description: "Called when the picker opens or closes." },
    ],
    slots: [
      { name: "default", description: "Custom trigger content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { DateTimeRangePicker } from "@inflatable-cookie/poodle-svelte";

  let range = { start: { date: null, time: null }, end: { date: null, time: null } };
</script>

<DateTimeRangePicker
  value={range}
  onValueChange={(nextValue) => (range = nextValue)}
  placeholder="Select date and time range"
/>`,
  },

  "detail-item": {
    props: [
      { name: "label", type: "string", required: true, description: "Label text for the detail row." },
      { name: "value", type: "string | null", default: "null", description: "Value text displayed next to the label." },
      { name: "description", type: "string | null", default: "null", description: "Description text shown below the label." },
      { name: "emptyText", type: "string", default: '"—"', description: "Fallback text shown when value is null and no custom content is provided." },
      { name: "truncateValue", type: "boolean", default: "false", description: "Whether to truncate long values with an ellipsis." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the detail row." },
      { name: "layout", type: '"inline" | "stacked"', default: '"inline"', description: "Layout mode for label/value arrangement." },
      { name: "presentation", type: '"simple" | "surface"', default: '"simple"', description: "Visual presentation mode for the row." },
      { name: "span", type: '"full" | "half" | null', default: "null", description: "Optional parent-grid span override." },
    ],
    slots: [
      { name: "valueContent", description: "Custom value content replacing the value prop." },
      { name: "action", description: "Action button rendered at the end of the row." },
      { name: "children", description: "Fallback custom value content when valueContent is not provided." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { DetailItem } from "@inflatable-cookie/poodle-svelte";
</script>

<DetailItem label="Email" value="alice@example.com" />
<DetailItem label="Role" value="Administrator" />
<DetailItem label="Notes" emptyText="No notes provided" />`,
  },

  "detail-section": {
    props: [
      { name: "title", type: "string | null", default: "null", description: "Section title." },
      { name: "description", type: "string | null", default: "null", description: "Description shown below the title." },
      { name: "separated", type: "boolean", default: "true", description: "Whether a separator is shown above the section." },
      { name: "columns", type: "1 | 2 | 3", default: "1", description: "Number of columns for the section body grid layout." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the section region." },
    ],
    slots: [
      { name: "actions", description: "Action snippet rendered in the section header." },
      { name: "children", description: "Body content snippet for the section." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { DetailSection, DetailItem } from "@inflatable-cookie/poodle-svelte";
</script>

<DetailSection title="Account Information" description="Basic account details">
  <DetailItem label="Name" value="Alice Johnson" />
  <DetailItem label="Email" value="alice@example.com" />
</DetailSection>`,
  },

  "detail-shell": {
    props: [
      { name: "title", type: "string | null", default: "null", description: "Title displayed in the shell header." },
      { name: "scrollMode", type: '"shell" | "body"', default: '"body"', description: "Whether the shell or body region scrolls." },
      { name: "state", type: "BrowseState", default: '"ready"', description: "Loading state of the shell content." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the shell." },
      { name: "stateTitle", type: "string | null", default: "null", description: "Title shown in loading/error state." },
      { name: "stateMessage", type: "string | null", default: "null", description: "Message shown in loading/error state." },
    ],
    slots: [
      { name: "header", description: "Custom header content snippet." },
      { name: "children", description: "Main body content snippet." },
      { name: "stateContent", description: "Custom state content snippet for loading/error views." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { DetailShell, DetailSection } from "@inflatable-cookie/poodle-svelte";
</script>

<DetailShell title="User Profile" state="ready">
  <DetailSection title="Overview">
    <p>User profile content goes here.</p>
  </DetailSection>
</DetailShell>`,
  },

  dialog: {
    props: [
      { name: "open", type: "boolean | null | undefined", default: "undefined", description: "Host-owned open state when supplied. Omit for uncontrolled mode." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "title", type: "string | null", default: "null", description: "Dialog title rendered in the built-in header." },
      { name: "description", type: "string | null", default: "null", description: "Dialog description text shown below the title." },
      { name: "role", type: '"dialog" | "alertdialog"', default: '"dialog"', description: "ARIA role for the dialog surface." },
      { name: "width", type: '"sm" | "md" | "lg" | "xl" | "full"', default: '"md"', description: "Surface width preset controlling the max inline size." },
      { name: "bare", type: "boolean", default: "false", description: "When true, the surface has no internal padding or structure; consumers control all layout." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "initialFocus", type: '"auto" | "none" | string', default: '"auto"', description: "Where focus lands when the dialog opens. \"auto\" focuses the first focusable element in the body (the surface itself when the body has none); \"none\" focuses nothing; a string is a CSS selector resolved within the surface, falling back to \"auto\" when unmatched." },
      { name: "dismissOnEscape", type: "boolean", default: "true", description: "Whether pressing Escape dismisses the dialog." },
      { name: "dismissOnBackdrop", type: "boolean", default: "true", description: "Whether clicking the backdrop dismisses the dialog." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the dialog." },
      { name: "contentClassName", type: "string", default: '""', description: "Additional class name applied to the dialog surface." },
      { name: "contentStyle", type: "string", default: '""', description: "Custom inline style applied to the dialog surface element." },
      { name: "overlayClassName", type: "string", default: '""', description: "Additional class name applied to the backdrop button." },
      { name: "showCloseButton", type: "boolean", default: "false", description: "Whether to render the built-in close button." },
      { name: "closeLabel", type: "string", default: '"Close dialog"', description: "Accessible label for the built-in close button." },
      { name: "kind", type: '"dialog" | "alertdialog"', default: "undefined", description: "Deprecated. Use role instead." },
      { name: "onOpenChange", type: "((open: boolean) => void) | undefined", default: "undefined", description: "Called when the open state changes." },
      { name: "onRequestClose", type: "(() => void) | undefined", default: "undefined", description: "Called when a close is requested (Escape, backdrop, or close button)." },
    ],
    slots: [
      { name: "children", description: "Dialog body content snippet." },
      { name: "header", description: "Custom header snippet replacing the built-in title/description." },
      { name: "actions", description: "Footer actions snippet." },
      { name: "footer", description: "Custom footer snippet replacing the actions row." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Dialog, Button } from "@inflatable-cookie/poodle-svelte";

  let open = false;
</script>

<Button onClick={() => (open = true)}>Open Dialog</Button>

<Dialog
  open={open}
  onOpenChange={(nextOpen) => (open = nextOpen)}
  title="Edit Settings"
  description="Update your preferences below."
  showCloseButton
  width="lg"
>
  <p>Dialog content here.</p>
  {#snippet actions()}
    <Button variant="secondary" onClick={() => (open = false)}>Cancel</Button>
    <Button variant="primary">Save</Button>
  {/snippet}
</Dialog>

<!-- Bare mode: no padding, consumer controls all layout -->
<Dialog open={open} onOpenChange={(nextOpen) => (open = nextOpen)} bare width="sm">
  <div style="padding: 2rem;">Custom bare content</div>
</Dialog>`,
  },

  "dock-region": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "edge", type: "DockEdge", default: '"left"', description: "Which edge of the viewport the dock attaches to." },
      { name: "sizing", type: "DockSizing", default: '"flexible"', description: "Sizing behavior of the dock region." },
      { name: "collapsed", type: "boolean", default: "false", description: "Whether the dock is collapsed." },
      { name: "collapsedPosture", type: "DockCollapsedPosture", default: '"icon-strip"', description: "Visual posture when collapsed." },
      { name: "emphasis", type: "DockEmphasis", default: '"standard"', description: "Visual emphasis level of the dock." },
      { name: "items", type: "PanelTabItem[]", default: "[]", description: "Array of panel tab items in the dock." },
      { name: "value", type: "string | null", default: "null", description: "Currently active panel ID." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the dock region." },
      { name: "canAcceptPanel", type: "((panelId: string, sourceEdge: DockEdge) => boolean) | null", default: "null", description: "Callback to determine if a dragged panel can be dropped here." },
      { name: "onValueChange", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when the active panel changes." },
      { name: "onCollapsedChange", type: "((isCollapsed: boolean) => void) | undefined", default: "undefined", description: "Called when the collapsed state changes." },
      { name: "onClose", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when a panel tab is closed." },
      { name: "onReorder", type: "((items: string[]) => void) | undefined", default: "undefined", description: "Called when panel tabs are reordered." },
      { name: "onPanelDrop", type: "((payload: { panel: PanelDragData; targetEdge: DockEdge; index: number }) => void) | undefined", default: "undefined", description: "Called when a panel is dropped onto this dock. `index` is the insert slot in the destination items; a drop on the region body appends." },
    ],
    slots: [
      { name: "panel", description: "Static-panel snippet. Receives the current panel item." },
      { name: "children", description: "Flexible-body snippet. Receives the current active item." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { DockRegion } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { id: "explorer", label: "Explorer", icon: "folder" },
    { id: "search", label: "Search", icon: "search" },
  ];
</script>

<DockRegion edge="left" {items} value="explorer">
  {#snippet children(activeItem)}
    {#if activeItem?.id === "explorer"}
      <p>File explorer content</p>
    {:else}
      <p>Search panel content</p>
    {/if}
  {/snippet}
</DockRegion>`,
  },

  drawer: {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "open", type: "boolean | null", default: "null", description: "Drawer visibility. When supplied, the host owns updates through onOpenChange." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "edge", type: "DrawerEdge", default: '"right"', description: "Which edge the drawer slides from." },
      { name: "modal", type: "boolean", default: "true", description: "Whether the drawer is modal with a backdrop." },
      { name: "title", type: "string | null", default: "null", description: "Drawer title." },
      { name: "description", type: "string | null", default: "null", description: "Drawer description text." },
      { name: "dismissOnEscape", type: "boolean", default: "true", description: "Whether pressing Escape dismisses the drawer." },
      { name: "dismissOnBackdrop", type: "boolean", default: "true", description: "Whether clicking the backdrop dismisses the drawer." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the drawer." },
      { name: "onOpenChange", type: "((open: boolean) => void) | undefined", default: "undefined", description: "Called when the open state changes." },
      { name: "onRequestClose", type: "(() => void) | undefined", default: "undefined", description: "Called when a close is requested." },
    ],
    slots: [
      { name: "children", description: "Drawer body content snippet." },
      { name: "actions", description: "Footer actions snippet for the drawer." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Drawer, Button } from "@inflatable-cookie/poodle-svelte";

  let open = false;
</script>

<Button onClick={() => (open = true)}>Open Drawer</Button>

<Drawer open={open} onOpenChange={(nextOpen) => (open = nextOpen)} edge="right" title="Item Details">
  <p>Detail content goes here.</p>
  {#snippet actions()}
    <Button variant="primary">Save</Button>
  {/snippet}
</Drawer>`,
  },

  "duration-input": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "hours", type: "number", default: "0", description: "Hours value." },
      { name: "minutes", type: "number", default: "0", description: "Minutes value." },
      { name: "seconds", type: "number", default: "0", description: "Seconds value." },
      { name: "showSeconds", type: "boolean", default: "true", description: "Whether to show the seconds field." },
      { name: "maxHours", type: "number", default: "99", description: "Maximum allowed hours value." },
      { name: "minTotalSeconds", type: "number", default: "0", description: "Minimum total duration in seconds." },
      { name: "maxTotalSeconds", type: "number | null", default: "null", description: "Maximum total duration in seconds." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the input is disabled." },
      { name: "ariaLabel", type: "string", default: '"Duration"', description: "Accessible label for the duration input." },
      { name: "onChange", type: "((detail: { hours: number; minutes: number; seconds: number; totalSeconds: number }) => void) | undefined", default: "undefined", description: "Called when the duration value changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { DurationInput } from "@inflatable-cookie/poodle-svelte";

  let hours = 1;
  let minutes = 30;
  let seconds = 0;
</script>

<DurationInput bind:hours bind:minutes bind:seconds showSeconds={false} />`,
  },

  "editable-label": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "string", required: true, description: "Current committed label. Hosts apply edits from onCommit." },
      { name: "ariaLabel", type: "string", default: '"Edit label"', description: "Accessible label for the editable input." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the label is disabled for editing." },
      { name: "activationMode", type: "EditableLabelActivationMode", default: '"doubleClick"', description: "How to activate edit mode (doubleClick or click)." },
      { name: "selectOnFocus", type: "boolean", default: "true", description: "Whether to select all text when entering edit mode." },
      { name: "variant", type: '"default" | "flush"', default: '"default"', description: "Visual variant of the editable label." },
      { name: "emptyText", type: "string | null", default: "null", description: "Text shown when the value is empty." },
      { name: "placeholder", type: "string | null", default: "null", description: "Placeholder text shown in the input." },
      { name: "maxLength", type: "number | null", default: "null", description: "Maximum character length for the input." },
      { name: "showEditIcon", type: "boolean", default: "false", description: "Whether to show an edit icon indicator." },
    ],
    slots: [],
    events: [
      { name: "onEditStart", payload: "() => void", description: "Called when edit mode is activated." },
      { name: "onCommit", payload: "(detail: { value: string; previousValue: string }) => void", description: "Called when the edit is committed." },
      { name: "onCancel", payload: "() => void", description: "Called when the edit is cancelled." },
    ],
    usage: `<script lang="ts">
  import { EditableLabel } from "@inflatable-cookie/poodle-svelte";

  let name = "Untitled Document";
</script>

<EditableLabel
  value={name}
  activationMode="doubleClick"
  showEditIcon
  onCommit={({ value }) => {
    name = value;
    saveName(value);
  }}
/>`,
  },

  "editable-list": {
    props: [
      { name: "items", type: "EditableListItem[]", default: "[]", description: "Bindable array of list items." },
      { name: "ariaLabel", type: "string", default: '"Editable list"', description: "Accessible label for the list." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the list is disabled." },
      { name: "reorderable", type: "boolean", default: "true", description: "Whether items can be reordered by dragging." },
      { name: "editable", type: "boolean", default: "false", description: "Show add-item input and remove buttons." },
      { name: "addLabel", type: "string", default: '"Add item"', description: "Label for the add button." },
      { name: "addPlaceholder", type: "string", default: '"New item"', description: "Placeholder text for new item input." },
      { name: "maxItems", type: "number | null", default: "null", description: "Maximum number of items allowed." },
      { name: "removable", type: "boolean", default: "false", description: "Show remove buttons without enabling add input." },
      { name: "dirty", type: "boolean", default: "false", description: "Whether the current order differs from the committed baseline." },
      { name: "submitting", type: "boolean", default: "false", description: "Whether submit is in progress; disables interaction and shows saving state." },
      { name: "errorMessage", type: "string | null", default: "null", description: "Optional submit error surfaced above the list." },
      { name: "infoMessage", type: "string | null", default: "null", description: "Optional workflow guidance surfaced above the list." },
      { name: "longListThreshold", type: "number | null", default: "50", description: "Shows built-in large-list guidance when item count exceeds the threshold." },
      { name: "longListWarningText", type: "string | null", default: "null", description: "Custom copy for the large-list guidance panel." },
      { name: "windowSize", type: "number | null", default: "null", description: "Optional page window size for very large lists." },
      { name: "submitLabel", type: "string", default: '"Save Order"', description: "Submit button label when workflow chrome is shown." },
      { name: "cancelLabel", type: "string", default: '"Cancel"', description: "Cancel button label when workflow chrome is shown." },
      { name: "onSubmit", type: "() => void | Promise<void>", default: "null", description: "Optional submit callback; enables workflow chrome." },
      { name: "onCancel", type: "() => void", default: "null", description: "Optional cancel callback; enables workflow chrome." },
      { name: "size", type: 'ControlSize | null', default: "null", description: "Explicit semantic control size override for list rows and add controls." },
      { name: "sizeRole", type: 'SemanticControlSizeRole', default: '"control"', description: "Semantic size role used when inheriting from presentation context." },
      { name: "density", type: 'ControlDensity | null', default: "null", description: "Explicit density override for row and add-control spacing." },
    ],
    slots: [
      { name: "item", description: "Custom item snippet. Receives the current item." },
    ],
    events: [
      { name: "onReorder", payload: "(items: EditableListItem[]) => void", description: "Called when items are reordered." },
      { name: "onAdd", payload: "(item: EditableListItem) => void", description: "Called when a new item is added." },
      { name: "onRemove", payload: "(id: string) => void", description: "Called when an item is removed." },
      { name: "onChange", payload: "(items: EditableListItem[]) => void", description: "Called whenever the list items change, including reorder, add, and remove." },
      { name: "onSubmit", payload: "() => void | Promise<void>", description: "Called when the submit action is triggered." },
      { name: "onCancel", payload: "() => void", description: "Called when the cancel action is triggered." },
    ],
    usage: `<script lang="ts">
  import { EditableList } from "@inflatable-cookie/poodle-svelte";

  let items = [
    { id: "1", label: "First item" },
    { id: "2", label: "Second item" },
  ];
</script>

<EditableList bind:items editable addLabel="Add step" addPlaceholder="New step" />`,
  },

  "embed-input": {
    props: [
      { name: "id", type: "string", default: '"embed-input"', description: "HTML id attribute for the textarea." },
      { name: "value", type: "string", default: '""', description: "Current input value. When supplied, the host owns updates through onValueChange." },
      { name: "parsed", type: "ParsedEmbed | null", default: "null", description: "Parsed embed result from the input value." },
      { name: "placeholder", type: "string", default: '"Paste a URL or embed code..."', description: "Placeholder text for the input." },
      { name: "parseDebounce", type: "number", default: "300", description: "Debounce delay in ms before parsing the input." },
      { name: "providers", type: "string[]", default: "[]", description: "Allowed embed provider names." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the input is disabled." },
      { name: "error", type: "string | null", default: "null", description: "Error message to display." },
      { name: "onParse", type: "((parsed: ParsedEmbed | null, error: string | null) => void) | null", default: "null", description: "Called after debounced parsing completes." },
      { name: "onValueChange", type: "((value: string) => void) | null", default: "null", description: "Called immediately when the input value changes." },
      { name: "resolveParseState", type: "((value: string, providers: string[]) => EmbedParseState) | undefined", default: "undefined", description: "Custom parse function override. When provided, replaces the built-in URL/embed parser." },
    ],
    slots: [
      { name: "actionIcon", description: "Audit-mode snippet that receives actionType and replaces the default action marker." },
      { name: "entryDetails", description: "Audit-mode snippet that receives entry and renders below the main row content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { EmbedInput } from "@inflatable-cookie/poodle-svelte";

  let url = "";
  let parsed = null;
</script>

<EmbedInput
  value={url}
  onValueChange={(nextValue) => (url = nextValue)}
  onParse={(nextParsed) => (parsed = nextParsed)}
  placeholder="Paste a YouTube or Vimeo URL..."
/>`,
  },

  "embed-preview": {
    props: [
      { name: "parsed", type: "ParsedEmbed | null", default: "null", description: "Parsed embed data to preview." },
      { name: "aspectRatio", type: 'number | "auto"', default: "16/9", description: "Aspect ratio for the embed preview." },
      { name: "loading", type: "boolean", default: "false", description: "Whether the preview is in a loading state." },
      { name: "error", type: "string | null", default: "null", description: "Error message to display instead of preview." },
      { name: "emptyMessage", type: "string", default: '"No embed to preview"', description: "Message shown when no embed data is provided." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { EmbedPreview } from "@inflatable-cookie/poodle-svelte";

  export let parsed;
</script>

<EmbedPreview {parsed} aspectRatio={16/9} />`,
  },

  "empty-state": {
    props: [
      { name: "title", type: "string", required: true, description: "Title text for the empty state." },
      { name: "message", type: "string | null", default: "null", description: "Descriptive message below the title." },
      { name: "variant", type: "EmptyStateVariant", default: '"neutral"', description: "Visual variant of the empty state." },
      { name: "size", type: '"default" | "compact"', default: '"default"', description: "Layout density for page-level or inline empty states." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the empty state region." },
    ],
    slots: [
      { name: "visual", description: "Optional custom visual snippet shown instead of the built-in variant icon." },
      { name: "actions", description: "Action snippet displayed below the message." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { EmptyState } from "@inflatable-cookie/poodle-svelte";
  import { Button } from "@inflatable-cookie/poodle-svelte";
</script>

<EmptyState title="No results found" message="Try adjusting your search or filters." size="compact">
  {#snippet visual()}
    <Search size={16} />
  {/snippet}
  {#snippet actions()}
    <Button variant="secondary">Clear filters</Button>
  {/snippet}
</EmptyState>`,
  },

  eyebrow: {
    props: [
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the eyebrow element." },
    ],
    slots: [
      { name: "children", description: "Snippet for eyebrow text content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Eyebrow } from "@inflatable-cookie/poodle-svelte";
</script>

<Eyebrow>Featured</Eyebrow>`,
  },

  field: {
    props: [
      { name: "id", type: "string", required: true, description: "Unique identifier for the field, used to connect label and input." },
      { name: "label", type: "string", required: true, description: "Label text for the field." },
      { name: "description", type: "string | null", default: "null", description: "Help text shown in the field info popover." },
      { name: "hint", type: "string | null", default: "null", description: "Deprecated alias for description. Also shown in the field info popover." },
      { name: "error", type: "string | null", default: "null", description: "Error message displayed when validation fails." },
      { name: "pendingMessage", type: "string | null", default: "null", description: "Message shown while validation is pending." },
      { name: "validationState", type: "ValidationState", default: '"none"', description: "Current validation state of the field." },
      { name: "required", type: "boolean", default: "false", description: "Whether the field is required." },
      { name: "optionalLabel", type: "string | null", default: "null", description: "Opt-in label shown for optional fields." },
      { name: "span", type: 'number | "full" | null', default: "null", description: "Column span within a form layout grid." },
      { name: "gridArea", type: "string | null", default: "null", description: "CSS grid-area for custom grid placement." },
    ],
    slots: [
      { name: "children", description: "Default field content for simple controls that do not need field-provided accessibility wiring." },
      { name: "control", description: "Snippet for advanced controls. Receives: { describedBy, descriptionId, errorId, messageId, validationState }." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Field } from "@inflatable-cookie/poodle-svelte";

  let email = "";
</script>

<Field id="email" label="Email address" description="We'll never share your email." required>
  <input id="email" type="email" bind:value={email} />
</Field>

<!-- With progressive-disclosure hint -->
<Field id="slug" label="URL Slug" hint="A URL-friendly identifier. Lowercase letters, numbers, and hyphens only.">
  <input id="slug" type="text" />
</Field>`,
  },

  "field-set": {
    props: [
      { name: "legend", type: "string | null", default: "null", description: "Group label rendered as a <legend> element. Styled as an uppercase eyebrow. Screen readers announce this as the group name." },
      { name: "columns", type: "number", default: "1", description: "Number of grid columns for the child fields." },
      { name: "gap", type: "SpaceScale", default: '"md"', description: "Gap between child fields." },
      { name: "span", type: 'number | "full" | null', default: "null", description: "Column span within a parent form grid layout." },
    ],
    slots: [
      { name: "children", description: "Snippet for child Field components and other form content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { FieldSet, Field, TextInput } from "@inflatable-cookie/poodle-svelte";
</script>

<FieldSet legend="Address" columns={2}>
  <Field id="street" label="Street" span="full">
    <TextInput id="street" />
  </Field>
  <Field id="city" label="City">
    <TextInput id="city" />
  </Field>
  <Field id="zip" label="ZIP Code">
    <TextInput id="zip" />
  </Field>
</FieldSet>`,
  },

  "file-upload": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "accept", type: "string | null", default: "null", description: "Accepted file types (e.g. 'image/*,.pdf')." },
      { name: "maxSize", type: "number", default: "10485760", description: "Maximum file size in bytes (default 10 MB)." },
      { name: "multiple", type: "boolean", default: "false", description: "Whether multiple files can be uploaded." },
      { name: "maxFiles", type: "number", default: "10", description: "Maximum number of files when multiple is true." },
      { name: "showPreview", type: "boolean", default: "true", description: "Whether to show file previews." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the upload input is disabled." },
      { name: "describedBy", type: "string | null", default: "null", description: "ID of descriptive content for the file control and any focusable dropzone shell." },
      { name: "files", type: "FileUploadItem[]", default: "[]", description: "Current array of uploaded file items." },
      { name: "validate", type: "(file: File) => string | null", default: "undefined", description: "Optional custom file validation callback." },
      { name: "compress", type: "boolean", default: "false", description: "Whether raster images should be compressed before upload." },
      { name: "compressionOptions", type: "ImageCompressionOptions", default: "DEFAULT_COMPRESSION", description: "Compression settings for raster images." },
    ],
    events: [
      { name: "onChange", payload: "(files: FileUploadItem[]) => void", description: "Called when the file list changes." },
      { name: "onUpload", payload: "(files: File[]) => void", description: "Called when new validated files are ready for app-owned upload work." },
      { name: "onError", payload: "({ file: File; message: string }) => void", description: "Called when a file fails validation." },
      { name: "onRemove", payload: "(item: FileUploadItem) => void", description: "Called when a file is removed." },
    ],
    usage: `<script lang="ts">
  import { DEFAULT_COMPRESSION, FileUpload } from "@inflatable-cookie/poodle-svelte";

  let files = [];
</script>

<FileUpload
  accept="image/*,.pdf"
  multiple
  maxSize={5242880}
  compress
  compressionOptions={DEFAULT_COMPRESSION}
  bind:files
  onUpload={(selectedFiles) => console.log(selectedFiles)}
/>`,
  },

  "agent-chat-input": {
    props: [
      { name: "value", type: "string", default: '""', description: "Message text. Bindable; submitting never clears it — the host decides." },
      { name: "placeholder", type: "string", default: '"Send a message"', description: "Editor placeholder." },
      { name: "status", type: '"idle" | "busy"', default: '"idle"', description: "Busy flips the action button to stop and routes activations to onStop." },
      { name: "submitOnEnter", type: "boolean", default: "true", description: "When false only Cmd/Ctrl+Enter submits; bare Enter inserts a newline." },
      { name: "minRows", type: "number", default: "2", description: "Editor floor in text rows." },
      { name: "maxRows", type: "number", default: "12", description: "Editor ceiling in text rows; beyond it the editor scrolls." },
      { name: "maxLength", type: "number | null", default: "null", description: "Native maxlength on the editor." },
      { name: "allowEmptySubmit", type: "boolean", default: "false", description: "Keep the action button enabled with an empty editor." },
      { name: "attachments", type: "AgentChatAttachment[]", default: "[]", description: "Pending attachment chips (id, label, kind, icon, disabled)." },
      { name: "contextUsed", type: "number | null", default: "null", description: "Consumed context budget, in the host's own unit." },
      { name: "contextLimit", type: "number | null", default: "null", description: "Total context budget. When null the context ring is not rendered." },
      { name: "contextWarnAt", type: "number", default: "0.8", description: "Fraction of contextLimit at which the ring switches to the warning tone." },
      { name: "contextLabel", type: "string", default: '"Context used"', description: "Accessible name for the context ring; the percentage is appended." },
      { name: "toolbarDividers", type: "boolean", default: "true", description: "Hairline dividers between leading toolbar children." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "ariaLabel", type: "string", default: '"Message"', description: "Accessible label for the editor." },
      { name: "submitLabel", type: "string", default: '"Send"', description: "Accessible name for the action button while idle." },
      { name: "stopLabel", type: "string", default: '"Stop"', description: "Accessible name for the action button while busy." },
      { name: "readOnly", type: "boolean", default: "false", description: "Editor is not editable; submitting still works." },
      { name: "disabled", type: "boolean", default: "false", description: "Disables the editor, action button and attachment removal." },
    ],
    slots: [
      { name: "toolbar", description: "Leading toolbar controls — canonically a ModelPicker." },
      { name: "footer", description: "Secondary bar under the composer (scope, branch, status rows)." },
    ],
    events: [
      { name: "onSubmit", payload: "(value: string) => void", description: "Fired on a valid submit gesture. Never while busy, and never when the editor is empty unless allowEmptySubmit." },
      { name: "onStop", payload: "() => void", description: "Fired from the action button while busy, and on Escape while busy." },
      { name: "onValueChange", payload: "(value: string) => void", description: "Fired on every edit." },
      { name: "onRemoveAttachment", payload: "(id: string) => void", description: "Fired from an attachment chip's remove button." },
    ],
    usage: `<script lang="ts">
  import { AgentChatInput, ModelPicker } from "@inflatable-cookie/poodle-svelte";

  let message = $state("");
  let status = $state<"idle" | "busy">("idle");
</script>

<AgentChatInput
  bind:value={message}
  {status}
  contextUsed={64000}
  contextLimit={200000}
  onSubmit={(text) => send(text)}
  onStop={() => abort()}
>
  {#snippet toolbar()}
    <ModelPicker {models} {axes} bind:value={selection} emphasis="subdued" />
  {/snippet}
</AgentChatInput>`,
  },

  "model-picker": {
    props: [
      { name: "models", type: "ModelOption[]", default: "[]", description: "Host-supplied model list (value, label, description, badge, group, disabled, axes). A model's mark is either `icon` (a name from the icon registry) or `image: { src, alt? }` (any image URL — provider logo, data URI, asset path), which wins when both are set. A model's `axes` lists the axis keys it exposes, optionally as bindings that override the shared definition; omit to inherit every axis, `[]` to expose none." },
      { name: "axes", type: "ModelCapabilityAxis[]", default: "[]", description: "Capability axes declared once by key: single-select level sets or boolean toggles. The key is what lands in the selection, so a cross-provider list keeps `selection.axes.effort` stable while each model supplies its own levels." },
      { name: "value", type: "ModelSelection", default: "first enabled model + axis defaults", description: "Controlled selection: model plus its applicable axis values. Hosts update it from onChange." },
      { name: "placeholder", type: "string", default: '"Select model"', description: "Trigger label when no model is selected." },
      { name: "showAxisSummary", type: "boolean", default: "true", description: "Whether the trigger shows the axis summary (joined with \u00b7) beside the model label." },
      { name: "showModelDescriptions", type: "boolean", default: "true", description: "Whether option descriptions render in the panel." },
      { name: "variant", type: '"bare" | "outlined"', default: '"bare"', description: "Borderless inline trigger (composer toolbars) or the standard bordered control." },
      { name: "emphasis", type: '"default" | "subdued"', default: '"default"', description: "Subdued quiets the trigger label and dims its icon and chevron so the picker recedes beside a more important control — its home inside AgentChatInput; the summary stays readable. Hover, focus and the open state restore full strength." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "ariaLabel", type: "string", default: '"Model"', description: "Accessible label for the trigger and dialog." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the picker is disabled." },
    ],
    slots: [],
    events: [
      { name: "onChange", payload: "(value: ModelSelection) => void", description: "Called when the model or any axis changes. The payload is already normalised, so axes scoped out of the selected model never leak." },
    ],
    usage: `<script lang="ts">
  import { ModelPicker, type ModelCapabilityAxis, type ModelOption, type ModelSelection } from "@inflatable-cookie/poodle-svelte";

  const models: ModelOption[] = [
    // Each model names the axis keys it exposes; a binding overrides the levels.
    { value: "atlas-pro", label: "Atlas Pro", badge: "1M", axes: ["effort", "fast", "context"] },
    { value: "atlas", label: "Atlas", axes: ["effort", "fast"] },
    { value: "corvid-1", label: "Corvid 1", axes: [
      { key: "effort", options: [
        { value: "minimal", label: "Minimal" },
        { value: "deep", label: "Deep" },
      ], defaultValue: "minimal" },
    ] },
  ];

  const axes: ModelCapabilityAxis[] = [
    { key: "effort", label: "Effort", kind: "select", defaultValue: "medium", options: [
      { value: "low", label: "Low" },
      { value: "medium", label: "Medium" },
      { value: "high", label: "High" },
    ] },
    { key: "fast", label: "Fast mode", kind: "toggle", onLabel: "Fast", offLabel: "Normal" },
    { key: "context", label: "Context window", kind: "select", options: [
      { value: "200k", label: "200K" },
      { value: "1m", label: "1M" },
    ] },
  ];

  let value: ModelSelection = { model: "atlas-pro", axes: {} };
</script>

<ModelPicker {models} {axes} {value} onChange={(next) => (value = next)} />`,
  },

  "ref-select": {
    props: [
      { name: "refs", type: "RefOption[]", default: "[]", description: "Host-supplied refs (value, label, kind, description, icon, group, disabled). Poodle knows the shape of a ref, never git itself." },
      { name: "value", type: "string", default: '""', description: "Selected ref. Bindable." },
      { name: "currentRef", type: "string | null", default: "null", description: "The checked-out ref, marked in the list. Often equals value, but a host browsing another ref keeps the marker where it belongs." },
      { name: "currentLabel", type: "string", default: '"current"', description: "Marker text on the checked-out ref." },
      { name: "searchable", type: "boolean", default: "true", description: "Render the search field." },
      { name: "searchValue", type: "string | null", default: "null", description: "Controlled query. When supplied the component stops filtering — the host owns which refs to pass." },
      { name: "loading", type: "boolean", default: "false", description: "Show the loading footer; suppresses the empty message, since results may still be arriving." },
      { name: "emptyLabel", type: "string", default: '"No refs found"', description: "Empty-state text." },
      { name: "variant", type: '"bare" | "outlined"', default: '"bare"', description: "Borderless inline trigger (composer footers) or the standard bordered control." },
      { name: "emphasis", type: '"default" | "subdued"', default: '"default"', description: "Subdued quiets the trigger label and dims its icon and chevron so it recedes in a composer footer; the summary stays readable. Hover, focus and open restore it." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "ariaLabel", type: "string", default: '"Ref"', description: "Accessible name for the trigger and dialog." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the control is disabled." },
    ],
    slots: [],
    events: [
      { name: "onChange", payload: "(value: string) => void", description: "Fired when a ref is chosen. Choosing closes the popover — selecting a ref is the terminal action." },
      { name: "onSearchChange", payload: "(query: string) => void", description: "Fired on every keystroke in the search field, for host-driven querying. Fires whether or not searchValue is supplied." },
    ],
    usage: `<script lang="ts">
  import { RefSelect, type RefOption } from "@inflatable-cookie/poodle-svelte";

  const refs: RefOption[] = [
    { value: "main", label: "main", kind: "branch", description: "a1b2c3d", group: "Branches" },
    { value: "v1.4.0", label: "v1.4.0", kind: "tag", group: "Tags" },
  ];

  let value = $state("main");
</script>

<RefSelect {refs} bind:value currentRef="main" emphasis="subdued" />`,
  },

  "filter-builder": {
    props: [
      { name: "fields", type: "FilterFieldDefinition[]", default: "[]", description: "Host-supplied filter fields the user can choose from (key, label, kind, options, operators, allowMultiple)." },
      { name: "value", type: "FilterExpression", default: '{ combinator: "and", clauses: [] }', description: "Controlled expression: combinator plus committed clauses. Hosts update it from onChange." },
      { name: "maxClauses", type: "number | null", default: "null", description: "Optional cap on the number of active clauses; hides the add row when reached." },
      { name: "compact", type: "boolean", default: "false", description: "Hides the static \"Filter\" label in the trigger." },
      { name: "showClearButton", type: "boolean", default: "true", description: "Whether the reset (clear-all) button is rendered." },
      { name: "showPills", type: "boolean", default: "true", description: "Whether active clauses render as external editable/removable pills." },
      { name: "showCombinator", type: "boolean", default: "false", description: "Show the Match all / Match any root-combinator toggle (only with 2+ clauses). Off by default — most filter sets are AND-only." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "ariaLabel", type: "string", default: '"Filter"', description: "Accessible label for the filter control." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the filter control is disabled." },
    ],
    slots: [],
    events: [
      { name: "onChange", payload: "(value: FilterExpression) => void", description: "Called on every committed mutation (add, update, remove, clear, combinator change). Never fired for an in-progress draft." },
    ],
    usage: `<script lang="ts">
  import { FilterBuilder, type FilterExpression, type FilterFieldDefinition } from "@inflatable-cookie/poodle-svelte";

  const fields: FilterFieldDefinition[] = [
    { key: "format", label: "Format", kind: "multi-enum", options: [
      { value: "clap", label: "CLAP" },
      { value: "vst3", label: "VST3" },
    ] },
    { key: "hidden", label: "Hidden", kind: "boolean" },
    { key: "tag-count", label: "Tag count", kind: "number" },
  ];

  let value: FilterExpression = { combinator: "and", clauses: [] };
</script>

<FilterBuilder {fields} {value} onChange={(next) => (value = next)} />`,
  },

  "filter-toolbar": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "ariaLabel", type: "string", default: '"Filters"', description: "Accessible label for the toolbar." },
      { name: "summaryText", type: "string | null", default: "null", description: "Summary text describing active filters." },
      { name: "collapsible", type: "boolean", default: "false", description: "Whether the toolbar can be collapsed." },
      { name: "collapsed", type: "boolean", default: "false", description: "Whether the toolbar is currently collapsed." },
      { name: "columns", type: "number", default: "4", description: "Number of columns in the filter grid." },
      { name: "minItemWidth", type: "string", default: '"10rem"', description: "Minimum width of each filter item." },
      { name: "sticky", type: "boolean", default: "false", description: "Whether the toolbar sticks to the top on scroll." },
    ],
    slots: [
      { name: "summary", description: "Optional summary snippet replacing summaryText." },
      { name: "actions", description: "Action buttons snippet in the toolbar header." },
      { name: "children", description: "Filter controls snippet placed in the grid." },
      { name: "secondary", description: "Secondary content snippet below the main filters." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { FilterToolbar, Button, Select } from "@inflatable-cookie/poodle-svelte";
</script>

<FilterToolbar ariaLabel="User filters" collapsible>
  {#snippet actions()}
    <Button variant="ghost" size="sm">Reset</Button>
  {/snippet}

  <Select options={[{ value: "admin", label: "Admin" }, { value: "user", label: "User" }]} placeholder="Role" />
</FilterToolbar>`,
  },

  "form-actions": {
    props: [
      { name: "align", type: "FormActionAlign", default: '"end"', description: "Horizontal alignment of the action buttons." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Optional density override for the action row spacing." },
      { name: "showTopSeparation", type: "boolean", default: "true", description: "Whether to keep the usual top padding that separates the action row from fields above it." },
      { name: "showTopBorder", type: "boolean", default: "false", description: "Whether to add a subtle top divider and a small top margin before the action row." },
      { name: "dangerItems", type: "FormActionDangerItem[]", default: "[]", description: "Optional overflow actions used when danger content collapses on narrow containers." },
    ],
    slots: [
      { name: "children", description: "Action buttons (e.g. Submit, Cancel)." },
      { name: "danger", description: "Optional destructive or cancel action content shown inline on wider containers." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { FormActions } from "@inflatable-cookie/poodle-svelte";
  import { Button } from "@inflatable-cookie/poodle-svelte";

  const dangerItems = [
    {
      label: "Discard draft",
      onSelect: () => console.log("discard"),
    },
  ];
</script>

<FormActions align="end" showTopBorder {dangerItems}>
  <Button variant="secondary">Back</Button>
  <Button variant="primary">Save</Button>
  {#snippet danger()}
    <Button variant="ghost" tone="danger">Discard draft</Button>
  {/snippet}
</FormActions>`,
  },

  "form-dialog": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "open", type: "boolean | null | undefined", default: "undefined", description: "Dialog visibility. When supplied, the host owns updates through onOpenChange. Omit for uncontrolled mode." },
      { name: "title", type: "string", required: true, description: "Title of the form dialog." },
      { name: "subtitle", type: "string | null", default: "null", description: "Primary subtitle text below the title." },
      { name: "description", type: "string | null", default: "null", description: "Fallback description text when subtitle is not supplied." },
      { name: "submitLabel", type: "string", default: '"Submit"', description: "Label for the submit button." },
      { name: "cancelLabel", type: "string", default: '"Cancel"', description: "Label for the cancel button." },
      { name: "submitting", type: "boolean", default: "false", description: "Whether the form is currently submitting." },
      { name: "error", type: "string | null", default: "null", description: "Error message shown in the dialog." },
      { name: "success", type: "string | null", default: "null", description: "Success message shown in the dialog." },
      { name: "width", type: "string | null", default: "null", description: "Optional custom dialog width CSS value." },
      { name: "showDefaultActions", type: "boolean", default: "true", description: "When false, hides the built-in submit/cancel buttons and expects a custom actions snippet." },
      { name: "initialFocus", type: '"auto" | "none" | string', default: '"auto"', description: "Where focus lands when the dialog opens. The default focuses the first focusable element in the form body — the first field. A consumer-supplied value wins." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the dialog." },
      { name: "onSubmit", type: "(() => void) | undefined", default: "undefined", description: "Called when the built-in submit button is used." },
      { name: "onCancel", type: "(() => void) | undefined", default: "undefined", description: "Called when the dialog is cancelled or closed." },
      { name: "onOpenChange", type: "((open: boolean) => void) | undefined", default: "undefined", description: "Called when the open state changes." },
    ],
    slots: [
      { name: "children", description: "Default body snippet when no dedicated body snippet is provided." },
      { name: "body", description: "Form body snippet. Receives: submitting." },
      { name: "subtitleContent", description: "Optional rich subtitle snippet. Receives: submitting." },
      { name: "actions", description: "Optional custom footer actions snippet. Receives: submitting." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { FormDialog } from "@inflatable-cookie/poodle-svelte";

  let open = false;
  let submitting = false;
</script>

<FormDialog
  open={open}
  onOpenChange={(nextOpen) => (open = nextOpen)}
  title="Create User"
  subtitle="Invite a new teammate."
  {submitting}
  onSubmit={() => {
    submitting = true;
  }}
>
  {#snippet body(submitting)}
    <input type="text" placeholder="Name" />
    <input type="email" placeholder="Email" disabled={submitting} />
  {/snippet}
</FormDialog>`,
  },

  "form-layout": {
    props: [
      { name: "columns", type: "number", default: "6", description: "Number of grid columns for the form layout." },
      { name: "error", type: "string | null", default: "null", description: "Top-level form error message." },
      { name: "success", type: "string | null", default: "null", description: "Top-level success message." },
      { name: "fieldErrors", type: "Record<string, string> | null", default: "null", description: "Map of field IDs to error messages." },
      { name: "description", type: "string | null", default: "null", description: "Description text shown above the form fields." },
    ],
    slots: [
      { name: "children", description: "Form field content snippet." },
      { name: "actions", description: "Form action snippet rendered inside FormActions." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { FormLayout } from "@inflatable-cookie/poodle-svelte";
  import { Field, Button } from "@inflatable-cookie/poodle-svelte";
</script>

<FormLayout columns={2} description="Enter your details below.">
  <Field id="first" label="First Name" required>
    <input id="first" type="text" />
  </Field>
  <Field id="last" label="Last Name" required>
    <input id="last" type="text" />
  </Field>
  {#snippet actions()}
    <Button variant="primary">Submit</Button>
  {/snippet}
</FormLayout>`,
  },

  grid: {
    props: [
      { name: "columns", type: "string", default: '"1fr"', description: "CSS grid-template-columns value." },
      { name: "rows", type: "string | null", default: "null", description: "CSS grid-template-rows value." },
      { name: "gap", type: "SpaceScale", default: '"md"', description: "Gap between grid items." },
      { name: "padding", type: "SpaceScale", default: '"none"', description: "Padding around the grid." },
      { name: "asRole", type: "string | null", default: "null", description: "ARIA role for the grid container." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the grid." },
    ],
    slots: [
      { name: "children", description: "Grid item content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Grid } from "@inflatable-cookie/poodle-svelte";
</script>

<Grid columns="1fr 1fr 1fr" gap="lg" padding="md">
  <div>Column 1</div>
  <div>Column 2</div>
  <div>Column 3</div>
</Grid>`,
  },

  "hover-card": {
    props: [
      { name: "open", type: "boolean | null", default: "null", description: "Controlled open state." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "openDelayMs", type: "number", default: "180", description: "Delay in ms before the card opens on hover." },
      { name: "closeDelayMs", type: "number", default: "120", description: "Delay in ms before the card closes on mouse leave." },
      { name: "placement", type: "OverlayPlacement", default: '"top"', description: "Preferred placement of the hover card." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the hover card." },
    ],
    slots: [
      { name: "trigger", description: "Snippet for the element that triggers the hover card." },
      { name: "children", description: "Hover card content." },
    ],
    events: [
      { name: "onOpenChange", payload: "(open: boolean) => void", description: "Called when the open state changes." },
    ],
    usage: `<script lang="ts">
  import { HoverCard } from "@inflatable-cookie/poodle-svelte";
</script>

<HoverCard placement="top">
  {#snippet trigger()}
    <a href="/profile">@alice</a>
  {/snippet}
  <div>
    <strong>Alice Johnson</strong>
    <p>Software Engineer</p>
  </div>
</HoverCard>`,
  },

  icon: {
    props: [
      { name: "icon", type: "IconNodes | string | null", required: true, description: "The icon to display. Pass IconNodes from a generated application set, or a string name resolved from an IconProvider set and then Poodle's default Lucide set." },
      { name: "name", type: "string | null", default: "null", description: "Deprecated. Use icon instead. Alias kept for internal convenience." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the icon. When set, the SVG receives role=\"img\"; otherwise it is role=\"presentation\"." },
    ],
    slots: [],
    events: [],
    usage: `<!-- Generate from icons.json with bun x poodle-icons -->
<script lang="ts">
  import { Icon } from "@inflatable-cookie/poodle-svelte";
  import { icons } from "$lib/icons.generated";
</script>

<Icon icon={icons.search} size="lg" ariaLabel="Search" />
<Icon icon={icons.heart} size="sm" />
<Icon icon={icons.star} size="xl" />

<!-- String name: resolves from IconProvider or Poodle's default Lucide set -->
<Icon icon="chevron-down" sizeRole="chrome" />

<!-- Application icon set via provider -->
<script lang="ts">
  import { Icon, IconProvider } from "@inflatable-cookie/poodle-svelte";
  import { icons } from "$lib/icons.generated";
</script>

<IconProvider {icons}>
  <Icon icon="rocket" />
  <Icon icon="flame" />
</IconProvider>`,
  },

  "icon-provider": {
    props: [
      { name: "icons", type: "IconSet", required: true, description: "An application icon set mapping names to SVG node arrays. String lookups resolve from this set first, then Poodle's scoped default Lucide set. Missing names report an error and render a visible error glyph." },
    ],
    slots: [
      { name: "children", description: "Snippet for child content. All descendant Icon components will resolve string names from this icon set." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { IconProvider, Icon } from "@inflatable-cookie/poodle-svelte";
  import { icons } from "$lib/icons.generated";
</script>

<IconProvider {icons}>
  <Icon icon="rocket" />
  <Icon icon="flame" />
  <Icon icon="shield-check" />
</IconProvider>`,
  },

  "icon-button": {
    props: [
      { name: "variant", type: "ButtonVariant", default: '"ghost"', description: "Visual variant of the button." },
      { name: "tone", type: "ButtonTone", default: '"default"', description: "Color tone of the button." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "icon", type: "IconProp", required: true, description: "The icon to display. Accepts an IconNodes array or a string name." },
      { name: "ariaLabel", type: "string", required: true, description: "Accessible label for the button (required since there is no text)." },
      { name: "tooltip", type: "string | null", default: "null", description: "Tooltip text shown on hover." },
      { name: "tooltipPlacement", type: "OverlayPlacement", default: '"top"', description: "Placement of the tooltip." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the button is disabled." },
      { name: "loading", type: "boolean", default: "false", description: "Whether the button shows a loading indicator." },
      { name: "pressed", type: "boolean | null", default: "null", description: "Pressed state for toggle buttons." },
      { name: "describedBy", type: "string | null", default: "null", description: "ID of an element that describes the button." },
      { name: "expanded", type: "boolean | null", default: "null", description: "Optional expanded state for disclosure or popover triggers." },
      { name: "controls", type: "string | null", default: "null", description: "ID of the surface controlled by the button." },
      { name: "hasPopup", type: '"menu" | "listbox" | "tree" | "grid" | "dialog" | null', default: "null", description: "Kind of surface the button opens; renders aria-haspopup when set." },
      { name: "type", type: 'HTMLButtonElement["type"]', default: '"button"', description: "HTML button type attribute." },
    ],
    slots: [
      { name: "default", description: "Default snippet for custom glyph content replacing the icon prop." },
    ],
    events: [
      { name: "onClick", payload: "(event: MouseEvent) => void", description: "Called when the button is clicked." },
      { name: "onFocus", payload: "(event: FocusEvent) => void", description: "Called when the button receives focus." },
      { name: "onBlur", payload: "(event: FocusEvent) => void", description: "Called when the button loses focus." },
      { name: "onPressedChange", payload: "(pressed: boolean) => void", description: "Called when toggle state changes." },
    ],
    usage: `<script lang="ts">
  import { IconButton } from "@inflatable-cookie/poodle-svelte";
  import { icons } from "$lib/icons.generated";
</script>

<!-- Direct import (tree-shakeable) -->
<IconButton icon={icons["trash-2"]} ariaLabel="Delete item" variant="ghost" tone="danger" tooltip="Delete" />
<IconButton icon={icons.plus} ariaLabel="Add" variant="primary" />

<!-- String name from Poodle's default Lucide set -->
<IconButton icon="search" ariaLabel="Search" variant="secondary" />`,
  },

  "list-card": {
    props: [
      { name: "title", type: "string", required: true, description: "Primary title of the card." },
      { name: "subtitle", type: "string | null", default: "null", description: "Subtitle text below the title." },
      { name: "meta", type: "string | null", default: "null", description: "Meta text shown alongside the title." },
      { name: "href", type: "string | null", default: "null", description: "Optional link destination. Renders a real anchor root when provided." },
      { name: "leadingShape", type: '"circle" | "rounded-square"', default: '"circle"', description: "Shape of the leading visual element." },
      { name: "leadingFill", type: '"tint" | "solid"', default: '"tint"', description: "Fill style of the leading visual." },
      { name: "accentColor", type: "string | null", default: "null", description: "Accent color for the card." },
      { name: "layout", type: '"default" | "compact"', default: '"default"', description: "Layout density. Compact is intended for dense list and reorder contexts." },
      { name: "interactive", type: "boolean", default: "false", description: "Whether the card is clickable." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the card is disabled." },
      { name: "selectable", type: "boolean", default: "false", description: "Whether the card toggles selected state when activated." },
      { name: "selected", type: "boolean", default: "false", description: "Selected visual state for selectable cards." },
      { name: "showReorderHandle", type: "boolean", default: "false", description: "Whether to show the visual reorder affordance." },
      { name: "notLive", type: "boolean", default: "false", description: "Whether to show the card in a non-live state (dashed border, transparent background, greyscale filter)." },
      { name: "sash", type: "string | null", default: "null", description: "Sash label text." },
      { name: "sashColor", type: "string | null", default: "null", description: "Color of the sash." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the card." },
      { name: "onClick", type: "((event: MouseEvent) => void) | null", default: "null", description: "Called when an interactive card is activated." },
      { name: "onSelectedChange", type: "((selected: boolean) => void) | null", default: "null", description: "Called when a selectable card toggles state." },
    ],
    slots: [
      { name: "leading", description: "Snippet for leading visual content such as an icon, avatar, or thumbnail." },
      { name: "titleContent", description: "Snippet for rich title content when the plain string title is not enough." },
      { name: "badges", description: "Snippet for inline badge content beside the title." },
      { name: "footer", description: "Snippet for footer content below the subtitle." },
      { name: "actions", description: "Snippet for explicit action controls near the trailing edge." },
      { name: "trailing", description: "Snippet for trailing content on the right side." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { ListCard } from "@inflatable-cookie/poodle-svelte";
</script>

<ListCard title="Alice Johnson" subtitle="Software Engineer" meta="Active" href="/team/alice" onClick={() => console.log("open")}>
  {#snippet leading()}
    <img src="/avatars/alice.jpg" alt="Alice" />
  {/snippet}
</ListCard>`,
  },

  "list-card-counter": {
    props: [
      { name: "icon", type: "IconProp", required: true, description: "Icon displayed before the count." },
      { name: "count", type: "number", required: true, description: "Numeric count to display." },
      { name: "tooltip", type: "string | null", default: "null", description: "Tooltip text shown on hover." },
      { name: "href", type: "string | null", default: "null", description: "Optional link destination. Renders an anchor when provided." },
      { name: "onClick", type: "((event: MouseEvent) => void) | null", default: "null", description: "Click handler callback." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { ListCardCounter } from "@inflatable-cookie/poodle-svelte";
  import { messageSquare } from "lucide-svelte";
</script>

<ListCardCounter icon={messageSquare} count={12} tooltip="12 comments" href="/comments" />`,
  },

  "licence-status": {
    props: [
      { name: "usability", type: "LicenceUsability", description: "Required. The authority's usability projection; every state renders distinctly." },
      { name: "trustBasis", type: "LicenceTrustBasis", description: "Required. How the licence was verified. Contains no credential." },
      { name: "useUntil", type: "number | null", description: "Required. Use-coverage end in Unix seconds, or null for no end date. Always its own row." },
      { name: "updateUntil", type: "number | null", description: "Required. Update-coverage end in Unix seconds, or null for no end date. Always its own row." },
      { name: "usable", type: "boolean", description: "Required. A supplied read, reported through data state only. It gates nothing." },
      { name: "attention", type: "LicenceAttention", description: "Required. Authority emphasis; never re-derived from the other reads." },
      { name: "title", type: "string", default: '"Licence"', description: "Accessible name for the section." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { LicenceStatus } from "@inflatable-cookie/poodle-svelte";
</script>

<LicenceStatus
  usability={{ state: "inGrace", until: renewalDeadline }}
  trustBasis={{ kind: "remoteAssertion", checked: lastCheck }}
  useUntil={useWindowEnd}
  updateUntil={null}
  usable={licence.usable}
  attention={licence.attention}
/>`,
  },

  "licence-activation": {
    props: [
      { name: "mode", type: '"key" | "account"', description: "Required. Selects the host application's activation product model." },
      { name: "keyFormat", type: "LicenceKeyFormat", description: "Required in key mode; rejected in account mode. Host-supplied parser and typo predicate." },
      { name: "keyCodeInput", type: "LicenceKeyCodeInputOptions | null", default: "null", description: "Key mode only. Opts into fixed-length segmented entry; groups are positive lengths that partition the total length." },
      { name: "accountTokenProvider", type: "LicenceAccountTokenProvider", description: "Required in account mode; rejected in key mode. Host-supplied activation adapter; it does not imply a browser flow." },
      { name: "pending", type: "boolean", default: "false", description: "Disables submission while the host command runs." },
      { name: "disabled", type: "boolean", default: "false", description: "Disables every field and action." },
      { name: "title", type: "string", default: '"Activate licence"', description: "Form heading." },
      { name: "machineLabel", type: "string | null", description: "Opt-in machine name. Supply a hostname to seed the inline editor, null for its unnamed-machine placeholder, or omit the prop entirely to hide it." },
      { name: "activateLabel", type: "string | null", default: "null", description: "Overrides the mode/view-specific submit label." },
      { name: "fileAccept", type: "string | null", default: "null", description: "Account mode only. Narrows accepted offline licence files." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
    ],
    slots: [
      { name: "accountContent", description: "Account-mode host content. Receives the disabled state and renders inside Poodle's form; omit it for an external account journey." },
    ],
    events: [
      { name: "onActivate", payload: "((detail: { credential: LicenceCredential; label: string | null }) => void) | undefined", description: "A valid route form was submitted; file bytes are already base64 without a data-URL prefix." },
    ],
    usage: `<script lang="ts">
  import { Field, LicenceActivation, TextInput } from "@inflatable-cookie/poodle-svelte";
</script>

<LicenceActivation
  mode="account"
  accountTokenProvider={{ acquire: () => login(email, password) }}
  activateLabel="Activate"
  machineLabel={hostname ?? null}
  pending={activating}
  onActivate={({ credential, label }) => activate(credential, label)}
>
  {#snippet accountContent(disabled)}
    <Field id="licence-email" label="Email address">
      <TextInput id="licence-email" bind:value={email} {disabled} />
    </Field>
    <Field id="licence-password" label="Password">
      <TextInput id="licence-password" type="password" bind:value={password} {disabled} />
    </Field>
  {/snippet}
</LicenceActivation>`,
  },

  "licence-seats": {
    props: [
      { name: "seats", type: "readonly LicenceSeat[]", default: "[]", description: "Authority-reported seats. Empty renders nothing, not a synthetic count." },
      { name: "pendingMachineId", type: "string | null", default: "null", description: "Disables that one row's release while its command runs." },
      { name: "title", type: "string", default: '"Activated machines"', description: "Section heading and accessible name." },
      { name: "releaseLabel", type: "string", default: '"Release"', description: "Row action label; also the confirmation's confirm label." },
      { name: "confirmRelease", type: "boolean", default: "true", description: "Confirms with a warning dialog before emitting." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
    ],
    slots: [],
    events: [
      { name: "onRename", payload: "((detail: { machineId: string; label: string | null }) => void) | undefined", description: "An inline machine-name edit was committed. Blank names emit null; the host persists the result." },
      { name: "onRelease", payload: "((detail: { machineId: string }) => void) | undefined", description: "Release of a seat other than this machine was confirmed. This machine has no release action." },
    ],
    usage: `<script lang="ts">
  import { LicenceSeats } from "@inflatable-cookie/poodle-svelte";
</script>

<LicenceSeats
  seats={licence.seats}
  pendingMachineId={releasing}
  onRename={({ machineId, label }) => renameSeat(machineId, label)}
  onRelease={({ machineId }) => releaseSeat(machineId)}
/>`,
  },

  "model-connection-picker": {
    props: [
      { name: "options", type: "ModelConnectionOption[]", default: "[]", description: "Host-ordered exact route options with opaque ids, availability, and configuration requirement." },
      { name: "value", type: "string | null | undefined", default: "undefined", description: "Controlled selected option id." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Uncontrolled initial selection." },
      { name: "query", type: "string | undefined", default: "undefined", description: "Controlled search text." },
      { name: "defaultQuery", type: "string", default: '""', description: "Uncontrolled initial search text." },
      { name: "state", type: "ModelConnectionPickerState", default: '"ready"', description: "Catalogue posture: ready, loading, error, empty, or no-results." },
      { name: "title", type: "string", default: '"Choose a connection"', description: "PickerShell heading." },
      { name: "description", type: "string | null", default: "null", description: "Supporting copy." },
      { name: "searchPlaceholder", type: "string", default: '"Search connections"', description: "Query field placeholder." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Root accessible name; falls back to title." },
      { name: "isDisabled", type: "boolean", default: "false", description: "Disables search and options." },
      { name: "variant", type: '"inline" | "popover" | "modal"', default: '"inline"', description: "Forwarded to PickerShell." },
    ],
    slots: [
      { name: "leading", description: "Provider mark for each option; default is a generic connection icon." },
      { name: "footer", description: "Optional workflow guidance or actions below the option list." },
    ],
    events: [
      { name: "onValueChange", payload: "((id: string) => void) | null", description: "User selected an enabled available route; emits the exact option id." },
      { name: "onQueryChange", payload: "((query: string) => void) | null", description: "Search text changed." },
    ],
    usage: `<script lang="ts">
  import { ModelConnectionPicker } from "@inflatable-cookie/poodle-svelte";
</script>

<ModelConnectionPicker
  options={routes}
  value={selectedId}
  query={search}
  onValueChange={(id) => selectRoute(id)}
  onQueryChange={setSearch}
/>`,
  },

  "model-connection-setup": {
    props: [
      { name: "stage", type: '"choose" | "configure" | undefined', default: "undefined", description: "Controlled workflow stage." },
      { name: "defaultStage", type: '"choose" | "configure"', default: '"choose"', description: "Uncontrolled initial stage." },
      { name: "options", type: "ModelConnectionOption[]", default: "[]", description: "Forwarded to the picker; each option declares whether configuration is required." },
      { name: "value", type: "string | null | undefined", default: "undefined", description: "Controlled selected option id." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Uncontrolled initial selection." },
      { name: "query", type: "string | undefined", default: "undefined", description: "Controlled picker query." },
      { name: "pickerState", type: "ModelConnectionPickerState", default: '"ready"', description: "Picker catalogue posture during choose." },
      { name: "canSubmit", type: "boolean", default: "false", description: "Host-approved Add eligibility on configure." },
      { name: "isPending", type: "boolean", default: "false", description: "Locks workflow actions during host work." },
      { name: "pendingLabel", type: "string", default: '"Checking connection"', description: "Announced pending copy." },
      { name: "error", type: "string | null", default: "null", description: "Safe form-level error." },
      { name: "success", type: "string | null", default: "null", description: "Safe form-level success." },
    ],
    slots: [
      { name: "leading", description: "Provider mark passed to the picker and selected-route summary." },
      { name: "configuration", description: "Host-owned setup content for the selected route. Receives option and pending state." },
      { name: "configureAside", description: "Optional secondary guidance beside configuration content." },
    ],
    events: [
      { name: "onStageChange", payload: "((stage: ModelConnectionSetupStage) => void) | null", description: "Continue or Back accepted." },
      { name: "onValueChange", payload: "((id: string) => void) | null", description: "Picker selection changed." },
      { name: "onQueryChange", payload: "((query: string) => void) | null", description: "Picker query changed." },
      { name: "onSubmit", payload: "((id: string) => void) | null", description: "Add activated for the selected id." },
      { name: "onCancel", payload: "(() => void) | null", description: "Cancel activated; host owns overlay closure." },
    ],
    usage: `<script lang="ts">
  import { Field, ModelConnectionSetup, TextInput } from "@inflatable-cookie/poodle-svelte";
</script>

<ModelConnectionSetup
  options={routes}
  stage={stage}
  value={selectedId}
  canSubmit={valid}
  isPending={checking}
  onStageChange={setStage}
  onSubmit={(id) => addConnection(id)}
>
  {#snippet configuration({ isPending })}
    <Field id="api-key" label="API key">
      <TextInput id="api-key" type="password" bind:value={apiKey} disabled={isPending} />
    </Field>
  {/snippet}
</ModelConnectionSetup>`,
  },

  "model-connection-card": {
    props: [
      { name: "id", type: "string", description: "Required. Opaque configured-connection id." },
      { name: "title", type: "string", description: "Required. Instance label or provider label." },
      { name: "providerLabel", type: "string", description: "Required. Provider family display label." },
      { name: "routeLabel", type: "string | null", default: "null", description: "Exact route display label." },
      { name: "version", type: "string | null", default: "null", description: "Observed safe version text." },
      { name: "accessSummary", type: "string | null", default: "null", description: "Sanitized auth/access summary; never a credential." },
      { name: "readiness", type: "ModelConnectionReadiness", default: '"unknown"', description: "Display posture only." },
      { name: "readinessLabel", type: "string", default: '"Status unknown"', description: "Visible and accessible readiness meaning." },
      { name: "open", type: "boolean | undefined", default: "undefined", description: "Controlled disclosure." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Uncontrolled initial disclosure." },
      { name: "isEnabled", type: "boolean", default: "true", description: "Host preference; separate from readiness." },
      { name: "isEnableDisabled", type: "boolean", default: "false", description: "Disables only the Switch." },
      { name: "isDisabled", type: "boolean", default: "false", description: "Disables card controls." },
    ],
    slots: [
      { name: "leading", description: "Provider mark for the connection." },
      { name: "badges", description: "Optional route maturity or host labels beside the title." },
      { name: "closedAccessory", description: "Closed-only region intended for UpdateCenter or equivalent." },
      { name: "actions", description: "Optional host actions or menu." },
      { name: "details", description: "Open settings region: forms, access actions, ModelCatalogueEditor, diagnostics." },
    ],
    events: [
      { name: "onOpenChange", payload: "((open: boolean) => void) | null", description: "Disclosure control activated." },
      { name: "onEnabledChange", payload: "((enabled: boolean) => void) | null", description: "Enable switch activated." },
    ],
    usage: `<script lang="ts">
  import { ModelConnectionCard, UpdateCenter } from "@inflatable-cookie/poodle-svelte";
</script>

<ModelConnectionCard
  id={connection.id}
  title={connection.title}
  providerLabel={connection.providerLabel}
  routeLabel={connection.routeLabel}
  readiness={connection.readiness}
  readinessLabel={connection.readinessLabel}
  isEnabled={connection.enabled}
  onEnabledChange={(enabled) => setEnabled(connection.id, enabled)}
>
  {#snippet closedAccessory()}
    <UpdateCenter presence="attention" {...updateOffer} />
  {/snippet}
  {#snippet details()}
    <!-- host settings, catalogue editor, access actions -->
  {/snippet}
</ModelConnectionCard>`,
  },

  "model-catalogue-editor": {
    props: [
      { name: "items", type: "ModelCatalogueItem[]", default: "[]", description: "Shown items use source order; hidden order is not meaningful." },
      { name: "state", type: "ModelCatalogueState", default: '"ready"', description: "Catalogue posture: ready, loading, unavailable, empty, error, or sessionNegotiated." },
      { name: "title", type: "string", default: '"Models"', description: "Visible heading." },
      { name: "hiddenTitle", type: "string", default: '"Hidden models"', description: "Collapsed hidden-section heading." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Falls back to title." },
      { name: "isDisabled", type: "boolean", default: "false", description: "Disables editing; list remains readable." },
      { name: "isPending", type: "boolean", default: "false", description: "Temporary mutation lock." },
      { name: "isDragEnabled", type: "boolean", default: "true", description: "Pointer drag; keyboard and move buttons remain." },
      { name: "showMoveActions", type: "boolean", default: "true", description: "Explicit up/down IconButtons." },
      { name: "stateTitle", type: "string | null", default: "null", description: "Host override for non-ready heading." },
      { name: "stateMessage", type: "string | null", default: "null", description: "Host-safe posture explanation." },
    ],
    slots: [
      { name: "leading", description: "Optional model or provider mark per row." },
      { name: "customAction", description: "Custom model or refresh action beside the header." },
      { name: "rowMeta", description: "Optional safe capability metadata per row." },
    ],
    events: [
      { name: "onOrderChange", payload: "((orderedIds: string[]) => void) | null", description: "Complete shown-id order after a move." },
      { name: "onVisibilityChange", payload: "((change: { id: string; visible: boolean }) => void) | null", description: "Hide or restore request." },
      { name: "onInfo", payload: "((id: string) => void) | null", description: "Per-row info action when supplied." },
    ],
    usage: `<script lang="ts">
  import { ModelCatalogueEditor } from "@inflatable-cookie/poodle-svelte";
</script>

<ModelCatalogueEditor
  items={catalogue}
  onOrderChange={(orderedIds) => persistOrder(orderedIds)}
  onVisibilityChange={({ id, visible }) => persistVisibility(id, visible)}
  onInfo={(id) => showModelInfo(id)}
/>`,
  },

  "log-list": {
    props: [
      { name: "entries", type: "LogEntry[]", default: "[]", description: "Array of log entries to display." },
      { name: "variant", type: '"auto" | "stream" | "audit"', default: '"auto"', description: "Selects the stream-viewer or audit-list presentation. Auto mode detects the entry shape." },
      { name: "maxEntries", type: "number", default: "500", description: "Maximum number of entries to retain." },
      { name: "autoScroll", type: "boolean", default: "true", description: "Whether to auto-scroll to the latest entry." },
      { name: "filterLevel", type: "LogLevel | null", default: "null", description: "Filter entries by log level." },
      { name: "filterText", type: "string", default: '""', description: "Text filter applied to log entries." },
      { name: "loading", type: "boolean", default: "false", description: "Whether the audit list is loading." },
      { name: "error", type: "string | null", default: "null", description: "Error message shown in audit mode." },
      { name: "emptyMessage", type: "string", default: '"No log entries found"', description: "Empty-state copy for audit mode." },
      { name: "filters", type: "LogFilter[]", default: "[]", description: "Callback-driven audit filter definitions." },
      { name: "filterValues", type: "Record<string, string>", default: "{}", description: "Current audit filter values keyed by filter field." },
      { name: "page", type: "number", default: "1", description: "Current audit-list page (1-indexed)." },
      { name: "pageSize", type: "number", default: "50", description: "Audit-list page size used for pagination summary and controls." },
      { name: "total", type: "number | undefined", default: "undefined", description: "Total audit-list row count. When provided beyond pageSize, pagination controls appear." },
      { name: "onFilterChange", type: "((field: string, value: string) => void) | undefined", default: "undefined", description: "Callback fired when an audit filter changes." },
      { name: "onClearFilters", type: "(() => void) | undefined", default: "undefined", description: "Callback used to reset active audit filters." },
      { name: "onPageChange", type: "((page: number) => void) | undefined", default: "undefined", description: "Callback fired when the audit pagination controls request a new page." },
      { name: "onRefresh", type: "(() => void) | undefined", default: "undefined", description: "Optional audit toolbar refresh action." },
      { name: "onExport", type: "(() => void) | undefined", default: "undefined", description: "Optional audit toolbar export action." },
      { name: "getActorHref", type: "((actor: LogActor) => string) | undefined", default: "undefined", description: "Builds actor links for audit entries." },
      { name: "getResourceHref", type: "((resourceType: string, resourceId: string, action: string) => string | null) | undefined", default: "undefined", description: "Builds resource links for audit entries." },
      { name: "ariaLabel", type: "string", default: '"Log output"', description: "Accessible label for the log list." },
      { name: "size", type: 'ControlSize | null', default: "null", description: "Explicit semantic control size override for toolbar controls." },
      { name: "sizeRole", type: 'SemanticControlSizeRole', default: '"control"', description: "Semantic size role used when inheriting from presentation context." },
      { name: "density", type: 'ControlDensity | null', default: "null", description: "Explicit density override for toolbar and entry spacing." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { LogList, type LogEntry, type LogFilter } from "@inflatable-cookie/poodle-svelte";

  const filters: LogFilter[] = [
    {
      field: "action",
      label: "Action",
      type: "select",
      options: [
        { value: "create", label: "Create" },
        { value: "update", label: "Update" },
        { value: "delete", label: "Delete" },
      ],
    },
  ];

  const entries: LogEntry[] = [
    {
      id: "1",
      occurredAt: new Date().toISOString(),
      actor: { id: "u-1", name: "Alice Johnson" },
      action: "create",
      resourceType: "project",
      resourceId: "project-1",
      resourceLabel: "Launch Plan",
    },
  ];

  let filterValues = {};
</script>

<LogList
  {entries}
  {filters}
  {filterValues}
  onFilterChange={(field, value) => {
    filterValues = { ...filterValues, [field]: value };
  }}
  getActorHref={(actor) => \`/users/\${actor.id}\`}
  getResourceHref={(resourceType, resourceId) => \`/\${resourceType}/\${resourceId}\`}
/>`,
  },

  "markdown-editor": {
    props: [
      { name: "value", type: "string", default: '""', description: "Current markdown content. When supplied, the host owns updates through onValueChange." },
      { name: "placeholder", type: "string", default: '"Write markdown..."', description: "Placeholder text when empty." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the editor is disabled." },
      { name: "ariaLabel", type: "string", default: '"Markdown editor"', description: "Accessible label for the editor." },
      { name: "minHeight", type: "string", default: '"12rem"', description: "Minimum height of the editor." },
      { name: "mode", type: '"edit" | "preview" | "split"', default: '"edit"', description: "Display mode of the editor." },
      { name: "renderHtml", type: "((markdown: string) => string) | null", default: "null", description: "Custom markdown-to-HTML renderer. Its output still passes through htmlPolicy." },
      { name: "htmlPolicy", type: '"safe" | "trusted"', default: '"safe"', description: "Safe sanitizes built-in and custom parser output. Trusted is an explicit caller-owned bypass for fully trusted content." },
      { name: "size", type: 'ControlSize | null', default: "null", description: "Explicit semantic control size override for toolbar and mode controls." },
      { name: "sizeRole", type: 'SemanticControlSizeRole', default: '"control"', description: "Semantic size role used when inheriting from presentation context." },
      { name: "density", type: 'ControlDensity | null', default: "null", description: "Explicit density override for toolbar and pane spacing." },
      { name: "onValueChange", type: "((value: string) => void) | null", default: "null", description: "Called when the markdown content changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { MarkdownEditor } from "@inflatable-cookie/poodle-svelte/markdown";

  let content = "# Hello World\n\nStart writing here...";
</script>

<MarkdownEditor
  value={content}
  onValueChange={(nextValue) => (content = nextValue)}
  mode="split"
  minHeight="20rem"
/>`,
  },

  "markdown-renderer": {
    props: [
      { name: "value", type: "string", required: true, description: "Markdown source rendered as read-only semantic document content." },
      { name: "renderHtml", type: "((markdown: string) => string) | null", default: "null", description: "Same parser customization seam as the editor preview. Its output still passes through htmlPolicy." },
      { name: "htmlPolicy", type: '"safe" | "trusted"', default: '"safe"', description: "Safe sanitizes built-in and custom parser output. Trusted is an explicit caller-owned bypass for fully trusted content." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "When supplied, exposes the renderer as a labelled region; null keeps ordinary document semantics." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit spacing-density override for rendered prose." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { MarkdownRenderer } from "@inflatable-cookie/poodle-svelte/markdown";

  const document = "# Release notes\\n\\nRendered read-only.";
</script>

<MarkdownRenderer value={document} />`,
  },

  "code-editor": {
    props: [
      { name: "value", type: "string", required: true, description: "Host-controlled exact text. No newline, Unicode, or whitespace normalization." },
      { name: "language", type: "CodeEditorLanguageId", default: '"plain-text"', description: "Serializable language id. plain-text is built in; every other id resolves through languageRegistry." },
      { name: "languageRegistry", type: "CodeEditorLanguageRegistry | null", default: "null", description: "Opaque consumer-constructed registry mapping admitted ids to lazy language loaders, built through the ./editor/codemirror adapter subpath. Required for any non-plain-text language." },
      { name: "lineNumbers", type: "boolean", default: "true", description: "Shows the logical-line gutter." },
      { name: "searchable", type: "boolean", default: "true", description: "Enables the editor-owned find panel and search shortcuts." },
      { name: "diagnostics", type: "CodeEditorDiagnostic[]", default: "[]", description: "Host-authored messages attached to positions in the current value." },
      { name: "readOnly", type: "boolean", default: "false", description: "Keeps selection, copy, search, scrolling, and diagnostic navigation; refuses text mutation." },
      { name: "disabled", type: "boolean", default: "false", description: "Removes the editor from interaction and focus order." },
      { name: "placeholder", type: "string", default: '""', description: "Shown only for an empty editable value." },
      { name: "ariaLabel", type: "string", default: '"Code editor"', description: "Accessible name for the editing surface." },
      { name: "wrapLines", type: "boolean", default: "false", description: "Wraps long logical lines inside the viewport." },
      { name: "tabSize", type: "number", default: "2", description: "Positive integer used for indentation width and tab display." },
      { name: "tabBehavior", type: '"focus" | "indent"', default: '"focus"', description: "focus lets Tab leave. indent inserts indentation; Escape then Tab leaves." },
      { name: "performanceMode", type: '"full" | "plain"', default: '"full"', description: "plain disables syntax tokenization but preserves editing, line numbers, search, diagnostics, and exact events." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit spacing-density override." },
    ],
    slots: [],
    events: [
      { name: "onChange", payload: "(change: CodeEditorChange) => void", description: "One exact callback for each committed user edit transaction." },
    ],
    usage: `<script lang="ts">
  import { CodeEditor } from "@inflatable-cookie/poodle-svelte/editor";
  import { createCodeEditorLanguageRegistry } from "@inflatable-cookie/poodle-svelte/editor/codemirror";

  // Consumers install exactly the grammar packages their loaders name.
  const languages = createCodeEditorLanguageRegistry({
    json: async () => (await import("@codemirror/lang-json")).json(),
  });

  let source = "export const ready = true;\\n";
</script>

<CodeEditor
  value={source}
  language="json"
  languageRegistry={languages}
  onChange={(change) => (source = change.value)}
/>`,
  },

  "rich-text-editor": {
    props: [
      { name: "value", type: "ProseMirrorDocumentJSON", required: true, description: "Host-controlled ProseMirror document JSON." },
      { name: "features", type: "readonly RichTextFeature[]", default: "richTextStandardFeatures", description: "Unique curated feature modules; order has no semantic meaning." },
      { name: "toolbar", type: '"auto" | readonly RichTextCommand[]', default: '"auto"', description: "auto derives commands from enabled features. An explicit list may only use commands those features provide." },
      { name: "readOnly", type: "boolean", default: "false", description: "Preserves selection, copy, links, scrolling, and accessible reading." },
      { name: "disabled", type: "boolean", default: "false", description: "Removes editing and toolbar controls from interaction and focus order." },
      { name: "placeholder", type: "string", default: '""', description: "Shown only for one empty editable paragraph." },
      { name: "ariaLabel", type: "string", default: '"Rich text editor"', description: "Accessible name for the editing surface." },
      { name: "requestImage", type: "(() => Promise<RichTextImageInput | null>) | null", default: "null", description: "Host-owned asset choice for insert-image; valid only with images." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit spacing-density override." },
    ],
    slots: [],
    events: [
      { name: "onChange", payload: "(document: ProseMirrorDocumentJSON) => void", description: "Fires once for each committed user transaction that changes the document." },
    ],
    usage: `<script lang="ts">
  import { RichTextEditor } from "@inflatable-cookie/poodle-svelte/rich-text";

  let document = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
  };
</script>

<RichTextEditor
  value={document}
  onChange={(next) => (document = next)}
/>`,
  },

  "rich-text-renderer": {
    props: [
      { name: "value", type: "ProseMirrorDocumentJSON", required: true, description: "Same controlled document representation as the editor." },
      { name: "features", type: "readonly RichTextFeature[]", default: "richTextStandardFeatures", description: "Must admit every node and mark in value." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Optional accessible name when the rendered document is a labelled region." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { RichTextRenderer } from "@inflatable-cookie/poodle-svelte/rich-text";

  const document = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
  };
</script>

<RichTextRenderer value={document} />`,
  },

  "media-picker": {
    props: [
      { name: "open", type: "boolean | null | undefined", default: "undefined", description: "Picker visibility. Omit for the internal closed path; when supplied, the host owns updates through onOpenChange." },
      { name: "items", type: "MediaPickerItem[]", default: "[]", description: "Available media items to choose from." },
      { name: "accept", type: "string", default: '"image/*"', description: "Accepted file types for upload." },
      { name: "maxFileSize", type: "number", default: "26214400", description: "Maximum upload file size in bytes (default 25 MB)." },
      { name: "title", type: "string", default: '"Select media"', description: "Title of the picker dialog." },
      { name: "emptyMessage", type: "string", default: '"No media items found."', description: "Message shown when no items are available." },
      { name: "size", type: 'ControlSize | null', default: "null", description: "Explicit semantic size override for tabs, search field, and grid item geometry." },
      { name: "sizeRole", type: 'SemanticControlSizeRole', default: '"control"', description: "Semantic size role used when inheriting from presentation context." },
      { name: "density", type: 'ControlDensity | null', default: "null", description: "Explicit density override for grid spacing and item padding." },
    ],
    slots: [],
    events: [
      { name: "onSelect", payload: "(item: MediaPickerItem) => void", description: "Called when a media item is selected." },
      { name: "onUpload", payload: "(files: FileUploadItem[]) => void", description: "Called when files are added in the upload tab." },
      { name: "onOpenChange", payload: "(open: boolean) => void", description: "Called when the open state changes." },
    ],
    usage: `<script lang="ts">
  import { MediaPicker } from "@inflatable-cookie/poodle-svelte";

  let open = false;
  const items = [
    { id: "1", label: "hero.jpg", thumbnailUrl: "/images/hero.jpg", kind: "image" },
    { id: "2", label: "logo.png", thumbnailUrl: "/images/logo.png", kind: "image" },
  ];
</script>

<MediaPicker
  open={open}
  onOpenChange={(nextOpen) => (open = nextOpen)}
  {items}
  accept="image/*"
  onSelect={(item) => console.log(item)}
/>`,
  },

  "media-browse-panel": {
    props: [
      { name: "loading", type: "boolean", default: "false", description: "Whether the browse panel is loading." },
      { name: "error", type: "string | null", default: "null", description: "Error message shown instead of the grid." },
      { name: "items", type: "MediaPickerItem[]", default: "[]", description: "Media items rendered in the browse grid." },
      { name: "hasMore", type: "boolean", default: "false", description: "Whether to show the load-more action." },
      { name: "emptyMessage", type: "string", default: '"No media found"', description: "Message shown when there are no items." },
      { name: "loadMoreLabel", type: "string", default: '"Load more"', description: "Label used for the load-more button." },
      { name: "size", type: 'ControlSize | null', default: "null", description: "Explicit semantic size override for browse cards and the load-more action." },
      { name: "sizeRole", type: 'SemanticControlSizeRole', default: '"control"', description: "Semantic size role used when inheriting from presentation context." },
      { name: "density", type: 'ControlDensity | null', default: "null", description: "Explicit density override for card and grid spacing." },
    ],
    slots: [],
    events: [
      { name: "onSelect", payload: "(item: MediaPickerItem) => void", description: "Called when a media item is selected." },
      { name: "onLoadMore", payload: "() => void", description: "Called when the load-more action is triggered." },
    ],
    usage: `<script lang="ts">
  import { MediaBrowsePanel, type MediaPickerItem } from "@inflatable-cookie/poodle-svelte";

  const items: MediaPickerItem[] = [
    { id: "1", label: "Hero banner", kind: "image", meta: "Image" },
    { id: "2", label: "Launch trailer", kind: "video", meta: "Video" },
  ];
</script>

<MediaBrowsePanel
  {items}
  hasMore
  onSelect={(item) => console.log(item)}
  onLoadMore={() => console.log("load more")}
/>`,
  },

  "media-preview": {
    props: [
      { name: "title", type: "string", required: true, description: "Title of the media preview." },
      { name: "description", type: "string | null", default: "null", description: "Description text below the title." },
      { name: "eyebrow", type: "string | null", default: "null", description: "Eyebrow text above the title." },
      { name: "caption", type: "string | null", default: "null", description: "Caption text for the media." },
      { name: "meta", type: "string[]", default: "[]", description: "Array of meta text items." },
      { name: "badge", type: "string | null", default: "null", description: "Badge label shown on the preview." },
      { name: "thumbnailMeta", type: "string | null", default: "null", description: "Meta text overlaid on the thumbnail." },
      { name: "kind", type: "MediaKind", default: '"image"', description: "Kind of media (image, video, audio, etc.)." },
      { name: "state", type: "MediaState", default: '"ready"', description: "Current state of the media." },
      { name: "aspectRatio", type: "AspectRatio", default: '"landscape"', description: "Aspect ratio of the media preview." },
      { name: "variant", type: "CardVariant", default: '"default"', description: "Visual variant of the card." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the preview." },
      { name: "stateTitle", type: "string | null", default: "null", description: "Title shown during loading/error state." },
      { name: "stateMessage", type: "string | null", default: "null", description: "Message shown during loading/error state." },
    ],
    slots: [
      { name: "mediaContent", description: "Custom media content snippet (image, video element, and so on)." },
      { name: "children", description: "Body content snippet below the media." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { MediaPreview } from "@inflatable-cookie/poodle-svelte";
</script>

<MediaPreview
  title="Sunset at the Beach"
  eyebrow="Photography"
  description="A beautiful sunset captured at the coast."
  kind="image"
  aspectRatio="landscape"
>
  {#snippet mediaContent()}
    <img src="/photos/sunset.jpg" alt="Sunset" />
  {/snippet}
</MediaPreview>`,
  },

  "media-thumbnail": {
    props: [
      { name: "kind", type: "MediaKind", default: '"image"', description: "Kind of media represented." },
      { name: "state", type: "MediaState", default: '"ready"', description: "Current state of the media." },
      { name: "aspectRatio", type: "AspectRatio", default: '"landscape"', description: "Aspect ratio of the thumbnail." },
      { name: "title", type: "string | null", default: "null", description: "Title text for the thumbnail." },
      { name: "badge", type: "string | null", default: "null", description: "Badge label shown on the thumbnail." },
      { name: "meta", type: "string | null", default: "null", description: "Meta text overlaid on the thumbnail." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the thumbnail." },
      { name: "stateTitle", type: "string | null", default: "null", description: "Title shown during loading/error state." },
      { name: "stateMessage", type: "string | null", default: "null", description: "Message shown during loading/error state." },
      { name: "presentation", type: '"default" | "compact"', default: '"default"', description: "Visual presentation mode." },
      { name: "fit", type: '"cover" | "contain"', default: '"cover"', description: "Object-fit mode for image content inside the frame." },
      { name: "frameWidth", type: '"fill" | "xl" | number | string | null', default: '"fill"', description: "Explicit thumbnail width." },
      { name: "frameMinHeight", type: "number | string | null", default: "null", description: "Optional minimum frame height for auto-ratio previews." },
      { name: "frameMaxHeight", type: "number | string | null", default: "null", description: "Optional maximum frame height for auto-ratio previews." },
    ],
    slots: [
      { name: "default", description: "Media content inside the thumbnail." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { MediaThumbnail } from "@inflatable-cookie/poodle-svelte";
</script>

<MediaThumbnail kind="video" aspectRatio="landscape" badge="HD" meta="3:24">
  <img src="/thumbnails/video-preview.jpg" alt="Video preview" />
</MediaThumbnail>`,
  },

  menu: {
    props: [
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "items", type: "MenuItem[]", default: "[]", description: "Array of menu items to display. Items with a non-empty children array render as cascading submenu flyouts." },
      { name: "open", type: "boolean | null", default: "null", description: "Controlled open state." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "placement", type: "OverlayPlacement", default: '"bottom-start"', description: "Preferred placement of the menu." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the menu." },
      { name: "triggerAriaLabel", type: "string | null", default: "null", description: "Accessible label for the trigger wrapper, useful for icon-only triggers." },
      { name: "triggerIsInteractive", type: "boolean", default: "false", description: "Set when the trigger is itself a control, such as an IconButton. The wrapper drops its button semantics and the trigger snippet receives MenuTriggerState to apply to the control." },
    ],
    slots: [
      { name: "trigger", description: "Element that opens the menu. Zero-argument by default; with triggerIsInteractive it receives MenuTriggerState." },
    ],
    events: [
      { name: "openChange", payload: "{ open: boolean }", description: "Fires when the open state changes." },
      { name: "action", payload: "{ value: string }", description: "Fires when a menu item is selected." },
    ],
    usage: `<script lang="ts">
  import { Menu } from "@inflatable-cookie/poodle-svelte";
  import { Button } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { value: "edit", label: "Edit" },
    { value: "duplicate", label: "Duplicate" },
    { type: "separator" },
    { value: "delete", label: "Delete", tone: "danger" },
  ];
</script>

<Menu {items} onAction={(value) => console.log(value)}>
  {#snippet trigger()}
    <Button variant="secondary">Actions</Button>
  {/snippet}
</Menu>`,
  },

  menubar: {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "string | null", default: "null", description: "Controlled active menu value." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Initial active menu for uncontrolled mode." },
      { name: "items", type: "MenubarItem[]", default: "[]", description: "Array of top-level menubar items." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the menubar." },
      { name: "onValueChange", type: "((value: string | null) => void) | undefined", default: "undefined", description: "Called when the active top-level menu changes." },
      { name: "onAction", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when a submenu action is committed." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Menubar } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { value: "file", label: "File", items: [
      { value: "new", label: "New" },
      { value: "open", label: "Open" },
    ]},
    { value: "edit", label: "Edit", items: [
      { value: "undo", label: "Undo" },
      { value: "redo", label: "Redo" },
    ]},
  ];
</script>

<Menubar {items} onAction={(value) => console.log(value)} />`,
  },

  "navigation-menu": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "string | null", default: "null", description: "Controlled active navigation item value." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Initial active navigation item for uncontrolled mode." },
      { name: "items", type: "NavigationMenuItem[]", default: "[]", description: "Array of top-level navigation items." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the navigation region." },
      { name: "activeEdge", type: '"none" | "outline" | "underline"', default: '"none"', description: "Selection edge on the open trigger: none draws no edge, outline draws the accent border (the border the trigger carried by default before g13.016), underline draws the accent edge along the trigger's bottom." },
      { name: "activeFill", type: '"none" | "tint" | "solid"', default: '"tint"', description: "Selection treatment on the open trigger: none draws no selection fill (the edge and the selected text colour carry selection alone), tint is the accent-tinted fill; solid fills with accent-base and swaps the foreground to text-inverse." },
      { name: "onValueChange", type: "((value: string | null) => void) | undefined", default: "undefined", description: "Called when the active navigation item changes." },
    ],
    slots: [
      { name: "children", description: "Snippet rendered in the viewport. Receives activeValue and activeItem." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { NavigationMenu } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { value: "home", label: "Home" },
    { value: "components", label: "Components" },
  ];

  let active = "components";
</script>

<NavigationMenu {items} value={active} ariaLabel="Main navigation" onValueChange={(value) => { if (value) active = value; }}>
  {#snippet children(activeValue, activeItem)}
    <p>Active section: {activeItem?.label ?? activeValue}</p>
  {/snippet}
</NavigationMenu>`,
  },
  "meta-bar": {
    props: [
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the meta bar region." },
      { name: "showSeparators", type: "boolean", default: "true", description: "Whether to show dot separators between items." },
    ],
    slots: [
      { name: "children", description: "Snippet for MetaItem children rendered as separated inline items." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { MetaBar, MetaItem } from "@inflatable-cookie/poodle-svelte";
</script>

<MetaBar ariaLabel="Document metadata">
  <MetaItem label="Status">Published</MetaItem>
  <MetaItem label="Author">Alice</MetaItem>
  <MetaItem>3 min read</MetaItem>
</MetaBar>`,
  },

  "meta-item": {
    props: [
      { name: "label", type: "string | null", default: "null", description: "Uppercase label text displayed before the value." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the meta item." },
    ],
    slots: [
      { name: "children", description: "Snippet for value content rendered after the optional label." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { MetaItem } from "@inflatable-cookie/poodle-svelte";
</script>

<MetaItem label="Updated">March 30, 2026</MetaItem>`,
  },

  meter: {
    props: [
      { name: "value", type: "number", default: "0", description: "Current meter value." },
      { name: "min", type: "number", default: "0", description: "Minimum value of the meter." },
      { name: "max", type: "number", default: "100", description: "Maximum value of the meter." },
      { name: "low", type: "number | null", default: "null", description: "Threshold below which the value is considered low." },
      { name: "high", type: "number | null", default: "null", description: "Threshold above which the value is considered high." },
      { name: "optimum", type: "number | null", default: "null", description: "Optimum value for the meter." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the meter." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Meter } from "@inflatable-cookie/poodle-svelte";
</script>

<Meter value={72} min={0} max={100} low={25} high={75} optimum={50} ariaLabel="Disk usage" />`,
  },

  "metric-tile": {
    props: [
      { name: "label", type: "string", required: true, description: "Label describing the metric." },
      { name: "value", type: "string", required: true, description: "Formatted metric value to display." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the tile." },
      { name: "trend", type: '"up" | "down" | "flat" | null', default: "null", description: "Trend direction indicator." },
      { name: "trendLabel", type: "string | null", default: "null", description: "Text label for the trend (e.g. '+12%')." },
      { name: "sparklineData", type: "number[] | null", default: "null", description: "Array of values for a sparkline chart." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { MetricTile } from "@inflatable-cookie/poodle-svelte";
</script>

<MetricTile label="Revenue" value="$48,200" trend="up" trendLabel="+12.5%" sparklineData={[20, 35, 28, 42, 48]} />`,
  },

  "state-tile": {
    props: [
      { name: "label", type: "string", required: true, description: "Caption above the value." },
      { name: "value", type: "string", required: true, description: "Caller-formatted value." },
      { name: "trend", type: "string | null", default: "null", description: "Trend token. Up and down receive semantic colors." },
      { name: "trendLabel", type: "string | null", default: "null", description: "Readable trend text shown beside the decorative indicator." },
      { name: "hasSparkline", type: "boolean", default: "false", description: "Reserves the host-owned sparkline region." },
    ],
    slots: [
      { name: "sparkline", description: "Host-rendered sparkline content. React uses the matching ReactNode prop." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { StateTile } from "@inflatable-cookie/poodle-svelte";
</script>

<StateTile label="Success rate" value="99.8%" trend="up" trendLabel="Up 1.2%" />`,
  },

  "nav-card": {
    props: [
      { name: "title", type: "string", required: true, description: "Title text displayed on the card." },
      { name: "description", type: "string | null", default: "null", description: "Description text below the title." },
      { name: "href", type: "string | null", default: "null", description: "Link URL for the card navigation." },
      { name: "badge", type: "string | null", default: "null", description: "Badge label shown on the card." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the card is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the nav card." },
      { name: "onClick", type: "((event: MouseEvent) => void) | null", default: "null", description: "Called when the card is activated as a button or link." },
    ],
    slots: [
      { name: "icon", description: "Snippet for the leading icon content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { NavCard } from "@inflatable-cookie/poodle-svelte";
</script>

<NavCard title="Dashboard" description="View your analytics" href="/dashboard" badge="New">
  {#snippet icon()}📊{/snippet}
</NavCard>`,
  },

  "number-input": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "id", type: "string", default: "\"\"", description: "HTML id attribute for the input." },
      { name: "value", type: "number | null | undefined", default: "undefined", description: "Controlled committed value. null is committed empty; undefined means uncontrolled." },
      { name: "defaultValue", type: "number | null", default: "null", description: "Initial committed value for uncontrolled mode." },
      { name: "draftValue", type: "string | null | undefined", default: "undefined", description: "Optional controlled raw draft. undefined lets the adapter own the draft; null means no draft override." },
      { name: "placeholder", type: "string | null", default: "null", description: "Placeholder text when empty." },
      { name: "name", type: "string | undefined", default: "undefined", description: "Form field name." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the input is disabled." },
      { name: "readOnly", type: "boolean", default: "false", description: "Whether the input is read-only." },
      { name: "required", type: "boolean", default: "false", description: "Whether the input is required for form submission." },
      { name: "min", type: "number | null", default: "null", description: "Optional inclusive lower bound." },
      { name: "max", type: "number | null", default: "null", description: "Optional inclusive upper bound." },
      { name: "step", type: "number | null", default: "null", description: "Optional positive finite step. Omitted means 1." },
      { name: "precision", type: "number | null", default: "null", description: "Optional non-negative maximum fractional digits and fixed committed display scale." },
      { name: "prefix", type: "string | null", default: "null", description: "Optional prefix chip rendered before the control." },
      { name: "suffix", type: "string | null", default: "null", description: "Optional suffix chip rendered after the control." },
      { name: "validationState", type: "ValidationState", default: '"none"', description: "Validation state of the input." },
      { name: "validate", type: "InputValidator | undefined", default: "undefined", description: "Optional async validator for committed canonical decimal strings." },
      { name: "validationContext", type: "unknown", default: "undefined", description: "Optional validation context passed to the validator." },
      { name: "showSteppers", type: "boolean", default: "false", description: "Whether to show increment/decrement stepper buttons." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the input." },
      { name: "describedBy", type: "string | null", default: "null", description: "ID of the element describing this input." },
      { name: "onValueChange", type: "((value: number | null) => void) | undefined", default: "undefined", description: "Called when a distinct valid committed value forms, or the field is cleared." },
      { name: "onDraftValueChange", type: "((draft: string | null) => void) | undefined", default: "undefined", description: "Called on every raw draft edit; null asks a controlled host to discard its draft override." },
      { name: "onValidationChange", type: "((detail: { status: InputValidationStatus; valid: boolean; message: string }) => void) | undefined", default: "undefined", description: "Called when validation status changes." },
      { name: "onCommit", type: "((value: number | null) => void) | undefined", default: "undefined", description: "Called on valid Enter/blur or a successful step action." },
      { name: "onFocus", type: "((event: FocusEvent) => void) | undefined", default: "undefined", description: "Native focus passthrough." },
      { name: "onBlur", type: "((event: FocusEvent) => void) | undefined", default: "undefined", description: "Native blur passthrough." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { NumberInput } from "@inflatable-cookie/poodle-svelte";

  let quantity: number | null = 1;
</script>

<NumberInput id="quantity" bind:value={quantity} min={0} max={100} step={1} showSteppers />`,
  },

  "order-by": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "fields", type: "SortField[]", default: "[]", description: "Array of sortable field definitions. Multi-field callers should use key plus optional defaultDirection." },
      { name: "value", type: "OrderByValue", default: "[]", description: "Ordered multi-field sort state. Hosts should update it from onChange." },
      { name: "activeSort", type: "ActiveSort | null", default: "null", description: "Legacy single-sort compatibility signal derived from the first sort item." },
      { name: "maxFields", type: "number | null", default: "null", description: "Optional cap on number of active sort fields." },
      { name: "compact", type: "boolean", default: "false", description: "Collapses long trigger summaries after the first two items." },
      { name: "triggerVariant", type: '"summary" | "icon"', default: '"summary"', description: "Renders either the full summary trigger or a single sort IconButton with editing in the popover." },
      { name: "showClearButton", type: "boolean", default: "true", description: "Whether to show the clear action in the summary trigger or icon-trigger popover." },
      { name: "ariaLabel", type: "string", default: '"Sort by"', description: "Accessible label for the sort control." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the sort control is disabled." },
    ],
    slots: [],
    events: [
      { name: "onChange", payload: "(value: OrderByValue) => void", description: "Called when the sort configuration changes." },
    ],
    usage: `<script lang="ts">
  import { OrderBy, type OrderByValue } from "@inflatable-cookie/poodle-svelte";

  const fields = [
    { key: "name", label: "Name" },
    { key: "date", label: "Date", defaultDirection: "desc" },
    { key: "priority", label: "Priority" },
  ];

  let value: OrderByValue = [];
</script>

<OrderBy {fields} {value} onChange={(nextValue) => (value = nextValue)} />`,
  },

  "page-header": {
    props: [
      { name: "title", type: "string | null", default: "null", description: "Primary page title." },
      { name: "section", type: "string | null", default: "null", description: "Optional section label rendered above the title." },
      { name: "count", type: "number | null", default: "null", description: "Optional count badge rendered inline with the title." },
      { name: "subtitle", type: "string | null", default: "null", description: "Subtitle text below the title." },
      { name: "eyebrow", type: "string | null", default: "null", description: "Eyebrow label above the title." },
      { name: "backHref", type: "string | null", default: "null", description: "Optional back-link URL rendered above the title block." },
      { name: "backLabel", type: "string | null", default: "null", description: "Optional text for the back link; defaults to Back." },
      { name: "backIsContextual", type: "boolean", default: "false", description: "Whether the back link should show the contextual indicator dot." },
      { name: "bannerMessage", type: "string | null", default: "null", description: "Optional shortcut banner rendered below the header." },
      { name: "bannerTone", type: '"neutral" | "info" | "success" | "warning" | "danger"', default: '"warning"', description: "Tone for the shortcut banner." },
      { name: "align", type: '"start" | "between"', default: '"between"', description: "Alignment of the header content and actions." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the header region." },
    ],
    slots: [
      { name: "breadcrumbs", description: "Breadcrumb navigation rendered above the title." },
      { name: "actions", description: "Action buttons rendered on the right side of the header." },
      { name: "banner", description: "Optional custom banner content rendered below the header body." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { PageHeader } from "@inflatable-cookie/poodle-svelte";
  import { Button } from "@inflatable-cookie/poodle-svelte";
</script>

<PageHeader
  section="Catalog"
  title="All Products"
  count={42}
  subtitle="Manage your product listings"
  backHref="/dashboard"
  backLabel="Back to dashboard"
  bannerMessage="Some products are currently hidden."
  bannerTone="info"
>
  <svelte:fragment slot="actions">
    <Button variant="primary" leadingIcon="plus">Add Product</Button>
  </svelte:fragment>
</PageHeader>`,
  },

  "page-loading": {
    props: [
      { name: "visible", type: "boolean", default: "true", description: "Whether the loading overlay is visible." },
      { name: "presentation", type: '"overlay" | "inline"', default: '"overlay"', description: "Whether the component renders as a full-screen overlay or an inline centered loading state." },
      { name: "value", type: "number | null", default: "null", description: "Determinate progress value." },
      { name: "max", type: "number", default: "100", description: "Maximum progress value." },
      { name: "message", type: "string | null", default: "null", description: "Loading message displayed below the spinner." },
      { name: "canCancel", type: "boolean", default: "false", description: "Whether the user can cancel the loading operation." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the loading indicator." },
    ],
    slots: [],
    events: [
      { name: "onCancel", payload: "() => void", description: "Called when the cancel button is clicked." },
    ],
    usage: `<script lang="ts">
  import { PageLoading } from "@inflatable-cookie/poodle-svelte";
</script>

<PageLoading visible presentation="inline" message="Loading your data..." />

<PageLoading visible message="Loading your data..." canCancel onCancel={() => abortRequest()} />`,
  },

  "list-container": {
    props: [
      { name: "title", type: "string", required: true, description: "Primary list title." },
      { name: "subtitle", type: "string | null", default: "null", description: "Optional supporting text shown under the title." },
      { name: "eyebrow", type: "string | null", default: "null", description: "Eyebrow label rendered above the title." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the list region." },
      { name: "state", type: '"ready" | "loading" | "error" | "empty"', default: '"ready"', description: "Current list state." },
      { name: "loadingMessage", type: "string | null", default: '"Loading items..."', description: "Fallback loading message when no loading slot is provided." },
      { name: "errorTitle", type: "string | null", default: '"Unable to load list"', description: "Fallback error title when no error slot is provided." },
      { name: "errorMessage", type: "string | null", default: "null", description: "Fallback error message when no error slot is provided." },
      { name: "emptyTitle", type: "string | null", default: '"Nothing here yet"', description: "Fallback empty-state title when no empty slot is provided." },
      { name: "emptyMessage", type: "string | null", default: "null", description: "Fallback empty-state message when no empty slot is provided." },
      { name: "emptyVariant", type: '"neutral" | "search" | "firstRun"', default: '"neutral"', description: "Fallback empty-state visual treatment." },
      { name: "currentPage", type: "number", default: "1", description: "Current page number for built-in pagination." },
      { name: "totalPages", type: "number", default: "1", description: "Total page count for built-in pagination." },
      { name: "totalItems", type: "number | null", default: "null", description: "Total item count for the built-in pagination summary." },
      { name: "pageSize", type: "number | null", default: "null", description: "Items per page for the built-in pagination summary." },
      { name: "siblingCount", type: "number", default: "1", description: "Visible sibling pages around the current page." },
      { name: "paginationAriaLabel", type: "string | null", default: "null", description: "Accessible label for the built-in pagination nav." },
      { name: "showPagination", type: "boolean", default: "true", description: "Whether the built-in pagination footer is shown when multiple pages exist." },
      { name: "showPaginationSummary", type: "boolean", default: "true", description: "Whether the built-in pagination summary is shown alongside pagination controls." },
    ],
    slots: [
      { name: "children", description: "Primary list content snippet." },
      { name: "breadcrumbs", description: "Optional breadcrumbs snippet rendered in the header." },
      { name: "actions", description: "Header actions snippet rendered next to the title block." },
      { name: "filters", description: "Filter controls snippet rendered between the header and content." },
      { name: "batch", description: "Batch-action snippet rendered above the main content." },
      { name: "pagination", description: "Optional snippet override for the full pagination footer." },
      { name: "loading", description: "Optional snippet override for the loading state." },
      { name: "error", description: "Optional snippet override for the error state." },
      { name: "empty", description: "Optional snippet override for the empty state." },
    ],
    events: [
      { name: "onPageChange", payload: "(page: number) => void", description: "Called when the built-in pagination requests a different page." },
    ],
    usage: `<script lang="ts">
  import { ListContainer } from "@inflatable-cookie/poodle-svelte";
  import { Button, Field, TextInput, Select } from "@inflatable-cookie/poodle-svelte";

  let page = 1;
</script>

<ListContainer
  title="Workflow incidents"
  subtitle="Monitor, filter, and page through operational events."
  currentPage={page}
  totalPages={12}
  totalItems={120}
  pageSize={10}
  onPageChange={(nextPage) => (page = nextPage)}
>
  {#snippet actions()}
    <Button>Add incident</Button>
  {/snippet}

  {#snippet filters()}
    <Field label="Search">
      <TextInput type="search" placeholder="Search incidents" />
    </Field>
  {/snippet}

  <div>Your list content goes here.</div>
</ListContainer>`,
  },

  pagination: {
    props: [
      { name: "controller", type: "PaginationControllerLike | null", default: "null", description: "Optional controller object with currentPage, total, pageSize, prevPage(), nextPage(), goToPage(), setPageSize(). When provided, overrides individual props." },
      { name: "currentPage", type: "number | null", default: "null", description: "Active page number (1-indexed). Overridden by controller." },
      { name: "totalPages", type: "number | null", default: "null", description: "Total number of pages. Overridden by controller." },
      { name: "page", type: "number | null", default: "null", description: "Alias for currentPage — used with item-based pagination (page + limit + total)." },
      { name: "limit", type: "number | null", default: "null", description: "Page size. Used with page + total to compute totalPages." },
      { name: "total", type: "number | null", default: "null", description: "Total item count. Used with page + limit to compute totalPages and info row." },
      { name: "variant", type: '"numbered" | "full" | "simple"', default: '"numbered"', description: "Navigation layout. numbered: page buttons with ellipsis. full: first/last + \"Page X of Y\" summary. simple: \"X-Y of Z\" range with Prev/Next." },
      { name: "siblingCount", type: "number", default: "1", description: "Number of sibling page buttons shown around the current page (numbered variant)." },
      { name: "showInfo", type: "boolean", default: "true", description: "Show \"Showing X to Y of Z\" info row above the controls." },
      { name: "showLimitSelector", type: "boolean", default: "false", description: "Show a page size dropdown (\"Show N per page\")." },
      { name: "limitOptions", type: "number[]", default: "[30, 50, 100]", description: "Options for the page size dropdown." },
      { name: "compact", type: "boolean", default: "false", description: "Tighter padding and gap. Hides the info row." },
      { name: "standalone", type: "boolean", default: "false", description: "Removes container padding, border-top, and background for embedding in custom layouts." },
      { name: "loading", type: "boolean", default: "false", description: "Shows loading state (controls disabled, quiet tertiary text, pointer-events disabled). Overridden by controller.loading." },
      { name: "scrollTarget", type: "HTMLElement | string | false", default: "false", description: "Element or CSS selector to scroll into view after page change. false disables." },
      { name: "scrollOffset", type: "number", default: "16", description: "Pixel offset from scroll container top when scrolling to target." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the pagination nav element." },
      { name: "className", type: "string", default: '""', description: "Additional CSS class on the root element." },
      { name: "onPageChange", type: "((page: number) => void) | undefined", default: "undefined", description: "Called when the current page changes." },
      { name: "onLimitChange", type: "((limit: number) => void) | undefined", default: "undefined", description: "Called when the page size changes via the limit selector." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Pagination } from "@inflatable-cookie/poodle-svelte";

  let page = 1;
  let limit = 25;
</script>

<!-- Basic numbered pagination -->
<Pagination currentPage={page} totalPages={10} onPageChange={(nextPage) => (page = nextPage)} />

<!-- Simple variant with page size selector -->
<Pagination
  {page}
  {limit}
  total={248}
  variant="simple"
  showLimitSelector
  limitOptions={[10, 25, 50, 100]}
  onPageChange={(nextPage) => (page = nextPage)}
  onLimitChange={(nextLimit) => { limit = nextLimit; page = 1; }}
/>

<!-- Standalone (no container chrome) -->
<Pagination currentPage={1} totalPages={10} standalone />`,
  },

  "pagination-summary": {
    props: [
      { name: "currentPage", type: "number", default: "1", description: "Currently active page number." },
      { name: "totalPages", type: "number", default: "1", description: "Total number of pages." },
      { name: "totalItems", type: "number", default: "0", description: "Total number of items across all pages." },
      { name: "pageSize", type: "number", default: "5", description: "Number of items per page." },
    ],
    slots: [],
    events: [
      { name: "pageChange", payload: "{ page: number }", description: "Fires when the page changes." },
    ],
    usage: `<script lang="ts">
  import { PaginationSummary } from "@inflatable-cookie/poodle-svelte";
</script>

<PaginationSummary currentPage={1} totalPages={10} totalItems={50} pageSize={5} />`,
  },

  "picker-shell": {
    props: [
      { name: "title", type: "string", required: true, description: "Title displayed at the top of the picker." },
      { name: "description", type: "string | null", default: "null", description: "Description text below the title." },
      { name: "variant", type: "PickerVariant", default: '"inline"', description: "Visual variant of the picker layout." },
      { name: "state", type: "BrowseState", default: '"ready"', description: "Loading state of the picker content." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the picker." },
      { name: "resultCount", type: "number | null", default: "null", description: "Total number of results found." },
      { name: "selectionCount", type: "number", default: "0", description: "Number of currently selected items." },
      { name: "stateTitle", type: "string | null", default: "null", description: "Title shown during loading/error states." },
      { name: "stateMessage", type: "string | null", default: "null", description: "Message shown during loading/error states." },
      { name: "statusText", type: "string | null", default: "null", description: "Status text displayed in the picker footer." },
      { name: "statusId", type: "string | null", default: "null", description: "ID for the status element for ARIA references." },
    ],
    slots: [
      { name: "toolbar", description: "Snippet for toolbar content such as search and filter controls." },
      { name: "selection", description: "Snippet for the selection summary area." },
      { name: "children", description: "Snippet for the main body content with browsable items." },
      { name: "stateContent", description: "Snippet for custom loading/error/empty state content." },
      { name: "footer", description: "Snippet for footer actions." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { PickerShell } from "@inflatable-cookie/poodle-svelte";
</script>

<PickerShell title="Select Items" description="Browse and pick items" resultCount={42} selectionCount={3}>
  {#snippet toolbar()}
    <input type="search" placeholder="Search..." />
  {/snippet}
  <p>Item list goes here.</p>
</PickerShell>`,
  },

  pill: {
    props: [
      { name: "tone", type: "PillTone", default: '"neutral"', description: "Color tone of the pill." },
      { name: "appearance", type: "PillAppearance", default: '"tint"', description: "Visual treatment variant: tint, solid, subtle, or badge." },
      { name: "size", type: "PillSize", default: '"md"', description: "Size of the pill." },
      { name: "font", type: "PillFont", default: '"normal"', description: "Font style of the pill label." },
      { name: "muted", type: "boolean", default: "false", description: "Whether the pill uses muted styling." },
      { name: "dot", type: "boolean", default: "false", description: "Renders a leading status dot filled with the tone's status color." },
      { name: "title", type: "string | null", default: "null", description: "Optional native tooltip on the pill root." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the pill." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
    ],
    slots: [
      { name: "children", description: "Pill label content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Pill } from "@inflatable-cookie/poodle-svelte";
</script>

<Pill tone="success">Active</Pill>
<Pill tone="warning" appearance="solid" muted>Pending</Pill>`,
  },

  "code-input": {
    props: [
      { name: "id", type: "string | null", default: "null", description: "Optional control id. Falls back to a derived id from the name when omitted." },
      { name: "value", type: "string | null | undefined", default: "undefined", description: "Bindable code value. Leave undefined for uncontrolled mode." },
      { name: "defaultValue", type: "string", default: '""', description: "Initial value for uncontrolled mode." },
      { name: "name", type: "string", default: '"code"', description: "Hidden input name for form submission." },
      { name: "label", type: "string", default: '"Authenticator code"', description: "Field label rendered by the built-in Field wrapper." },
      { name: "hint", type: "string | null", default: "null", description: "Optional help text below the label." },
      { name: "error", type: "string | null", default: "null", description: "Optional error message; also drives invalid validation state." },
      { name: "disabled", type: "boolean", default: "false", description: "Disables the hidden real input and visual slot interaction." },
      { name: "length", type: "number", default: "6", description: "Number of visible digit slots and max code length." },
      { name: "groups", type: "readonly number[] | null", default: "null", description: "Optional complete partition of length. Adds a visual gap after every group except the last without changing the value." },
      { name: "separator", type: "string | null", default: "null", description: "Optional presentation-only text rendered at each valid group boundary." },
      { name: "mask", type: "boolean", default: "false", description: "When true, display dots instead of digits in the visual slots." },
      { name: "numbersOnly", type: "boolean", default: "true", description: "When false, accepts arbitrary characters instead of filtering to digits." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Optional accessible label override for the grouped control." },
      { name: "autocomplete", type: "string", default: '"one-time-code"', description: "Autocomplete hint for verification-code autofill." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "validationState", type: 'ValidationState', default: '"none"', description: "Field-level validation state. Invalid is also inferred automatically when error is present." },
      { name: "validate", type: "InputValidator | undefined", default: "undefined", description: "Runs when the sanitized value reaches length. Its valid result drives the completion tick or cross." },
      { name: "onValueChange", type: "((value: string) => void) | undefined", default: "undefined", description: "Called whenever the sanitized code value changes." },
      { name: "onComplete", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when the value reaches the configured length." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { CodeInput } from "@inflatable-cookie/poodle-svelte";

  let code = "";
  const validateCode = (value: string) => ({ valid: value === "123456" });
</script>

<CodeInput
  id="verify-code"
  value={code}
  label="Verification code"
  hint="Enter the 6-digit code from your authenticator app."
  groups={[3, 3]}
  validate={validateCode}
  onValueChange={(value) => (code = value)}
  onComplete={(value) => verify(value)}
/>`,
  },

  "password-requirements": {
    props: [
      { name: "password", type: "string", default: '""', description: "Current password value to evaluate against the supplied rules." },
      { name: "requirements", type: "PasswordRequirementsPolicy | null", default: "null", description: "Caller-supplied password policy rules. When omitted, the component renders loading or error state instead of the checklist." },
      { name: "loading", type: "boolean", default: "false", description: "Shows the loading label instead of the checklist." },
      { name: "error", type: "string | null", default: "null", description: "Optional inline error message shown when requirements are unavailable." },
      { name: "title", type: "string", default: '"Password requirements"', description: "Heading shown above the checklist." },
      { name: "hint", type: "string | null", default: '"Avoid common words, patterns, and personal information."', description: "Optional supporting text shown below the checklist." },
      { name: "loadingLabel", type: "string", default: '"Loading requirements..."', description: "Text shown while requirements are loading." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { PasswordRequirements } from "@inflatable-cookie/poodle-svelte";

  let password = "";

  const requirements = {
    minLength: 12,
    requireMixedCase: true,
    requireDigit: true,
    requireSpecial: true,
    description: "Use a long password with varied character types."
  };
</script>

<PasswordRequirements
  {password}
  {requirements}
/>`,
  },

  popover: {
    props: [
      { name: "open", type: "boolean | null", default: "null", description: "Controlled open state." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "placement", type: "OverlayPlacement", default: '"bottom-start"', description: "Preferred placement of the popover relative to its trigger." },
      { name: "offset", type: "number", default: "8", description: "Pixel offset from the trigger element." },
      { name: "dismissOnOutsideInteract", type: "boolean", default: "true", description: "Whether clicking outside dismisses the popover." },
      { name: "initialFocus", type: "PopoverInitialFocus", default: '"first-focusable"', description: "Which element receives focus when the popover opens." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the popover." },
      { name: "triggerIsInteractive", type: "boolean", default: "false", description: "Delegates trigger semantics and keyboard activation to an interactive child. When true, the trigger snippet receives the PopoverTriggerState payload (expanded, controls, disabled) and must apply it to the real control; the wrapper stays roleless and untabbable." },
    ],
    slots: [
      { name: "trigger", description: "Trigger element that toggles the popover. Zero-argument by default; with triggerIsInteractive it receives PopoverTriggerState." },
      { name: "default", description: "Content rendered inside the popover." },
    ],
    events: [
      { name: "openChange", payload: "{ open: boolean }", description: "Fires when the open state changes." },
    ],
    usage: `<script lang="ts">
  import { Popover, Button, type PopoverTriggerState } from "@inflatable-cookie/poodle-svelte";
</script>

<Popover placement="bottom-start" triggerIsInteractive onOpenChange={(open) => console.log(open)}>
  {#snippet trigger(state: PopoverTriggerState)}
    <Button ariaExpanded={state.expanded} controls={state.controls} disabled={state.disabled}>
      Open Popover
    </Button>
  {/snippet}
  <div style="padding: 1rem;">
    <p>Popover content goes here.</p>
  </div>
</Popover>`,
  },

  progress: {
    props: [
      { name: "value", type: "number | null", default: "null", description: "Current progress value." },
      { name: "max", type: "number", default: "100", description: "Maximum progress value." },
      { name: "indeterminate", type: "boolean", default: "false", description: "Whether the progress is indeterminate (no specific value, shows animated bar)." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the progress bar." },
      { name: "size", type: 'ControlSize | null', default: "null", description: "Explicit height override for the progress bar." },
      { name: "sizeRole", type: 'SemanticControlSizeRole', default: '"control"', description: "Semantic size role used when inheriting from presentation context." },
      { name: "valueText", type: "string | null", default: "null", description: "Human-readable text for the current value." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Progress } from "@inflatable-cookie/poodle-svelte";
</script>

<Progress value={65} max={100} size="sm" ariaLabel="Upload progress" />
<Progress indeterminate ariaLabel="Loading..." />`,
  },

  radio: {
    props: [
      { name: "id", type: "string | undefined", default: "undefined", description: "Native input id." },
      { name: "name", type: "string | undefined", default: "undefined", description: "Native form field name used for group exclusivity." },
      { name: "value", type: "string | undefined", default: "undefined", description: "Native form value." },
      { name: "checked", type: "boolean | undefined", default: "undefined", description: "Bindable controlled checked state." },
      { name: "defaultChecked", type: "boolean", default: "false", description: "Initial checked state for uncontrolled mode." },
      { name: "disabled", type: "boolean", default: "false", description: "Disables activation and form submission." },
      { name: "readOnly", type: "boolean", default: "false", description: "Keeps the control focusable while reverting changes." },
      { name: "label", type: "string | null", default: "null", description: "Visible label for the option." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label used only when no visible label is present." },
      { name: "describedBy", type: "string | null", default: "null", description: "Id of descriptive content." },
      { name: "selectedColor", type: "string | null", default: "null", description: "Selected indicator color override." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when size is inherited." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "onCheckedChange", type: "((checked: boolean) => void) | undefined", default: "undefined", description: "Called when the checked state changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Radio } from "@inflatable-cookie/poodle-svelte";

  let selected = "daily";
</script>

<Radio
  name="frequency"
  value="daily"
  label="Daily"
  checked={selected === "daily"}
  onCheckedChange={(checked) => { if (checked) selected = "daily"; }}
/>`,
  },

  "radio-group": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "string | null | undefined", default: "undefined", description: "Bindable selected value. Leave undefined for uncontrolled mode." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Initial value for uncontrolled mode." },
      { name: "options", type: "RadioGroupOption[]", default: "[]", description: "Array of radio option definitions." },
      { name: "orientation", type: "Orientation", default: '"vertical"', description: "Layout orientation of the radio options." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the group is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the radio group." },
      { name: "describedBy", type: "string | null", default: "null", description: "ID of the element describing this group." },
      { name: "name", type: "string | undefined", default: "undefined", description: "Form field name." },
      { name: "selectedColor", type: "string | null", default: "null", description: "Optional selected-state color override used for the selected indicator border and dot." },
      { name: "onValueChange", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when the selected value changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { RadioGroup } from "@inflatable-cookie/poodle-svelte";

  const options = [
    { value: "sm", label: "Small" },
    { value: "md", label: "Medium" },
    { value: "lg", label: "Large" },
  ];

  let size = "md";
</script>

<RadioGroup {options} value={size} orientation="vertical" selectedColor="#22c55e" onValueChange={(value) => (size = value)} />`,
  },

  "range-slider": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "[number, number]", default: "[0, 100]", description: "Bindable range value as [min, max] tuple." },
      { name: "min", type: "number", default: "0", description: "Minimum allowed value." },
      { name: "max", type: "number", default: "100", description: "Maximum allowed value." },
      { name: "step", type: "number", default: "1", description: "Step increment between values." },
      { name: "variant", type: '"block" | "embedded"', default: '"block"', description: "Block is the rounded-square capsule with fixed endpoint anchors; embedded is the dense track-and-thumb alternative for composites." },
      { name: "direction", type: '"ltr" | "rtl"', default: '"ltr"', description: "Inline direction. Horizontal geometry mirrors in rtl; arrow keys keep numeric meaning." },
      { name: "visibleLabel", type: "string | null", default: "null", description: "Visible label for block appearance. Never derived from ariaLabel." },
      { name: "formatVisibleValue", type: "((value: number, thumb: \"lower\" | \"upper\") => string) | undefined", default: "undefined", description: "Web-only per-thumb formatter for block visible values. Native specs carry resolved strings." },
      { name: "polarity", type: '"unipolar" | "bipolar"', default: '"unipolar"', description: "Selects a zero-origin or center-referenced embedded presentation." },
      { name: "centerValue", type: "number | null", default: "null", description: "Optional bipolar center override; zero or the range midpoint is used when omitted." },
      { name: "law", type: "AudioValueLaw", default: 'linear', description: "Value law used by embedded pointer mapping." },
      { name: "orientation", type: "Orientation", default: '"horizontal"', description: "Layout orientation of the slider." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the slider is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the range slider." },
      { name: "lowerValueText", type: "string | null", default: "null", description: "Human-readable text for the lower thumb value." },
      { name: "upperValueText", type: "string | null", default: "null", description: "Human-readable text for the upper thumb value." },
      { name: "onValueChange", type: "((value: [number, number]) => void) | undefined", default: "undefined", description: "Called when the range value changes during drag." },
      { name: "onValueCommit", type: "((value: [number, number]) => void) | undefined", default: "undefined", description: "Called when the range value is committed." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { RangeSlider } from "@inflatable-cookie/poodle-svelte";

  let priceRange: [number, number] = [20, 80];
</script>

<RangeSlider bind:value={priceRange} min={0} max={100} step={5} />`,
  },

  rating: {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "number | null | undefined", default: "undefined", description: "Bindable rating value. Leave undefined for uncontrolled mode." },
      { name: "defaultValue", type: "number | null", default: "null", description: "Initial display value for uncontrolled mode." },
      { name: "max", type: "number", default: "5", description: "Maximum number of stars." },
      { name: "step", type: "number", default: "0.5", description: "Interactive input increment. Input snaps to this step, while incoming display values may still be arbitrary fractions." },
      { name: "allowClear", type: "boolean", default: "false", description: "Whether clicking the current value clears the rating." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the rating input is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the rating." },
      { name: "onValueChange", type: "((value: number | null) => void) | undefined", default: "undefined", description: "Called when the rating value changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Rating } from "@inflatable-cookie/poodle-svelte";

  let stars: number | null = 3.5;
</script>

<Rating bind:value={stars} max={5} step={0.5} allowClear />`,
  },

  region: {
    props: [
      { name: "label", type: "string", default: '""', description: "Label text displayed inside the region placeholder." },
      { name: "color", type: "string | null", default: "null", description: "Border and label color." },
      { name: "minHeight", type: "string", default: '"4rem"', description: "Minimum height of the region block." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Region } from "@inflatable-cookie/poodle-svelte";
</script>

<Region label="Sidebar" color="blue" minHeight="200px" />`,
  },

  "relation-picker": {
    props: [
      { name: "title", type: "string", default: '"Select items"', description: "Title of the picker." },
      { name: "description", type: "string | null", default: "null", description: "Description text below the title." },
      { name: "items", type: "PickerItem[]", default: "[]", description: "Array of selectable items." },
      { name: "selectedIds", type: "string[]", default: "[]", description: "Array of currently selected item IDs." },
      { name: "query", type: "string", default: '""', description: "Current search query." },
      { name: "selectionMode", type: "SelectionMode", default: '"multiple"', description: "Whether single or multiple items can be selected." },
      { name: "variant", type: "PickerVariant", default: '"inline"', description: "Visual variant of the picker." },
      { name: "state", type: "BrowseState", default: '"ready"', description: "Loading state of the picker." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the picker." },
      { name: "confirmLabel", type: "string", default: '"Confirm selection"', description: "Label for the confirm button." },
      { name: "cancelLabel", type: "string", default: '"Cancel"', description: "Label for the cancel button." },
      { name: "drillDown", type: "DrillDownConfig | null", default: "null", description: "Configuration for drill-down navigation." },
      { name: "size", type: 'ControlSize | null', default: "null", description: "Explicit semantic control size override for picker actions and drill-down controls." },
      { name: "sizeRole", type: 'SemanticControlSizeRole', default: '"control"', description: "Semantic size role used when inheriting from presentation context." },
      { name: "density", type: 'ControlDensity | null', default: "null", description: "Explicit density override for breadcrumb and drill-list spacing." },
    ],
    slots: [
      { name: "stateContent", description: "Snippet for custom loading/error/empty state content passed through to PickerShell." },
    ],
    events: [
      { name: "onQueryChange", payload: "(value: string) => void", description: "Called when the search query changes." },
      { name: "onSelectionChange", payload: "(selectedIds: string[]) => void", description: "Called when the selection changes." },
      { name: "onConfirm", payload: "(selectedIds: string[]) => void", description: "Called when the selection is confirmed." },
      { name: "onCancel", payload: "() => void", description: "Called when the picker is cancelled." },
      { name: "onDrillContext", payload: "(context: DrillDownContext) => void", description: "Called when the drill-down context changes." },
    ],
    usage: `<script lang="ts">
  import { RelationPicker } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { id: "1", label: "Alice" },
    { id: "2", label: "Bob" },
    { id: "3", label: "Charlie" },
  ];

  let selected: string[] = [];
</script>

<RelationPicker
  title="Select Users"
  {items}
  selectedIds={selected}
  onSelectionChange={(nextSelected) => (selected = nextSelected)}
  onConfirm={(nextSelected) => save(nextSelected)}
/>`,
  },


  "resize-handle": {
    props: [
      { name: "orientation", type: "SplitOrientation", default: '"horizontal"', description: "Orientation of the resize handle." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the handle is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the resize handle." },
      { name: "ariaValueNow", type: "number | null", default: "null", description: "Current value for accessibility." },
      { name: "ariaValueMin", type: "number", default: "0", description: "Minimum value for accessibility." },
      { name: "ariaValueMax", type: "number", default: "100", description: "Maximum value for accessibility." },
    ],
    slots: [],
    events: [
      { name: "onResizeStart", payload: "(position: number) => void", description: "Called when a resize drag begins." },
      { name: "onResizeMove", payload: "(delta: number) => void", description: "Called during resize drag with the pixel delta." },
      { name: "onResizeEnd", payload: "(position: number) => void", description: "Called when a resize drag ends." },
      { name: "onResizeStep", payload: "(delta: number) => void", description: "Called when resized via keyboard step." },
    ],
    usage: `<script lang="ts">
  import { ResizeHandle } from "@inflatable-cookie/poodle-svelte";
</script>

<ResizeHandle orientation="horizontal" ariaLabel="Resize sidebar" ariaValueNow={50} />`,
  },

  "scroll-shell": {
    props: [
      { name: "direction", type: "ScrollDirection", default: '"vertical"', description: "Scroll direction of the container." },
      { name: "padding", type: "SpaceScale", default: '"none"', description: "Inner padding of the scroll area." },
      { name: "asRole", type: '"region" | "group" | null', default: "null", description: "Semantic ARIA role for the container." },
      { name: "label", type: "string | null", default: "null", description: "Accessible label for the scrollable region." },
      { name: "focusable", type: "boolean", default: "false", description: "Whether the scroll region is keyboard-focusable." },
      { name: "onScroll", type: "((event: Event) => void) | null", default: "null", description: "Called when the viewport scroll position changes." },
    ],
    slots: [
      { name: "children", description: "Snippet for the scrollable content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { ScrollShell } from "@inflatable-cookie/poodle-svelte";
</script>

<ScrollShell direction="vertical" padding="md" style="max-height: 300px;">
  <p>Long scrollable content goes here...</p>
</ScrollShell>`,
  },

  stepper: {
    props: [
      { name: "steps", type: "StepperStep[]", default: "[]", description: "Ordered step list. Each step carries its own status; status is never derived from position." },
      { name: "value", type: "string | null | undefined", default: "undefined", description: "Bindable current step value. Leave undefined for uncontrolled mode." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Initial current step for uncontrolled mode; falls back to the first step." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override for horizontal spacing." },
      { name: "orientation", type: '"horizontal" | "vertical"', default: '"horizontal"', description: "Axis the steps flow along. Vertical stacks the steps as rows in the same shared track." },
      { name: "collapsible", type: "boolean", default: "false", description: "Renders the summary row as a disclosure trigger. Vertical only — a horizontal stepper is already one line." },
      { name: "collapsed", type: "boolean | undefined", default: "undefined", description: "Bindable collapse state. Leave undefined for uncontrolled mode." },
      { name: "defaultCollapsed", type: "boolean", default: "false", description: "Initial collapse state for uncontrolled mode." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether every step is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible name for the navigation landmark." },
      { name: "rerunLabel", type: "string", default: '"Re-run step"', description: "Accessible name for the re-run control, suffixed with the step label." },
      { name: "onValueChange", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when a step is selected." },
      { name: "onRerun", type: "((value: string) => void) | undefined", default: "undefined", description: "When supplied, completed steps render a re-run control. Re-running is deliberate and separate from navigation." },
      { name: "onCollapsedChange", type: "((collapsed: boolean) => void) | undefined", default: "undefined", description: "Called when the summary row toggles; carries the new collapse state." },
    ],
    slots: [],
    events: [],
    usage: `<Stepper
  steps={[
    { value: "read", label: "Read source", status: "complete" },
    { value: "gate", label: "Quality gate", status: "failed" },
    { value: "apply", label: "Apply changes", status: "pending" },
  ]}
  ariaLabel="Pipeline steps"
  onRerun={(value) => rerun(value)}
/>`,
  },

  "segmented-control": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "string | null | undefined", default: "undefined", description: "Bindable selected value. Leave undefined for uncontrolled mode." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Initial value for uncontrolled mode." },
      { name: "options", type: "SegmentedControlOption[]", default: "[]", description: "Array of segment options. Options may include an icon and use iconOnly for a compact accessible icon segment." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the control is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the segmented control." },
      { name: "name", type: "string | undefined", default: "undefined", description: "Form field name." },
      { name: "equalWidth", type: "boolean", default: "true", description: "Whether all segments are rendered with equal width." },
      { name: "onValueChange", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when the selected segment changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { SegmentedControl } from "@inflatable-cookie/poodle-svelte";

  const options = [
    { value: "list", label: "List" },
    { value: "grid", label: "Grid" },
    { value: "board", label: "Board" },
  ];

  let view = "list";
</script>

<SegmentedControl {options} value={view} onValueChange={(value) => (view = value)} />`,
  },

  select: {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "id", type: "string | undefined", default: "undefined", description: "HTML id attribute for the select." },
      { name: "value", type: "string | null | undefined", default: "undefined", description: "Bindable selected value. Leave undefined for uncontrolled mode." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Initial value for uncontrolled mode." },
      { name: "placeholder", type: "string | null", default: "null", description: "Placeholder text when no option is selected." },
      { name: "options", type: "SelectItems", default: "[]", description: "Array of select options or grouped option objects." },
      { name: "loadKey", type: "string | null", default: "null", description: "Cache-busting key for async loaders. Changing this value resets and re-fetches." },
      { name: "clearable", type: "boolean", default: "false", description: "Whether a clear option is shown to reset the value." },
      { name: "required", type: "boolean", default: "false", description: "Whether the native select has the required attribute." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the select is disabled." },
      { name: "valueLabel", type: "string | null", default: "null", description: "Display label for the current value when options have not loaded yet." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the select." },
      { name: "describedBy", type: "string | null", default: "null", description: "ID of the element describing this select." },
      { name: "name", type: "string | undefined", default: "undefined", description: "Form field name." },
      { name: "onValueChange", type: "((value: string) => void) | undefined", default: "undefined", description: "Callback fired when the selected value changes." },
      { name: "onQueryChange", type: "((query: string) => void) | undefined", default: "undefined", description: "Callback fired when the search query changes in searchable mode." },
      { name: "onOpenChange", type: "((open: boolean) => void) | undefined", default: "undefined", description: "Callback fired when the custom dropdown opens or closes." },
      { name: "searchable", type: "boolean", default: "false", description: "Renders a custom dropdown with search/filter input instead of native <select>." },
      { name: "freeform", type: "boolean", default: "false", description: "With searchable, query text becomes the value if no option selected. Options act as suggestions." },
      { name: "native", type: "boolean | undefined", default: "undefined", description: "Explicit mode override. true = always native, false = always custom, undefined = auto." },
      { name: "emptyMessage", type: "string", default: '"No matches"', description: "Text shown when filter yields zero results (custom mode only)." },
      { name: "loadOptions", type: "SelectLoadOptions | null", default: "null", description: "Unified async loader returning flat or grouped options." },
    ],
    slots: [
      { name: "option", description: "Snippet prop for each custom option row. Receives: option, highlighted, selected, index. Presence forces custom mode." },
      { name: "trigger", description: "Snippet prop for custom trigger rendering. Receives: selectedOption, open, placeholder. Presence forces custom mode." },
      { name: "empty", description: "Snippet prop for the custom empty state. Receives: query." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Select } from "@inflatable-cookie/poodle-svelte";

  const fruits = [
    { value: "apple", label: "Apple" },
    { value: "banana", label: "Banana" },
    { value: "cherry", label: "Cherry" },
  ];
</script>

<!-- Native (default) -->
<Select options={fruits} placeholder="Choose a fruit" />

<!-- Custom dropdown with rich options -->
<Select options={fruits} native={false} placeholder="Choose..." />

<!-- Searchable -->
<Select options={fruits} searchable placeholder="Search fruits..." />

<!-- Freeform autocomplete -->
<Select options={fruits} searchable freeform placeholder="Type or pick..." />

<!-- Custom rendering with snippets -->
<Select options={fruits} native={false} placeholder="Choose a fruit">
  {#snippet trigger({ selectedOption, placeholder })}
    <span>{selectedOption?.label ?? placeholder}</span>
  {/snippet}

  {#snippet option({ option, selected })}
    <span>{option.label}{selected ? " ✓" : ""}</span>
  {/snippet}
</Select>`,
  },

  "selection-summary": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "items", type: "Array<{ id: string; label: string }>", default: "[]", description: "Array of selected items to display." },
      { name: "selectionMode", type: '"single" | "multiple"', default: '"multiple"', description: "Selection mode." },
      { name: "maxVisibleItems", type: "number", default: "4", description: "Maximum number of items shown before truncation." },
      { name: "onRemove", type: "((id: string) => void) | null", default: "null", description: "Called when an item is removed from the selection." },
      { name: "onClear", type: "(() => void) | null", default: "null", description: "Called when all items are cleared." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { SelectionSummary } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { id: "1", label: "Alice" },
    { id: "2", label: "Bob" },
    { id: "3", label: "Charlie" },
  ];
</script>

<SelectionSummary {items} maxVisibleItems={3} onRemove={(id) => deselect(id)} onClear={clearAll} />`,
  },

  separator: {
    props: [
      { name: "orientation", type: "Orientation", default: '"horizontal"', description: "Orientation of the separator line." },
      { name: "decorative", type: "boolean", default: "true", description: "Whether the separator is purely decorative (hides from accessibility tree)." },
      { name: "tone", type: "SeparatorTone", default: '"subtle"', description: "Visual tone of the separator." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Separator } from "@inflatable-cookie/poodle-svelte";
</script>

<p>Section one content</p>
<Separator />
<p>Section two content</p>`,
  },

  "sidebar-nav": {
    props: [
      { name: "groups", type: "SidebarNavGroup[]", default: "[]", description: "Array of navigation groups, each containing a list of nav items." },
      { name: "value", type: "string | null", default: "null", description: "Currently active navigation item value." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the nav landmark." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "onValueChange", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when a navigation item is activated." },
      { name: "onContextAction", type: "((itemValue: string, actionValue: string) => void) | undefined", default: "undefined", description: "Called when a per-item context-menu row is activated. First argument is the nav item value; second is the menu item value." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { SidebarNav } from "@inflatable-cookie/poodle-svelte";

  const groups = [
    {
      id: "main",
      label: "Navigation",
      items: [
        { value: "dashboard", label: "Dashboard" },
        { value: "projects", label: "Projects", href: "/projects" },
        { value: "settings", label: "Settings" },
      ],
    },
  ];

  let active = "dashboard";
</script>

<SidebarNav {groups} value={active} ariaLabel="Main navigation" onValueChange={(value) => (active = value)} />`,
  },

  "settings-shell": {
    props: [
      { name: "groups", type: "SettingsNavGroup[]", default: "[]", description: "Navigation groups; empty renders the nav empty state." },
      { name: "activePageId", type: "string | null", default: "null", description: "Currently active page in the navigation rail." },
      { name: "pageTitle", type: "string | null", default: "null", description: "Accessible name of the page region. Not drawn — the nav rail already names the page." },
      { name: "searchQuery", type: "string", default: '""', description: "Search field value; bindable. Narrows the rail via host-filtered groups; the shell never filters." },
      { name: "open", type: "boolean | null", default: "null", description: "Controlled open state; null means uncontrolled, seeded by defaultOpen." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Uncontrolled initial open state." },
      { name: "title", type: "string | null", default: '"Settings"', description: "Visible dialog title." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Dialog accessible name; falls back to title. Set it per app so several open windows are distinguishable." },
      { name: "closeLabel", type: "string", default: '"Close settings"', description: "Accessible label for the dialog close button." },
      { name: "closeRefusedReason", type: "string | null", default: "null", description: "Host-supplied refused-close reason; renders as an announced warning callout and keeps the shell open on close attempts." },
      { name: "onNavigate", type: "(pageId: string, anchorId?: string | null) => void", default: "undefined", description: "Fired on nav item activation." },
      { name: "onRequestClose", type: "() => void", default: "undefined", description: "Fired on every close attempt; the host decides." },
      { name: "onOpenChange", type: "(open: boolean) => void", default: "undefined", description: "Open-state request." },
      { name: "onSearchQueryChange", type: "(value: string) => void", default: "undefined", description: "Search value change." },
    ],
    slots: [{ name: "page", description: "The current page body; always a snippet." }],
    events: [],
    usage: `<script lang="ts">
  import { SettingsShell } from "@inflatable-cookie/poodle-svelte";
  import type { SettingsNavGroup } from "@inflatable-cookie/poodle-svelte";

  const allGroups: SettingsNavGroup[] = [
    { id: "general", label: "General", items: [{ value: "general", label: "General" }] },
  ];

  let open = true;
  let query = "";

  // The host filters: only it knows a query can match an anchor inside a page.
  $: groups = query ? allGroups.filter((g) => matches(g, query)) : allGroups;
</script>

<SettingsShell
  bind:open
  {groups}
  activePageId="general"
  pageTitle="General"
  ariaLabel="Nucleus settings"
  bind:searchQuery={query}
  onNavigate={(pageId) => console.log(pageId)}
  onRequestClose={() => console.log("close requested")}
>
  <p>Settings page content.</p>
</SettingsShell>`,
  },

  tree: {
    props: [
      { name: "nodes", type: "TreeNode[]", default: "[]", description: "Root-level tree nodes. Each node may carry recursive children." },
      { name: "selectedValues", type: "string[]", default: "[]", description: "Values of the selected nodes (multi-select)." },
      { name: "expandedValues", type: "string[] | null", default: "null", description: "Controlled set of expanded branch values. When null, expansion is uncontrolled." },
      { name: "defaultExpandedValues", type: "string[]", default: "[]", description: "Initial expanded branches when expansion is uncontrolled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the tree region." },
      { name: "showGuides", type: "boolean", default: "true", description: "Render vertical indentation guide lines." },
      { name: "showIcons", type: "boolean", default: "true", description: "Reserve and render the leading icon slot." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "onSelectionChange", type: "((values: string[]) => void) | undefined", default: "undefined", description: "Called with the next selection set when selection changes." },
      { name: "onExpandedChange", type: "((values: string[]) => void) | undefined", default: "undefined", description: "Called with the next expanded set when a branch toggles." },
      { name: "onActivate", type: "((value: string) => void) | undefined", default: "undefined", description: "Called on double-click or Enter (open intent)." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Tree } from "@inflatable-cookie/poodle-svelte";
  import type { TreeNode } from "@inflatable-cookie/poodle-svelte";

  const nodes: TreeNode[] = [
    {
      value: "src",
      label: "src",
      endLabel: "1",
      icon: "folder",
      children: [
        { value: "src/index.ts", label: "index.ts", icon: "file" },
      ],
    },
    { value: "README.md", label: "README.md", icon: "file" },
  ];

  let selected = $state<string[]>([]);
  let expanded = $state<string[]>(["src"]);
</script>

<Tree
  {nodes}
  ariaLabel="Project files"
  bind:selectedValues={selected}
  bind:expandedValues={expanded}
/>`,
  },

  skeleton: {
    props: [
      { name: "shape", type: "SkeletonShape", default: '"line"', description: "Shape of the skeleton placeholder." },
      { name: "preset", type: "SkeletonPreset | null", default: "null", description: "Predefined skeleton layout preset." },
      { name: "width", type: "string | null", default: "null", description: "CSS width of the skeleton." },
      { name: "height", type: "string | null", default: "null", description: "CSS height of the skeleton." },
      { name: "lines", type: "number", default: "3", description: "Number of lines when shape is 'line'." },
      { name: "animated", type: "boolean", default: "true", description: "Whether the skeleton pulses with animation." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Skeleton } from "@inflatable-cookie/poodle-svelte";
</script>

<Skeleton shape="circle" width="48px" height="48px" />
<Skeleton shape="line" lines={3} />`,
  },

  spinner: {
    props: [
      { name: "variant", type: "SpinnerVariant", default: '"ring"', description: "Visual style of the spinner." },
      { name: "size", type: "SpinnerSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "tone", type: "SpinnerTone", default: '"current"', description: "Color source for the spinner." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Optional announced loading label." },
      { name: "className", type: "string", default: '""', description: "Additional CSS class name applied to the spinner element." },
      { name: "style", type: "string | null", default: "null", description: "Custom inline style applied to the spinner element." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Spinner } from "@inflatable-cookie/poodle-svelte";
</script>

<Spinner variant="ring" sizeRole="chrome" tone="current" />
<Spinner variant="grid" size="lg" tone="accent" ariaLabel="Loading logs" />`,
  },

  slider: {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "number", default: "0", description: "Bindable slider value." },
      { name: "min", type: "number", default: "0", description: "Minimum allowed value." },
      { name: "max", type: "number", default: "100", description: "Maximum allowed value." },
      { name: "step", type: "number", default: "1", description: "Step increment between values." },
      { name: "variant", type: '"block" | "embedded"', default: '"block"', description: "Block is the rounded-square capsule with fixed text; embedded is the dense track-and-thumb alternative for composites." },
      { name: "direction", type: '"ltr" | "rtl"', default: '"ltr"', description: "Inline direction. Horizontal geometry mirrors in rtl; arrow keys keep numeric meaning." },
      { name: "visibleLabel", type: "string | null", default: "null", description: "Visible label for block appearance. Never derived from ariaLabel." },
      { name: "formatVisibleValue", type: "((value: number) => string) | undefined", default: "undefined", description: "Web-only formatter for block visible value. Native specs carry the resolved string." },
      { name: "polarity", type: '"unipolar" | "bipolar"', default: '"unipolar"', description: "Selects a zero-origin or center-referenced embedded presentation." },
      { name: "centerValue", type: "number | null", default: "null", description: "Optional bipolar center override; zero or the range midpoint is used when omitted." },
      { name: "law", type: "AudioValueLaw", default: 'linear', description: "Value law used by embedded pointer mapping." },
      { name: "orientation", type: "Orientation", default: '"horizontal"', description: "Layout orientation of the slider." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the slider is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the slider." },
      { name: "valueText", type: "string | null", default: "null", description: "Human-readable text for the current value." },
      { name: "onValueChange", type: "((value: number) => void) | undefined", default: "undefined", description: "Called when the slider value changes during drag." },
      { name: "onValueCommit", type: "((value: number) => void) | undefined", default: "undefined", description: "Called when the slider value is committed." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Slider } from "@inflatable-cookie/poodle-svelte";

  let volume = 50;
</script>

<Slider bind:value={volume} min={0} max={100} ariaLabel="Volume" />`,
  },

  spacer: {
    props: [
      { name: "grow", type: "number", default: "1", description: "Flex grow factor." },
      { name: "minSize", type: "string | null", default: "null", description: "Minimum size of the spacer." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Spacer } from "@inflatable-cookie/poodle-svelte";
</script>

<div style="display: flex;">
  <span>Left</span>
  <Spacer />
  <span>Right</span>
</div>`,
  },

  "split-button": {
    props: [
      { name: "variant", type: "ButtonVariant", default: '"secondary"', description: "Visual variant of the button." },
      { name: "tone", type: "ButtonTone", default: '"default"', description: "Color tone of the button." },
      { name: "size", type: "ControlSize", default: '"md"', description: "Size of the button." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "type", type: '"button" | "submit" | "reset"', default: '"button"', description: "Native button type for the primary action half." },
      { name: "items", type: "MenuItem[]", default: "[]", description: "Array of menu items for the dropdown." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the button is disabled." },
      { name: "loading", type: "boolean", default: "false", description: "Whether the button shows a loading spinner." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the primary button." },
      { name: "menuAriaLabel", type: "string", default: '"More actions"', description: "Accessible label for the dropdown menu." },
      { name: "onClick", type: "((event: MouseEvent) => void) | undefined", default: "undefined", description: "Called when the primary button is clicked." },
      { name: "onAction", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when a dropdown menu item is selected." },
    ],
    slots: [
      { name: "default", description: "Primary button label content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { SplitButton } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { value: "save-draft", label: "Save as Draft" },
    { value: "schedule", label: "Schedule" },
  ];
</script>

<SplitButton type="submit" variant="primary" {items} onClick={() => publish()} onAction={(value) => handleAction(value)}>
  Publish
</SplitButton>`,
  },

  "split-view": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "orientation", type: "SplitOrientation", default: '"horizontal"', description: "Orientation of the split layout." },
      { name: "ratio", type: "number", default: "0.5", description: "Controlled split ratio (0 to 1)." },
      { name: "defaultRatio", type: "number", default: "0.5", description: "Initial split ratio for uncontrolled mode." },
      { name: "minPrimarySize", type: "number | null", default: "null", description: "Minimum pixel size of the primary pane." },
      { name: "minSecondarySize", type: "number | null", default: "null", description: "Minimum pixel size of the secondary pane." },
      { name: "primarySize", type: "number | null", default: "null", description: "Fixed pixel size for the primary pane. When set, the primary pane uses this size and the secondary fills the remaining space." },
      { name: "secondarySize", type: "number | null", default: "null", description: "Fixed pixel size for the secondary pane. When set, the secondary pane uses this size and the primary fills the remaining space." },
      { name: "primaryCollapsed", type: "boolean", default: "false", description: "Whether the primary pane is collapsed." },
      { name: "secondaryCollapsed", type: "boolean", default: "false", description: "Whether the secondary pane is collapsed." },
      { name: "showCollapsePrimary", type: "boolean", default: "false", description: "Whether to show the primary collapse toggle." },
      { name: "showCollapseSecondary", type: "boolean", default: "false", description: "Whether to show the secondary collapse toggle." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the split view." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether resizing is disabled." },
    ],
    slots: [
      { name: "primary", description: "Primary-pane snippet." },
      { name: "secondary", description: "Secondary-pane snippet." },
    ],
    events: [
      { name: "onRatioChange", payload: "(ratio: number) => void", description: "Called when the split ratio changes." },
      { name: "onPrimaryCollapsedChange", payload: "(isCollapsed: boolean) => void", description: "Called when the primary pane collapse state changes." },
      { name: "onSecondaryCollapsedChange", payload: "(isCollapsed: boolean) => void", description: "Called when the secondary pane collapse state changes." },
    ],
    usage: `<script lang="ts">
  import { SplitView } from "@inflatable-cookie/poodle-svelte";
</script>

<SplitView orientation="horizontal" defaultRatio={0.3} showCollapsePrimary>
  {#snippet primary()}
    <p>Sidebar content</p>
  {/snippet}
  {#snippet secondary()}
    <p>Main content</p>
  {/snippet}
</SplitView>`,
  },

  stack: {
    props: [
      { name: "direction", type: '"column" | "row"', default: '"column"', description: "Flex direction of the stack." },
      { name: "gap", type: "SpaceScale", default: '"md"', description: "Gap between child elements." },
      { name: "align", type: "LayoutAlign", default: '"stretch"', description: "Cross-axis alignment of children." },
      { name: "justify", type: "LayoutJustify", default: '"start"', description: "Main-axis justification of children." },
      { name: "wrap", type: "boolean", default: "false", description: "Whether children wrap to new lines." },
      { name: "padding", type: "SpaceScale", default: '"none"', description: "Inner padding of the stack." },
      { name: "asRole", type: "string | null", default: "null", description: "Semantic ARIA role for the container." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the stack." },
    ],
    slots: [
      { name: "children", description: "Child elements laid out in the stack." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Stack, Button } from "@inflatable-cookie/poodle-svelte";
</script>

<Stack direction="row" gap="sm" align="center">
  <Button variant="primary">Save</Button>
  <Button variant="secondary">Cancel</Button>
</Stack>`,
  },

  "status-bar": {
    props: [
      { name: "summary", type: "string | null", default: "null", description: "Summary text displayed in the center." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the status bar." },
      { name: "chrome", type: "boolean", default: "false", description: "Whether the bar renders with border-top and panel background." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override for text and padding." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override for padding and gap." },
    ],
    slots: [
      { name: "leading", description: "Content snippet on the left side of the status bar." },
      { name: "trailing", description: "Content snippet on the right side of the status bar." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { StatusBar } from "@inflatable-cookie/poodle-svelte";
</script>

<StatusBar summary="3 items selected">
  {#snippet leading()}Ready{/snippet}
  {#snippet trailing()}Ln 42, Col 8{/snippet}
</StatusBar>`,
  },

  "status-indicator": {
    props: [
      { name: "status", type: "StatusTone", default: '"neutral"', description: "Status tone controlling the indicator color." },
      { name: "label", type: "string | null", default: "null", description: "Label text displayed next to the indicator." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the indicator." },
    ],
    slots: [
      { name: "children", description: "Custom label content when label prop is not provided." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { StatusIndicator } from "@inflatable-cookie/poodle-svelte";
</script>

<StatusIndicator status="success" label="Online" />
<StatusIndicator status="danger" label="Offline" />
<StatusIndicator status="warning">Degraded</StatusIndicator>`,
  },

  surface: {
    props: [
      { name: "tone", type: "SurfaceTone", default: '"panel"', description: "Background tone of the surface." },
      { name: "border", type: "SurfaceBorder", default: '"subtle"', description: "Border style of the surface." },
      { name: "padding", type: "SpaceScale", default: '"md"', description: "Inner padding of the surface." },
      { name: "elevated", type: "boolean", default: "false", description: "Whether the surface has a box-shadow elevation." },
      { name: "asRole", type: '"region" | "group" | null', default: "null", description: "Semantic ARIA role for the container." },
      { name: "label", type: "string | null", default: "null", description: "Accessible label for the surface." },
    ],
    slots: [
      { name: "children", description: "Content rendered inside the surface." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Surface } from "@inflatable-cookie/poodle-svelte";
</script>

<Surface tone="panel" border="subtle" padding="lg" elevated>
  <p>Content in an elevated panel surface.</p>
</Surface>`,
  },

  switch: {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "id", type: "string | undefined", default: "undefined", description: "HTML id attribute for the switch." },
      { name: "checked", type: "boolean | undefined", default: "undefined", description: "Bindable checked state. Leave undefined for uncontrolled mode." },
      { name: "defaultChecked", type: "boolean", default: "false", description: "Initial checked state for uncontrolled mode." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the switch is disabled." },
      { name: "readOnly", type: "boolean", default: "false", description: "Whether the switch is read-only." },
      { name: "label", type: "string | null", default: "null", description: "Label text displayed next to the switch." },
      { name: "leftLabel", type: "string | null", default: "null", description: "Label displayed to the left of the track for dual-label mode." },
      { name: "rightLabel", type: "string | null", default: "null", description: "Label displayed to the right of the track for dual-label mode." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label when no visible label is used." },
      { name: "describedBy", type: "string | null", default: "null", description: "ID of the element describing this switch." },
      { name: "name", type: "string | undefined", default: "undefined", description: "Form field name." },
      { name: "offColor", type: "string | null", default: "null", description: "Optional off-state accent override used for the thumb and muted track tint." },
      { name: "onColor", type: "string | null", default: "null", description: "Optional on-state accent override used for the thumb and active track tint." },
      { name: "leftTone", type: "SwitchTone", default: '"default"', description: "Color tone for the left (off) state. Supports default, primary, success, warning, and danger." },
      { name: "rightTone", type: "SwitchTone", default: '"primary"', description: "Color tone for the right (on) state. Supports default, primary, success, warning, and danger." },
      { name: "onCheckedChange", type: "((checked: boolean) => void) | undefined", default: "undefined", description: "Called when the checked state changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Switch } from "@inflatable-cookie/poodle-svelte";

  let notifications = true;
</script>

<Switch
  label="Enable notifications"
  bind:checked={notifications}
  onColor="#22c55e"
  offColor="#cbd5e1"
/>`,
  },

  table: {
    props: [
      { name: "columns", type: "TableColumn[]", default: "[]", description: "Column definitions for the table." },
      { name: "rows", type: "TableRow[]", default: "[]", description: "Row data to render in the table." },
      { name: "caption", type: "string | null", default: "null", description: "Visible caption for the table." },
      { name: "emptyMessage", type: "string", default: '"No rows available."', description: "Message shown when there are no rows." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the table." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Table } from "@inflatable-cookie/poodle-svelte";

  const columns = [
    { key: "name", label: "Name" },
    { key: "email", label: "Email" },
  ];
  const rows = [
    { name: "Alice", email: "alice@example.com" },
    { name: "Bob", email: "bob@example.com" },
  ];
</script>

<Table {columns} {rows} caption="Team members" />`,
  },

  tabs: {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "string | null", default: "null", description: "Controlled active tab value." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Initial active tab for uncontrolled mode." },
      { name: "items", type: "TabItem[]", default: "[]", description: "Array of tab items to render." },
      { name: "variant", type: "TabVariant", default: '"card"', description: "Visual style variant of the tabs." },
      { name: "activeEdge", type: '"none" | "outline" | "underline"', default: '"none"', description: "Selection edge on the active tab: none draws no edge, outline draws the accent border (the former card selected-border value), underline draws the accent edge along the inline-end side (the former strip indicator)." },
      { name: "activeFill", type: '"none" | "tint" | "solid"', default: '"tint"', description: "Selection treatment on the active tab: none draws no selection fill (the edge and the selected text colour carry selection alone — block + none + underline is the former strip), tint is the accent-tinted fill, solid fills the tab with accent-base and switches the foreground to text-inverse." },
      { name: "bordered", type: "boolean", default: "false", description: "Card variant only: draws the separating border on the list and the outer padding that holds the tabs off it." },
      { name: "orientation", type: "Orientation", default: '"horizontal"', description: "Layout orientation of the tab list." },
      { name: "activationMode", type: "TabActivationMode", default: '"automatic"', description: "Whether tabs activate on focus or on click." },
      { name: "reorderable", type: "boolean", default: "false", description: "Whether tabs can be reordered via drag." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the tab list." },
      { name: "showTooltips", type: "boolean", default: "false", description: "Whether to show tooltips on tab triggers." },
      { name: "historyKey", type: "string | null", default: "null", description: "Optional URL query param key used to preserve the active tab in browser history." },
      { name: "focusOnValueChange", type: '"preserve" | "selected-tab"', default: '"preserve"', description: "Controlled-value focus policy. preserve never moves focus. selected-tab focuses the newly selected enabled tab after render when focus was inside the outgoing selected panel." },
      { name: "onValueChange", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when the active tab changes." },
      { name: "onReorder", type: "((items: string[]) => void) | undefined", default: "undefined", description: "Called when tabs are reordered." },
      { name: "onClose", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when a tab close button is requested." },
      { name: "onDragStart", type: "((value: string, event: DragEvent) => void) | undefined", default: "undefined", description: "Called when a reorderable tab starts dragging." },
      { name: "onDragEnd", type: "((value: string, event: DragEvent) => void) | undefined", default: "undefined", description: "Called when a reorderable tab drag ends." },
    ],
    slots: [
      { name: "children", description: "Snippet for tab panel content. Receives the active tab value." },
      { name: "actions", description: "Snippet rendered alongside the tab list." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Tabs } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { value: "overview", label: "Overview" },
    { value: "settings", label: "Settings", count: 3, separator: true },
  ];
</script>

<Tabs {items} defaultValue="overview" historyKey="tab">
  {#snippet children(activeValue)}
    {#if activeValue === "overview"}
      <p>Overview content here.</p>
    {:else}
      <p>Settings content here.</p>
    {/if}
  {/snippet}
</Tabs>`,
  },

  "text-input": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "id", type: "string", required: true, description: "HTML id attribute for the input." },
      { name: "value", type: "string | null", default: "null", description: "Controlled value of the input." },
      { name: "defaultValue", type: "string", default: '""', description: "Initial value for uncontrolled mode." },
      { name: "placeholder", type: "string | null", default: "null", description: "Placeholder text when empty." },
      { name: "name", type: "string | undefined", default: "undefined", description: "Form field name." },
      { name: "autocomplete", type: "string | undefined", default: "undefined", description: "Native autocomplete attribute." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the input is disabled." },
      { name: "readOnly", type: "boolean", default: "false", description: "Whether the input is read-only." },
      { name: "autofocus", type: "boolean", default: "false", description: "Web-only native autofocus attribute. Falsy omits the attribute; excluded from TextInputSpec." },
      { name: "required", type: "boolean", default: "false", description: "Whether the native input is required." },
      { name: "pattern", type: "string | undefined", default: "undefined", description: "Native input pattern attribute." },
      { name: "spellcheck", type: "boolean | undefined", default: "undefined", description: "Native spellcheck attribute." },
      { name: "autocapitalize", type: "string | undefined", default: "undefined", description: "Native autocapitalize attribute." },
      { name: "autocorrect", type: '"on" | "off" | undefined', default: "undefined", description: "Native autocorrection attribute." },
      { name: "enterKeyHint", type: '"enter" | "done" | "go" | "next" | "previous" | "search" | "send" | null', default: "null", description: "Native enterkeyhint attribute." },
      { name: "debounce", type: "number | null", default: "null", description: "Delay valueChange emission while typing." },
      { name: "validate", type: "InputValidator | undefined", default: "undefined", description: "App-owned validation function for sync or async checks." },
      { name: "validationContext", type: "unknown", default: "undefined", description: "Opaque context passed to validate." },
      { name: "validationDebounce", type: "number", default: "300", description: "Delay before validation runs while typing." },
      { name: "validateOnBlur", type: "boolean", default: "true", description: "Whether blur triggers immediate validation." },
      { name: "showValidationStatus", type: "boolean", default: "true", description: "Whether built-in validation status chrome is shown." },
      { name: "validationState", type: "ValidationState", default: '"none"', description: "Current validation state." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the input." },
      { name: "describedBy", type: "string | null", default: "null", description: "ID of the element describing this input." },
      { name: "inputMode", type: "string | null", default: "null", description: "Hint for virtual keyboard type." },
      { name: "type", type: 'HTMLInputElement["type"] | "multiline"', default: '"text"', description: "HTML input type attribute. Use \"multiline\" for multi-line textarea mode." },
      { name: "rows", type: "number | null", default: "null", description: "Number of visible text rows. When > 1 and type is not explicitly set, auto-switches to multiline mode." },
      { name: "resize", type: '"vertical" | "horizontal" | "both" | "none"', default: '"vertical"', description: "Resize behaviour for multiline mode." },
      { name: "prefix", type: "string | null", default: "null", description: "Static prefix text shown inside the input." },
      { name: "suffix", type: "string | null", default: "null", description: "Static suffix text shown inside the input." },
      { name: "maxLength", type: "number | null", default: "null", description: "Maximum character length." },
      { name: "showCharCount", type: "boolean", default: "false", description: "Whether to display a character count." },
      { name: "showClearButton", type: "boolean", default: "true", description: "When type=\"search\", whether to show the clear button when the input has a value. Only applies to search type." },
    ],
    slots: [
      { name: "leading", description: "Content rendered before the input (e.g. icon). When type=\"search\" and no leading slot is provided, a search icon is rendered automatically." },
      { name: "trailing", description: "Content rendered after the input (e.g. icon)." },
    ],
    events: [
      { name: "valueChange", payload: "{ value: string }", description: "Fires when the input value changes." },
      { name: "validationChange", payload: '{ status: InputValidationStatus; valid: boolean; message: string }', description: "Fires when built-in validation state changes." },
      { name: "submit", payload: "{ value: string }", description: "Fires on Enter key press." },
      { name: "cancel", payload: "void", description: "Fires when editing is cancelled." },
      { name: "clear", payload: "void", description: "Fires when the search clear button is clicked (type=\"search\" only)." },
      { name: "focus", payload: "FocusEvent", description: "Fires when the input receives focus." },
      { name: "blur", payload: "FocusEvent", description: "Fires when the input loses focus." },
    ],
    usage: `<script lang="ts">
  import { TextInput } from "@inflatable-cookie/poodle-svelte";

  let email = "";
  let emailInput: TextInput | undefined;
  async function validateEmail(value: string) {
    return value.includes("@")
      ? { valid: true }
      : { valid: false, message: "Enter a valid email address." };
  }
</script>

<TextInput
  bind:this={emailInput}
  id="email"
  bind:value={email}
  placeholder="you@example.com"
  type="email"
  autocomplete="email"
  autofocus
  validate={validateEmail}
/>

<button onclick={() => emailInput?.focus()}>Focus email</button>`,
  },

  "time-ago": {
    props: [
      { name: "datetime", type: "Date | string | number", required: true, description: "The date/time to display relative to now." },
      { name: "live", type: "boolean", default: "true", description: "Whether the display updates automatically." },
      { name: "interval", type: "number", default: "30000", description: "Update interval in milliseconds when live." },
      { name: "short", type: "boolean", default: "true", description: "Use short format (e.g. 5m ago) instead of long format (e.g. 5 minutes ago)." },
      { name: "futureFormat", type: '"in" | "from-now"', default: '"in"', description: "Render future times as in 5m or 5m from now to fit surrounding copy." },
      { name: "futurePrefix", type: "string | null", default: "null", description: "Optional phrase before future output, such as ends in 5m." },
      { name: "pastPrefix", type: "string | null", default: "null", description: "Optional phrase before past output, such as ended 5m ago." },
      { name: "tooltipFormat", type: '"full" | "date" | "datetime"', default: '"datetime"', description: "Format for the native title tooltip showing the absolute date." },
      { name: "timezone", type: "string | null", default: "null", description: "IANA timezone override for the absolute date tooltip (e.g. America/New_York)." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label override." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { TimeAgo } from "@inflatable-cookie/poodle-svelte";
</script>

<TimeAgo datetime={new Date("2026-03-20T12:00:00Z")} live />`,
  },

  "time-input": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "id", type: "string | null", default: "null", description: "HTML id attribute for the input." },
      { name: "value", type: "string | null | undefined", default: "undefined", description: "Bindable time value (e.g. \"14:30\"). Leave undefined for uncontrolled mode." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Initial time value for uncontrolled mode." },
      { name: "min", type: "string | null", default: "null", description: "Minimum allowed time." },
      { name: "max", type: "string | null", default: "null", description: "Maximum allowed time." },
      { name: "step", type: "number", default: "60", description: "Step interval in seconds." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the input is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the time input." },
      { name: "describedBy", type: "string | null", default: "null", description: "ID of the element describing this input." },
      { name: "onValueChange", type: "((value: string | null) => void) | undefined", default: "undefined", description: "Called when the time value changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { TimeInput } from "@inflatable-cookie/poodle-svelte";

  let time = "09:00";
</script>

<TimeInput id="start-time" bind:value={time} min="08:00" max="18:00" step={60} />`,
  },

  "theme-select": {
    props: [
      { name: "themes", type: "ThemeOption[]", default: "controller list", description: "Theme catalogue (value, label, swatch). Falls back to the theme controller's list, then empty. Use themeOptions() from @inflatable-cookie/poodle-core/tokens for the full Poodle set." },
      { name: "value", type: "string", default: "controller / uncontrolled", description: "Controlled current theme value. Omit to use the theme controller (if present) or internal state." },
      { name: "columns", type: "number", default: "3", description: "Swatch-tile columns in the popover grid." },
      { name: "showLabel", type: "boolean", default: "true", description: "Show the current theme name in the trigger." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "ariaLabel", type: "string", default: '"Theme"', description: "Accessible label for the theme control." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the theme control is disabled." },
    ],
    slots: [],
    events: [
      { name: "onChange", payload: "(value: string) => void", description: "Called when a theme is selected (fires alongside the controlled value / controller update)." },
    ],
    usage: `<script lang="ts">
  // With the modular controller — reads all Poodle themes, applies + persists.
  import { ThemeSelect, createThemeController } from "@inflatable-cookie/poodle-svelte";
  import "@inflatable-cookie/poodle-core/tokens/themes.css"; // load every theme layer

  createThemeController(); // in a root component; ThemeSelect auto-wires
</script>

<ThemeSelect />

<!-- Standalone (no controller): -->
<!-- <ThemeSelect themes={themeOptions()} value={theme} onChange={(v) => (theme = v)} /> -->`,
  },

  "time-zone-select": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "id", type: "string | undefined", default: "undefined", description: "HTML id attribute for the select." },
      { name: "value", type: "string | null | undefined", default: "undefined", description: "Bindable selected time zone. Leave undefined for uncontrolled mode." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Initial time zone for uncontrolled mode." },
      { name: "placeholder", type: "string | null", default: '"Select time zone"', description: "Placeholder text when no value is selected." },
      { name: "options", type: "TimeZoneOption[]", default: "[]", description: "Available time zone options." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the select is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the select." },
      { name: "describedBy", type: "string | null", default: "null", description: "ID of the element describing this select." },
      { name: "name", type: "string | undefined", default: "undefined", description: "Form field name." },
      { name: "onValueChange", type: "((value: string) => void) | undefined", default: "undefined", description: "Called when the selected time zone changes." },
      { name: "onQueryChange", type: "((query: string) => void) | undefined", default: "undefined", description: "Called when the search query changes." },
      { name: "onOpenChange", type: "((open: boolean) => void) | undefined", default: "undefined", description: "Called when the dropdown opens or closes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { TimeZoneSelect } from "@inflatable-cookie/poodle-svelte";

  let tz = "America/New_York";
</script>

<TimeZoneSelect id="tz" value={tz} placeholder="Select time zone" onValueChange={(value) => (tz = value)} />`,
  },

  "toast-stack": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "items", type: "ToastItem[]", default: "[]", description: "Array of toast notification items." },
      { name: "ariaLabel", type: "string", default: '"Notifications"', description: "Accessible label for the toast region." },
    ],
    slots: [],
    events: [
      { name: "onDismiss", payload: "(id: string) => void", description: "Called when a toast is dismissed." },
      { name: "onAction", payload: "(id: string) => void", description: "Called when a toast action button is clicked." },
    ],
    usage: `<script lang="ts">
  import { ToastStack } from "@inflatable-cookie/poodle-svelte";

  let toasts = [
    { id: "1", title: "Saved", description: "Your changes have been saved." },
  ];
</script>

<ToastStack items={toasts} onDismiss={(id) => { toasts = toasts.filter(t => t.id !== id); }} />`,
  },

  "toast-host": {
    props: [
      { name: "store", type: "ToastHostStore", description: "Store with readable toast items and dismiss(id) wiring." },
      { name: "autoDismissMs", type: "number", default: "6000", description: "Auto-dismiss delay for non-sticky toasts. Set to 0 or less to disable timers." },
      { name: "stickyTones", type: "ToastTone[]", default: '["danger"]', description: "Toast tones that should stay visible until explicitly dismissed." },
      { name: "placement", type: '"bottom-end" | "bottom-start" | "top-end" | "top-start"', default: '"bottom-end"', description: "Viewport placement for the toast host." },
      { name: "ariaLabel", type: "string", default: '"Notifications"', description: "Accessible label forwarded to the internal toast stack." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override forwarded to the internal toast stack." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset forwarded to the internal toast stack." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override forwarded to the internal toast stack." },
      { name: "onAction", type: "((id: string) => void) | null", default: "null", description: "Optional callback when a toast action button is activated." },
      { name: "onDismiss", type: "((id: string) => void) | null", default: "null", description: "Optional callback after a toast is dismissed from the backing store." },
    ],
    slots: [],
    events: [
      { name: "onDismiss", payload: "(id: string) => void", description: "Called after the host dismisses a toast from the backing store." },
      { name: "onAction", payload: "(id: string) => void", description: "Called when a toast action button is clicked." },
    ],
    usage: `<script lang="ts">
  import { writable } from "svelte/store";
  import { ToastHost, type ToastHostStoreItem } from "@inflatable-cookie/poodle-svelte";

  const toasts = writable<ToastHostStoreItem[]>([
    { id: "1", variant: "success", title: "Saved", message: "Your settings were updated." },
    { id: "2", variant: "error", message: "Publishing failed." },
  ]);

  const store = {
    toasts,
    dismiss(id: string) {
      toasts.update((items) => items.filter((item) => item.id !== id));
    }
  };
</script>

<ToastHost {store} />`,
  },

  "toggle-group": {
    props: [
      { name: "value", type: "string | string[] | null | undefined", default: "undefined", description: "Bindable selected value(s). Leave undefined for uncontrolled mode." },
      { name: "defaultValue", type: "string | string[] | null", default: "null", description: "Initial selected value(s) for uncontrolled mode." },
      { name: "options", type: "ToggleGroupOption[]", default: "[]", description: "Array of toggle options." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: '"compact" | "default" | "comfortable" | null', default: "null", description: "Explicit density override for group gap and item padding." },
      { name: "selectionMode", type: '"single" | "multiple"', default: '"single"', description: "Whether one or many toggles can be active." },
      { name: "allowDeactivation", type: "boolean", default: "false", description: "Whether selecting the active single-mode item clears the value." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the entire group is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the toggle group." },
      { name: "onValueChange", type: "((value: string | string[] | null) => void) | undefined", default: "undefined", description: "Called when the selected value(s) change." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { ToggleGroup } from "@inflatable-cookie/poodle-svelte";

  const options = [
    { value: "left", label: "Left" },
    { value: "center", label: "Center" },
    { value: "right", label: "Right" },
  ];
</script>

<ToggleGroup {options} defaultValue="left" ariaLabel="Text alignment" onValueChange={(value) => console.log(value)} />`,
  },

  toolbar: {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"chrome"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "orientation", type: "Orientation", default: '"horizontal"', description: "Layout orientation of the toolbar." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the toolbar." },
    ],
    slots: [
      { name: "children", description: "Snippet for toolbar items (buttons, separators, etc.)." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Toolbar } from "@inflatable-cookie/poodle-svelte";
  import { Button } from "@inflatable-cookie/poodle-svelte";
</script>

<Toolbar ariaLabel="Formatting">
  <Button variant="ghost">Bold</Button>
  <Button variant="ghost">Italic</Button>
</Toolbar>`,
  },

  tooltip: {
    props: [
      { name: "content", type: "string", required: true, description: "Text content displayed in the tooltip." },
      { name: "open", type: "boolean | null", default: "null", description: "Controlled open state." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "delayMs", type: "number", default: "300", description: "Delay in milliseconds before the tooltip appears." },
      { name: "placement", type: "OverlayPlacement", default: '"top"', description: "Preferred placement of the tooltip." },
    ],
    slots: [
      { name: "children", description: "Trigger element the tooltip is anchored to." },
    ],
    events: [
      { name: "onOpenChange", payload: "(open: boolean) => void", description: "Called when the tooltip open state changes." },
    ],
    usage: `<script lang="ts">
  import { Tooltip } from "@inflatable-cookie/poodle-svelte";
  import { Button } from "@inflatable-cookie/poodle-svelte";
</script>

<Tooltip content="Save your work" placement="top" onOpenChange={(open) => console.log(open)}>
  <Button>Save</Button>
</Tooltip>`,
  },

  "tri-state-switch": {
    props: [
      { name: "value", type: "TriStateValue", default: '"default"', description: "Current tri-state value." },
      { name: "options", type: "Record<TriStateValue, string>", default: '{ excluded: "Exclude", default: "Default", included: "Include" }', description: "Labels for each state." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: '"compact" | "default" | "comfortable" | null', default: "null", description: "Explicit density override for track inset and segment padding." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the switch is disabled." },
      { name: "ariaLabel", type: "string", required: true, description: "Accessible label for the switch." },
      { name: "excludedColor", type: "string | null", default: "null", description: "Optional color override for the selected excluded state." },
      { name: "defaultColor", type: "string | null", default: "null", description: "Optional color override for the selected default state." },
      { name: "includedColor", type: "string | null", default: "null", description: "Optional color override for the selected included state." },
      { name: "onValueChange", type: "((value: TriStateValue) => void) | undefined", default: "undefined", description: "Called when the tri-state value changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { TriStateSwitch } from "@inflatable-cookie/poodle-svelte";

  let filter = "default";
</script>

<TriStateSwitch value={filter} ariaLabel="Include archived items" excludedColor="#ef4444" includedColor="#22c55e" onValueChange={(value) => (filter = value)} />`,
  },

  "motion-policy-provider": {
    props: [
      { name: "policy", type: "MotionPolicy", default: '"full"', description: "Requested local restriction: full, reduced, or frozen. Nesting can only tighten." },
    ],
    slots: [
      { name: "children", description: "Snippet for descendants built under the effective policy." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { MotionPolicyProvider, Skeleton, Spinner } from "@inflatable-cookie/poodle-svelte";
</script>

<MotionPolicyProvider policy="reduced">
  <Skeleton />
  <Spinner />
</MotionPolicyProvider>`,
  },

  "ui-presentation-provider": {
    props: [
      { name: "density", type: "ControlDensity", default: '"default"', description: "Density applied to all descendant components. Supports compact, default, and comfortable." },
      { name: "sizeScale", type: "ControlSize", default: '"md"', description: "Base size scale applied to all descendant components. Supports xs, sm, md, lg, and xl." },
    ],
    slots: [
      { name: "children", description: "Snippet for child content that inherits the presentation settings." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { UiPresentationProvider, Button, Select } from "@inflatable-cookie/poodle-svelte";
</script>

<UiPresentationProvider density="compact" sizeScale="sm">
  <Button>Compact small button</Button>
  <Select id="demo" options={[{ value: "a", label: "Alpha" }]} />
</UiPresentationProvider>`,
  },

  "video-player": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "src", type: "string", required: true, description: "URL of the video file to play." },
      { name: "poster", type: "string | null", default: "null", description: "URL of the poster image shown before playback." },
      { name: "aspectRatio", type: "number", default: "16/9", description: "Aspect ratio of the video player." },
      { name: "ariaLabel", type: "string", default: '"Video player"', description: "Accessible label for the player." },
      { name: "showCaptions", type: "boolean", default: "false", description: "Whether captions are displayed by default." },
      { name: "captionsSrc", type: "string | null", default: "null", description: "URL of the captions/subtitles file." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { VideoPlayer } from "@inflatable-cookie/poodle-svelte";
</script>

<VideoPlayer src="/videos/intro.mp4" poster="/images/poster.jpg" showCaptions />`,
  },

  "date-time-zone-picker": {
    props: [
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override. Supports xs, sm, md, lg, and xl." },
      { name: "sizeRole", type: '"chrome" | "control" | "prominent"', default: '"control"', description: "Semantic size offset relative to the inherited presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Supports compact, default, and comfortable." },
      { name: "value", type: "ZonedDateTimeValue | null", default: "null", description: "Selected date/time/zone value. When supplied, the host owns updates through onValueChange." },
      { name: "defaultValue", type: "ZonedDateTimeValue", default: '{ date: null, time: null, timeZone: null }', description: "Initial value for uncontrolled mode." },
      { name: "open", type: "boolean | null", default: "null", description: "Picker visibility. When supplied, the host owns updates through onOpenChange." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial open state for uncontrolled mode." },
      { name: "placeholder", type: "string", default: '"Select date, time, and zone"', description: "Placeholder text when no value is selected." },
      { name: "weekStartsOn", type: "CalendarWeekStart", default: '"monday"', description: "First day of the week in the calendar." },
      { name: "locale", type: "string", default: '"en-US"', description: "Locale for date formatting." },
      { name: "timeZoneOptions", type: "TimeZoneOption[]", default: "[]", description: "Available time zone options." },
      { name: "disabled", type: "boolean", default: "false", description: "Whether the picker is disabled." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the picker." },
      { name: "onValueChange", type: "((value: ZonedDateTimeValue) => void) | undefined", default: "undefined", description: "Called when the date/time/zone value changes." },
      { name: "onOpenChange", type: "((open: boolean) => void) | undefined", default: "undefined", description: "Called when the picker opens or closes." },
    ],
    slots: [
      { name: "default", description: "Custom trigger content for the picker." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { DateTimeZonePicker } from "@inflatable-cookie/poodle-svelte";

  let meeting = { date: null, time: null, timeZone: "America/New_York" };
</script>

<DateTimeZonePicker
  value={meeting}
  onValueChange={(nextValue) => (meeting = nextValue)}
  placeholder="Pick date, time & zone"
/>`,
  },

  avatar: {
    props: [
      { name: "src", type: "string | null", default: "null", description: "Image URL for the avatar." },
      { name: "alt", type: "string | null", default: "null", description: "Image alt text and fallback accessible label." },
      { name: "initials", type: "string | null", default: "null", description: "Fallback initials, trimmed to three uppercase characters." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label override for initials fallback." },
      { name: "decorative", type: "boolean", default: "false", description: "Hides the avatar from assistive technology when adjacent copy already names the subject." },
      { name: "size", type: '"xs" | "sm" | "md" | "lg" | "xl"', default: '"md"', description: "Avatar square size." },
      { name: "shape", type: '"circle" | "rounded"', default: '"circle"', description: "Avatar outline shape." },
      { name: "tone", type: '"neutral" | "accent"', default: '"neutral"', description: "Fallback background tone." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { Avatar } from "@inflatable-cookie/poodle-svelte";
</script>

<Avatar initials="TA" ariaLabel="Tom Adams" tone="accent" />`,
  },

  "debug-dialog": {
    props: [
      { name: "value", type: "unknown | null", default: "null", description: "Debug data to serialize. The component is hidden when value is null or undefined." },
      { name: "title", type: "string", default: '"Debug data"', description: "Dialog title." },
      { name: "triggerLabel", type: "string", default: '"View debug data"', description: "Trigger button label." },
      { name: "maxHeight", type: "string", default: '"min(60vh, 32rem)"', description: "Maximum height for the JSON code block." },
      { name: "triggerVariant", type: "ButtonVariant", default: '"ghost"', description: "Button variant for the trigger." },
      { name: "triggerSize", type: "ControlSize | null", default: '"sm"', description: "Button size for the trigger." },
      { name: "showCloseButton", type: "boolean", default: "true", description: "Whether the dialog shows a close button." },
      { name: "closeLabel", type: "string", default: '"Close debug dialog"', description: "Accessible label for the close button." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { DebugDialog } from "@inflatable-cookie/poodle-svelte";
</script>

<DebugDialog value={{ id: "asset_42", status: "ready" }} title="Asset payload" />`,
  },

  "detail-section-group": {
    props: [
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override. Inherits presentation density when null." },
      { name: "layout", type: '"grid" | "stack"', default: '"grid"', description: "Responsive grid or forced single-column stack." },
      { name: "minColumnWidth", type: "string", default: '"14rem"', description: "Minimum width for each section column." },
      { name: "itemMinColumnWidth", type: "string", default: '"12rem"', description: "Forwarded to descendant DetailSection item layout." },
      { name: "maxColumns", type: "2 | 3 | 4 | 5", default: "4", description: "Maximum column cap for grid layout." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the grouping region." },
    ],
    slots: [
      { name: "children", description: "DetailSection blocks or equivalent peer section content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { DetailSectionGroup, DetailSection, DetailItem } from "@inflatable-cookie/poodle-svelte";
</script>

<DetailSectionGroup ariaLabel="Project metadata">
  <DetailSection title="General">
    <DetailItem label="Owner" value="Platform" />
  </DetailSection>
</DetailSectionGroup>`,
  },

  "error-boundary": {
    props: [
      { name: "children", type: "Snippet", required: true, description: "Child content rendered inside the Svelte boundary." },
      { name: "title", type: "string", default: '"Something went wrong"', description: "Fallback title shown after a child render error." },
      { name: "retryLabel", type: "string", default: '"Try again"', description: "Label for the retry/reset button." },
    ],
    slots: [
      { name: "children", description: "Content protected by the boundary." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { ErrorBoundary } from "@inflatable-cookie/poodle-svelte";
</script>

<ErrorBoundary title="Panel failed">
  <ExpensivePanel />
</ErrorBoundary>`,
  },

  "inline-list-section": {
    props: [
      { name: "title", type: "string", required: true, description: "Visible compact section title." },
      { name: "items", type: "T[]", required: true, description: "Items rendered into the list." },
      { name: "item", type: "Snippet<[T]>", required: true, description: "Row renderer snippet for each item." },
      { name: "actions", type: "Snippet | undefined", default: "undefined", description: "Optional header actions snippet." },
      { name: "emptyMessage", type: "string | null", default: '"No items yet."', description: "Inline empty message. Hidden when null." },
      { name: "count", type: "number | string | null", default: "null", description: "Optional compact count pill beside the title." },
      { name: "framed", type: "boolean", default: "true", description: "Wraps the section in Card chrome when true." },
    ],
    slots: [
      { name: "actions", description: "Optional header action controls." },
      { name: "item", description: "Required item row renderer. Receives the current item." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { InlineListSection, Text } from "@inflatable-cookie/poodle-svelte";

  const versions = [{ name: "Version 1" }];
</script>

<InlineListSection title="Versions" items={versions}>
  {#snippet item(version)}
    <Text as="span">{version.name}</Text>
  {/snippet}
</InlineListSection>`,
  },

  "list-grid": {
    props: [
      { name: "variant", type: '"default" | "compact"', default: '"default"', description: "Compact forces a single-column stack with tighter gap." },
      { name: "minItemWidth", type: "number | string | null", default: "null", description: "Minimum item width. Numbers are treated as em values." },
      { name: "maxColumns", type: "number | null", default: "3", description: "Maximum column cap. Null removes the cap." },
      { name: "gap", type: "number | string | null", default: "null", description: "Grid gap. Numbers are treated as px values." },
      { name: "class", type: "string", default: '""', description: "Additional class names for the root element." },
      { name: "actions", type: "Snippet | undefined", default: "undefined", description: "Optional header actions row." },
      { name: "children", type: "Snippet | undefined", default: "undefined", description: "Grid item content." },
    ],
    slots: [
      { name: "actions", description: "Optional header actions." },
      { name: "children", description: "Grid items." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { ListGrid, Surface } from "@inflatable-cookie/poodle-svelte";
</script>

<ListGrid minItemWidth={16}>
  {#snippet children()}
    <Surface padding="md">Item</Surface>
  {/snippet}
</ListGrid>`,
  },

  listbox: {
    props: [
      { name: "items", type: "ListboxItem[]", default: "[]", description: "Stable option records with value, accessible label, and optional disabled flag." },
      { name: "selectionMode", type: '"single" | "multiple"', default: '"single"', description: "Select one option or several." },
      { name: "value", type: "string | null | undefined", default: "undefined", description: "Controlled selection in single mode." },
      { name: "values", type: "string[] | undefined", default: "undefined", description: "Controlled selection in multiple mode." },
      { name: "defaultValue", type: "string | null", default: "null", description: "Initial uncontrolled selection in single mode." },
      { name: "defaultValues", type: "string[]", default: "[]", description: "Initial uncontrolled selection in multiple mode." },
      { name: "orientation", type: '"vertical" | "horizontal"', default: '"vertical"', description: "Sets the one-dimensional arrow-key axis." },
      { name: "disabled", type: "boolean", default: "false", description: "Disables the entire listbox." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible name for the listbox." },
      { name: "ariaLabelledby", type: "string | null", default: "null", description: "ID of a visible listbox label." },
      { name: "onValueChange", type: "((value: string) => void) | undefined", default: "undefined", description: "Selection request in single mode." },
      { name: "onValuesChange", type: "((values: string[]) => void) | undefined", default: "undefined", description: "Selection request in multiple mode." },
      { name: "onActivate", type: "((value: string) => void) | undefined", default: "undefined", description: "Called by Enter or double-click on an enabled option." },
      { name: "children", type: "Snippet<[item, selected, focused]> | undefined", default: "undefined", description: "Host-rendered option content; interactive descendants are not allowed." },
    ],
    slots: [
      { name: "children", description: "Receives each item, its selected state, and its focused state." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Listbox, type ListboxItem } from "@inflatable-cookie/poodle-svelte";

  const items: ListboxItem[] = [
    { value: "mix-a", label: "Mix A" },
    { value: "mix-b", label: "Mix B" },
  ];
</script>

<Listbox {items} selectionMode="multiple" ariaLabel="Saved mixes" onValuesChange={saveSelection}>
  {#snippet children(item, selected, focused)}
    <div data-selected={selected} data-focused={focused}>{item.label}</div>
  {/snippet}
</Listbox>`,
  },

  text: {
    props: [
      { name: "as", type: '"p" | "span" | "div"', default: '"p"', description: "Rendered element." },
      { name: "tone", type: '"default" | "secondary" | "muted" | "success" | "danger" | "warning"', default: '"default"', description: "Text color role." },
      { name: "size", type: '"xs" | "sm" | "md"', default: '"md"', description: "Text size." },
      { name: "weight", type: '"normal" | "medium" | "semibold" | "bold"', default: '"normal"', description: "Font weight." },
      { name: "leading", type: '"normal" | "relaxed"', default: '"normal"', description: "Line-height preset." },
      { name: "spacing", type: '"none" | "compact"', default: '"none"', description: "Compact child spacing mode." },
      { name: "clamp", type: '"none" | 1 | 2 | 3', default: '"none"', description: "Optional line clamp." },
    ],
    slots: [
      { name: "children", description: "Text or inline content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Text } from "@inflatable-cookie/poodle-svelte";
</script>

<Text tone="secondary" size="sm">Supporting copy.</Text>`,
  },

  "text-link": {
    props: [
      { name: "href", type: "string | null", default: "null", description: "Link destination. Renders an anchor when present and enabled." },
      { name: "target", type: "string | null", default: "null", description: "Anchor target." },
      { name: "rel", type: "string | null", default: "null", description: "Anchor rel attribute." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label override." },
      { name: "disabled", type: "boolean", default: "false", description: "Disables activation and renders the button path." },
      { name: "tone", type: '"accent" | "inherit" | "secondary"', default: '"accent"', description: "Inline link tone." },
      { name: "className", type: "string", default: '""', description: "Additional class names appended to the root." },
      { name: "onClick", type: "((event: MouseEvent) => void) | null", default: "null", description: "Called for enabled activation." },
    ],
    slots: [
      { name: "children", description: "Inline link content." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { Text, TextLink } from "@inflatable-cookie/poodle-svelte";
</script>

<Text>
  Read the <TextLink href="/docs">docs</TextLink>.
</Text>`,
  },

  "token-input": {
    props: [
      { name: "id", type: "string", default: '""', description: "Input id for label association." },
      { name: "values", type: "string[]", default: "[]", description: "Bindable committed token values." },
      { name: "name", type: "string | undefined", default: "undefined", description: "Emits one hidden input per token when set." },
      { name: "placeholder", type: "string | null", default: "null", description: "Placeholder for the draft input." },
      { name: "disabled", type: "boolean", default: "false", description: "Disables entry and token removal." },
      { name: "readOnly", type: "boolean", default: "false", description: "Keeps values visible but blocks editing and removal." },
      { name: "required", type: "boolean", default: "false", description: "Forwarded to the live text input." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the live input." },
      { name: "describedBy", type: "string | null", default: "null", description: "aria-describedby value for the live input." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when size is inherited." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "separators", type: "string[]", default: '[","]', description: "Characters that commit draft tokens." },
      { name: "dedupe", type: "boolean", default: "true", description: "Prevents duplicate committed values." },
      { name: "commitOnBlur", type: "boolean", default: "true", description: "Commits the current draft when focus leaves." },
      { name: "maxLength", type: "number | null", default: "null", description: "Maximum draft input length." },
      { name: "onValuesChange", type: "((values: string[]) => void) | undefined", default: "undefined", description: "Called whenever committed tokens change." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { TokenInput } from "@inflatable-cookie/poodle-svelte";

  let tags = ["draft"];
</script>

<TokenInput bind:values={tags} placeholder="Type a tag..." />`,
  },

  "message-center": {
    props: [
      { name: "items", type: "MessageCenterItem[]", default: "[]", description: "Caller-owned durable message archive." },
      { name: "open", type: "boolean | null", default: "null", description: "Controlled open state." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial uncontrolled open state." },
      { name: "title", type: "string", default: '"Notifications"', description: "Surface heading and default accessible label." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible surface label override." },
      { name: "triggerLabel", type: "string | null", default: "null", description: "Trigger label override; otherwise includes unread count." },
      { name: "triggerIcon", type: "IconProp", default: '"bell"', description: "IconButton trigger glyph." },
      { name: "placement", type: "OverlayPlacement", default: '"bottom-end"', description: "Popover placement hint." },
      { name: "emptyTitle", type: "string", default: '"No messages"', description: "Empty-state heading." },
      { name: "emptyMessage", type: "string", default: '"New messages will appear here."', description: "Empty-state copy." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"chrome"', description: "Semantic size role used when inheriting presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "onOpenChange", type: "((open: boolean) => void) | null", default: "null", description: "Open-state request callback." },
      { name: "onItemSelect", type: "((id: string) => void) | null", default: "null", description: "Makes message bodies actionable." },
      { name: "onReadChange", type: "((id: string, read: boolean) => void) | null", default: "null", description: "Requests one item's next read state." },
      { name: "onRemove", type: "((id: string) => void) | null", default: "null", description: "Requests item removal." },
      { name: "onMarkAllRead", type: "(() => void) | null", default: "null", description: "Adds the mark-all-read header action." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { MessageCenter, type MessageCenterItem } from "@inflatable-cookie/poodle-svelte";

  let items: MessageCenterItem[] = [
    { id: "render", title: "Render complete", message: "Preview is ready.", read: false, tone: "success" },
  ];
</script>

<MessageCenter
  {items}
  onReadChange={(id, read) => items = items.map((item) => item.id === id ? { ...item, read } : item)}
  onRemove={(id) => items = items.filter((item) => item.id !== id)}
/>`,
  },

  "history-center": {
    props: [
      { name: "pages", type: "HistoryPathPage[] | null", default: "null", description: "Root path pages in fetch order (newest page first). null disables the list: no rows render and every row event is inert." },
      { name: "canUndo", type: "boolean", default: "false", description: "Enables the undo trigger." },
      { name: "canRedo", type: "boolean", default: "false", description: "Enables the redo trigger." },
      { name: "busy", type: "boolean", default: "false", description: "Disables undo and redo while an authority operation runs." },
      { name: "status", type: "HistoryStatus", default: '"idle"', description: "Source status; loading shows a spinner row, failed shows statusMessage." },
      { name: "statusMessage", type: "string | null", default: "null", description: "Copy for the failed status row." },
      { name: "rejection", type: "HistoryCenterRejectionCode | null", default: "null", description: "A rejection code the host's bridge mapped from the protocol; the component owns the display copy. null clears the notice." },
      { name: "continuationsResult", type: "{ entryId: string; continuations: HistoryContinuation[] } | null", default: "null", description: "Host op 1 result: the continuations at an anchor, fed back after onLoadContinuations." },
      { name: "runResult", type: "{ fromEntryId: string; pages: HistoryPathPage[] } | null", default: "null", description: "Host op 2 result: a continuation run's pages, fed back after onLoadContinuationRun." },
      { name: "maxBranchNameBytes", type: "number", default: "256", description: "Client-side affordance only; caps inline rename input length." },
      { name: "open", type: "boolean | null", default: "null", description: "Controlled open state; bindable." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial uncontrolled open state." },
      { name: "placement", type: "OverlayPlacement", default: '"bottom-end"', description: "Popover placement hint." },
      { name: "undoLabel", type: "string", default: '"Undo"', description: "Undo trigger accessible name and tooltip." },
      { name: "redoLabel", type: "string", default: '"Redo"', description: "Redo trigger accessible name and tooltip." },
      { name: "listLabel", type: "string", default: '"History"', description: "List trigger accessible name, tooltip, and list region label." },
      { name: "title", type: "string", default: '"History"', description: "Surface heading and default accessible label." },
      { name: "emptyMessage", type: "string", default: '"No history entries yet."', description: "Empty-state copy." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Overrides the surface label." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"chrome"', description: "Semantic size role used when inheriting presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "onUndo", type: "(() => void) | null", default: "null", description: "Undo command; the host owns what undo does." },
      { name: "onRedo", type: "(() => void) | null", default: "null", description: "Redo command; the host owns what redo does." },
      { name: "onOpenChange", type: "((open: boolean) => void) | null", default: "null", description: "Open-state request callback." },
      { name: "onNavigateEntry", type: "((branchId: string | null, entryId: string) => void) | null", default: "null", description: "Entry activation; always the entry actually clicked, on the branch that owns its run (null on the spine — the host's own branch)." },
      { name: "onRenameBranch", type: "((branchId: string, name: string) => void) | null", default: "null", description: "Committed inline branch rename." },
      { name: "onLoadContinuations", type: "((entryId: string) => void) | null", default: "null", description: "Host op 1: load the continuations at the anchor entry." },
      { name: "onLoadContinuationRun", type: "((fromEntryId: string) => void) | null", default: "null", description: "Host op 2: load the run starting at the fork's first entry." },
      { name: "onCheckoutContinuation", type: "((entryId: string) => void) | null", default: "null", description: "Host op 3: checkout the picked continuation — the selected fork becomes the primary history." },
      { name: "onDeleteContinuation", type: "((entryId: string) => void) | null", default: "null", description: "Host op 4 (opt-in): delete the selected fork. The delete IconButton renders only when this callback is supplied." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { HistoryCenter, type HistoryPathPage } from "@inflatable-cookie/poodle-svelte";

  let pages: HistoryPathPage[] = [
    {
      entries: [
        { id: "mix-1", label: "Committed mix 1", position: "past", continuationCount: 0 },
        { id: "fork", label: "Fork point", position: "past", continuationCount: 1 },
        { id: "draft", label: "Current draft", position: "current", continuationCount: 0 },
      ],
      offset: 0,
      precedingContinuationCount: 1,
      truncatedBefore: false,
      truncatedAfter: false,
    },
  ];
</script>

<HistoryCenter
  {pages}
  canUndo
  canRedo
  onNavigateEntry={(branchId, entryId) => console.log("navigate", branchId, entryId)}
/>`,
  },

  "update-status": {
    props: [
      { name: "status", type: "UpdateControllerStatus", default: '{ kind: "idle" }', description: "The check lifecycle: idle, loading, ready, or failed." },
      { name: "availability", type: "UpdateAvailabilityProjection | undefined", default: "undefined", description: "The resolved availability, when the check is ready." },
      { name: "progress", type: "UpdateProgressProjection | undefined", default: "undefined", description: "Install progress; non-idle progress supersedes the availability line." },
      { name: "channel", type: "Channel | undefined", default: "undefined", description: "The channel the install follows." },
      { name: "installedVersion", type: "string | undefined", default: "undefined", description: "The running version." },
      { name: "deferral", type: "UpdateDeferral | undefined", default: "undefined", description: "A postponed install and its reason, rendered neutrally." },
      { name: "lastRejection", type: "UpdateRejectionCode | undefined", default: "undefined", description: "The last rejection code; the only fault, in danger styling." },
      { name: "aheadOfChannel", type: "UpdateAheadOfChannel | undefined", default: "undefined", description: "Preferred source for the ahead-of-channel message." },
      { name: "pending", type: "boolean", default: "false", description: "Disables actions while a command is in flight." },
      { name: "observe", type: "((observer: () => void) => () => void) | null", default: "null", description: "The authority's subscription; re-derives on each notification." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"control"', description: "Semantic size role used when inheriting presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "installLabel", type: "string", default: '"Install and restart"', description: "Install action label." },
      { name: "deferLabel", type: "string", default: '"Later"', description: "Defer action label." },
      { name: "checkLabel", type: "string", default: '"Check for updates"', description: "Check action label." },
      { name: "retryLabel", type: "string", default: '"Try again"', description: "Retry action label." },
      { name: "confirmInstall", type: "boolean", default: "true", description: "Whether install-and-restart confirms before emitting." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { UpdateStatus } from "@inflatable-cookie/poodle-svelte";

  let status = { kind: "ready" } as const;
  let availability = {
    state: "offer", version: "1.4.0", reason: "staged", notes: "Bug fixes and improvements.",
  } as const;
</script>

<UpdateStatus
  {status}
  {availability}
  onInstall={startInstall}
  onDefer={postpone}
  onCheck={checkNow}
/>`,
  },

  "update-center": {
    props: [
      { name: "presence", type: "UpdatePresence", description: "Required. 'hidden' collapses the component entirely." },
      { name: "status", type: "UpdateControllerStatus", default: '{ kind: "idle" }', description: "Passed to UpdateStatus." },
      { name: "availability", type: "UpdateAvailabilityProjection | undefined", default: "undefined", description: "Passed to UpdateStatus." },
      { name: "progress", type: "UpdateProgressProjection | undefined", default: "undefined", description: "Passed to UpdateStatus." },
      { name: "channel", type: "Channel | undefined", default: "undefined", description: "Passed to UpdateStatus." },
      { name: "installedVersion", type: "string | undefined", default: "undefined", description: "Passed to UpdateStatus." },
      { name: "deferral", type: "UpdateDeferral | undefined", default: "undefined", description: "Passed to UpdateStatus." },
      { name: "lastRejection", type: "UpdateRejectionCode | undefined", default: "undefined", description: "Passed to UpdateStatus." },
      { name: "aheadOfChannel", type: "UpdateAheadOfChannel | undefined", default: "undefined", description: "Passed to UpdateStatus." },
      { name: "pending", type: "boolean", default: "false", description: "Passed to UpdateStatus." },
      { name: "observe", type: "((observer: () => void) => () => void) | null", default: "null", description: "The authority's subscription." },
      { name: "open", type: "boolean | null", default: "null", description: "Controlled popover open state." },
      { name: "defaultOpen", type: "boolean", default: "false", description: "Initial uncontrolled open state." },
      { name: "placement", type: "OverlayPlacement", default: '"bottom-end"', description: "Popover placement hint." },
      { name: "title", type: "string", default: '"Updates"', description: "Surface heading and trigger accessible name." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Overrides the surface label." },
      { name: "triggerLabel", type: "string | null", default: "null", description: "Overrides the trigger accessible name." },
      { name: "size", type: "ControlSize | null", default: "null", description: "Explicit semantic size override." },
      { name: "sizeRole", type: "SemanticControlSizeRole", default: '"chrome"', description: "Semantic size role used when inheriting presentation scale." },
      { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit density override." },
      { name: "installLabel", type: "string", default: '"Install and restart"', description: "Passed to UpdateStatus." },
      { name: "deferLabel", type: "string", default: '"Later"', description: "Passed to UpdateStatus." },
      { name: "checkLabel", type: "string", default: '"Check for updates"', description: "Passed to UpdateStatus." },
      { name: "retryLabel", type: "string", default: '"Try again"', description: "Passed to UpdateStatus." },
      { name: "confirmInstall", type: "boolean", default: "true", description: "Passed to UpdateStatus." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { UpdateCenter } from "@inflatable-cookie/poodle-svelte";

  let presence = "attention" as const;
</script>

<UpdateCenter
  {presence}
  status={{ kind: "ready" }}
  availability={{ state: "offer", version: "1.4.0", reason: "staged", notes: null }}
  onInstall={startInstall}
/>`,
  },

  "action-discovery-panel": {
    props: [
      { name: "items", type: "CommandActionItem[]", default: "[]", description: "Array of discoverable action items." },
      { name: "state", type: "DiscoveryState", default: '"ready"', description: "Current state of the discovery panel." },
      { name: "activeId", type: "string | null", default: "null", description: "ID of the currently active/highlighted item." },
      { name: "ariaLabel", type: "string", default: '"Actions"', description: "Accessible label for the panel." },
      { name: "size", type: 'ControlSize | null', default: "null", description: "Explicit semantic size override for badge and shortcut chips." },
      { name: "sizeRole", type: 'SemanticControlSizeRole', default: '"control"', description: "Semantic size role used when inheriting from presentation context." },
      { name: "density", type: 'ControlDensity | null', default: "null", description: "Explicit density override for group, list, and skeleton spacing." },
      { name: "onItemSelect", type: "((id: string) => void) | null", default: "null", description: "Called when an action item is selected." },
      { name: "onActiveChange", type: "((id: string | null) => void) | null", default: "null", description: "Called when the active item changes." },
    ],
    slots: [],
    events: [],
    usage: `<script lang="ts">
  import { ActionDiscoveryPanel } from "@inflatable-cookie/poodle-svelte";

  const items = [
    { id: "copy", title: "Copy", shortcut: "Cmd+C" },
    { id: "paste", title: "Paste", shortcut: "Cmd+V" },
  ];
</script>

<ActionDiscoveryPanel {items} onItemSelect={(id) => console.log(id)} />`,
  },

  "app-header": {
    props: [
      { name: "title", type: "string | null", default: "null", description: "Primary title displayed in the header." },
      { name: "subtitle", type: "string | null", default: "null", description: "Secondary subtitle below the title." },
      { name: "dragRegion", type: "boolean", default: "false", description: "Whether the header acts as a window drag region." },
      { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible label for the header." },
      { name: "element", type: "HTMLElement | null", default: "null", description: "Bindable escape hatch: the rendered header DOM element, for attaching host behaviour (for example window dragging)." },
    ],
    slots: [
      { name: "identity", description: "Custom content snippet for the identity/logo area." },
      { name: "center", description: "Optional centre region. Its presence switches the grid to the symmetric side-column layout and groups actions + utility into the trailing column." },
      { name: "actions", description: "Primary action button snippet for the header." },
      { name: "utility", description: "Utility control snippet (for example user menu or settings)." },
    ],
    events: [],
    usage: `<script lang="ts">
  import { AppHeader } from "@inflatable-cookie/poodle-svelte";
  import { Button } from "@inflatable-cookie/poodle-svelte";

  let headerElement = $state<HTMLElement | null>(null);

  $effect(() => {
    const header = headerElement;
    if (!header) return;
    // Host-owned behaviour — Poodle implements no gesture. For example:
    // a window-drag handler, or double-click-to-maximize.
    const onDblClick = () => console.log("toggle maximize");
    header.addEventListener("dblclick", onDblClick);
    return () => header.removeEventListener("dblclick", onDblClick);
  });
</script>

<AppHeader bind:element={headerElement} title="My App" subtitle="Dashboard">
  {#snippet actions()}
    <Button variant="primary">New</Button>
  {/snippet}
</AppHeader>`,
  },

  knob: {
  props: [
    { name: "value", type: "number", default: "0", description: "Current plain value." },
    { name: "law", type: "AudioValueLaw", default: 'linear', description: "Plain-to-normalized mapping law." },
    { name: "dragMode", type: '"vertical" | "circular"', default: '"vertical"', description: "Pointer gesture mapping." },
    { name: "format", type: "AudioValueFormat", default: 'number', description: "Display, entry, and accessible value formatter." },
  ],
  usage: `<script lang="ts">
  import { Knob } from "@inflatable-cookie/poodle-svelte";
  let value = -12;
</script>

<Knob bind:value min={-60} max={6} format={{ type: "db" }} ariaLabel="Gain" />`,
  },
  fader: {
  props: [
    { name: "value", type: "number", default: "0", description: "Current plain value." },
    { name: "orientation", type: '"vertical" | "horizontal"', default: '"vertical"', description: "Fader axis." },
    { name: "detents", type: "number[]", default: "[]", description: "Plain values eligible for snap." },
  ],
  usage: `<script lang="ts">
  import { Fader } from "@inflatable-cookie/poodle-svelte";
  let value = 0;
</script>

<Fader bind:value min={-60} max={12} detents={[0]} format={{ type: "db" }} ariaLabel="Gain" />`,
  },
  "meter-surface": {
  props: [
    { name: "bus", type: "MeterBus | null", default: "null", description: "The one MeterBus this surface paints from; null renders an inert container." },
    { name: "painter", type: "MeterSurfacePainter | null", default: "null", description: "Injectable painter seam; null uses the default Canvas2D painter." },
  ],
  usage: `<script lang="ts">
  import { AudioMeter, MeterSurface, createMeterBus } from "@inflatable-cookie/poodle-svelte";
  const bus = createMeterBus();
  const left = bus.register("ch-1", { mode: "ppm" });
</script>

<MeterSurface {bus}>
  <AudioMeter surface={bus} channel="ch-1" ariaLabel="Channel 1" />
</MeterSurface>`,
  },
  "audio-meter": {
  props: [
    { name: "context", type: "AudioMeterContext", description: "Left or mono meter machine context." },
    { name: "rightContext", type: "AudioMeterContext | null", default: "null", description: "Optional right-channel machine context." },
    { name: "style", type: '"bar" | "segments"', default: '"segments"', description: "Standard themed renderer style." },
    { name: "surface", type: "MeterBus | null", default: "null", description: "Opt-in batched web renderer; null keeps standalone painting." },
    { name: "channel", type: "MeterBusChannelId | null", default: "null", description: "Registered bus channel id; required in surface mode." },
    { name: "rightChannel", type: "MeterBusChannelId | null", default: "null", description: "Optional registered stereo channel in surface mode." },
  ],
  usage: `<script lang="ts">
  import { AudioMeter, createAudioMeterContext } from "@inflatable-cookie/poodle-svelte";
  let meter = createAudioMeterContext({ mode: "ppm" });
</script>

<AudioMeter bind:context={meter} ariaLabel="Master level" />`,
  },
  "value-readout": {
  props: [
    { name: "value", type: "number", default: "0", description: "Plain value to format." },
    { name: "format", type: "AudioValueFormat", default: 'number', description: "Shared audio value format." },
  ],
  usage: `<script lang="ts">
  import { ValueReadout } from "@inflatable-cookie/poodle-svelte";
</script>

<ValueReadout value={-12} format={{ type: "db" }} ariaLabel="Gain" />`,
  },
  "drag-number-field": {
  props: [
    { name: "value", type: "number", default: "0", description: "Bindable plain value." },
    { name: "step", type: "number", default: "1", description: "Keyboard and plain-value snap step." },
    { name: "format", type: "AudioValueFormat", default: 'number', description: "Shared display and parse format." },
  ],
  usage: `<script lang="ts">
  import { DragNumberField } from "@inflatable-cookie/poodle-svelte";
  let value = 250;
</script>

<DragNumberField bind:value min={0} max={1000} format={{ type: "milliseconds" }} ariaLabel="Attack" />`,
  },
  "envelope-editor": {
  props: [
    { name: "points", type: "EnvelopePoint[]", default: "[]", description: "Bindable normalized point list with stable ids and outgoing curves." },
    { name: "step", type: "number", default: "0.01", description: "Keyboard movement step." },
    { name: "disabled", type: "boolean", default: "false", description: "Disables pointer and keyboard editing." },
    { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible group name." },
    { name: "snapPoint", type: "(point, points) => point", default: "identity", description: "Adapter-side snap hook applied before transitions." },
    { name: "onPointsChange", type: "((points: EnvelopePoint[]) => void) | undefined", default: "undefined", description: "Reports live point edits." },
    { name: "onPointsCommit", type: "((points: EnvelopePoint[]) => void) | undefined", default: "undefined", description: "Reports completed edits." },
    { name: "onGestureBegin", type: "(() => void) | undefined", default: "undefined", description: "Reports pointer gesture start." },
    { name: "onGestureEnd", type: "(() => void) | undefined", default: "undefined", description: "Reports pointer gesture end." },
  ],
  usage: `<script lang="ts">
  import { EnvelopeEditor } from "@inflatable-cookie/poodle-svelte";
  let points = [{ id: "a", x: 0, y: 0, curve: 0 }, { id: "b", x: 1, y: 1, curve: 0 }];
</script>

<EnvelopeEditor bind:points ariaLabel="Amplitude envelope" />`,
  },
  "xy-pad": {
  props: [
    { name: "x", type: "number", default: "0", description: "Bindable X-axis value." },
    { name: "y", type: "number", default: "0", description: "Bindable Y-axis value." },
    { name: "minX", type: "number", default: "0", description: "X lower bound." },
    { name: "maxX", type: "number", default: "1", description: "X upper bound." },
    { name: "minY", type: "number", default: "0", description: "Y lower bound." },
    { name: "maxY", type: "number", default: "1", description: "Y upper bound." },
    { name: "lawX", type: "AudioValueLaw", default: "linear", description: "X-axis value law." },
    { name: "lawY", type: "AudioValueLaw", default: "linear", description: "Y-axis value law." },
    { name: "defaultX", type: "number", default: "0", description: "X reset value." },
    { name: "defaultY", type: "number", default: "0", description: "Y reset value." },
    { name: "keyboardStepX", type: "number", default: "0.01", description: "X keyboard step." },
    { name: "keyboardStepY", type: "number", default: "0.01", description: "Y keyboard step." },
    { name: "formatX", type: "AudioValueFormat", default: "number", description: "X accessible formatter." },
    { name: "formatY", type: "AudioValueFormat", default: "number", description: "Y accessible formatter." },
    { name: "automation", type: "AudioAutomationState", default: '"none"', description: "Host automation display state." },
    { name: "disabled", type: "boolean", default: "false", description: "Interaction guard." },
    { name: "ariaLabel", type: "string | null", default: "null", description: "Accessible group name." },
    { name: "onValueChange", type: "((x: number, y: number) => void) | undefined", default: "undefined", description: "Reports live pair changes." },
    { name: "onValueCommit", type: "((x: number, y: number) => void) | undefined", default: "undefined", description: "Reports committed pairs." },
    { name: "onGestureBegin", type: "(() => void) | undefined", default: "undefined", description: "Reports pointer gesture start." },
    { name: "onGestureEnd", type: "(() => void) | undefined", default: "undefined", description: "Reports pointer gesture end." },
  ],
  usage: `<script lang="ts">
  import { XYPad } from "@inflatable-cookie/poodle-svelte";
  let x = 0.25; let y = 0.75;
</script>

<XYPad bind:x bind:y ariaLabel="Filter position" />`,
  },
  "audio-switch": {
  props: [
    { name: "mode", type: '"latch" | "momentary" | "multi"', default: '"latch"', description: "Activation semantics." },
    { name: "state", type: "number", default: "0", description: "Bindable discrete state." },
    { name: "stateCount", type: "number", default: "2", description: "Number of discrete states." },
    { name: "lampOn", type: "boolean | null", default: "null", description: "Independent lamp input; null follows active state." },
    { name: "stateLabels", type: "string[]", default: "[]", description: "Accessible multi-state labels." },
    { name: "disabled", type: "boolean", default: "false", description: "Interaction guard." },
    { name: "ariaLabel", type: "string | null", default: '"Audio switch"', description: "Accessible name." },
    { name: "onStateChange", type: "((state: number) => void) | undefined", default: "undefined", description: "Reports live state changes." },
    { name: "onStateCommit", type: "((state: number) => void) | undefined", default: "undefined", description: "Reports completed changes." },
  ],
  usage: `<script lang="ts">
  import { AudioSwitch } from "@inflatable-cookie/poodle-svelte";
  let state = 0;
</script>

<AudioSwitch bind:state lampOn={true} ariaLabel="Power" />`,
  },
  "gain-reduction-meter": {
  props: [
    { name: "context", type: "GainReductionMeterContext", description: "Bindable gain-reduction feed state." },
    { name: "style", type: '"bar" | "segments"', default: '"segments"', description: "Standard renderer style." },
    { name: "orientation", type: '"horizontal" | "vertical"', default: '"vertical"', description: "Inverted display axis." },
    { name: "segments", type: "number", default: "20", description: "Segment count." },
    { name: "ariaLabel", type: "string | null", default: '"Gain reduction"', description: "Accessible meter name." },
  ],
  usage: `<script lang="ts">
  import { GainReductionMeter, createGainReductionMeterContext } from "@inflatable-cookie/poodle-svelte";
  let meter = createGainReductionMeterContext();
</script>

<GainReductionMeter bind:context={meter} ariaLabel="Compressor gain reduction" />`,
  },
  keyboard: {
  props: [
    { name: "size", type: "ControlSize | null", default: "null", description: "Explicit xs–xl size; otherwise inherited." },
    { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit compact, default, or comfortable density." },
    { name: "firstNote", type: "number", default: "48", description: "First visible MIDI note." },
    { name: "lastNote", type: "number", default: "72", description: "Last visible MIDI note." },
    { name: "orientation", type: '"horizontal" | "vertical"', default: '"horizontal"', description: "Keyboard or piano-roll gutter orientation." },
    { name: "octaveShift", type: "number", default: "0", description: "Computer-key mapping shift in octaves." },
    { name: "externalHeldNotes", type: "number[]", default: "[]", description: "Host playback highlights that emit no note effects." },
    { name: "onNoteOn", type: "((note: number, velocity: number) => void) | undefined", default: "undefined", description: "Paired per-note gesture start." },
    { name: "onNoteOff", type: "((note: number) => void) | undefined", default: "undefined", description: "Paired per-note gesture end." },
  ],
  usage: `<script lang="ts">
  import { Keyboard } from "@inflatable-cookie/poodle-svelte";
</script>

<Keyboard firstNote={48} lastNote={72} externalHeldNotes={[60, 64, 67]} ariaLabel="Virtual MIDI keyboard" />`,
  },
  "waveform-display": {
  props: [
    { name: "size", type: "ControlSize | null", default: "null", description: "Explicit xs–xl size; otherwise inherited." },
    { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit compact, default, or comfortable density." },
    { name: "pyramid", type: "WaveformPeakPyramid", description: "Pre-reduced min/max peak levels; raw samples are not accepted." },
    { name: "visibleStart", type: "number", default: "0", description: "First visible sample." },
    { name: "visibleEnd", type: "number", description: "Exclusive visible sample bound." },
    { name: "cursorSample", type: "number | null", default: "null", description: "Bindable sample cursor." },
    { name: "selection", type: "WaveformSelection | null", default: "null", description: "Bindable ordered sample selection." },
    { name: "columnCount", type: "number", default: "512", description: "Requested reduced columns, hard-capped at 4,096." },
  ],
  usage: `<script lang="ts">
  import { WaveformDisplay } from "@inflatable-cookie/poodle-svelte";
  const pyramid = { sampleCount: 2, levels: [{ samplesPerPeak: 1, peaks: [{ min: -0.5, max: 0.6 }, { min: -0.3, max: 0.4 }] }] };
</script>

<WaveformDisplay {pyramid} cursorSample={1} ariaLabel="Clip preview" />`,
  },
  "mod-matrix-grid": {
  props: [
    { name: "size", type: "ControlSize | null", default: "null", description: "Explicit xs–xl size; otherwise inherited." },
    { name: "density", type: "ControlDensity | null", default: "null", description: "Explicit compact, default, or comfortable density." },
    { name: "sources", type: "ModMatrixHeader[]", default: "[]", description: "Caller-owned source IDs and labels." },
    { name: "destinations", type: "ModMatrixHeader[]", default: "[]", description: "Caller-owned destination IDs and labels." },
    { name: "cells", type: "ModMatrixCell[]", default: "[]", description: "Sparse or complete values with per-cell min, max, step, and law parameters." },
    { name: "step", type: "number", default: "0.01", description: "Fallback keyboard step for cells without their own step." },
    { name: "onCellChange", type: "((cell: ModMatrixCell) => void) | undefined", default: "undefined", description: "Reports live cell edits." },
    { name: "onCellCommit", type: "((cell: ModMatrixCell) => void) | undefined", default: "undefined", description: "Reports committed cell edits." },
  ],
  usage: `<script lang="ts">
  import { ModMatrixGrid } from "@inflatable-cookie/poodle-svelte";
  const sources = [{ id: "one", label: "Source 1" }];
  const destinations = [{ id: "a", label: "Destination A" }];
  const cells = [{
    sourceId: "one", destinationId: "a", amount: 0.35, enabled: true,
    parameters: { min: 0, max: 1, step: 0.05 },
  }];
</script>

<ModMatrixGrid {sources} {destinations} {cells} ariaLabel="Routing matrix" />`,
  },
};

// Alias: nav-card-grid shares docs with nav-card
componentDocsMap["nav-card-grid"] = componentDocsMap["nav-card"];
