//! The markdown block model shared by every Poodle target — Rust side.
//!
//! Contract: `docs/contracts/components/agent-message.md`, "Markdown Subset".
//!
//! Agent output is markdown, and Poodle renders it on four targets that cannot
//! share a parser: the web has `marked`, the natives have `pulldown-cmark`.
//! Left alone the two would disagree — on tight vs loose lists, on soft breaks,
//! on what an unannotated fence means — and the disagreement would surface as
//! "the desktop build renders this answer differently", months later, with no
//! obvious cause.
//!
//! So neither parser's output is the model. Both normalise into the blocks
//! below, and `packages/contracts/headless/vectors/markdown-blocks.json` pins
//! what each source must produce in both languages. The vectors are generated
//! from the web target, which is the parity authority.
//!
//! Mirror of core `markdown-blocks.ts`.

use pulldown_cmark::{CodeBlockKind, Event, HeadingLevel, LinkType, Options, Parser, Tag, TagEnd};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum MdInline {
    Text(String),
    Code(String),
    Strong(Vec<MdInline>),
    Em(Vec<MdInline>),
    Del(Vec<MdInline>),
    Link {
        href: String,
        children: Vec<MdInline>,
    },
    Break,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum MdBlock {
    Paragraph(Vec<MdInline>),
    Heading {
        level: u8,
        children: Vec<MdInline>,
    },
    Code {
        lang: Option<String>,
        value: String,
    },
    List {
        ordered: bool,
        start: u64,
        items: Vec<Vec<MdBlock>>,
    },
    Blockquote(Vec<MdBlock>),
    Rule,
}

/// How many containers (lists, blockquotes, emphasis, strikethrough, links) may
/// nest in the model. A deeper container is not emitted; its content joins the
/// deepest one that is. This bounds the recursion in [`markdown_plain_text`], in
/// drop glue and in every renderer. Mirrors `MAX_NESTING_DEPTH` in the core.
const MAX_NESTING_DEPTH: usize = 32;

/// Where the walker is currently appending. Blocks and inlines are collected
/// separately because a paragraph can close while a list is still open.
#[derive(Debug)]
enum Frame {
    Blocks(Vec<MdBlock>),
    Inlines(Vec<MdInline>),
}

struct Walker {
    stack: Vec<Frame>,
    /// (ordered, start) for each open list, innermost last.
    lists: Vec<(bool, u64)>,
    /// Item block-lists for each open list, innermost last.
    list_items: Vec<Vec<Vec<MdBlock>>>,
    /// Pending code fence language, held between Start and End.
    code_lang: Vec<Option<String>>,
    heading_level: Vec<u8>,
    link_href: Vec<String>,
    /// The open HTML block's source, which arrives one line per event.
    html_block: Option<String>,
    /// Open containers, counting those past [`MAX_NESTING_DEPTH`].
    depth: usize,
}

impl Walker {
    fn new() -> Self {
        Self {
            stack: vec![Frame::Blocks(Vec::new())],
            lists: Vec::new(),
            list_items: Vec::new(),
            code_lang: Vec::new(),
            heading_level: Vec::new(),
            link_href: Vec::new(),
            html_block: None,
            depth: 0,
        }
    }

    /// Enter a container. `false` means it is too deep to emit.
    fn descend(&mut self) -> bool {
        self.depth += 1;
        self.depth <= MAX_NESTING_DEPTH
    }

    /// Leave a container. `false` means it was too deep to emit.
    fn ascend(&mut self) -> bool {
        let emitted = self.depth <= MAX_NESTING_DEPTH;
        self.depth = self.depth.saturating_sub(1);
        emitted
    }

    fn open_link(&mut self, link_type: LinkType, dest_url: &str) {
        if self.descend() {
            // `pulldown-cmark` leaves the scheme off `<a@b.com>`.
            let href = if link_type == LinkType::Email {
                format!("mailto:{dest_url}")
            } else {
                dest_url.to_string()
            };
            self.link_href.push(href);
            self.open_inlines();
        }
    }

    /// Close an inline container, unless it was too deep to open.
    fn close_span(&mut self, wrap: impl FnOnce(&mut Self, Vec<MdInline>) -> MdInline) {
        if self.ascend() {
            let children = self.close_inlines();
            let span = wrap(self, children);
            self.push_inline(span);
        }
    }

    fn push_block(&mut self, block: MdBlock) {
        for frame in self.stack.iter_mut().rev() {
            if let Frame::Blocks(blocks) = frame {
                blocks.push(block);
                return;
            }
        }
    }

    fn push_inline(&mut self, inline: MdInline) {
        // Tight list items omit paragraph events. Open the paragraph frame
        // on the first inline, including when a formatting span just closed.
        if matches!(self.stack.last(), Some(Frame::Blocks(_))) {
            self.open_inlines();
        }
        if let Some(Frame::Inlines(inlines)) = self.stack.last_mut() {
            // Contiguous text merges into one node. `pulldown-cmark` splits text
            // on entity and escape boundaries where `marked` does not, and an
            // unmerged split would be a structural difference the vectors catch
            // even though the rendered result is identical.
            if let (MdInline::Text(next), Some(MdInline::Text(prev))) =
                (&inline, inlines.last_mut())
            {
                prev.push_str(next);
                return;
            }
            inlines.push(inline);
        }
    }

    fn open_inlines(&mut self) {
        self.stack.push(Frame::Inlines(Vec::new()));
    }

    fn close_inlines(&mut self) -> Vec<MdInline> {
        match self.stack.pop() {
            Some(Frame::Inlines(inlines)) => inlines,
            Some(other) => {
                self.stack.push(other);
                Vec::new()
            }
            None => Vec::new(),
        }
    }

    fn open_blocks(&mut self) {
        self.stack.push(Frame::Blocks(Vec::new()));
    }

    fn close_blocks(&mut self) -> Vec<MdBlock> {
        match self.stack.pop() {
            Some(Frame::Blocks(blocks)) => blocks,
            Some(other) => {
                self.stack.push(other);
                Vec::new()
            }
            None => Vec::new(),
        }
    }

    /// Close a bare inline run and file it as a paragraph.
    ///
    /// A tight list item emits no paragraph events, so its text arrives with no
    /// inline frame open and one gets opened on demand. That frame has to be
    /// closed before anything block-level starts inside the same item, or a
    /// nested list would be filed ahead of the text introducing it.
    fn flush_pending_inlines(&mut self) {
        if matches!(self.stack.last(), Some(Frame::Inlines(_))) {
            let children = self.close_inlines();
            if !children.is_empty() {
                self.push_block(MdBlock::Paragraph(children));
            }
        }
    }
}

fn heading_level_number(level: HeadingLevel) -> u8 {
    match level {
        HeadingLevel::H1 => 1,
        HeadingLevel::H2 => 2,
        HeadingLevel::H3 => 3,
        HeadingLevel::H4 => 4,
        HeadingLevel::H5 => 5,
        HeadingLevel::H6 => 6,
    }
}

/// Parse markdown into the shared block model.
pub fn parse_markdown(source: &str) -> Vec<MdBlock> {
    let mut options = Options::empty();
    // `marked` has GFM on by default, so strikethrough must be enabled here or
    // `~~gone~~` would arrive as literal tildes on the natives only.
    options.insert(Options::ENABLE_STRIKETHROUGH);

    let mut walker = Walker::new();

    for event in Parser::new_ext(source, options) {
        match event {
            Event::Start(tag) => match tag {
                Tag::Paragraph => walker.open_inlines(),
                Tag::Heading { level, .. } => {
                    walker.flush_pending_inlines();
                    walker.heading_level.push(heading_level_number(level));
                    walker.open_inlines();
                }
                Tag::CodeBlock(kind) => {
                    walker.flush_pending_inlines();
                    let lang = match kind {
                        CodeBlockKind::Fenced(info) => {
                            // Only the language word; `marked` drops the rest of
                            // the info string, and an unannotated fence is
                            // `None` rather than `Some("")` so a renderer can
                            // tell "no language" from "empty language".
                            info.split_whitespace().next().map(str::to_string)
                        }
                        CodeBlockKind::Indented => None,
                    };
                    walker.code_lang.push(lang.filter(|s| !s.is_empty()));
                    walker.open_inlines();
                }
                Tag::HtmlBlock => {
                    walker.flush_pending_inlines();
                    walker.html_block = Some(String::new());
                }
                Tag::List(start) => {
                    walker.flush_pending_inlines();
                    if walker.descend() {
                        walker.lists.push((start.is_some(), start.unwrap_or(1)));
                        walker.list_items.push(Vec::new());
                    }
                }
                Tag::Item => {
                    // An item of a flattened list still ends the run before it.
                    walker.flush_pending_inlines();
                    if walker.depth <= MAX_NESTING_DEPTH {
                        walker.open_blocks();
                    }
                }
                Tag::BlockQuote(_) => {
                    walker.flush_pending_inlines();
                    if walker.descend() {
                        walker.open_blocks();
                    }
                }
                Tag::Strong | Tag::Emphasis | Tag::Strikethrough => {
                    if walker.descend() {
                        walker.open_inlines();
                    }
                }
                Tag::Link {
                    link_type,
                    dest_url,
                    ..
                } => walker.open_link(link_type, &dest_url),
                _ => {}
            },
            Event::End(tag) => match tag {
                TagEnd::Paragraph => {
                    let children = walker.close_inlines();
                    walker.push_block(MdBlock::Paragraph(children));
                }
                TagEnd::Heading(_) => {
                    let children = walker.close_inlines();
                    let level = walker.heading_level.pop().unwrap_or(1);
                    walker.push_block(MdBlock::Heading { level, children });
                }
                TagEnd::CodeBlock => {
                    let inlines = walker.close_inlines();
                    let mut value = String::new();
                    for inline in inlines {
                        if let MdInline::Text(text) = inline {
                            value.push_str(&text);
                        }
                    }
                    // `marked` drops the newline that ends the last line, but
                    // keeps trailing blank lines; `pulldown-cmark` keeps all.
                    if value.len() > 1 && value.ends_with('\n') && !value.ends_with("\n\n") {
                        value.pop();
                    }
                    let lang = walker.code_lang.pop().flatten();
                    walker.push_block(MdBlock::Code { lang, value });
                }
                TagEnd::HtmlBlock => {
                    // Raw HTML is shown as written, as one paragraph per block.
                    let html = walker.html_block.take().unwrap_or_default();
                    let trimmed = html.trim();
                    if !trimmed.is_empty() {
                        walker.push_block(MdBlock::Paragraph(vec![MdInline::Text(
                            trimmed.to_string(),
                        )]));
                    }
                }
                TagEnd::Item => {
                    // A tight list emits no paragraph events, so item content
                    // arrives as bare inlines. The web model always wraps item
                    // content in blocks, and normalising here is what removes
                    // tight-vs-loose as a source of divergence.
                    //
                    // Order matters: the inline run closes first so it lands in
                    // the item's own block frame. Closing the blocks first finds
                    // the inline frame on top, leaves the block frame orphaned
                    // on the stack, and the enclosing list then files itself
                    // into the orphan instead of the document.
                    walker.flush_pending_inlines();
                    if walker.depth <= MAX_NESTING_DEPTH {
                        let blocks = walker.close_blocks();
                        if let Some(items) = walker.list_items.last_mut() {
                            items.push(blocks);
                        }
                    }
                }
                TagEnd::List(_) => {
                    if walker.ascend() {
                        let items = walker.list_items.pop().unwrap_or_default();
                        let (ordered, start) = walker.lists.pop().unwrap_or((false, 1));
                        walker.push_block(MdBlock::List {
                            ordered,
                            start,
                            items,
                        });
                    }
                }
                TagEnd::BlockQuote(_) => {
                    walker.flush_pending_inlines();
                    if walker.ascend() {
                        let blocks = walker.close_blocks();
                        walker.push_block(MdBlock::Blockquote(blocks));
                    }
                }
                TagEnd::Strong => walker.close_span(|_, children| MdInline::Strong(children)),
                TagEnd::Emphasis => walker.close_span(|_, children| MdInline::Em(children)),
                TagEnd::Strikethrough => walker.close_span(|_, children| MdInline::Del(children)),
                TagEnd::Link => walker.close_span(|walker, children| MdInline::Link {
                    href: walker.link_href.pop().unwrap_or_default(),
                    children,
                }),
                _ => {}
            },
            // An HTML block's indentation arrives as text inside the block.
            Event::Text(text) => match walker.html_block.as_mut() {
                Some(buffer) => buffer.push_str(&text),
                None => walker.push_inline(MdInline::Text(text.to_string())),
            },
            Event::Code(code) => walker.push_inline(MdInline::Code(code.to_string())),
            // A soft break is a source line wrap, which `marked` keeps as a
            // newline inside the text rather than as a node.
            Event::SoftBreak => walker.push_inline(MdInline::Text("\n".to_string())),
            Event::HardBreak => walker.push_inline(MdInline::Break),
            Event::Rule => {
                walker.flush_pending_inlines();
                walker.push_block(MdBlock::Rule);
            }
            // Block HTML, which only arrives between the block's start and end.
            Event::Html(html) => {
                if let Some(buffer) = walker.html_block.as_mut() {
                    buffer.push_str(&html);
                }
            }
            // Degrade to text rather than dropping it. An agent explaining
            // HTML must not have the explanation disappear because the parser
            // classified part of it as raw HTML.
            Event::InlineHtml(html) => walker.push_inline(MdInline::Text(html.to_string())),
            _ => {}
        }
    }

    match walker.stack.into_iter().next() {
        Some(Frame::Blocks(blocks)) => blocks,
        _ => Vec::new(),
    }
}

/// Plain text of a block tree — for accessible names, copy, and measurement.
///
/// Code blocks contribute their source: a screen reader announcing a message
/// needs to know code was there, and skipping it would make an answer that is
/// mostly a snippet read as almost empty.
pub fn markdown_plain_text(blocks: &[MdBlock]) -> String {
    fn inline_text(nodes: &[MdInline], out: &mut String) {
        for node in nodes {
            match node {
                MdInline::Text(value) | MdInline::Code(value) => out.push_str(value),
                MdInline::Break => out.push(' '),
                MdInline::Strong(children)
                | MdInline::Em(children)
                | MdInline::Del(children)
                | MdInline::Link { children, .. } => inline_text(children, out),
            }
        }
    }

    fn block_text(blocks: &[MdBlock], lines: &mut Vec<String>) {
        for block in blocks {
            match block {
                MdBlock::Paragraph(children) | MdBlock::Heading { children, .. } => {
                    let mut line = String::new();
                    inline_text(children, &mut line);
                    lines.push(line);
                }
                MdBlock::Code { value, .. } => lines.push(value.clone()),
                MdBlock::Blockquote(children) => block_text(children, lines),
                MdBlock::List { items, .. } => {
                    for item in items {
                        block_text(item, lines);
                    }
                }
                MdBlock::Rule => {}
            }
        }
    }

    let mut lines = Vec::new();
    block_text(blocks, &mut lines);
    lines.retain(|line| !line.is_empty());
    lines.join("\n")
}
