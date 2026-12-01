import { requireValue } from "../fixtures/require-value";
import {
  cleanup as cleanupReact,
  fireEvent as fireEventReact,
  render as renderReact,
} from "@testing-library/react";
import {
  cleanup as cleanupSvelte,
  fireEvent as fireEventSvelte,
  render as renderSvelte,
} from "@testing-library/svelte";
import { parityIcons } from "../fixtures/parity-icons";
import { createElement } from "react";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";

import { IconProvider } from "../../packages/react/components/src";
import { specimenMap as reactMap } from "../../packages/react/preview/src/gallery/specimen-map";
import { specimenMap as svelteMap } from "../../packages/svelte/preview/src/specimens/registry";
import PilotSpecimenHarness from "../../packages/svelte/preview/test/PilotSpecimenHarness.svelte";
import { readNativeSpecimenSource } from "./native-specimen-source";

/**
 * `g15.024` curates the agent and tools family. GPUI teaches the same ordered
 * intent; runtime-only scroll behavior is proved by the mounted in-memory
 * native regression board.
 */

interface Page {
  slug: string;
  gpui: string;
  expected: Array<string>;
}

const PAGES: Array<Page> = [
  {
    slug: "agent-chat-input",
    gpui: "agent_chat_input_specimen",
    expected: [
      "Default composer",
      "Questions and plans",
      "Busy and unavailable",
      "Attachments and footer",
      "Submission rules",
      "Editor growth",
    ],
  },
  {
    slug: "agent-message",
    gpui: "agent_message",
    expected: [
      "Assistant and user messages",
      "Inline formatting and headings",
      "Code blocks",
      "List structures",
      "Quotes, rules and fallback",
      "Streaming",
    ],
  },
  {
    slug: "agent-question",
    gpui: "agent_question",
    expected: [
      "Hosted by the composer",
      "Choice modes",
      "Batch progress",
      "Dismissal",
      "Shortcut limits",
    ],
  },
  {
    slug: "agent-question-record",
    gpui: "agent_question_record",
    expected: ["Selected answers", "Free-text override", "Declined", "Presentation options"],
  },
  {
    slug: "agent-transcript",
    gpui: "agent_transcript",
    expected: [
      "A worked turn",
      "Tool run states",
      "Streaming and detached scroll",
      "Long transcript rendering",
      "Empty",
    ],
  },
  {
    slug: "changed-files",
    gpui: "changed_files",
    expected: ["Worked change set", "Paths and scopes", "Count variations", "Overflow and actions"],
  },
];

function collect(source: string, pattern: RegExp): Array<string> {
  return [...source.matchAll(pattern)].map((match) => match[1]!);
}

function gpuiCaptions(page: Page): Array<string> {
  const source = readNativeSpecimenSource(page);
  const examplesMatch = source.match(/\n\s*specimen_layout\(/);
  const examples = examplesMatch ? source.slice(0, examplesMatch.index) : source;

  const grouped = collect(
    examples,
    /\bgroup(?:_block)?\(\s*(?:(?:&?theme|state)[^,]*,\s*)?"([^"]+)"/g,
  );
  if (grouped.length > 0) {
    return grouped;
  }

  const sections = collect(examples, /\bsection\(\s*"([^"]+)"/g);
  if (sections.length > 0) {
    return sections;
  }

  return collect(examples, /EyebrowSpec::new\(\)\s*\.with_content\("([^"]+)"\)/g);
}

function renderReactSpecimen(Specimen: ComponentType) {
  return renderReact(createElement(IconProvider, { icons: parityIcons }, createElement(Specimen)));
}

function groupByCaption(caption: string): HTMLElement {
  const group = [...document.querySelectorAll<HTMLElement>(".poodle-specimen-group")].find(
    (candidate) =>
      (candidate.querySelector("[class*=eyebrow]")?.textContent ?? "").trim() === caption,
  );
  expect(group, `no specimen group captioned "${caption}"`).toBeTruthy();
  return requireValue(group, `specimen group ${caption}`);
}

