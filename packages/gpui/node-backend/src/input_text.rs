//! The value of an input, with a caret and selection drawn at measured
//! positions.
//!
//! Everything else in this backend maps a `Node` onto a `div`. This does not,
//! because a caret cannot be laid out: putting it at character 4 means knowing
//! how wide the first four glyphs are in this font at this size, and only the
//! text system knows that. gpui's own `examples/input.rs` is the reference —
//! `shape_line` to measure, `x_for_index` to place the caret, and
//! `closest_index_for_x` to turn a click back into a character index.
//!
//! Selection and caret are **painted quads**, not layout participants. An
//! earlier pass split the value into sibling text runs so the caret could sit
//! between them; that positions a caret without measuring, but it re-shapes
//! the text at every run boundary (so glyphs shift as the caret moves through
//! kerned pairs), and it cannot answer "which character did I click on?" at
//! all.
//!
//! The character/byte boundary lives here. The vocabulary speaks character
//! indices; `ShapedLine` speaks bytes. Conversions happen at the edges of this
//! file and nowhere else.

use std::cell::RefCell;
use std::collections::HashMap;
use std::time::{Duration, Instant};

use poodle_headless::text_input::{coalesces, EditSnapshot, EditState};
use poodle_node::{Node, NodeKind};

use gpui::{
    fill, point, px, relative, size, App, Bounds, Element, ElementId, GlobalElementId, Hsla,
    LayoutId, PaintQuad, Pixels, Point, ShapedLine, Style, TextRun, Window,
};

/// Full blink cycle. Matches the platform default closely enough that a caret
/// next to a native field does not look wrong.
const BLINK_PERIOD: Duration = Duration::from_millis(1060);

/// What the last paint measured, kept so a *later* mouse event can ask where a
/// character is. Mouse-down carries a position and nothing else; without the
/// previous frame's line there is no way to resolve it. Same trick as the gpui
/// example's `last_layout`/`last_bounds`.
struct Measured {
    line: ShapedLine,
    bounds: Bounds<Pixels>,
    /// The x the text was actually painted at, which is the field's left edge
    /// minus any scroll.
    origin_x: Pixels,
    /// The text the line was shaped from, so index conversions use the same
    /// string the measurement did.
    text: String,
}

thread_local! {
    static MEASURED: RefCell<HashMap<String, Measured>> = RefCell::new(HashMap::new());
    /// When each field's caret last moved or its value changed. A caret is
    /// solid immediately after you touch it and only then starts blinking —
    /// blinking straight through a keystroke reads as a dropped character.
    static BLINK_EPOCH: RefCell<HashMap<String, (Instant, String)>> = RefCell::new(HashMap::new());
    /// How far each focused field has scrolled its text left to keep the caret
    /// visible. Cleared on blur, so a field re-read from the start.
    static SCROLL: RefCell<HashMap<String, Pixels>> = RefCell::new(HashMap::new());
    /// Undo history per field: the snapshots, and where in them we are.
    ///
    /// Backend-side because it is ephemeral UI state, the same class as the
    /// blink phase above — it belongs to the field while it is on screen and
    /// means nothing afterwards. Keeping it here also means every field gets
    /// undo without its host storing anything.
    static HISTORY: RefCell<HashMap<String, History>> = RefCell::new(HashMap::new());
    /// The range currently being composed by an input method, as character
    /// indices. `None` means no composition is in progress.
    static MARKED: RefCell<HashMap<String, (usize, usize)>> = RefCell::new(HashMap::new());
    /// Provisional composing text keyed by field id. Paint splices this over
    /// the committed value; `on_edit_insert` must not run until commit.
    static COMPOSING: RefCell<HashMap<String, String>> = RefCell::new(HashMap::new());
}

pub(crate) fn marked_range(id: &str) -> Option<(usize, usize)> {
    MARKED.with(|m| m.borrow().get(id).copied())
}

pub(crate) fn set_marked(id: &str, range: (usize, usize)) {
    MARKED.with(|m| {
        m.borrow_mut().insert(id.to_string(), range);
    });
}

pub(crate) fn clear_marked(id: &str) {
    MARKED.with(|m| {
        m.borrow_mut().remove(id);
    });
    COMPOSING.with(|c| {
        c.borrow_mut().remove(id);
    });
}

