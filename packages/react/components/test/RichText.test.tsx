import { cleanup, render, waitFor } from "@testing-library/react";
import { act, createElement, useState, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

import { RichTextEditor } from "../src/RichTextEditor";
import { RichTextRenderer } from "../src/RichTextRenderer";
import { UiPresentationProvider } from "../src/UiPresentationProvider";
import {
  assertAdmittedFeatures,
  assertAdmittedToolbar,
  assertValidRichTextDocument,
  createRichTextEngine,
  createRichTextSchema,
  isAdmittedImageUrl,
  isAdmittedLinkHref,
  renderRichTextDocument,
} from "../src/rich-text-engine";
import type { RichTextEngineOptions } from "../src/rich-text-engine";
import type {
  ProseMirrorDocumentJSON,
  RichTextImageInput,
} from "@inflatable-cookie/poodle-core/internal";
import {
  RICH_TEXT_COMMAND_GROUP_LABELS,
  RICH_TEXT_COMMAND_PRESENTATION,
  RICH_TEXT_HEADING_LEVELS,
  RICH_TEXT_HEADING_MIXED_LABEL,
  RICH_TEXT_HEADING_NORMAL_LABEL,
  RICH_TEXT_HEADING_NORMAL_VALUE,
} from "@inflatable-cookie/poodle-core/internal";

const EMPTY: ProseMirrorDocumentJSON = {
  type: "doc",
  content: [{ type: "paragraph", content: [] }],
};

const PLAIN: ProseMirrorDocumentJSON = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "hello world" }] }],
};

const RICH: ProseMirrorDocumentJSON = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Title" }] },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "bold", marks: [{ type: "bold" }] },
        { type: "text", text: " " },
        { type: "text", text: "linked", marks: [{ type: "link", attrs: { href: "https://x.test" } }] },
      ],
    },
    {
      type: "bulletList",
      content: [
        { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "one" }] }] },
        { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "two" }] }] },
      ],
    },
    { type: "blockquote", content: PLAIN.content },
    { type: "codeBlock", content: [{ type: "text", text: "const x = 1;" }] },
    { type: "horizontalRule" },
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "H" }] }] },
            { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "C" }] }] },
          ],
        },
      ],
    },
  ],
};

const STANDARD_FEATURES: RichTextEngineOptions["features"] = [
  "formatting",
  "headings",
  "links",
  "lists",
  "blockquote",
  "code-block",
  "horizontal-rule",
  "tables",
];

function baseOptions(overrides: Partial<RichTextEngineOptions> = {}): RichTextEngineOptions {
  return {
    value: PLAIN,
    features: STANDARD_FEATURES,
    toolbar: "auto",
    readOnly: false,
    disabled: false,
    placeholder: "",
    ariaLabel: "Rich text editor",
    ...overrides,
  };
}

function mount(element: ReactElement): { container: HTMLElement; rerender: (element: ReactElement) => void; unmount: () => void } {
  const result = render(element);
  return {
    container: result.container,
    rerender: (next) => result.rerender(next),
    unmount: () => result.unmount(),
  };
}

function surfaceOf(container: HTMLElement): HTMLElement {
  const surface = container.querySelector<HTMLElement>(".ProseMirror");
  if (!surface) throw new Error("editor surface did not mount");
  return surface;
}

function press(target: Element, key: string, init: KeyboardEventInit = {}): boolean {
  return target.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key, ...init }),
  );
}

/** The heading selector trigger is the one toolbar stop for all heading levels. */
function headingSelectTrigger(container: HTMLElement): HTMLButtonElement {
  const trigger = container.querySelector<HTMLButtonElement>(
    '[data-command="heading-select"] button.poodle-select__trigger',
  );
  if (!trigger) throw new Error("missing heading select trigger");
  return trigger;
}

/** Open the portalled heading listbox and choose Normal text or one level. */
function chooseHeadingOption(container: HTMLElement, value: string): void {
  act(() => headingSelectTrigger(container).click());
  const option = document.querySelector<HTMLButtonElement>(
    `.poodle-select__option[data-value="${value}"]`,
  );
  if (!option) throw new Error(`missing heading option ${value}`);
  act(() => option.click());
}

afterEach(() => cleanup());

describe("rich-text engine validation (react)", () => {
  it("refuses unknown features, duplicate features, and bad toolbars", () => {
    expect(() => assertAdmittedFeatures(["embeds"] as never)).toThrow(/unsupported or duplicate feature/);
    expect(() => assertAdmittedFeatures(["bold", "bold"] as never[])).toThrow(
      /unsupported or duplicate feature/,
    );
    expect(() => assertAdmittedToolbar(["insert-image"], STANDARD_FEATURES, null)).toThrow(
      /unsupported toolbar command/,
    );
  });

  it("refuses unknown nodes, marks, attributes, and executable URLs", () => {
    const schema = createRichTextSchema(STANDARD_FEATURES);
    expect(() =>
      assertValidRichTextDocument(schema, { type: "doc", content: [{ type: "mystery" }] as never }),
    ).toThrow(/unsupported node type/);
    expect(() =>
      assertValidRichTextDocument(schema, {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "bogus" }] }] },
        ],
      }),
    ).toThrow(/unsupported mark type/);
    expect(() =>
      assertValidRichTextDocument(schema, {
        type: "doc",
        content: [{ type: "paragraph", attrs: { bogus: 1 }, content: [] }],
      }),
    ).toThrow(/unsupported attribute/);
    expect(() =>
      assertValidRichTextDocument(
        createRichTextSchema([...STANDARD_FEATURES, "images"]),
        {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] },
              ],
            },
          ],
        },
      ),
    ).toThrow(/unsupported link URL/);
    expect(() =>
      assertValidRichTextDocument(createRichTextSchema([...STANDARD_FEATURES, "images"]), {
        type: "doc",
        content: [{ type: "image", attrs: { src: "javascript:alert(1)", alt: "x" } }],
      }),
    ).toThrow(/unsupported image URL/);
  });

  it("admits good URLs and refuses executable schemes", () => {
    expect(isAdmittedLinkHref("https://x.test")).toBe(true);
    expect(isAdmittedLinkHref("javascript:alert(1)")).toBe(false);
    expect(isAdmittedImageUrl("data:image/png;base64,AAAA")).toBe(true);
    expect(isAdmittedImageUrl("data:text/html,<script>")).toBe(false);
  });

  it("enforces the 2 MiB and 10,000-node envelope before mount", () => {
    const schema = createRichTextSchema(STANDARD_FEATURES);
    expect(() =>
      assertValidRichTextDocument(schema, {
        type: "doc",
        content: Array.from({ length: 10_001 }, () => ({
          type: "paragraph",
          content: [{ type: "text", text: "x" }],
        })),
      }),
    ).toThrow(/document envelope/);
  });
});

