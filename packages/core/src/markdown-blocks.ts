/**
 * The markdown block model shared by every Poodle target.
 * Contract: docs/contracts/components/agent-message.md, "Markdown Subset".
 *
 * Agent output is markdown, and Poodle renders it on four targets that cannot
 * share a parser: the web has `marked`, the natives have `pulldown-cmark`. Left
 * alone, the two would disagree — on tight vs loose lists, on what counts as a
 * paragraph break, on nested emphasis — and the disagreement would surface as
 * "the desktop build renders this answer differently", months later, with no
 * obvious cause.
 *
 * So neither parser's output is the model. Both normalise into the block model
 * below, and `packages/contracts/headless/vectors/markdown-blocks.json` pins
 * what each source must produce, in both languages. The contract states the
 * supported subset; anything outside it degrades to text rather than being
 * silently dropped.
 *
 * This module stays dependency-free — `@inflatable-cookie/poodle-core` has no runtime deps and
 * should keep none. `MarkedToken` is structural, so the component packages own
 * the `marked` dependency and pass its lexer in.
 */

import { namedReference } from "./markdown-entities";

export type MdInline =
  | { type: "text"; value: string }
  | { type: "code"; value: string }
  | { type: "strong"; children: Array<MdInline> }
  | { type: "em"; children: Array<MdInline> }
  | { type: "del"; children: Array<MdInline> }
  | { type: "link"; href: string; children: Array<MdInline> }
  | { type: "break" };

export type MdBlock =
  | { type: "paragraph"; children: Array<MdInline> }
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; children: Array<MdInline> }
  | { type: "code"; lang: string | null; value: string }
  | { type: "list"; ordered: boolean; start: number; items: Array<Array<MdBlock>> }
  | { type: "blockquote"; children: Array<MdBlock> }
  | { type: "rule" };

/**
 * The shape of a `marked` token, structurally.
 *
 * Declared rather than imported so this module keeps no dependency. It is
 * deliberately loose: `marked` adds token fields between versions, and a parser
 * upgrade should not be a type error here.
 */
export interface MarkedToken {
  type: string;
  raw?: string;
  text?: string;
  depth?: number;
  lang?: string;
  href?: string;
  autolink?: boolean;
  block?: boolean;
  ordered?: boolean;
  start?: number | "";
  loose?: boolean;
  items?: Array<MarkedToken>;
  tokens?: Array<MarkedToken>;
  header?: Array<MarkedCell>;
  rows?: Array<Array<MarkedCell>>;
}

/** A `marked` table cell, which carries no token type of its own. */
interface MarkedCell {
  text?: string;
  tokens?: Array<MarkedToken>;
}

/**
 * How many containers (lists, blockquotes, emphasis, strikethrough, links) may
 * nest in the model. A deeper container is not emitted; its content joins the
 * deepest one that is. This bounds the recursion here and in every renderer.
 * Mirrors `MAX_NESTING_DEPTH` in `poodle-markdown`.
 */
const MAX_NESTING_DEPTH = 32;