pub(crate) fn composing_text(id: &str) -> Option<String> {
    COMPOSING.with(|c| c.borrow().get(id).cloned())
}

pub(crate) fn set_composing(id: &str, text: String) {
    COMPOSING.with(|c| {
        c.borrow_mut().insert(id.to_string(), text);
    });
}

/// Where a character range sits on screen, for an IME candidate window.
pub(crate) fn bounds_for_chars(id: &str, from: usize, to: usize) -> Option<Bounds<Pixels>> {
    MEASURED.with(|m| {
        let m = m.borrow();
        let measured = m.get(id)?;
        let x0 = measured
            .line
            .x_for_index(byte_for_char(&measured.text, from));
        let x1 = measured.line.x_for_index(byte_for_char(&measured.text, to));
        Some(Bounds::from_corners(
            gpui::point(measured.origin_x + x0, measured.bounds.top()),
            gpui::point(measured.origin_x + x1, measured.bounds.bottom()),
        ))
    })
}

#[derive(Default)]
pub(crate) struct History {
    entries: Vec<EditSnapshot>,
    /// Index of the entry currently on screen.
    cursor: usize,
    /// Whether the entry at `cursor` was created by a typing run still in
    /// progress.
    ///
    /// Without this, the first keystroke of a run coalesces into the entry
    /// holding the *pre-edit* state and destroys it, so a whole run collapses
    /// to one entry and there is nothing left to undo to. The first change
    /// pushes and opens the run; the rest replace.
    run_open: bool,
}

/// Whether this node is the one the backend paints a value for — the shapes
/// [`crate::to_gpui`] turns into an [`InputText`], and so the only nodes that
/// measure, scroll, blink, compose or record history.
pub(crate) fn paints_value(node: &Node) -> bool {
    match &node.kind {
        // A field's value drawn as text: one control in the accessibility
        // tree, with the caret channel asking for measurement.
        NodeKind::Text { content } => node.caret.is_some_and(|caret| {
            (node.masked && !caret.showing_placeholder) || !content.contains('\n')
        }),
        // A childless input draws its own value; a composite one delegates to
        // a styled subtree and the backend must not duplicate it underneath.
        NodeKind::Input { value, placeholder } => {
            if !node.children.is_empty() {
                return false;
            }
            let display = if value.is_empty() { placeholder } else { value };
            (node.masked && !value.is_empty()) || !display.contains('\n')
        }
        _ => false,
    }
}

/// The id every piece of a field's transient text state is keyed by: the
/// measured line, the scroll offset, the blink epoch, the marked range, the
/// composing text, and the undo history.
///
/// All of it belongs to the node that *paints* the value, because that is the
/// only one that sees an edit's result — the component computes the new value
/// from a keystroke, and it arrives on the next frame. Keys and focus land
/// somewhere else: on the focusable field root. The two coincide for a
/// childless input (native `EditableLabel`) and differ for a composite field
/// (`TextInput`, whose value is a `<field-id>-value` text child among affixes
/// and counters).
///
/// Derived from the node's shape rather than from a naming convention, and
/// derived in exactly one place, so a repair for either shape cannot regress
/// the other.
pub(crate) fn painted_key(node: &Node, field_id: &str) -> String {
    // Only a field goes looking. Every focus-tracked node asks this once per
    // frame, and a panel or a list row would otherwise walk its whole subtree
    // for an answer that is always its own id.
    if node.caret.is_none() && !matches!(node.kind, NodeKind::Input { .. }) {
        return field_id.to_string();
    }
    fn find(node: &Node) -> Option<String> {
        if paints_value(node) {
            let id = crate::element_id_string(node);
            return (!id.is_empty()).then_some(id);
        }
        node.children.iter().find_map(find)
    }
    find(node).unwrap_or_else(|| field_id.to_string())
}

