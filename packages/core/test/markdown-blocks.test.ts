import { describe, expect, test } from "bun:test";
import { marked } from "marked";

import {
  blocksFromMarkdown,
  blocksFromMarked,
  inlineFromMarked,
  markdownPlainText,
} from "../src/markdown-blocks.ts";
import type { MarkedToken, MdBlock, MdInline } from "../src/markdown-blocks.ts";

import fixtures from "../../contracts/headless/vectors/markdown-blocks.json" with { type: "json" };

const lex = (src: string) => [...marked.lexer(src)];
const parse = (src: string): Array<MdBlock> => blocksFromMarked(lex(src));

/**
 * The vector file is the contract between the two parsers. This side proves
 * `marked` still normalises to what is pinned; `poodle-markdown` proves
 * `pulldown-cmark` reaches the same blocks from the same source.
 *
 * A `marked` upgrade that changes tokenisation fails here rather than silently
 * putting the web target out of step with the natives.
 */
describe("markdown block fixtures", () => {
  for (const fixture of fixtures) {
    test(fixture.name, () => {
      const actual: unknown = parse(fixture.markdown);

      expect(actual).toEqual(fixture.blocks);
    });
  }
});

describe("blocksFromMarked", () => {
  test("inline markup inside a paragraph survives as structure, not text", () => {
    expect(parse("run `bun test` and **stop**")).toEqual([
      {
        type: "paragraph",
        children: [
          { type: "text", value: "run " },
          { type: "code", value: "bun test" },
          { type: "text", value: " and " },
          { type: "strong", children: [{ type: "text", value: "stop" }] },
        ],
      },
    ]);
  });

  test("an unannotated fence reports no language rather than an empty one", () => {
    // `null` and `""` mean different things to a highlighter, and the Rust
    // mirror carries `Option<String>` to match.
    const [plain] = parse("```\nraw\n```");
    const [tagged] = parse("```rust\nfn main() {}\n```");

    expect(plain).toEqual({ type: "code", lang: null, value: "raw" });
    expect(tagged).toEqual({ type: "code", lang: "rust", value: "fn main() {}" });
  });

  test("a fence info string keeps only the language word", () => {
    expect(parse("```ts title=example.ts\nx\n```")[0]).toMatchObject({ lang: "ts" });
  });

  test("ordered lists keep their start index", () => {
    expect(parse("3. three\n4. four")[0]).toMatchObject({ ordered: true, start: 3 });
  });

  test("unknown block types degrade to text instead of vanishing", () => {
    // Dropping content silently is the worst available failure for a
    // transcript: an agent explaining HTML must not have the explanation
    // disappear because the parser called part of it raw HTML.
    const blocks = parse("<div>hello</div>");

    expect(blocks.length).toBeGreaterThan(0);
    expect(markdownPlainText(blocks)).toContain("hello");
  });

  test("empty input produces no blocks", () => {
    expect(parse("")).toEqual([]);
  });
});

/** Containers nested around the deepest branch of a tree. */
const nesting = (nodes: ReadonlyArray<MdBlock | MdInline>): number =>
  Math.max(
    0,
    ...nodes.map((node) => {
      switch (node.type) {
        case "paragraph":
        case "heading":
          return nesting(node.children);
        case "list":
          return 1 + Math.max(0, ...node.items.map((item) => nesting(item)));
        case "blockquote":
        case "strong":
        case "em":
        case "del":
        case "link":
          return 1 + nesting(node.children);
        default:
          return 0;
      }
    }),
  );

/** Wrap `leaf` in `levels` tokens, built in a loop so the fixture cannot overflow. */
const wrapped = (leaf: MarkedToken, wrap: (inner: MarkedToken) => MarkedToken): MarkedToken => {
  let token = leaf;
  for (let level = 0; level < 100_000; level += 1) {
    token = wrap(token);
  }
  return token;
};

describe("nesting depth", () => {
  const leaf: MarkedToken = { type: "text", text: "bottom" };
  const shapes = {
    blockquote: (inner) => ({ type: "blockquote", tokens: [inner] }),
    list: (inner) => ({ type: "list", items: [{ type: "list_item", tokens: [inner] }] }),
    strong: (inner) => ({ type: "strong", tokens: [inner] }),
    link: (inner) => ({ type: "link", href: "u", tokens: [inner] }),
    "unknown token": (inner) => ({ type: "mystery", tokens: [inner] }),
  } satisfies Record<string, (inner: MarkedToken) => MarkedToken>;

  for (const [name, wrap] of Object.entries(shapes)) {
    test(`${name} nesting is capped without losing content`, () => {
      const token = wrapped(leaf, wrap);
      const isBlock = name === "blockquote" || name === "list";
      const blocks = blocksFromMarked([isBlock ? token : { type: "paragraph", tokens: [token] }]);

      expect(nesting(blocks)).toBe(name === "unknown token" ? 0 : 32);
      expect(markdownPlainText(blocks)).toBe("bottom");
    });
  }

  test("the inline entry point is capped too", () => {
    const token = wrapped(leaf, (inner) => ({ type: "em", tokens: [inner] }));

    expect(nesting(inlineFromMarked([token]))).toBe(32);
  });
});

describe("deeply nested source", () => {
  test("input that overflows the lexer is shown as written", () => {
    const source = `${">".repeat(30_000)} bottom`;

    expect(() => lex(source)).toThrow();
    expect(blocksFromMarkdown(source, lex)).toEqual([
      { type: "paragraph", children: [{ type: "text", value: source }] },
    ]);
  });

  test("input the lexer survives is capped", () => {
    const blocks = blocksFromMarkdown(`${">".repeat(500)} bottom`, lex);

    expect(nesting(blocks)).toBe(32);
    expect(markdownPlainText(blocks)).toBe("bottom");
  });

  test("any lexer failure degrades, whatever it throws", () => {
    const blocks = blocksFromMarkdown("as written", () => {
      // Firefox reports an overflow as an `InternalError`, not a `RangeError`.
      throw new Error("too much recursion");
    });

    expect(markdownPlainText(blocks)).toBe("as written");
  });
});

describe("character references", () => {
  test("names of one and two code points decode", () => {
    expect(markdownPlainText(parse("&NotEqualTilde; &fjlig; &Afr; &nvlt;"))).toBe(
      "\u{2242}\u{338} fj \u{1d504} <\u{20d2}",
    );
  });

  test("numeric references outside Unicode become the replacement character", () => {
    expect(parse("[x](/&#0;&#xD800;&#x110000;)")[0]).toMatchObject({
      children: [{ href: "/\u{fffd}\u{fffd}\u{fffd}" }],
    });
  });

  test("a name outside the table stays as written", () => {
    expect(markdownPlainText(parse("&bogus; &constructor;"))).toBe("&bogus; &constructor;");
  });
});

describe("markdownPlainText", () => {
  test("includes code so a snippet-heavy message does not read as empty", () => {
    const text = markdownPlainText(parse("Try this:\n\n```sh\nbun test\n```"));

    expect(text).toContain("Try this:");
    expect(text).toContain("bun test");
  });

  test("flattens nested inline markup", () => {
    expect(markdownPlainText(parse("**bold [link](https://example.com)**"))).toBe("bold link");
  });
});
