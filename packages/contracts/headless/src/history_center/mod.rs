//! HistoryCenter behaviour core. Mirror of core `history-center.ts`.
//!
//! A flat visible-row derivation over path pages plus the open forks, and the
//! machine that owns popover state, roving focus by row identity, the
//! disclosure tree and transient rejection display.
//!
//! Three rules carry the design, and every renderer depends on all three:
//!
//! - **Rows are flat and carry their topology as data.** Each row has a depth
//!   number, the entry it hangs off, and the fork it belongs to. No renderer
//!   recurses; core knows the topology, which is core's job. Two forks at one
//!   entry are never confusable with a fork off a fork, at any depth, and
//!   there is no depth cap.
//! - **Display order is reversed exactly once.** Pages arrive newest-first
//!   and display oldest-first, so joining in fetch order puts history
//!   backwards. Every level — the root and each nested run — reverses through
//!   the same join. `continuations` is not reversed: it is a picker, not a
//!   timeline.
//! - **Core holds only what is open.** Closing a level drops its
//!   continuations, pick, chosen fork, run pages and everything inner.
//!   Nothing is cached across a close and reopen.
//!
//! The record types are structural mirrors of the authority's shapes. Poodle
//! imports no authority type and no manifest gains one; the dependency runs
//! the other way. `checkout` is Poodle's own word for what a host maps onto
//! its own prefer operation.

mod machine;
mod records;
mod rows;

pub use machine::{
    history_center_rejection_message, history_center_transition, HistoryCenterContext,
    HistoryCenterEffect, HistoryCenterEvent, HistoryCenterFocusDirection,
    HistoryCenterRejectionCode, HistoryCenterResult, HistoryCenterState,
};
pub use records::{
    HistoryCenterOpenFork, HistoryContinuation, HistoryEntry, HistoryEntryPosition, HistoryPathPage,
};
pub use rows::{
    history_center_fork_count, history_center_forks_at, history_center_visible_rows,
    HistoryCenterRow, HistoryCenterRowId, HistoryCenterRowKind,
};

#[cfg(test)]
mod tests;