/// Record what a field currently holds, if it changed.
///
/// Called from paint, which is the only place that sees the *result* of an
/// edit: the backend forwards a keystroke and the component computes the new
/// value, so the new value only arrives on the next frame.
pub(crate) fn record(id: &str, value: &str, selection: (usize, usize)) {
    let snapshot = EditSnapshot {
        value: value.to_string(),
        state: EditState {
            anchor: selection.0,
            head: selection.1,
        },
    };
    HISTORY.with(|h| {
        let mut h = h.borrow_mut();
        let history = h.entry(id.to_string()).or_default();
        let current = history.entries.get(history.cursor).cloned();
        if let Some(current) = current {
            if current == snapshot {
                return;
            }
            // A fresh edit after undoing discards the redo tail, which is what
            // every editor does — the branch you abandoned is gone.
            history.entries.truncate(history.cursor + 1);
            let continues = coalesces(&current, &snapshot);
            if history.run_open && continues {
                history.entries[history.cursor] = snapshot;
                return;
            }
            history.run_open = continues;
        }
        history.entries.push(snapshot);
        history.cursor = history.entries.len() - 1;
    });
}

/// Step back one entry, returning what to restore.
pub(crate) fn undo(id: &str) -> Option<EditSnapshot> {
    HISTORY.with(|h| {
        let mut h = h.borrow_mut();
        let history = h.get_mut(id)?;
        history.run_open = false;
        if history.cursor == 0 {
            return None;
        }
        history.cursor -= 1;
        history.entries.get(history.cursor).cloned()
    })
}

/// Step forward again after an undo.
pub(crate) fn redo(id: &str) -> Option<EditSnapshot> {
    HISTORY.with(|h| {
        let mut h = h.borrow_mut();
        let history = h.get_mut(id)?;
        // Stepping through history ends any run, so typing after an undo starts
        // a new entry rather than rewriting the one just restored.
        history.run_open = false;
        if history.cursor + 1 >= history.entries.len() {
            return None;
        }
        history.cursor += 1;
        history.entries.get(history.cursor).cloned()
    })
}

/// Character index -> byte offset, clamped to the string.
fn byte_for_char(text: &str, char_index: usize) -> usize {
    text.char_indices()
        .nth(char_index)
        .map(|(byte, _)| byte)
        .unwrap_or(text.len())
}

/// Byte offset -> character index, the inverse of [`byte_for_char`].
fn char_for_byte(text: &str, byte: usize) -> usize {
    text.char_indices().take_while(|(b, _)| *b < byte).count()
}

/// Where a pointer x lands in a field's value, as a character index.
///
/// Answers from the last painted line, so it is only meaningful once the field
/// has been painted at least once — true for any field the user can click.
/// Returns `None` when this id has never been measured.
pub(crate) fn char_index_for_position(id: &str, position: Point<Pixels>) -> Option<usize> {
    MEASURED.with(|m| {
        let m = m.borrow();
        let measured = m.get(id)?;
        if measured.text.is_empty() {
            return Some(0);
        }
        let byte = measured
            .line
            .closest_index_for_x(position.x - measured.origin_x);
        Some(char_for_byte(&measured.text, byte))
    })
}

/// What the backend still holds for one painted text id.
///
/// The first five are transient: they describe a field as it is being edited
/// right now, and [`forget`] drops them when focus leaves. `history` is not —
/// undo reaches back across a focus excursion, so it lives for as long as the
/// field is mounted.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PaintedTextState {
    /// The last shaped line, which answers "which character did I click?".
    pub measured: bool,
    /// How far the value is scrolled to keep the caret visible.
    pub scrolled: bool,
    /// When the caret last moved, which is where the blink phase starts.
    pub blinking: bool,
    /// The range an input method is composing over.
    pub marked: bool,
    /// The provisional text an input method is composing.
    pub composing: bool,
    /// Undo/redo snapshots. Mounted-lifetime, not transient.
    pub history: bool,
}

/// Read back what the backend holds for a painted text id. An observation
/// surface for mounted regressions — the same class as `focus_state_for`.
pub fn painted_text_state_for(id: &str) -> PaintedTextState {
    PaintedTextState {
        measured: MEASURED.with(|m| m.borrow().contains_key(id)),
        scrolled: SCROLL.with(|s| s.borrow().contains_key(id)),
        blinking: BLINK_EPOCH.with(|b| b.borrow().contains_key(id)),
        marked: MARKED.with(|m| m.borrow().contains_key(id)),
        composing: COMPOSING.with(|c| c.borrow().contains_key(id)),
        history: HISTORY.with(|h| h.borrow().contains_key(id)),
    }
}

/// The exact text shaped for a painted input value in the current frame.
///
/// This is a read-only mounted-regression channel. It reports the backend's
/// paint input and never participates in editing or host-state ownership.
pub fn painted_text_for(id: &str) -> Option<String> {
    MEASURED.with(|measured| measured.borrow().get(id).map(|line| line.text.clone()))
}

