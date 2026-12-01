//! Agent plan machinery. Mirror of core `agent-plan.ts`: the decision
//! lifecycle (pending → accepted / revised / dismissed), the badge wording,
//! and the summary a settled plan leaves in the transcript.
//!
//! Contract: `docs/contracts/components/agent-plan.md`.
//!
//! Unlike a question, a proposed plan does not block the turn: the turn is
//! complete, and the plan waits on the operator's next action.
//!
//! Parity with the TS core is enforced by `vectors/agent-plan.json`, run by
//! both runtimes.

use std::fmt;
use std::str::FromStr;

/// Where a proposed plan stands. `Pending` is the only undecided state.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum AgentPlanStatus {
    #[default]
    Pending,
    Accepted,
    Revised,
    Dismissed,
}

impl AgentPlanStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            AgentPlanStatus::Pending => "pending",
            AgentPlanStatus::Accepted => "accepted",
            AgentPlanStatus::Revised => "revised",
            AgentPlanStatus::Dismissed => "dismissed",
        }
    }

    /// The decided state this is, or `None` while it is pending.
    pub fn settled(self) -> Option<AgentPlanSettledStatus> {
        match self {
            AgentPlanStatus::Pending => None,
            AgentPlanStatus::Accepted => Some(AgentPlanSettledStatus::Accepted),
            AgentPlanStatus::Revised => Some(AgentPlanSettledStatus::Revised),
            AgentPlanStatus::Dismissed => Some(AgentPlanSettledStatus::Dismissed),
        }
    }

    pub fn is_settled(self) -> bool {
        self.settled().is_some()
    }
}

impl FromStr for AgentPlanStatus {
    type Err = ParseAgentPlanStatusError;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value {
            "pending" => Ok(AgentPlanStatus::Pending),
            "accepted" => Ok(AgentPlanStatus::Accepted),
            "revised" => Ok(AgentPlanStatus::Revised),
            "dismissed" => Ok(AgentPlanStatus::Dismissed),
            _ => Err(ParseAgentPlanStatusError {
                value: value.to_string(),
            }),
        }
    }
}

/// A string that names no [`AgentPlanStatus`].
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ParseAgentPlanStatusError {
    value: String,
}

impl fmt::Display for ParseAgentPlanStatusError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "unknown agent plan status {:?}", self.value)
    }
}

impl std::error::Error for ParseAgentPlanStatusError {}

/// The states a decision can settle a plan into.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AgentPlanSettledStatus {
    Accepted,
    Revised,
    Dismissed,
}

impl AgentPlanSettledStatus {
    pub fn as_str(self) -> &'static str {
        AgentPlanStatus::from(self).as_str()
    }
}

impl From<AgentPlanSettledStatus> for AgentPlanStatus {
    fn from(status: AgentPlanSettledStatus) -> Self {
        match status {
            AgentPlanSettledStatus::Accepted => AgentPlanStatus::Accepted,
            AgentPlanSettledStatus::Revised => AgentPlanStatus::Revised,
            AgentPlanSettledStatus::Dismissed => AgentPlanStatus::Dismissed,
        }
    }
}

/// The operator's decision on a proposed plan.
///
/// Data-only: who decided and why is provenance the host persists; the
/// component renders what it is given.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct AgentPlanDecision {
    pub status: AgentPlanSettledStatus,
    /// ISO timestamp, formatted by the host. `None` when the host does not
    /// track it.
    pub decided_at: Option<String>,
}

/// True while the plan still waits on the operator.
pub fn can_decide_plan(status: AgentPlanStatus) -> bool {
    !status.is_settled()
}

/// Settle a pending plan.
///
/// Returns `None` for an already-settled plan: a decision the host has acted
/// on cannot be re-decided, for the same reason the transcript record carries
/// no re-decide affordance.
pub fn decide_plan(
    status: AgentPlanStatus,
    next: AgentPlanSettledStatus,
    decided_at: Option<&str>,
) -> Option<AgentPlanDecision> {
    if !can_decide_plan(status) {
        return None;
    }
    Some(AgentPlanDecision {
        status: next,
        decided_at: decided_at.map(str::to_string),
    })
}

/// The badge wording for a status.
///
/// Pinned here rather than left to each renderer so the badge reads the same
/// on every target.
pub fn plan_status_label(status: AgentPlanStatus) -> &'static str {
    match status {
        AgentPlanStatus::Pending => "Pending",
        AgentPlanStatus::Accepted => "Accepted",
        AgentPlanStatus::Revised => "Revised",
        AgentPlanStatus::Dismissed => "Dismissed",
    }
}

/// One line of the plan, for the collapsed record.
///
/// The full plan is markdown; a summary is not. Whitespace collapses to single
/// spaces, and truncation appends an ellipsis counted against the budget, so
/// the summary never exceeds `max_length`.
pub fn plan_record_summary(plan: &str, max_length: usize) -> String {
    if max_length == 0 {
        return String::new();
    }

    let flat = plan.split_whitespace().collect::<Vec<_>>().join(" ");
    if flat.chars().count() <= max_length {
        return flat;
    }

    let kept: String = flat.chars().take(max_length - 1).collect();
    format!("{}…", kept.trim_end())
}
