//! Poodle headless behavior core — Rust mirror.
//!
//! Hand-ported from `packages/core` (TypeScript). Machines are pure:
//! `transition(state?, context, event) -> (state?, context, effects)`.
//! Adapters such as GPUI own reactivity and execute effect intents.
//! Parity with the TS core is enforced by the shared JSON conformance
//! vectors in `vectors/`, executed by both runtimes.
//! See docs/knowledge/architecture/006-headless-core-and-machine-model.md.

pub mod active_option;
pub mod agent_plan;
pub mod agent_question;
pub mod agent_subagent;
pub mod agent_transcript;
pub mod audio;
pub mod checkbox;
pub mod color;
pub mod cross_window_drag;
pub mod date;
pub mod disclosure;
pub mod drag_drop;
pub mod duration;
pub mod edit;
pub mod external_file_drag;
pub mod file_upload;
mod fixed_decimal;
pub mod history_center;
pub mod hover;
pub mod licence;
pub mod listbox;
pub mod menu;
pub mod modal;
pub mod model_connection;
pub mod motion_policy;
pub mod nav;
pub mod number_input;
pub mod pagination;
pub mod popover;
pub mod rating;
pub mod select;
pub mod selection;
pub mod single_select;
pub mod slider;
pub mod switch;
pub mod tabs;
pub mod text_input;
pub mod theme_resolver;
pub mod theme_tokens;
pub mod time_input;
pub mod toggle_group;
pub mod token;
pub mod tree;
pub mod update;