describe("g15.024 agent and tools specimens", () => {
  for (const page of PAGES) {
    describe(page.slug, () => {
      it("teaches the same ordered sections in GPUI", () => {
        expect(gpuiCaptions(page)).toEqual(page.expected);
      });
    });
  }

  it("teaches AgentMessage roles, heading levels, lists, fallback, and the streaming caret", () => {
    renderSvelte(PilotSpecimenHarness, {
      props: { specimen: requireValue(svelteMap["agent-message"], "Svelte specimen registration") },
    });

    const roles = groupByCaption("Assistant and user messages");
    expect(roles.querySelector('[data-role="user"]')).toBeTruthy();
    expect(roles.querySelectorAll(".poodle-agent-message").length).toBe(3);

    const formatting = groupByCaption("Inline formatting and headings");
    expect(formatting.querySelector("h1")).toBeTruthy();
    expect(formatting.querySelector("h2")).toBeTruthy();
    expect(formatting.querySelector("h3")).toBeTruthy();
    expect(formatting.querySelector("h4")).toBeTruthy();
    expect(formatting.querySelector("h5")).toBeTruthy();
    expect(formatting.querySelector("h6")).toBeTruthy();
    expect(formatting.querySelector("code, a, em, strong, del, s")).toBeTruthy();

    expect(groupByCaption("Code blocks").querySelectorAll("pre").length).toBeGreaterThanOrEqual(2);
    expect(
      groupByCaption("List structures").querySelectorAll("ul, ol").length,
    ).toBeGreaterThanOrEqual(4);

    const fallback = groupByCaption("Quotes, rules and fallback");
    expect(fallback.querySelector("blockquote")).toBeTruthy();
    expect(fallback.querySelector(".poodle-separator")).toBeTruthy();
    expect(fallback.textContent).toMatch(/<div>/);

    const caret = groupByCaption("Streaming").querySelector(".poodle-agent-message__caret");
    expect(caret, "streaming caret").toBeTruthy();
    expect(caret!.getAttribute("aria-hidden")).toBe("true");
    cleanupSvelte();
  });

  it("keeps AgentQuestion hosted override, choice modes, batch, dismissal, and shortcut limits live", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: {
        specimen: requireValue(svelteMap["agent-question"], "Svelte specimen registration"),
      },
    });

    const hosted = groupByCaption("Hosted by the composer");
    expect(hosted.querySelector(".poodle-agent-chat-input")).toBeTruthy();
    const hostedOption = hosted.querySelector<HTMLButtonElement>(".poodle-agent-question__option");
    if (!hostedOption) {
      throw new Error("Missing fixture element: hostedOption");
    }
    expect(hostedOption, "hosted option").toBeTruthy();
    await fireEventSvelte.click(hostedOption);
    expect(hosted.textContent).toMatch(/answered: selected/);
    expect(hosted.querySelector('.poodle-agent-question__option[data-selected="true"]')).toBeNull();
    const hostedEditor = hosted.querySelector<HTMLTextAreaElement>("textarea, input");
    if (!hostedEditor) {
      throw new Error("Missing fixture element: hostedEditor");
    }
    expect(hostedEditor, "hosted composer editor").toBeTruthy();
    expect(hostedEditor.value).toBe("");
    await fireEventSvelte.input(hostedEditor, {
      target: { value: "Neither — put it in the sidebar." },
    });
    expect(hosted.querySelector('.poodle-agent-question__option[data-selected="true"]')).toBeNull();

    const choices = groupByCaption("Choice modes");
    expect(choices.querySelectorAll(".poodle-agent-question").length).toBe(3);
    expect(choices.querySelectorAll(".poodle-checkbox").length).toBeGreaterThan(0);
    expect(
      choices.querySelector('.poodle-agent-question__option[data-selected="true"]'),
    ).toBeTruthy();
    expect(choices.textContent).toMatch(/A block in the conversation/);

    const batch = groupByCaption("Batch progress");
    const batchQuestions = batch.querySelectorAll(".poodle-agent-question");
    expect(batchQuestions.length).toBe(2);
    expect(batch.querySelectorAll(".poodle-agent-question__progress-dot").length).toBe(8);

    const dismissal = groupByCaption("Dismissal");
    expect(dismissal.querySelectorAll(".poodle-agent-question").length).toBe(2);
    expect(dismissal.querySelectorAll(".poodle-agent-question__dismiss").length).toBe(1);

    const shortcuts = groupByCaption("Shortcut limits");
    const questions = [...shortcuts.querySelectorAll(".poodle-agent-question")];
    expect(questions.length).toBe(2);
    expect(questions[0]!.querySelectorAll(".poodle-agent-question__option-shortcut").length).toBe(
      9,
    );
    expect(questions[0]!.querySelectorAll(".poodle-agent-question__option").length).toBe(12);
    expect(questions[1]!.querySelectorAll(".poodle-agent-question__option-shortcut").length).toBe(
      0,
    );
    cleanupSvelte();

    renderReactSpecimen(requireValue(reactMap["agent-question"], "React specimen registration"));
    const reactHosted = groupByCaption("Hosted by the composer");
    const reactOption = reactHosted.querySelector<HTMLButtonElement>(
      ".poodle-agent-question__option",
    );
    if (!reactOption) {
      throw new Error("Missing fixture element: reactOption");
    }
    fireEventReact.click(reactOption);
    expect(reactHosted.textContent).toMatch(/answered: selected/);
    expect(
      reactHosted.querySelector('.poodle-agent-question__option[data-selected="true"]'),
    ).toBeNull();
    const reactEditor = reactHosted.querySelector<HTMLTextAreaElement>("textarea, input");
    if (!reactEditor) {
      throw new Error("Missing fixture element: reactEditor");
    }
    expect(reactEditor.value).toBe("");
    cleanupReact();
  });

  it("keeps AgentQuestionRecord selected, override, declined, and presentation variants", () => {
    renderSvelte(PilotSpecimenHarness, {
      props: {
        specimen: requireValue(svelteMap["agent-question-record"], "Svelte specimen registration"),
      },
    });
    const selected = groupByCaption("Selected answers");
    expect(selected.querySelectorAll(".poodle-agent-question-record").length).toBe(2);
    expect(selected.textContent).toMatch(/Anchored above the composer/);
    expect(selected.textContent).toMatch(/Svelte/);

    const override = groupByCaption("Free-text override");
    expect(override.textContent).toMatch(/Neither — put it in the sidebar/);
    expect(override.querySelectorAll(".poodle-agent-question-record__option").length).toBe(0);

    expect(groupByCaption("Declined").textContent).toMatch(/Declined/);

    const presentation = groupByCaption("Presentation options");
    expect(presentation.querySelectorAll(".poodle-agent-question-record").length).toBe(3);
    expect(presentation.textContent).toMatch(/Placement/);
    cleanupSvelte();
  });

  it("updates AgentChatInput submit, stop, and attachment removal in both web runtimes", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: {
        specimen: requireValue(svelteMap["agent-chat-input"], "Svelte specimen registration"),
      },
    });
    const composer = groupByCaption("Default composer");
    const send = [...composer.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.getAttribute("aria-label") === "Send",
    );
    if (!send) {
      throw new Error("Missing fixture element: send");
    }
    expect(send, "default send").toBeTruthy();
    expect(send.disabled).toBe(false);
    await fireEventSvelte.click(send);
    expect(composer.textContent).toContain(
      "Last submitted: Summarise the release notes and open a PR",
    );

    const busy = groupByCaption("Busy and unavailable");
    const stop = [...busy.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
      /stop/i.test(button.getAttribute("aria-label") ?? ""),
    );
    if (!stop) {
      throw new Error("Missing fixture element: stop");
    }
    expect(stop, "busy stop").toBeTruthy();
    await fireEventSvelte.click(stop);
    expect(busy.textContent).toMatch(/Stop pressed 1 time/);

    const attachments = groupByCaption("Attachments and footer");
    expect(attachments.querySelectorAll(".poodle-agent-chat-input__attachment").length).toBe(2);
    const remove = [...attachments.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
      /Remove architecture/.test(button.getAttribute("aria-label") ?? ""),
    );
    if (!remove) {
      throw new Error("Missing fixture element: remove");
    }
    expect(remove, "remove architecture.png").toBeTruthy();
    await fireEventSvelte.click(remove);
    expect(attachments.querySelectorAll(".poodle-agent-chat-input__attachment").length).toBe(1);

    const rules = groupByCaption("Submission rules");
    const sends = [...rules.querySelectorAll("button")].filter(
      (button) => button.getAttribute("aria-label") === "Send",
    );
    expect(sends.length).toBeGreaterThanOrEqual(2);
    expect(sends[0]!.disabled).toBe(true);
    expect(sends[1]!.disabled).toBe(false);
    cleanupSvelte();

    renderReactSpecimen(requireValue(reactMap["agent-chat-input"], "React specimen registration"));
    const reactComposer = groupByCaption("Default composer");
    const reactSend = [...reactComposer.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.getAttribute("aria-label") === "Send",
    );
    if (!reactSend) {
      throw new Error("Missing fixture element: reactSend");
    }
    fireEventReact.click(reactSend);
    expect(reactComposer.textContent).toContain(
      "Last submitted: Summarise the release notes and open a PR",
    );
    cleanupReact();
  });

  it("keeps AgentTranscript worked-turn, thirty-call, streaming, windowed, and empty evidence", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: {
        specimen: requireValue(svelteMap["agent-transcript"], "Svelte specimen registration"),
      },
    });
    const turn = groupByCaption("A worked turn");
    expect(turn.querySelector(".poodle-changed-files")).toBeTruthy();
    expect(turn.textContent).toMatch(/Working for 1h 1m/);

    const runs = groupByCaption("Tool run states");
    expect(runs.textContent).toMatch(/\+29 previous tool calls/);
    expect(runs.querySelectorAll(".poodle-tool-call-group").length).toBeGreaterThanOrEqual(3);

    const streaming = groupByCaption("Streaming and detached scroll");
    const caret = streaming.querySelector(".poodle-agent-message__caret");
    expect(caret, "transcript streaming caret").toBeTruthy();
    expect(caret!.getAttribute("aria-hidden")).toBe("true");
    const streamingTranscripts = streaming.querySelectorAll(".poodle-agent-transcript");
    expect(streamingTranscripts.length).toBe(2);
    const detachedViewport = streamingTranscripts[1]!.querySelector<HTMLElement>(
      ".poodle-agent-transcript__viewport",
    );
    if (!detachedViewport) {
      throw new Error("Missing fixture element: detachedViewport");
    }
    Object.defineProperty(detachedViewport, "scrollHeight", { configurable: true, value: 2000 });
    Object.defineProperty(detachedViewport, "clientHeight", { configurable: true, value: 200 });
    detachedViewport.scrollTop = 0;
    await fireEventSvelte.scroll(detachedViewport);
    expect(streamingTranscripts[1]!.querySelector(".poodle-agent-transcript__jump")).toBeTruthy();

    const long = groupByCaption("Long transcript rendering");
    const transcripts = long.querySelectorAll(".poodle-agent-transcript");
    expect(transcripts.length).toBe(2);
    expect(transcripts[0]!.getAttribute("data-virtualized")).toBe("true");
    expect(transcripts[1]!.getAttribute("data-virtualized")).toBe("false");

    const empty = groupByCaption("Empty");
    expect(empty.querySelector('[data-empty="true"]')).toBeTruthy();
    cleanupSvelte();
  });

  it("keeps ChangedFiles disclosure, scopes, overflow, and withheld diff action live", async () => {
    renderSvelte(PilotSpecimenHarness, {
      props: { specimen: requireValue(svelteMap["changed-files"], "Svelte specimen registration") },
    });
    const worked = groupByCaption("Worked change set");
    expect(worked.querySelectorAll(".poodle-changed-files").length).toBe(2);
    const toggle = worked.querySelector<HTMLButtonElement>(".poodle-changed-files__toggle");
    if (!toggle) {
      throw new Error("Missing fixture element: toggle");
    }
    expect(toggle, "worked toggle").toBeTruthy();
    expect(worked.querySelector(".poodle-changed-files__tree")).toBeTruthy();
    await fireEventSvelte.click(toggle);
    expect(worked.querySelectorAll(".poodle-changed-files__tree").length).toBe(2);

    const paths = groupByCaption("Paths and scopes");
    expect(paths.textContent).toMatch(/cp-api/);
    expect(paths.textContent).toMatch(/packages/);

    const overflow = groupByCaption("Overflow and actions");
    const overflowing = overflow.querySelectorAll<HTMLElement>(".poodle-changed-files")[0];
    if (!overflowing) {
      throw new Error("Missing fixture element: overflowing");
    }
    expect(overflowing.querySelectorAll(".poodle-changed-files__chip").length).toBe(2);
    expect(overflow.textContent).toMatch(/Show all/);
    const noDiff = overflow.querySelectorAll<HTMLElement>(".poodle-changed-files")[1];
    if (!noDiff) {
      throw new Error("Missing fixture element: noDiff");
    }
    expect(noDiff.textContent).not.toMatch(/Open diff/);
    cleanupSvelte();
  });
});