/// Drop a field's cached measurement. Called when a field loses focus so a
/// stale line cannot answer a click on whatever replaced it.
pub(crate) fn forget(id: &str) {
    MEASURED.with(|m| {
        m.borrow_mut().remove(id);
    });
    BLINK_EPOCH.with(|b| {
        b.borrow_mut().remove(id);
    });
    SCROLL.with(|s| {
        s.borrow_mut().remove(id);
    });
    MARKED.with(|m| {
        m.borrow_mut().remove(id);
    });
    COMPOSING.with(|c| {
        c.borrow_mut().remove(id);
    });
}

pub(crate) struct InputText {
    pub id: String,
    /// Platform text services (dead keys, IME) for this field, registered while
    /// it holds focus. `None` for a field with no edit channels.
    pub ime: Option<crate::ime::NodeInputHandler>,
    /// The value or placeholder before any display masking.
    pub display: String,
    /// The value itself, retained for edits and undo.
    pub value: String,
    pub masked: bool,
    pub color: Hsla,
    /// `None` when unfocused: no caret, no selection, no blink.
    pub selection: Option<(usize, usize)>,
    pub caret_color: Hsla,
    pub selection_color: Hsla,
    pub focused: bool,
}

pub(crate) struct PrepaintState {
    line: Option<ShapedLine>,
    caret: Option<PaintQuad>,
    selection: Option<PaintQuad>,
    blinking: bool,
    /// Where the text is actually drawn, once the caret has been scrolled into
    /// view. Hit-testing has to use the same origin or clicks land on the
    /// wrong character in a scrolled field.
    origin_x: Pixels,
}

impl Element for InputText {
    type RequestLayoutState = ();
    type PrepaintState = PrepaintState;

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn source_location(&self) -> Option<&'static core::panic::Location<'static>> {
        None
    }

    fn request_layout(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&gpui::InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, Self::RequestLayoutState) {
        let mut style = Style::default();
        style.size.width = relative(1.).into();
        style.size.height = window.line_height().into();
        (window.request_layout(style, [], cx), ())
    }