const CHARACTER_REFERENCE = /&(?:#(\d{1,7})|#[Xx]([\dA-Fa-f]{1,6})|([A-Za-z][\dA-Za-z]*));/g;

/**
 * Decode character references once, as CommonMark does in prose. `marked` leaves
 * named ones in its token text; `pulldown-cmark` decodes them.
 */
const decodeReferences = (value: string): string =>
  value.replaceAll(
    CHARACTER_REFERENCE,
    (reference: string, decimal?: string, hex?: string, name?: string) => {
      if (name !== undefined) {
        return namedReference(name) ?? reference;
      }
      const code =
        decimal === undefined ? Number.parseInt(hex ?? "", 16) : Number.parseInt(decimal, 10);
      const invalid = code === 0 || code > 0x10_ff_ff || (code >= 0xd8_00 && code <= 0xdf_ff);
      return String.fromCodePoint(invalid ? 0xff_fd : code);
    },
  );

const clampHeadingLevel = (depth: number | undefined): 1 | 2 | 3 | 4 | 5 | 6 => {
  const level = Math.round(depth ?? 1);
  if (level >= 6) {
    return 6;
  }
  return level === 2 || level === 3 || level === 4 || level === 5 ? level : 1;
};

/** Append a node, merging contiguous text into one. */
const pushInline = (out: Array<MdInline>, node: MdInline): void => {
  const last = out.at(-1);
  if (node.type === "text" && last?.type === "text") {
    out[out.length - 1] = { type: "text", value: last.value + node.value };
    return;
  }
  out.push(node);
};

/** Splice tokens onto a stack so that `pop` yields them in document order. */
const enqueue =
  (queue: Array<MarkedToken>) =>
  (tokens: ReadonlyArray<MarkedToken>): void => {
    // A loop, because spreading a very long list into `push` overflows.
    for (let index = tokens.length - 1; index >= 0; index -= 1) {
      const token = tokens[index];
      if (token) {
        queue.push(token);
      }
    }
  };

/**
 * Walk inline tokens into `out`. Only a model container recurses, and only up to
 * the depth cap; every other token with children is spliced onto the queue.
 */
const collectInlines = (
  tokens: ReadonlyArray<MarkedToken>,
  depth: number,
  out: Array<MdInline>,
): void => {
  // Reversed, so `pop` yields document order and splicing stays cheap.
  const queue: Array<MarkedToken> = [];
  const splice = enqueue(queue);
  splice(tokens);
  const nested = (children: ReadonlyArray<MarkedToken> | undefined): Array<MdInline> => {
    const inner: Array<MdInline> = [];
    collectInlines(children ?? [], depth + 1, inner);
    return inner;
  };

  for (let token = queue.pop(); token !== undefined; token = queue.pop()) {
    const capped = depth >= MAX_NESTING_DEPTH;
    switch (token.type) {
      case "codespan":
        pushInline(out, { type: "code", value: token.text ?? "" });
        break;
      case "strong":
      case "em":
      case "del":
        if (capped) {
          splice(token.tokens ?? []);
        } else {
          pushInline(out, { type: token.type, children: nested(token.tokens) });
        }
        break;
      case "link":
        if (token.autolink && !token.raw?.startsWith("<")) {
          // A bare URL or address is outside the subset: it stays text.
          pushInline(out, { type: "text", value: decodeReferences(token.raw ?? "") });
        } else if (token.autolink) {
          // `<…>` autolinks take their text literally, references included.
          const text: MdInline = { type: "text", value: token.text ?? "" };
          pushInline(
            out,
            capped ? text : { type: "link", href: token.href ?? "", children: [text] },
          );
        } else if (capped) {
          splice(token.tokens ?? []);
        } else {
          pushInline(out, {
            type: "link",
            href: decodeReferences(token.href ?? ""),
            children: nested(token.tokens),
          });
        }
        break;
      case "br":
        pushInline(out, { type: "break" });
        break;
      case "escape":
      case "html":
        // Both are shown exactly as the token reports them.
        pushInline(out, { type: "text", value: token.text ?? "" });
        break;
      case "checkbox":
        // Task lists are outside the subset: the marker stays as written.
        pushInline(out, { type: "text", value: token.raw ?? "" });
        break;
      default:
        // A `text` token can itself carry children when it contains inline
        // markup; the flat `text` field would lose that markup.
        if (token.tokens?.length) {
          splice(token.tokens);
        } else if (token.text) {
          pushInline(out, { type: "text", value: decodeReferences(token.text) });
        }
        break;
    }
  }
};

/**
 * A table is outside the subset, so it degrades to the source it was written as.
 * Cell markup keeps its structure, because `pulldown-cmark` reads a table it
 * does not recognise as a paragraph and parses the inlines inside it.
 */
const tableSource = (token: MarkedToken, depth: number): Array<MdInline> => {
  const source = (token.raw ?? "")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim();
  const out: Array<MdInline> = [];
  let cursor = 0;
  const literal = (end: number): void => {
    if (end > cursor) {
      pushInline(out, { type: "text", value: decodeReferences(source.slice(cursor, end)) });
      cursor = end;
    }
  };
  const cells = (row: ReadonlyArray<MarkedCell>): void => {
    for (const cell of row) {
      const written = (cell.text ?? "").replaceAll("|", String.raw`\|`);
      const found = written ? source.indexOf(written, cursor) : -1;
      if (found >= 0) {
        literal(found);
        collectInlines(cell.tokens ?? [], depth, out);
        cursor = found + written.length;
      }
    }
  };

  cells(token.header ?? []);
  // Step over the delimiter row so a cell such as `-` cannot match inside it.
  const delimiter = source.indexOf("\n", cursor);
  const body = delimiter < 0 ? -1 : source.indexOf("\n", delimiter + 1);
  literal(body < 0 ? source.length : body);
  for (const row of token.rows ?? []) {
    cells(row);
  }
  literal(source.length);

  return out;
};

/** Walk block tokens into `out`, under the same depth rule as the inlines. */
const collectBlocks = (
  tokens: ReadonlyArray<MarkedToken>,
  depth: number,
  out: Array<MdBlock>,
): void => {
  const queue: Array<MarkedToken> = [];
  const splice = enqueue(queue);
  splice(tokens);
  const inlines = (
    children: ReadonlyArray<MarkedToken> | undefined,
    lead: Array<MdInline> = [],
  ): Array<MdInline> => {
    collectInlines(children ?? [], depth, lead);
    return lead;
  };
  let previous: MarkedToken | undefined;
  // A tight task item carries its marker beside the text, not inside it.
  let marker = "";
  const flushMarker = (): void => {
    if (marker) {
      out.push({ type: "paragraph", children: [{ type: "text", value: marker }] });
      marker = "";
    }
  };

  for (let token = queue.pop(); token !== undefined; token = queue.pop()) {
    if (token.type === "checkbox") {
      marker += token.raw ?? "";
      continue;
    }
    if (token.type !== "text") {
      flushMarker();
    }

    switch (token.type) {
      case "space":
        break;
      case "paragraph":
        out.push({ type: "paragraph", children: inlines(token.tokens) });
        break;
      case "heading":
        out.push({
          type: "heading",
          level: clampHeadingLevel(token.depth),
          children: inlines(token.tokens),
        });
        break;
      case "code": {
        const lang = token.lang?.trim().split(/\s+/)[0];
        out.push({
          type: "code",
          // An unannotated fence is `null`, not `""`, so the renderer can tell
          // "no language given" from "a language that happens to be empty" and
          // the Rust mirror has an `Option<String>` to match.
          lang: lang ? decodeReferences(lang) : null,
          value: token.text ?? "",
        });
        break;
      }
      case "list": {
        const items = token.items ?? [];
        if (depth >= MAX_NESTING_DEPTH) {
          splice(items.flatMap((item) => item.tokens ?? []));
          break;
        }
        out.push({
          type: "list",
          ordered: Boolean(token.ordered),
          start: typeof token.start === "number" ? token.start : 1,
          items: items.map((item) => {
            const blocks: Array<MdBlock> = [];
            collectBlocks(item.tokens ?? [], depth + 1, blocks);
            return blocks;
          }),
        });
        break;
      }
      case "blockquote": {
        if (depth >= MAX_NESTING_DEPTH) {
          splice(token.tokens ?? []);
          break;
        }
        const children: Array<MdBlock> = [];
        collectBlocks(token.tokens ?? [], depth + 1, children);
        out.push({ type: "blockquote", children });
        break;
      }
      case "hr":
        out.push({ type: "rule" });
        break;
      case "table": {
        const children = tableSource(token, depth);
        const above = out.at(-1);
        // With no blank line before it, the source is one paragraph with the
        // prose above, as it is to a parser that knows no tables.
        if (
          above?.type === "paragraph" &&
          (previous?.type === "paragraph" || previous?.type === "text") &&
          !/\n[ \t]*\n$/.test(previous.raw ?? "")
        ) {
          const joined = [...above.children];
          for (const node of [{ type: "text", value: "\n" } as const, ...children]) {
            pushInline(joined, node);
          }
          out[out.length - 1] = { type: "paragraph", children: joined };
        } else {
          out.push({ type: "paragraph", children });
        }
        break;
      }
      case "html": {
        // Raw HTML is shown as written, as one paragraph per block.
        const value = (token.text ?? "").trim();
        if (value) {
          out.push({ type: "paragraph", children: [{ type: "text", value }] });
        }
        break;
      }
      case "text": {
        // Tight list items and stray text arrive as bare `text` at block level.
        // Promoting them to paragraphs keeps the model free of a second way to
        // say "prose", which the natives would otherwise each handle differently.
        const lead: Array<MdInline> = marker ? [{ type: "text", value: marker }] : [];
        marker = "";
        out.push({ type: "paragraph", children: inlines([token], lead) });
        break;
      }
      default:
        if (token.text) {
          out.push({
            type: "paragraph",
            children: [{ type: "text", value: decodeReferences(token.text) }],
          });
        }
        break;
    }
    previous = token;
  }

  flushMarker();
};

/**
 * Normalise `marked` inline tokens into the shared inline model.
 *
 * Unknown token types fall through to their text rather than vanishing. An
 * agent explaining HTML should not have the explanation disappear because the
 * parser classified part of it as raw HTML, and dropping content silently is
 * the worst available failure for a transcript.
 */
export function inlineFromMarked(tokens: ReadonlyArray<MarkedToken> | undefined): Array<MdInline> {
  const out: Array<MdInline> = [];
  collectInlines(tokens ?? [], 0, out);
  return out;
}

/** Normalise `marked.lexer()` output into the shared block model. */
export function blocksFromMarked(tokens: ReadonlyArray<MarkedToken> | undefined): Array<MdBlock> {
  const out: Array<MdBlock> = [];
  collectBlocks(tokens ?? [], 0, out);
  return out;
}

/**
 * Lex markdown source and normalise it. Renderers call this with `marked.lexer`.
 *
 * `marked` recurses once per nested construct, before the depth cap can apply,
 * so deeply nested input overflows its stack. A source it cannot lex is shown as
 * written: one message must never take a transcript down.
 */
export function blocksFromMarkdown(
  source: string,
  lex: (source: string) => ReadonlyArray<MarkedToken>,
): Array<MdBlock> {
  let tokens: ReadonlyArray<MarkedToken>;
  try {
    tokens = lex(source);
  } catch {
    // Every failure, because engines disagree on what a stack overflow throws.
    return [{ type: "paragraph", children: [{ type: "text", value: source }] }];
  }
  return blocksFromMarked(tokens);
}

/**
 * Plain text of a block tree — for `aria-label`, copy, and truncation measurement.
 *
 * Code blocks contribute their source. A screen reader announcing a message
 * needs to know code was there; skipping it would make an answer that is mostly
 * a snippet read as almost empty.
 */
export function markdownPlainText(blocks: ReadonlyArray<MdBlock>): string {
  const inlineText = (nodes: ReadonlyArray<MdInline>): string =>
    nodes
      .map((node) => {
        switch (node.type) {
          case "text":
          case "code":
            return node.value;
          case "break":
            return " ";
          default:
            return inlineText(node.children);
        }
      })
      .join("");

  const blockText = (list: ReadonlyArray<MdBlock>): Array<string> =>
    list.flatMap((block) => {
      switch (block.type) {
        case "paragraph":
        case "heading":
          return [inlineText(block.children)];
        case "code":
          return [block.value];
        case "blockquote":
          return blockText(block.children);
        case "list":
          return block.items.flatMap((item) => blockText(item));
        case "rule":
          return [];
        default: {
          const _exhaustive: never = block;
          return [];
        }
      }
    });

  return blockText(blocks).filter(Boolean).join("\n");
}