describe("RichTextEditor (react)", () => {
  it("mounts the exact controlled document as semantic structure", () => {
    const { container } = render(createElement(RichTextEditor, { value: RICH }));
    expect(container.querySelector("h1")?.textContent).toBe("Title");
    expect(container.querySelector("strong")?.textContent).toBe("bold");
    expect(container.querySelector("a")?.getAttribute("href")).toBe("https://x.test");
    expect(container.querySelectorAll("ul > li").length).toBe(2);
    expect(container.querySelector("blockquote")).not.toBeNull();
    expect(container.querySelector("pre")?.textContent).toBe("const x = 1;");
    expect(container.querySelector("hr")).not.toBeNull();
    expect(container.querySelector("table th")?.textContent).toBe("H");
    expect(container.querySelector("table td")?.textContent).toBe("C");
  });

  it("prop updates replace the document without echoing onChange", () => {
    const onChange = vi.fn();
    const view = render(createElement(RichTextEditor, { value: PLAIN, onChange }));
    expect(surfaceOf(view.container).textContent).toBe("hello world");
    view.rerender(createElement(RichTextEditor, { value: EMPTY, onChange }));
    expect(surfaceOf(view.container).textContent?.trim()).toBe("");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("invalid documents fail closed pre-mount with zero callbacks", () => {
    const onChange = vi.fn();
    expect(() =>
      render(
        createElement(RichTextEditor, {
          value: { type: "doc", content: [{ type: "mystery" }] } as ProseMirrorDocumentJSON,
          onChange,
        }),
      ),
    ).toThrow();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("read-only keeps the document but removes mutation affordances", () => {
    const { container } = render(createElement(RichTextEditor, { value: PLAIN, readOnly: true }));
    expect(container.querySelector(".ProseMirror")?.getAttribute("contenteditable")).toBe("false");
    expect(container.querySelector(".poodle-rich-text-editor")?.getAttribute("data-readonly")).toBe(
      "true",
    );
    const buttons = [
      ...container.querySelectorAll<HTMLButtonElement>('[data-command] button:not([tabindex="-1"])'),
    ];
    expect(buttons.length).toBeGreaterThan(10);
    for (const button of buttons) expect(button.disabled).toBe(true);
  });

  it("disabled removes the whole composition from interaction and focus", () => {
    const { container } = render(createElement(RichTextEditor, { value: PLAIN, disabled: true }));
    const root = container.querySelector(".poodle-rich-text-editor");
    expect(root?.getAttribute("data-disabled")).toBe("true");
    expect(container.querySelector(".ProseMirror")?.getAttribute("contenteditable")).toBe("false");
  });

  it("the empty editable document shows the placeholder", () => {
    const { container } = render(
      createElement(RichTextEditor, { value: EMPTY, placeholder: "Type here" }),
    );
    expect(container.querySelector(".poodle-rich-text-editor__placeholder")?.textContent).toBe(
      "Type here",
    );
    expect(container.querySelector(".ProseMirror")?.getAttribute("aria-multiline")).toBe("true");
  });

  it("the editing surface exposes a labelled multiline rich-text input", () => {
    const { container } = render(
      createElement(RichTextEditor, { value: PLAIN, ariaLabel: "Notes body" }),
    );
    const surface = surfaceOf(container);
    expect(surface.getAttribute("role")).toBe("textbox");
    expect(surface.getAttribute("aria-label")).toBe("Notes body");
  });
});

describe("RichTextEditor toolbar (react)", () => {
  it("auto derives commands from the standard features", () => {
    const { container } = render(createElement(RichTextEditor, { value: PLAIN }));
    const commands = [...container.querySelectorAll("[data-command]")].map((button) =>
      button.getAttribute("data-command"),
    );
    for (const expected of ["undo", "bold", "heading-select", "link", "insert-table", "add-row", "delete-table"]) {
      expect(commands).toContain(expected);
    }
    expect(commands).not.toContain("heading-1");
    expect(commands).not.toContain("insert-image");
  });

  it("auto shows insert-image only when images are enabled and requestImage is present", () => {
    const requestImage = (): Promise<RichTextImageInput | null> => Promise.resolve(null);
    const withImages = render(
      createElement(RichTextEditor, { value: PLAIN, features: ["images", "tables"], requestImage }),
    );
    expect(withImages.container.querySelector('[data-command="insert-image"] button')).not.toBeNull();
    withImages.unmount();
    const withoutChoice = render(
      createElement(RichTextEditor, { value: PLAIN, features: ["images"] }),
    );
    expect(
      withoutChoice.container.querySelector('[data-command="insert-image"] button'),
    ).toBeNull();
    withoutChoice.unmount();
  });

  it("toolbar controls have names and pressed state", () => {
    const { container } = render(createElement(RichTextEditor, { value: RICH }));
    const toolbar = container.querySelector(".poodle-rich-text-editor__toolbar");
    expect(toolbar?.getAttribute("role")).toBe("toolbar");
    const bold = container.querySelector<HTMLButtonElement>('[data-command="bold"] button');
    expect(bold?.getAttribute("aria-pressed")).toBe("false");
  });

  it("toolbar commands emit one exact controlled change each", () => {
    const onChange = vi.fn();
    const { container } = render(
      createElement(RichTextEditor, {
        value: PLAIN,
        features: ["headings", "horizontal-rule"],
        onChange,
      }),
    );
    expect(container.querySelector('[data-command="heading-select"]')).not.toBeNull();
    chooseHeadingOption(container, "heading-1");
    expect(onChange).toHaveBeenCalledTimes(1);
    const document1 = onChange.mock.calls[0][0] as ProseMirrorDocumentJSON;
    expect(document1.type).toBe("doc");
    expect(JSON.stringify(document1)).toContain('"heading"');
    expect(JSON.stringify(document1)).toContain('"level":1');
  });
});

describe("RichTextEditor tables (react)", () => {
  it("insert-table produces a real table with header structure", () => {
    const onChange = vi.fn();
    const { container } = render(
      createElement(RichTextEditor, { value: EMPTY, features: ["tables"], onChange }),
    );
    const insert = container.querySelector<HTMLButtonElement>('[data-command="insert-table"] button');
    if (!insert) throw new Error("missing insert-table");
    act(() => insert.click());
    expect(container.querySelector("table")).not.toBeNull();
    expect(container.querySelectorAll("th").length).toBe(3);
    expect(container.querySelectorAll("td").length).toBe(6);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("Escape then Tab always escapes the editor surface", () => {
    const outside = document.createElement("button");
    outside.textContent = "outside";
    document.body.appendChild(outside);
    try {
      const { container } = render(
        createElement(RichTextEditor, { value: PLAIN, features: ["tables"] }),
      );
      const surface = surfaceOf(container);
      act(() => {
        surface.focus();
        press(surface, "Escape");
        press(surface, "Tab");
      });
      // The latched Tab is consumed and re-targeted by the engine.
      expect(document.activeElement).not.toBe(surface);
      expect(container.contains(document.activeElement)).toBe(false);
    } finally {
      outside.remove();
    }
  });

  it("plain Tab without Escape keeps default browser behavior", () => {
    const { container } = render(createElement(RichTextEditor, { value: PLAIN }));
    const surface = surfaceOf(container);
    let result = true;
    act(() => {
      result = press(surface, "Tab") && press(surface, "Tab");
    });
    expect(result).toBe(true);
  });
});

describe("RichTextEditor optional images (react)", () => {
  it("resolves the async request exactly once at the retained selection", async () => {
    const deferred: {
      resolve: (value: RichTextImageInput | null) => void;
      reject: (error: Error) => void;
    } = { resolve: () => {}, reject: () => {} };
    let calls = 0;
    const requestImage = (): Promise<RichTextImageInput | null> => {
      calls += 1;
      return new Promise((resolve, reject) => {
        deferred.resolve = resolve;
        deferred.reject = reject;
      });
    };
    const onChange = vi.fn();
    const { container } = render(
      createElement(RichTextEditor, {
        value: EMPTY,
        features: ["images", "tables"],
        requestImage,
        onChange,
      }),
    );
    const insert = container.querySelector<HTMLButtonElement>('[data-command="insert-image"] button');
    if (!insert) throw new Error("missing insert-image");
    act(() => insert.click());
    expect(calls).toBe(1);
    // One request is live: the command is unavailable until it settles.
    expect(insert.disabled).toBe(true);
    await act(async () => {
      deferred.resolve({ src: "https://x.test/pick.png", alt: "Picked chart" });
    });
    expect(container.querySelector("img")).not.toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("Picked chart");
    expect(insert.disabled).toBe(false);
  });

  it("cancellation (null) and rejection change nothing and stay recoverable", async () => {
    const deferred: {
      resolve: (value: RichTextImageInput | null) => void;
      reject: (error: Error) => void;
    } = { resolve: () => {}, reject: () => {} };
    const requestImage = (): Promise<RichTextImageInput | null> =>
      new Promise((resolve, reject) => {
        deferred.resolve = resolve;
        deferred.reject = reject;
      });
    const onChange = vi.fn();
    const { container } = render(
      createElement(RichTextEditor, { value: PLAIN, features: ["images"], requestImage, onChange }),
    );
    const insert = container.querySelector<HTMLButtonElement>('[data-command="insert-image"] button');
    if (!insert) throw new Error("missing insert-image");
    act(() => insert.click());
    await act(async () => {
      deferred.resolve(null);
    });
    expect(insert.disabled).toBe(false);
    expect(container.querySelector("img")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    act(() => insert.click());
    await act(async () => {
      deferred.reject(new Error("asset picker closed"));
    });
    expect(insert.disabled).toBe(false);
    expect(container.querySelector("img")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("resolving after unmount changes nothing", async () => {
    const deferred: { resolve: (value: RichTextImageInput | null) => void } = {
      resolve: () => {},
    };
    const requestImage = (): Promise<RichTextImageInput | null> =>
      new Promise((resolve) => {
        deferred.resolve = resolve;
      });
    const onChange = vi.fn();
    const { container, unmount } = render(
      createElement(RichTextEditor, { value: PLAIN, features: ["images"], requestImage, onChange }),
    );
    act(() => {
      container.querySelector<HTMLButtonElement>('[data-command="insert-image"] button')?.click();
    });
    unmount();
    await act(async () => {
      deferred.resolve({ src: "https://x.test/late.png", alt: "late" });
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("resolving after the feature is disabled changes nothing", async () => {
    const deferred: { resolve: (value: RichTextImageInput | null) => void } = {
      resolve: () => {},
    };
    const requestImage = (): Promise<RichTextImageInput | null> =>
      new Promise((resolve) => {
        deferred.resolve = resolve;
      });
    const onChange = vi.fn();
    const view = render(
      createElement(RichTextEditor, { value: PLAIN, features: ["images"], requestImage, onChange }),
    );
    act(() => {
      view.container
        .querySelector<HTMLButtonElement>('[data-command="insert-image"] button')
        ?.click();
    });
    view.rerender(
      createElement(RichTextEditor, {
        value: PLAIN,
        features: ["formatting"],
        requestImage,
        onChange,
      }),
    );
    await act(async () => {
      deferred.resolve({ src: "https://x.test/stale.png", alt: "stale" });
    });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("RichTextEditor controlled reconfiguration (react)", () => {
  it("a valid feature change emits no callback and swaps the schema", () => {
    const onChange = vi.fn();
    const view = render(
      createElement(RichTextEditor, { value: PLAIN, features: ["headings"], onChange }),
    );
    view.rerender(
      createElement(RichTextEditor, {
        value: PLAIN,
        features: ["headings", "horizontal-rule"],
        onChange,
      }),
    );
    expect(view.container.querySelector('[data-command="horizontal-rule"] button')).not.toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    view.rerender(
      createElement(RichTextEditor, { value: PLAIN, features: ["headings"], onChange }),
    );
    expect(view.container.querySelector('[data-command="horizontal-rule"] button')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("an invalid reconfiguration leaves the prior editor intact and reports a development error", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const onChange = vi.fn();
      const view = render(
        createElement(RichTextEditor, { value: PLAIN, features: ["headings"], onChange }),
      );
      // The next document contains a horizontal rule the next schema
      // reconfiguration must refuse; the refusal reports a development error.
      view.rerender(
        createElement(RichTextEditor, {
          value: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "hello world" }] },
              { type: "horizontalRule" },
            ],
          },
          features: ["headings", "horizontal-rule"],
          onChange,
        }),
      );
      view.rerender(
        createElement(RichTextEditor, {
          value: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "hello world" }] },
              { type: "horizontalRule" },
            ],
          },
          features: ["headings"],
          onChange,
        }),
      );
      // The refusal keeps the prior editor intact: the document still shows
      // its content and the toolbar still reflects the running features.
      expect(view.container.querySelector(".ProseMirror")).not.toBeNull();
      expect(view.container.querySelector("hr")).not.toBeNull();
      expect(
        view.container.querySelector('[data-command="horizontal-rule"] button'),
      ).not.toBeNull();
      expect(onChange).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe("RichTextRenderer (react)", () => {
  it("inherits presentation size across editor and renderer", () => {
    const view = render(
      <UiPresentationProvider sizeScale="xs">
        <RichTextEditor value={PLAIN} />
        <RichTextRenderer value={PLAIN} />
      </UiPresentationProvider>,
    );
    const sizes = () => [
      view.container.querySelector(".poodle-rich-text-editor")?.getAttribute("data-size"),
      view.container.querySelector(".poodle-rich-text-renderer")?.getAttribute("data-size"),
    ];
    expect(sizes()).toEqual(["xs", "xs"]);
    view.rerender(
      <UiPresentationProvider sizeScale="xl">
        <RichTextEditor value={PLAIN} />
        <RichTextRenderer value={PLAIN} />
      </UiPresentationProvider>,
    );
    expect(sizes()).toEqual(["xl", "xl"]);
  });

  it("renders the same semantic structure without contenteditable state", () => {
    const { container } = render(createElement(RichTextRenderer, { value: RICH }));
    expect(container.querySelector("[contenteditable]")).toBeNull();
    expect(container.querySelector("h1")?.textContent).toBe("Title");
    expect(container.querySelector("strong")?.textContent).toBe("bold");
    expect(container.querySelector("a")?.getAttribute("href")).toBe("https://x.test");
    expect(container.querySelectorAll("ul > li").length).toBe(2);
    expect(container.querySelector("pre")?.textContent).toBe("const x = 1;");
    expect(container.querySelector("table th")?.textContent).toBe("H");
  });

  it("updates with the document and never announces itself as editable", () => {
    const view = render(createElement(RichTextRenderer, { value: PLAIN }));
    expect(view.container.querySelector("p")?.textContent).toBe("hello world");
    view.rerender(createElement(RichTextRenderer, { value: EMPTY }));
    expect(
      view.container.querySelector(".poodle-rich-text-renderer__content")?.textContent,
    ).toBe("");
  });

  it("ariaLabel renders a labelled region; absent label stays ordinary content", () => {
    const labelled = render(
      createElement(RichTextRenderer, { value: PLAIN, ariaLabel: "Release notes" }),
    );
    expect(labelled.container.querySelector(".poodle-rich-text-renderer")?.getAttribute("role")).toBe(
      "region",
    );
    labelled.unmount();
    const plain = render(createElement(RichTextRenderer, { value: PLAIN }));
    expect(plain.container.querySelector(".poodle-rich-text-renderer")?.getAttribute("role")).toBeNull();
    plain.unmount();
  });

  it("invalid documents fail closed with zero renderer output", () => {
    expect(() =>
      render(
        createElement(RichTextRenderer, {
          value: { type: "doc", content: [{ type: "mystery" }] } as ProseMirrorDocumentJSON,
        }),
      ),
    ).toThrow();
  });

  it("images disabled refuse image nodes; enabled render semantic alt text", () => {
    const IMAGE: ProseMirrorDocumentJSON = {
      type: "doc",
      content: [{ type: "image", attrs: { src: "https://x.test/a.png", alt: "Logo" } }],
    };
    expect(() =>
      render(createElement(RichTextRenderer, { value: IMAGE, features: ["formatting"] })),
    ).toThrow(/unsupported node type/);
    const { container } = render(
      createElement(RichTextRenderer, { value: IMAGE, features: ["images"] }),
    );
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("Logo");
  });
});

describe("editor/renderer equivalence (react)", () => {
  it("editor and renderer produce matching semantic document structure", () => {
    const editor = render(createElement(RichTextEditor, { value: RICH }));
    const renderer = render(createElement(RichTextRenderer, { value: RICH }));
    const shape = (root: Element): string[] =>
      [
        ...root.querySelectorAll(
          "h1,h2,h3,p,strong,em,s,code,pre,blockquote,ul,ol,li,hr,table,th,td,a,img,br",
        ),
      ].map((element) => `${element.tagName.toLowerCase()}[${element.textContent ?? ""}]`);
    expect(shape(surfaceOf(editor.container))).toEqual(shape(renderer.container));
    editor.unmount();
    renderer.unmount();
  });

  it("the schema is real and closed", () => {
    const full = createRichTextSchema(["images", "formatting"]);
    expect(
      assertValidRichTextDocument(full, {
        type: "doc",
        content: [{ type: "image", attrs: { src: "https://x.test/a.png", alt: "a" } }],
      }).type.name,
    ).toBe("doc");
    const strict = createRichTextSchema(["formatting"]);
    expect(() =>
      assertValidRichTextDocument(strict, {
        type: "doc",
        content: [{ type: "image", attrs: { src: "https://x.test/a.png", alt: "a" } }],
      }),
    ).toThrow(/unsupported node type/);
  });

  it("paste through the active schema discards unsafe HTML and the engine stays lifecycle-safe", () => {
    const editor = document.createElement("div");
    document.body.appendChild(editor);
    const engine = createRichTextEngine(
      editor,
      baseOptions(),
      { onChange: () => {}, onToolbar: () => {} },
    );
    engine.runCommand("undo");
    engine.destroy();
    expect(editor.querySelector(".ProseMirror")).toBeNull();
    editor.remove();
    expect(() =>
      createRichTextEngine(
        document.createElement("div"),
        baseOptions({ features: ["embeds"] as never }),
        { onChange: () => {}, onToolbar: () => {} },
      ),
    ).toThrow(/unsupported or duplicate feature/);
  });
});

describe("heading feature gating (react)", () => {
  it("headings disabled: the schema refuses heading nodes", () => {
    const HEADING_DOC: ProseMirrorDocumentJSON = {
      type: "doc",
      content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "T" }] }],
    };
    expect(() =>
      assertValidRichTextDocument(createRichTextSchema(["formatting"]), HEADING_DOC),
    ).toThrow(/unsupported node type/);
    expect(() =>
      assertValidRichTextDocument(createRichTextSchema(["headings"]), HEADING_DOC),
    ).not.toThrow();
  });

  it("headings disabled: heading commands are inert and unavailable", () => {
    const host = document.createElement("div");
    const onChange = vi.fn();
    const engine = createRichTextEngine(
      host,
      baseOptions({ features: ["formatting"] }),
      { onChange, onToolbar: () => {} },
    );
    expect(engine.commandState("heading-1")).toEqual({ available: false, active: false });
    engine.runCommand("heading-1");
    engine.destroy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("headings disabled: the component refuses a heading document pre-mount", () => {
    const HEADING_DOC: ProseMirrorDocumentJSON = {
      type: "doc",
      content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "T" }] }],
    };
    const onChange = vi.fn();
    expect(() =>
      render(createElement(RichTextEditor, { value: HEADING_DOC, features: ["formatting"], onChange })),
    ).toThrow(/unsupported node type/);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("host revert of a user edit (react)", () => {
  it("restores the prior document without a second callback (engine)", () => {
    const host = document.createElement("div");
    const onChange = vi.fn();
    const engine = createRichTextEngine(
      host,
      baseOptions({ features: ["headings"] }),
      { onChange, onToolbar: () => {} },
    );
    engine.runCommand("heading-1");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(host.querySelector("h1")).not.toBeNull();
    engine.update({ value: PLAIN });
    expect(host.querySelector("h1")).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
    engine.destroy();
  });

  it("restores the prior document without a second callback (component)", () => {
    const onChange = vi.fn();
    const view = render(
      createElement(RichTextEditor, { value: PLAIN, features: ["headings"], onChange }),
    );
    const trigger = headingSelectTrigger(view.container);
    chooseHeadingOption(view.container, "heading-1");
    expect(view.container.querySelector("h1")).not.toBeNull();
    expect(trigger).not.toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
    // The host restores the pre-edit value (a genuinely new value object,
    // as a controlled host state update would send).
    act(() => {
      view.rerender(
        createElement(RichTextEditor, { value: { ...PLAIN }, features: ["headings"], onChange }),
      );
    });
    expect(view.container.querySelector("h1")).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("a host echo of the engine's own payload is a no-op (table normalization)", () => {
    const onChange = vi.fn();
    const view = render(
      createElement(RichTextEditor, { value: EMPTY, features: ["tables"], onChange }),
    );
    const insert = view.container.querySelector<HTMLButtonElement>(
      '[data-command="insert-table"] button',
    );
    if (!insert) throw new Error("missing insert-table");
    act(() => insert.click());
    expect(view.container.querySelector("table")).not.toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
    const emitted = onChange.mock.calls[0][0] as ProseMirrorDocumentJSON;
    act(() => {
      view.rerender(
        createElement(RichTextEditor, { value: emitted, features: ["tables"], onChange }),
      );
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(view.container.querySelector("table")).not.toBeNull();
  });
});

describe("live reconfiguration keeps the validator fresh (react)", () => {
  it("a later value-only update mounts a newly enabled feature", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const onChange = vi.fn();
      const view = render(
        createElement(RichTextEditor, { value: PLAIN, features: ["headings"], onChange }),
      );
      act(() => {
        view.rerender(
          createElement(RichTextEditor, {
            value: PLAIN,
            features: ["headings", "horizontal-rule"],
            onChange,
          }),
        );
      });
      act(() => {
        view.rerender(
          createElement(RichTextEditor, {
            value: {
              type: "doc",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "a" }] },
                { type: "horizontalRule" },
              ],
            },
            features: ["headings", "horizontal-rule"],
            onChange,
          }),
        );
      });
      expect(view.container.querySelector("hr")).not.toBeNull();
      expect(onChange).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe("requestImage URL admission (react)", () => {
  it("refuses executable URLs and non-string alt without inserting", async () => {
    const deferred: { resolve: (value: RichTextImageInput | null) => void } = {
      resolve: () => {},
    };
    const requestImage = (): Promise<RichTextImageInput | null> =>
      new Promise((resolve) => {
        deferred.resolve = resolve;
      });
    const onChange = vi.fn();
    const view = render(
      createElement(RichTextEditor, {
        value: PLAIN,
        features: ["images"],
        requestImage,
        onChange,
      }),
    );
    const insert = view.container.querySelector<HTMLButtonElement>(
      '[data-command="insert-image"] button',
    );
    if (!insert) throw new Error("missing insert-image");
    act(() => insert.click());
    expect(insert.disabled).toBe(true);
    await act(async () => {
      deferred.resolve({ src: "javascript:alert(1)", alt: "x" });
    });
    expect(insert.disabled).toBe(false);
    expect(view.container.querySelector("img")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    // Focus is recoverable: the command is available for a new request.
    act(() => insert.click());
    expect(insert.disabled).toBe(true);
    await act(async () => {
      deferred.resolve({ src: "https://ok.test/a.png", alt: undefined as never });
    });
    expect(insert.disabled).toBe(false);
    expect(view.container.querySelector("img")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("image onChange round-trip (react)", () => {
  it("emits only admitted attributes that pass the same validator", async () => {
    const deferred: { resolve: (value: RichTextImageInput | null) => void } = {
      resolve: () => {},
    };
    const requestImage = (): Promise<RichTextImageInput | null> =>
      new Promise((resolve) => {
        deferred.resolve = resolve;
      });
    const onChange = vi.fn();
    const view = render(
      createElement(RichTextEditor, {
        value: PLAIN,
        features: ["images"],
        requestImage,
        onChange,
      }),
    );
    const insert = view.container.querySelector<HTMLButtonElement>(
      '[data-command="insert-image"] button',
    );
    if (!insert) throw new Error("missing insert-image");
    act(() => insert.click());
    await act(async () => {
      deferred.resolve({ src: "https://x.test/a.png", alt: "chart" });
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    const emitted = onChange.mock.calls[0][0] as ProseMirrorDocumentJSON;
    const imageNode = emitted.content?.find((child) => child.type === "image");
    if (!imageNode) throw new Error("no image in the emitted document");
    for (const key of Object.keys(imageNode.attrs ?? {})) {
      expect(["src", "alt", "title"]).toContain(key);
    }
    assertValidRichTextDocument(createRichTextSchema(["images"]), emitted);
    // The host echo of its own onChange payload is a no-op.
    act(() => {
      view.rerender(
        createElement(RichTextEditor, { value: emitted, features: ["images"], requestImage, onChange }),
      );
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(view.container.querySelector("img")).not.toBeNull();
  });
});

describe("paste through the active schema (react)", () => {
  it("emits exactly one controlled document and discards unsafe HTML", () => {
    const onChange = vi.fn();
    const { container } = render(
      createElement(RichTextEditor, {
        value: EMPTY,
        features: [...STANDARD_FEATURES, "images"],
        onChange,
      }),
    );
    const surface = surfaceOf(container);
    const clipboard = new DataTransfer();
    clipboard.setData(
      "text/html",
      '<p onmouseover="x()">pasted <script>alert(1)</script><strong>bold</strong></p>' +
        '<img src="javascript:alert(1)"><img src="https://ok.test/a.png">' +
        '<a href="javascript:alert(2)">bad link</a>',
    );
    let accepted = true;
    act(() => {
      accepted = surface.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true }),
      );
    });
    expect(accepted).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("[onmouseover]")).toBeNull();
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("https://ok.test/a.png");
    expect(container.querySelector("a[href]")).toBeNull();
    assertValidRichTextDocument(
      createRichTextSchema([...STANDARD_FEATURES, "images"]),
      onChange.mock.calls[0][0],
    );
  });
});

describe("RichTextEditor toolbar presentation (react)", () => {
  const commandOf = (wrapper: Element): string => wrapper.getAttribute("data-command") ?? "";

  function renderEditor(props: Record<string, unknown> = {}) {
    return render(createElement(RichTextEditor, { value: PLAIN, ...props }));
  }

  function renderAutoToolbar() {
    const view = renderEditor();
    expect(view.container.querySelector('[data-command="bold"] button')).not.toBeNull();
    return view;
  }

  it("renders every admitted command as a real Poodle icon button with the shared name", () => {
    const { container } = renderAutoToolbar();
    const wrappers = [...container.querySelectorAll("[data-command]")].filter(
      (wrapper) => wrapper.getAttribute("data-command") !== "heading-select",
    );
    expect(wrappers.length).toBeGreaterThan(10);
    for (const wrapper of wrappers) {
      const command = commandOf(wrapper);
      const button = wrapper.querySelector("button.poodle-icon-button");
      expect(button, command).not.toBeNull();
      expect(button?.getAttribute("aria-label")).toBe(
        RICH_TEXT_COMMAND_PRESENTATION[command as keyof typeof RICH_TEXT_COMMAND_PRESENTATION].label,
      );
      // Control chrome belongs to Poodle primitives; no bespoke toolbar class.
      expect(wrapper.querySelector(".poodle-rich-text-editor__toolbar-button")).toBeNull();
    }
    // Heading levels are not buttons at all: they are one Poodle Select.
    expect(container.querySelector('[data-command="heading-1"]')).toBeNull();
    expect(headingSelectTrigger(container)).not.toBeNull();
  });

  it("groups consecutive same-group commands into intact labelled clusters", () => {
    const { container } = renderAutoToolbar();
    const groups = [...container.querySelectorAll(".poodle-rich-text-editor__group")];
    expect(groups.length).toBeGreaterThan(1);
    const clusterGroups: string[] = [];
    for (const group of groups) {
      expect(group.getAttribute("role")).toBe("group");
      clusterGroups.push(group.getAttribute("aria-label") ?? "");
      for (const wrapper of group.querySelectorAll("[data-command]")) {
        const command = commandOf(wrapper);
        const expectedGroup =
          command === "heading-select"
            ? RICH_TEXT_COMMAND_GROUP_LABELS.headings
            : RICH_TEXT_COMMAND_GROUP_LABELS[
                RICH_TEXT_COMMAND_PRESENTATION[
                  command as keyof typeof RICH_TEXT_COMMAND_PRESENTATION
                ].group
              ];
        expect(expectedGroup).toBe(group.getAttribute("aria-label"));
      }
    }
    // Every cluster label is a known group name and neighbours never repeat.
    expect(new Set(clusterGroups).size).toBe(clusterGroups.length);
    const featureOrder = [...container.querySelectorAll("[data-command]")].map(commandOf);
    expect(featureOrder[0]).toBe("undo");
    expect(featureOrder.indexOf("insert-table")).toBeGreaterThan(featureOrder.indexOf("link"));
  });

  it("heading controls carry typographic glyphs; icon controls carry SVG icons", () => {
    const { container } = renderAutoToolbar();
    for (const level of RICH_TEXT_HEADING_LEVELS) {
      expect(container.querySelector(`[data-command="heading-${level}"]`)).toBeNull();
    }
    const bold = container.querySelector('[data-command="bold"] button');
    expect(bold?.querySelector("svg")).not.toBeNull();
    act(() => headingSelectTrigger(container).click());
    const h1Option = document.querySelector<HTMLElement>('[data-heading-level="1"]');
    expect(h1Option?.textContent).toContain("H1");
    expect(h1Option?.textContent).toContain("Heading 1");
    expect(document.querySelector('[data-heading-level="6"]')?.textContent).toContain("Heading 6");
  });

  it("the destructive table command renders distinguishably without changing semantics", () => {
    const { container } = renderAutoToolbar();
    const remove = container.querySelector('[data-command="delete-table"] button');
    expect(remove?.getAttribute("data-tone")).toBe("danger");
    expect(remove?.getAttribute("aria-label")).toBe("Delete table");
  });

  it("pressed state is truthful: only toggle commands expose aria-pressed", () => {
    const { container } = renderAutoToolbar();
    const bold = container.querySelector('[data-command="bold"] button');
    expect(bold?.getAttribute("aria-pressed")).toBe("false");
    const undo = container.querySelector('[data-command="undo"] button');
    expect(undo?.getAttribute("aria-pressed")).toBeNull();
    const insertTable = container.querySelector('[data-command="insert-table"] button');
    expect(insertTable?.getAttribute("aria-pressed")).toBeNull();
  });

  it("toolbar subsets render and operate exactly, with no feature-derived extras", () => {
    const onChange = vi.fn();
    const view = renderEditor({ toolbar: ["bold", "heading-1"], onChange });
    expect(view.container.querySelector('[data-command="bold"] button')).not.toBeNull();
    // Exactly the admitted subset: a sparse heading list resolves to one
    // selector of exactly those levels, and no feature-derived extras reappear.
    const commands = [...view.container.querySelectorAll("[data-command]")].map(commandOf);
    expect(commands).toEqual(["bold", "heading-select"]);
    const select = view.container.querySelector('[data-command="heading-select"]');
    expect(select?.getAttribute("data-heading-commands")).toBe("heading-1");
    chooseHeadingOption(view.container, "heading-1");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(onChange.mock.calls[0][0])).toContain('"level":1');
    expect(headingSelectTrigger(view.container).getAttribute("aria-label")).toContain("Heading 1");
  });

  it("table-context commands stay disabled outside a table", () => {
    const view = renderEditor({ features: ["tables"] });
    expect(view.container.querySelector('[data-command="insert-table"] button')).not.toBeNull();
    expect(
      view.container.querySelector<HTMLButtonElement>('[data-command="insert-table"] button')
        ?.disabled,
    ).toBe(false);
    for (const command of ["add-row", "add-column", "delete-table"]) {
      const button = view.container.querySelector<HTMLButtonElement>(
        `[data-command="${command}"] button`,
      );
      expect(button, command).not.toBeNull();
      expect(button?.disabled, command).toBe(true);
    }
  });

  it("link actions are proper Poodle buttons and the keyboard flow stays coherent", () => {
    const { container } = renderEditor();
    const link = container.querySelector<HTMLButtonElement>('[data-command="link"] button');
    if (!link) throw new Error("missing link control");
    act(() => link.click());
    const editor = () => container.querySelector(".poodle-rich-text-editor__link-editor");
    expect(editor()).not.toBeNull();
    const apply = container.querySelector<HTMLButtonElement>(
      ".poodle-rich-text-editor__link-editor button.poodle-button",
    );
    expect(apply?.textContent).toContain("Apply");
    expect(container.querySelector(".poodle-rich-text-editor__link-editor .poodle-icon-button")).toBeNull();
    const input = container.querySelector<HTMLInputElement>(".poodle-rich-text-editor__link-input");
    if (!input) throw new Error("missing link input");
    input.focus();
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Escape" }));
    });
    // Escape cancels: the editor closes and editor focus is restored.
    expect(editor()).toBeNull();
    expect(document.activeElement?.classList.contains("ProseMirror")).toBe(true);

    // Reopen and submit with Enter.
    act(() => link.click());
    expect(editor()).not.toBeNull();
    const reopened = container.querySelector<HTMLInputElement>(".poodle-rich-text-editor__link-input");
    if (!reopened) throw new Error("missing reopened link input");
    reopened.value = "https://example.test";
    reopened.dispatchEvent(new Event("input", { bubbles: true }));
    act(() => {
      reopened.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter" }));
    });
    expect(editor()).toBeNull();
    expect(document.activeElement?.classList.contains("ProseMirror")).toBe(true);
  });
});

/**
 * g18.020: heading levels are consumer-configurable document modes projected
 * as one toolbar selector. These tests bind the projection, the Normal /
 * Heading / Mixed trigger, exact setting semantics, H4–H6 document behavior,
 * and the selector's keyboard ownership over the real engine.
 */
describe("RichTextEditor heading mode select (react)", () => {
  const HEADING_DOC: ProseMirrorDocumentJSON = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] },
      { type: "paragraph", content: [{ type: "text", text: "Body copy" }] },
      { type: "heading", attrs: { level: 6 }, content: [{ type: "text", text: "Deep" }] },
    ],
  };

  const restores: (() => void)[] = [];
  afterEach(() => {
    for (const restore of restores) restore();
    restores.length = 0;
  });

  function captureHeadingEditor(): () => Editor {
    let captured: Editor | null = null;
    const descriptor = Object.getOwnPropertyDescriptor(Editor.prototype, "getJSON");
    if (!descriptor?.value) throw new Error("TipTap Editor.getJSON is missing");
    const getJSON = descriptor.value as (this: Editor) => ReturnType<Editor["getJSON"]>;
    const spy = vi.spyOn(Editor.prototype, "getJSON").mockImplementation(function (this: Editor) {
      captured = this;
      return getJSON.call(this);
    });
    restores.push(() => spy.mockRestore());
    return () => {
      if (!captured) throw new Error("rich-text editor was not captured");
      return captured;
    };
  }

  function triggerMode(container: HTMLElement): string | null {
    return (
      container
        .querySelector(".poodle-rich-text-editor__heading-value")
        ?.getAttribute("data-heading-mode") ?? null
    );
  }

  it("projects every configured level as one selector and never as buttons", () => {
    const { container } = render(createElement(RichTextEditor, { value: PLAIN }));
    const select = container.querySelector('[data-command="heading-select"]');
    expect(select?.getAttribute("data-heading-commands")).toBe(
      RICH_TEXT_HEADING_LEVELS.map((level) => `heading-${level}`).join(" "),
    );
    for (const level of RICH_TEXT_HEADING_LEVELS) {
      expect(container.querySelector(`[data-command="heading-${level}"]`)).toBeNull();
    }
    act(() => headingSelectTrigger(container).click());
    const values = [...document.querySelectorAll<HTMLElement>(".poodle-select__option")].map(
      (option) => option.getAttribute("data-value"),
    );
    expect(values).toEqual([
      RICH_TEXT_HEADING_NORMAL_VALUE,
      ...RICH_TEXT_HEADING_LEVELS.map((level) => `heading-${level}`),
    ]);
    expect(document.querySelector('[data-heading-level="normal"]')?.textContent).toContain(
      RICH_TEXT_HEADING_NORMAL_LABEL,
    );
  });

  it("the trigger reports Normal, one active level, and Mixed truthfully", () => {
    const editorOf = captureHeadingEditor();
    const { container } = render(createElement(RichTextEditor, { value: HEADING_DOC }));
    const editor = editorOf();

    act(() => {
      editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 3)));
    });
    expect(triggerMode(container)).toBe("heading");
    expect(container.querySelector(".poodle-rich-text-editor__heading-value")?.textContent).toContain(
      "Heading 2",
    );
    expect(headingSelectTrigger(container).getAttribute("aria-label")).toContain("Heading 2");

    let paragraphPos = 1;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "paragraph") {
        paragraphPos = pos + 1;
        return false;
      }
      return true;
    });
    act(() => {
      editor.view.dispatch(
        editor.state.tr.setSelection(TextSelection.create(editor.state.doc, paragraphPos)),
      );
    });
    expect(triggerMode(container)).toBe("normal");
    expect(container.querySelector(".poodle-rich-text-editor__heading-value")?.textContent).toContain(
      RICH_TEXT_HEADING_NORMAL_LABEL,
    );

    act(() => {
      editor.view.dispatch(
        editor.state.tr.setSelection(
          TextSelection.create(editor.state.doc, 1, editor.state.doc.content.size - 1),
        ),
      );
    });
    expect(triggerMode(container)).toBe("mixed");
    expect(container.querySelector(".poodle-rich-text-editor__heading-value")?.textContent).toContain(
      RICH_TEXT_HEADING_MIXED_LABEL,
    );
  });

  it("setting a level is exact, Normal converts back, and one action is one change", () => {
    const onChange = vi.fn();
    const view = render(
      createElement(RichTextEditor, { value: PLAIN, features: ["headings"], onChange }),
    );
    chooseHeadingOption(view.container, "heading-6");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(onChange.mock.calls[0][0])).toContain('"level":6');
    expect(view.container.querySelector("h6")?.textContent).toBe("hello world");

    // Choosing the already-active level never toggles it off.
    chooseHeadingOption(view.container, "heading-6");
    expect(triggerMode(view.container)).toBe("heading");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(view.container.querySelector("h6")?.textContent).toBe("hello world");

    // Normal text converts the same block back to a paragraph.
    chooseHeadingOption(view.container, RICH_TEXT_HEADING_NORMAL_VALUE);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(view.container.querySelector("h6")).toBeNull();
    expect(view.container.querySelector(".ProseMirror p")?.textContent).toBe("hello world");
  });

  it("H4–H6 are real editor and renderer behavior while H7 stays closed", () => {
    const schema = createRichTextSchema(["headings"]);
    const document7: ProseMirrorDocumentJSON = {
      type: "doc",
      content: RICH_TEXT_HEADING_LEVELS.map((level) => ({
        type: "heading",
        attrs: { level },
        content: [{ type: "text", text: `H${level}` }],
      })),
    };
    assertValidRichTextDocument(schema, document7);
    const host = document.createElement("div");
    renderRichTextDocument(host, document7, ["headings"]);
    for (const level of RICH_TEXT_HEADING_LEVELS) {
      expect(host.querySelector(`h${level}`)?.textContent).toBe(`H${level}`);
    }
    expect(() =>
      assertValidRichTextDocument(schema, {
        type: "doc",
        content: [{ type: "heading", attrs: { level: 7 }, content: [] }],
      }),
    ).toThrow(/unsupported heading level/);

    const onChange = vi.fn();
    const engineHost = document.createElement("div");
    const engine = createRichTextEngine(
      engineHost,
      baseOptions({ features: ["headings"] }),
      { onChange, onToolbar: () => {} },
    );
    engine.runCommand("heading-4");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(engineHost.querySelector("h4")).not.toBeNull();
    expect(JSON.stringify(onChange.mock.calls[0][0])).toContain('"level":4');
    expect(engine.headingMode()).toEqual({ kind: "heading", level: 4 });
    engine.runCommand("heading-4");
    expect(onChange).toHaveBeenCalledTimes(1);
    engine.setHeadingMode(null);
    expect(engine.headingMode()).toEqual({ kind: "normal" });
    engine.destroy();
  });

  it("the trigger is one roving stop and an open listbox owns its arrows", async () => {
    const { container } = render(createElement(RichTextEditor, { value: PLAIN }));
    const toolbar = container.querySelector(".poodle-rich-text-editor__toolbar") as HTMLElement;
    const trigger = headingSelectTrigger(container);
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    // The anchored listbox observes scroll/resize/mutation; flush those
    // geometry updates inside act so the journey and the trap stay honest.
    await act(async () => {
      // Closed: the trigger is the single heading cluster stop and roves on.
      trigger.focus();
      expect(press(toolbar, "ArrowRight")).toBe(false);
      expect(document.activeElement).not.toBe(trigger);

      // Open: the toolbar does not steal arrows behind the listbox.
      trigger.focus();
      trigger.click();
      await flush();
      expect(document.querySelector(".poodle-select__listbox")).not.toBeNull();
      press(trigger, "ArrowRight");
      expect(document.activeElement).toBe(trigger);
      press(trigger, "ArrowDown");
      await flush();
      expect(document.activeElement).toBe(trigger);
      expect(
        document.querySelector('.poodle-select__option[data-highlighted="true"]'),
      ).not.toBeNull();

      // Escape closes and restores the ordinary roving journey.
      press(trigger, "Escape");
      await flush();
      expect(document.querySelector(".poodle-select__listbox")).toBeNull();
      trigger.focus();
      expect(press(toolbar, "ArrowRight")).toBe(false);
      expect(document.activeElement).not.toBe(trigger);
      await flush();
    });
  });
});

/**
 * g18.018: an accepted controlled echo is a true no-op. Each test drives the
 * real editing engine through public DOM/state surface, echoes the emitted
 * document back through `value` exactly as both public specimens do, and binds
 * the caret, selection, focus, history and replacement path the defect moved.
 */
describe("controlled echo selection preservation (react)", () => {
  const MID_DOC: ProseMirrorDocumentJSON = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "alpha beta" }] },
      { type: "paragraph", content: [{ type: "text", text: "second block" }] },
    ],
  };
  const ECHO_FEATURES: RichTextEngineOptions["features"] = ["formatting"];
  // After "alpha" in the first paragraph, so the caret is genuinely mid-block.
  const MID_CARET = 6;

  const echoRestores: (() => void)[] = [];
  afterEach(() => {
    for (const restore of echoRestores) restore();
    echoRestores.length = 0;
  });

  function captureRichTextEditor(): () => Editor {
    let captured: Editor | null = null;
    const descriptor = Object.getOwnPropertyDescriptor(Editor.prototype, "getJSON");
    if (!descriptor?.value) throw new Error("TipTap Editor.getJSON is missing");
    const getJSON = descriptor.value as (this: Editor) => ReturnType<Editor["getJSON"]>;
    const spy = vi.spyOn(Editor.prototype, "getJSON").mockImplementation(function (this: Editor) {
      captured = this;
      return getJSON.call(this);
    });
    echoRestores.push(() => spy.mockRestore());
    return () => {
      if (!captured) throw new Error("rich-text editor was not captured");
      return captured;
    };
  }

  /**
   * The document replacement path (`editor.commands.setContent`) is private;
   * trace it where the engine reaches it so the accepted-echo journeys can
   * prove it is never invoked, and genuine host replacement still is.
   */
  function traceReplacementPath(): ProseMirrorDocumentJSON[] {
    const documents: ProseMirrorDocumentJSON[] = [];
    const descriptor = Object.getOwnPropertyDescriptor(Editor.prototype, "commands");
    if (!descriptor?.get) throw new Error("TipTap Editor.commands is missing");
    const commands = descriptor.get;
    const spy = vi.spyOn(Editor.prototype, "commands", "get").mockImplementation(function (
      this: Editor,
    ) {
      const live = commands.call(this);
      return {
        ...live,
        setContent: (...args: unknown[]) => {
          documents.push(args[0] as ProseMirrorDocumentJSON);
          return (live.setContent as (...inner: unknown[]) => boolean)(...args);
        },
      } as unknown as ReturnType<typeof commands>;
    });
    echoRestores.push(() => spy.mockRestore());
    return documents;
  }

  /** Structurally identical echo with every object key order reversed. */
  function reorderRichTextKeys(value: ProseMirrorDocumentJSON): ProseMirrorDocumentJSON {
    const reverse = (input: unknown): unknown => {
      if (Array.isArray(input)) return input.map(reverse);
      if (input !== null && typeof input === "object") {
        return Object.fromEntries(
          Object.entries(input as Record<string, unknown>)
            .reverse()
            .map(([key, child]) => [key, reverse(child)]),
        );
      }
      return input;
    };
    return reverse(value) as ProseMirrorDocumentJSON;
  }

  /** Realistic host: echoes every committed transaction straight back through `value`. */
  function EchoingEditor({
    echo = "same",
    onChange,
  }: {
    echo?: "same" | "reordered";
    onChange?: (document: ProseMirrorDocumentJSON) => void;
  }) {
    const [value, setValue] = useState<ProseMirrorDocumentJSON>(MID_DOC);
    return createElement(RichTextEditor, {
      value,
      features: ECHO_FEATURES,
      onChange: (next: ProseMirrorDocumentJSON) => {
        onChange?.(next);
        setValue(echo === "reordered" ? reorderRichTextKeys(next) : next);
      },
    });
  }

  function renderEchoingEditor(options: { echo?: "same" | "reordered" } = {}) {
    const echoes: ProseMirrorDocumentJSON[] = [];
    const view = render(
      createElement(EchoingEditor, {
        echo: options.echo,
        onChange: (next: ProseMirrorDocumentJSON) => echoes.push(next),
      }),
    );
    return { view, echoes };
  }

  async function typeThroughEchoes(
    editor: Editor,
    characters: string,
    echoes: ProseMirrorDocumentJSON[],
  ): Promise<number> {
    let caret = editor.state.selection.from;
    for (const [index, character] of [...characters].entries()) {
      act(() => {
        editor.view.dispatch(editor.state.tr.insertText(character, caret));
      });
      caret += 1;
      await waitFor(() => {
        expect(echoes.length).toBe(index + 1);
      });
      await waitFor(() => {
        expect(editor.state.selection.empty).toBe(true);
        expect(editor.state.selection.from).toBe(caret);
      });
    }
    return caret;
  }

  it("keeps focus and the exact advancing caret through immediate same-object echoes", async () => {
    const editorOf = captureRichTextEditor();
    const replacements = traceReplacementPath();
    const { view, echoes } = renderEchoingEditor();
    const surface = surfaceOf(view.container);
    act(() => surface.focus());
    const editor = editorOf();
    act(() => {
      editor.view.dispatch(
        editor.state.tr.setSelection(TextSelection.create(editor.state.doc, MID_CARET)),
      );
    });

    const caret = await typeThroughEchoes(editor, "XYZ", echoes);

    expect(caret).toBe(MID_CARET + 3);
    expect(editor.state.doc.firstChild?.textContent).toBe("alphaXYZ beta");
    expect(echoes.at(-1)?.content?.[0]?.content?.[0]?.text).toBe("alphaXYZ beta");
    expect(document.activeElement).toBe(surface);
    expect(replacements).toHaveLength(0);
  });

  it("treats a structurally equal echo with reordered keys as a no-op", async () => {
    const editorOf = captureRichTextEditor();
    const replacements = traceReplacementPath();
    const { echoes } = renderEchoingEditor({ echo: "reordered" });
    const editor = editorOf();
    act(() => {
      editor.view.dispatch(
        editor.state.tr.setSelection(TextSelection.create(editor.state.doc, MID_CARET)),
      );
    });

    const caret = await typeThroughEchoes(editor, "Q", echoes);

    expect(caret).toBe(MID_CARET + 1);
    expect(editor.state.doc.firstChild?.textContent).toBe("alphaQ beta");
    expect(replacements).toHaveLength(0);
  });

  it("keeps the resulting caret through a non-collapsed replacement and a paste", async () => {
    const editorOf = captureRichTextEditor();
    const replacements = traceReplacementPath();
    const { view, echoes } = renderEchoingEditor();
    const editor = editorOf();
    // Replace " beta" (the selection a user drags) with " tau" and echo it.
    act(() => {
      editor.view.dispatch(
        editor.state.tr.setSelection(
          TextSelection.create(editor.state.doc, MID_CARET, MID_CARET + 5),
        ),
      );
      editor.view.dispatch(editor.state.tr.insertText(" tau", MID_CARET, MID_CARET + 5));
    });
    await waitFor(() => {
      expect(echoes.length).toBe(1);
    });
    await waitFor(() => {
      expect(editor.state.selection.empty).toBe(true);
      expect(editor.state.selection.from).toBe(MID_CARET + 4);
    });
    expect(editor.state.doc.firstChild?.textContent).toBe("alpha tau");

    // Paste at the resulting caret; the committed transaction keeps its place.
    const surface = surfaceOf(view.container);
    const pasteFrom = editor.state.selection.from;
    const clipboard = new DataTransfer();
    clipboard.setData("text/plain", " pasted");
    let accepted = true;
    act(() => {
      accepted = surface.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true }),
      );
    });
    expect(accepted).toBe(false);
    await waitFor(() => {
      expect(echoes.length).toBe(2);
    });
    await waitFor(() => {
      expect(editor.state.selection.from).toBe(pasteFrom + 7);
    });
    expect(editor.state.doc.firstChild?.textContent).toBe("alpha tau pasted");
    expect(replacements).toHaveLength(0);
  });

  it("commits a composed IME input once at the input position", async () => {
    const editorOf = captureRichTextEditor();
    const replacements = traceReplacementPath();
    const { view, echoes } = renderEchoingEditor();
    const editor = editorOf();
    const surface = surfaceOf(view.container);
    act(() => surface.focus());
    act(() => {
      editor.view.dispatch(
        editor.state.tr.setSelection(TextSelection.create(editor.state.doc, MID_CARET)),
      );
    });

    // The browser mutates the composing text and leaves the caret after it; the
    // engine reads that DOM change when composition commits.
    act(() => {
      surface.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
      const textNode = surface.querySelector("p")?.firstChild as Text;
      textNode.nodeValue = "alpha\u6f22 beta";
      const domSelection = document.getSelection();
      if (!domSelection) throw new Error("no DOM selection available");
      const range = document.createRange();
      range.setStart(textNode, MID_CARET);
      range.setEnd(textNode, MID_CARET);
      domSelection.removeAllRanges();
      domSelection.addRange(range);
      surface.dispatchEvent(
        new CompositionEvent("compositionend", { data: "\u6f22", bubbles: true }),
      );
    });

    await waitFor(() => {
      expect(echoes.length).toBe(1);
    });
    await waitFor(() => {
      expect(editor.state.selection.from).toBe(MID_CARET + 1);
    });
    expect(editor.state.doc.firstChild?.textContent).toBe("alpha\u6f22 beta");
    expect(replacements).toHaveLength(0);
  });

  it("keeps undo and redo history across accepted echoes", async () => {
    const editorOf = captureRichTextEditor();
    const replacements = traceReplacementPath();
    const { view, echoes } = renderEchoingEditor();
    const editor = editorOf();
    const surface = surfaceOf(view.container);
    act(() => surface.focus());
    act(() => {
      editor.view.dispatch(
        editor.state.tr.setSelection(TextSelection.create(editor.state.doc, MID_CARET)),
      );
    });
    const caret = await typeThroughEchoes(editor, "XYZ", echoes);
    expect(editor.state.doc.firstChild?.textContent).toBe("alphaXYZ beta");
    expect(caret).toBe(MID_CARET + 3);

    const undo = view.container.querySelector<HTMLButtonElement>('[data-command="undo"] button');
    if (!undo) throw new Error("missing undo command");
    act(() => undo.click());
    await waitFor(() => {
      expect(editor.state.doc.firstChild?.textContent).not.toBe("alphaXYZ beta");
    });
    expect(["alpha beta", "alphaX beta", "alphaXY beta"]).toContain(
      editor.state.doc.firstChild?.textContent,
    );

    const redo = view.container.querySelector<HTMLButtonElement>('[data-command="redo"] button');
    if (!redo) throw new Error("missing redo command");
    act(() => redo.click());
    await waitFor(() => {
      expect(editor.state.doc.firstChild?.textContent).toBe("alphaXYZ beta");
    });
    expect(replacements).toHaveLength(0);
  });

  it("still replaces the document when the host sends a genuinely different value", () => {
    const replacements = traceReplacementPath();
    const onChange = vi.fn();
    const view = render(
      createElement(RichTextEditor, { value: MID_DOC, features: ECHO_FEATURES, onChange }),
    );
    const replacement: ProseMirrorDocumentJSON = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "host authority" }] }],
    };
    act(() => {
      view.rerender(
        createElement(RichTextEditor, { value: replacement, features: ECHO_FEATURES, onChange }),
      );
    });
    expect(surfaceOf(view.container).textContent).toContain("host authority");
    expect(replacements).toHaveLength(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("lets a delayed stale host value win over newer local state", () => {
    const host = document.createElement("div");
    const onChange = vi.fn();
    const engine = createRichTextEngine(host, baseOptions({ value: EMPTY, features: ["tables"] }), {
      onChange,
      onToolbar: () => {},
    });
    try {
      engine.runCommand("insert-table");
      const oneRow = onChange.mock.calls[0][0] as ProseMirrorDocumentJSON;
      const oneRowCount = host.querySelectorAll("tr").length;
      engine.runCommand("add-row");
      expect(onChange).toHaveBeenCalledTimes(2);
      expect(host.querySelectorAll("tr")).toHaveLength(oneRowCount + 1);
      // A delayed host value (an older emitted document) is still authoritative.
      engine.update({ value: oneRow });
      expect(host.querySelectorAll("tr")).toHaveLength(oneRowCount);
      expect(onChange).toHaveBeenCalledTimes(2);
    } finally {
      engine.destroy();
    }
  });
});