    fn prepaint(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&gpui::InspectorElementId>,
        bounds: Bounds<Pixels>,
        _request_layout: &mut Self::RequestLayoutState,
        window: &mut Window,
        _cx: &mut App,
    ) -> Self::PrepaintState {
        let style = window.text_style();
        let font_size = style.font_size.to_pixels(window.rem_size());
        let display = display_with_composition(self);
        // Shaped bullets and the underlying value use different byte offsets.
        // With a placeholder, the only valid caret position is zero.
        let caret_text = if self.masked && !self.value.is_empty() {
            &display
        } else {
            &self.value
        };
        let run = TextRun {
            len: display.len(),
            font: style.font(),
            color: self.color,
            background_color: None,
            underline: None,
            strikethrough: None,
        };
        let line = window
            .text_system()
            .shape_line(display.clone().into(), font_size, &[run], None);

        // The caret is the height of the text, not the field — a field-height
        // caret in a padded input looks like a divider.
        let caret_h = font_size * 1.2;
        let caret_top = bounds.top() + (bounds.size.height - caret_h) / 2.0;

        // Scroll the caret into view. A value wider than its field is clipped,
        // and without this the caret walks off the right edge and typing
        // continues somewhere you cannot see.
        let width = bounds.size.width;
        let scroll = if let Some((_, head)) = self.selection.filter(|_| self.focused) {
            let caret_x = line.x_for_index(byte_for_char(caret_text, head));
            let previous = SCROLL.with(|s| s.borrow().get(&self.id).copied().unwrap_or(px(0.0)));
            // Keep a character of context either side, so the caret never sits
            // flush against the edge it just reached.
            let margin = px(8.0);
            let scroll = if caret_x - previous > width - margin {
                caret_x - width + margin
            } else if caret_x - previous < margin {
                (caret_x - margin).max(px(0.0))
            } else {
                previous
            };
            // Never scroll past the end of the text: short values stay put.
            let scroll = scroll.min((line.width - width).max(px(0.0))).max(px(0.0));
            SCROLL.with(|s| {
                s.borrow_mut().insert(self.id.clone(), scroll);
            });
            scroll
        } else {
            SCROLL.with(|s| {
                s.borrow_mut().remove(&self.id);
            });
            px(0.0)
        };
        let origin_x = bounds.left() - scroll;

        let mut caret = None;
        let mut selection = None;
        let mut blinking = false;

        if let Some((start, end)) = self.selection.filter(|_| self.focused) {
            let (start, end) = if start <= end {
                (start, end)
            } else {
                (end, start)
            };
            if start == end {
                // Measured against the value, which is empty when the
                // placeholder is showing — so the caret sits at the start of
                // the prompt rather than somewhere inside it.
                let x = line.x_for_index(byte_for_char(caret_text, start));
                // Restart the blink whenever the value or the caret moved, so
                // typing never hides the caret mid-keystroke.
                let signature = format!("{}\u{0}{start}", self.value);
                let now = Instant::now();
                let epoch = BLINK_EPOCH.with(|b| {
                    let mut b = b.borrow_mut();
                    let entry = b
                        .entry(self.id.clone())
                        .or_insert_with(|| (now, signature.clone()));
                    if entry.1 != signature {
                        *entry = (now, signature.clone());
                    }
                    entry.0
                });
                let phase = now.duration_since(epoch).as_secs_f32() % BLINK_PERIOD.as_secs_f32();
                blinking = true;
                if phase < BLINK_PERIOD.as_secs_f32() / 2.0 {
                    caret = Some(fill(
                        Bounds::new(point(origin_x + x, caret_top), size(px(1.0), caret_h)),
                        self.caret_color,
                    ));
                }
            } else {
                let x0 = line.x_for_index(byte_for_char(caret_text, start));
                let x1 = line.x_for_index(byte_for_char(caret_text, end));
                selection = Some(fill(
                    Bounds::from_corners(
                        // Clamped to the field: a selection running past the
                        // visible run must not paint over the padding or the
                        // affixes beside it.
                        point((origin_x + x0).max(bounds.left()), caret_top),
                        point((origin_x + x1).min(bounds.right()), caret_top + caret_h),
                    ),
                    self.selection_color,
                ));
            }
        }

        PrepaintState {
            line: Some(line),
            caret,
            selection,
            blinking,
            origin_x,
        }
    }

    fn paint(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&gpui::InspectorElementId>,
        bounds: Bounds<Pixels>,
        _request_layout: &mut Self::RequestLayoutState,
        prepaint: &mut Self::PrepaintState,
        window: &mut Window,
        cx: &mut App,
    ) {
        if let Some(selection) = prepaint.selection.take() {
            window.paint_quad(selection);
        }
        let line = prepaint.line.take().expect("prepaint shapes the line");
        let text_top = bounds.top() + (bounds.size.height - window.line_height()) / 2.0;
        let origin_x = prepaint.origin_x;
        let _ = line.paint(
            point(origin_x, text_top),
            window.line_height(),
            gpui::TextAlign::Left,
            None,
            window,
            cx,
        );
        if let Some(caret) = prepaint.caret.take() {
            window.paint_quad(caret);
        }
        if prepaint.blinking {
            // Nothing else invalidates on a timer, so the blink has to ask for
            // the next frame itself. Only while focused: an idle window with an
            // unfocused field still parks at zero repaints.
            window.request_animation_frame();
        }

        if let Some(selection) = self.selection {
            record(&self.id, &self.value, selection);
        }

        // Platform text input, registered every frame while focused — gpui
        // collects handlers per frame, and only accepts them during paint.
        if self.focused {
            if let (Some(handler), Some(focus)) = (self.ime.take(), super::focused_handle()) {
                window.handle_input(&focus, handler, cx);
            }
        }
        MEASURED.with(|m| {
            m.borrow_mut().insert(
                self.id.clone(),
                Measured {
                    line,
                    bounds,
                    origin_x,
                    text: display_with_composition(self),
                },
            );
        });
    }
}

/// Use one bullet per character to preserve the index used by caret and hit tests.
pub(crate) fn mask_text(value: &str) -> String {
    "•".repeat(value.chars().count())
}

/// Paint shows composing text over the committed value without mutating it.
fn display_with_composition(element: &InputText) -> String {
    let Some(composing) = composing_text(&element.id).filter(|text| !text.is_empty()) else {
        return if element.masked && !element.value.is_empty() {
            mask_text(&element.value)
        } else {
            element.display.clone()
        };
    };
    if element.masked {
        return "•".repeat(element.value.chars().count() + composing.chars().count());
    }
    let start = marked_range(&element.id)
        .map(|(s, _)| s)
        .unwrap_or(element.selection.map(|(a, _)| a).unwrap_or(0));
    let chars: Vec<char> = element.value.chars().collect();
    let start = start.min(chars.len());
    format!(
        "{}{}{}",
        chars[..start].iter().collect::<String>(),
        composing,
        chars[start..].iter().collect::<String>()
    )
}

/// Convenience for the backend: build the element from a node's input kind.
#[expect(
    clippy::too_many_arguments,
    reason = "the backend constructor mirrors the resolved input node contract"
)]
pub(crate) fn input_text(
    id: String,
    display: String,
    value: String,
    masked: bool,
    color: Hsla,
    selection: Option<(usize, usize)>,
    caret_color: Hsla,
    selection_color: Hsla,
    focused: bool,
) -> InputText {
    InputText {
        id,
        ime: None,
        display,
        value,
        masked,
        color,
        selection,
        caret_color,
        selection_color,
        focused,
    }
}

// Shared drag-select state: which field is mid-drag, and the anchor the drag
// started from. Selection needs an anchor that survives across move events.
thread_local! {
    static SELECTING: RefCell<Option<(String, usize)>> = const { RefCell::new(None) };
}

pub(crate) fn begin_select(id: &str, anchor: usize) {
    SELECTING.with(|s| *s.borrow_mut() = Some((id.to_string(), anchor)));
}

pub(crate) fn drag_anchor(id: &str) -> Option<usize> {
    SELECTING.with(|s| {
        s.borrow()
            .as_ref()
            .filter(|(active, _)| active == id)
            .map(|(_, anchor)| *anchor)
    })
}

pub(crate) fn end_select() {
    SELECTING.with(|s| *s.borrow_mut() = None);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_masked_empty_field_shows_its_hint_and_obscures_ime_composition() {
        let id = "empty-password";
        let field = input_text(
            id.to_owned(),
            "Enter password".to_owned(),
            String::new(),
            true,
            gpui::white(),
            Some((0, 0)),
            gpui::white(),
            gpui::white(),
            true,
        );
        assert_eq!(display_with_composition(&field), "Enter password");
        crate::mark_composing(id, (0, 0), "é🔑");
        assert_eq!(display_with_composition(&field), "••");
        assert_eq!(crate::take_composing(id).as_deref(), Some("é🔑"));
        assert_eq!(display_with_composition(&field), "Enter password");
    }

    /// The vocabulary counts characters; `ShapedLine` counts bytes. Every
    /// caret position crosses that boundary, so a multibyte value is where a
    /// naive `&value[..index]` puts the caret inside a glyph — or panics.
    #[test]
    fn char_and_byte_offsets_round_trip_through_multibyte_text() {
        let text = "héllo wörld";
        for char_index in 0..=text.chars().count() {
            let byte = byte_for_char(text, char_index);
            assert!(text.is_char_boundary(byte), "byte {byte} split a glyph");
            assert_eq!(char_for_byte(text, byte), char_index);
        }
    }

    #[test]
    fn char_offsets_past_the_end_clamp_to_the_length() {
        let text = "ab";
        assert_eq!(byte_for_char(text, 2), 2);
        assert_eq!(byte_for_char(text, 99), 2);
        assert_eq!(char_for_byte(text, 99), 2);
    }

    /// An emoji is one `char` in some places and several bytes everywhere;
    /// the caret must land after the whole thing, not inside it.
    #[test]
    fn a_caret_after_an_emoji_lands_on_a_boundary() {
        let text = "a🎈b";
        let byte = byte_for_char(text, 2);
        assert!(text.is_char_boundary(byte));
        assert_eq!(&text[..byte], "a🎈");
    }

    /// A drag anchor belongs to one field. Without the id check, a drag begun
    /// in one input would keep extending a selection over another.
    #[test]
    fn drag_anchors_are_scoped_to_the_field_that_started_the_drag() {
        begin_select("field-a", 3);
        assert_eq!(drag_anchor("field-a"), Some(3));
        assert_eq!(drag_anchor("field-b"), None);
        end_select();
        assert_eq!(drag_anchor("field-a"), None);
    }
}
