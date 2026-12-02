//! Shared host motion policy and framework-free lifecycle laws.
//!
//! Architecture: `docs/knowledge/architecture/012-semantic-motion-policy.md`
//! Contract: `docs/contracts/components/motion-policy-provider.md`
//! TypeScript mirror: `packages/core/src/motion-policy.ts`
//!
//! Hosts resolve system preference at their edge. Components never look up
//! media queries, OS settings, or backend capture clocks.

#[derive(Clone, Copy, Debug, Default, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub enum MotionPolicy {
    #[default]
    Full,
    Reduced,
    Frozen,
}

impl MotionPolicy {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Full => "full",
            Self::Reduced => "reduced",
            Self::Frozen => "frozen",
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MotionProperty {
    Opacity,
    Rotate,
    TranslateX,
    TranslateY,
    ScaleX,
    ScaleY,
    Height,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MotionInterruption {
    None,
    Inert,
    Reverse,
    Retarget,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MotionRemnant {
    Endpoint,
    None,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum GpuiApproximation {
    None,
    OpacityStandIn,
    StaticEndpoint,
}

pub const MOTION_DURATION_STANDARD_MS: u32 = 180;

pub const MOTION_ROLE_DISCLOSURE_HEIGHT: &str = "disclosure-height";
pub const MOTION_ROLE_DISCLOSURE_INDICATOR: &str = "disclosure-indicator";
pub const MOTION_ROLE_TOAST_ENTER: &str = "toast-enter";
pub const MOTION_ROLE_TOAST_EXIT: &str = "toast-exit";

pub fn resolve_motion_preference(preference: Option<MotionPolicy>) -> MotionPolicy {
    preference.unwrap_or(MotionPolicy::Full)
}

/// Restriction-only nesting: a descendant may freeze or reduce, never re-enable.
pub fn restrict_motion_policy(
    ancestor: Option<MotionPolicy>,
    requested: Option<MotionPolicy>,
) -> MotionPolicy {
    resolve_motion_preference(ancestor).max(resolve_motion_preference(requested))
}

pub fn motion_key(owner: &str, role: &str, channel: &str) -> String {
    format!("{owner}\u{1f}{role}\u{1f}{channel}")
}

pub fn is_layout_motion_property(property: MotionProperty) -> bool {
    property == MotionProperty::Height
}

/// Whether a loop has been requested and its baseline frame has committed.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MotionLoopState {
    Disabled,
    AwaitingFirstFrame,
    Ready,
}

pub fn should_run_motion_loop(policy: MotionPolicy, state: MotionLoopState) -> bool {
    policy == MotionPolicy::Full && state == MotionLoopState::Ready
}

/// The animation's permitted fallback under reduced motion.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ReducedMotionFallback {
    Skip,
    Opacity,
}

/// The repetition mode relevant to motion policy.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MotionPlayback {
    Once,
    Loop,
}

pub fn filter_motion_properties(
    policy: MotionPolicy,
    requested: &[MotionProperty],
    playback: MotionPlayback,
    fallback: ReducedMotionFallback,
) -> Vec<MotionProperty> {
    match policy {
        MotionPolicy::Frozen => Vec::new(),
        MotionPolicy::Full => requested.to_vec(),
        MotionPolicy::Reduced
            if playback == MotionPlayback::Once && fallback == ReducedMotionFallback::Opacity =>
        {
            requested
                .iter()
                .copied()
                .filter(|property| *property == MotionProperty::Opacity)
                .collect()
        }
        MotionPolicy::Reduced => Vec::new(),
    }
}

/// Which properties GPUI 0.2.2 actually realizes, and what it approximates.
///
/// Opacity paints directly, SVG rotation rides the SVG transform channel, and
/// translation is realized as a relative-position inset (the backend applies
/// the sampled offset as `top`/`left`, so a translated element really moves
/// without reflowing siblings). Scale has no channel: when opacity is also
/// declared it stays the named bounded opacity stand-in, and a layout
/// property (height) falls back to the static endpoint.
pub fn gpui_motion_plan(properties: &[MotionProperty]) -> GpuiMotionPlan {
    let mut applied = Vec::new();
    let mut dropped = Vec::new();
    for property in properties {
        match property {
            MotionProperty::Opacity
            | MotionProperty::Rotate
            | MotionProperty::TranslateX
            | MotionProperty::TranslateY => applied.push(*property),
            other => dropped.push(*other),
        }
    }
    let approximation = if dropped.is_empty() {
        GpuiApproximation::None
    } else if dropped.iter().copied().any(is_layout_motion_property) {
        GpuiApproximation::StaticEndpoint
    } else if applied.contains(&MotionProperty::Opacity) {
        GpuiApproximation::OpacityStandIn
    } else {
        GpuiApproximation::StaticEndpoint
    };
    GpuiMotionPlan {
        applied,
        dropped,
        approximation,
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GpuiMotionPlan {
    pub applied: Vec<MotionProperty>,
    pub dropped: Vec<MotionProperty>,
    pub approximation: GpuiApproximation,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_preference_resolves_to_full() {
        assert_eq!(resolve_motion_preference(None), MotionPolicy::Full);
        assert_eq!(restrict_motion_policy(None, None), MotionPolicy::Full);
    }

    #[test]
    fn nesting_is_restriction_only() {
        assert_eq!(
            restrict_motion_policy(Some(MotionPolicy::Reduced), Some(MotionPolicy::Full)),
            MotionPolicy::Reduced
        );
        assert_eq!(
            restrict_motion_policy(Some(MotionPolicy::Frozen), Some(MotionPolicy::Reduced)),
            MotionPolicy::Frozen
        );
        assert_eq!(
            restrict_motion_policy(Some(MotionPolicy::Full), Some(MotionPolicy::Reduced)),
            MotionPolicy::Reduced
        );
        assert!(MotionPolicy::Full < MotionPolicy::Reduced);
        assert!(MotionPolicy::Reduced < MotionPolicy::Frozen);
    }

    #[test]
    fn keys_are_semantic_and_stable() {
        let first = motion_key("item-1", MOTION_ROLE_DISCLOSURE_HEIGHT, "panel");
        let rebuilt = motion_key("item-1", MOTION_ROLE_DISCLOSURE_HEIGHT, "panel");
        let sibling = motion_key("item-2", MOTION_ROLE_DISCLOSURE_HEIGHT, "panel");
        let channel = motion_key("item-1", MOTION_ROLE_DISCLOSURE_INDICATOR, "glyph");
        assert_eq!(first, rebuilt);
        assert_ne!(first, sibling);
        assert_ne!(first, channel);
    }

    #[test]
    fn reduced_keeps_only_allowed_opacity_and_drops_layout() {
        assert_eq!(
            filter_motion_properties(
                MotionPolicy::Reduced,
                &[MotionProperty::Height, MotionProperty::Rotate],
                MotionPlayback::Once,
                ReducedMotionFallback::Skip,
            ),
            Vec::<MotionProperty>::new()
        );
        assert_eq!(
            filter_motion_properties(
                MotionPolicy::Reduced,
                &[MotionProperty::Opacity, MotionProperty::TranslateY],
                MotionPlayback::Once,
                ReducedMotionFallback::Opacity,
            ),
            vec![MotionProperty::Opacity]
        );
        assert!(filter_motion_properties(
            MotionPolicy::Reduced,
            &[MotionProperty::Opacity],
            MotionPlayback::Loop,
            ReducedMotionFallback::Opacity,
        )
        .is_empty());
    }

    #[test]
    fn only_ready_loops_run_in_full_motion() {
        assert!(should_run_motion_loop(
            MotionPolicy::Full,
            MotionLoopState::Ready
        ));
        assert!(!should_run_motion_loop(
            MotionPolicy::Full,
            MotionLoopState::AwaitingFirstFrame
        ));
        assert!(!should_run_motion_loop(
            MotionPolicy::Full,
            MotionLoopState::Disabled
        ));
        assert!(!should_run_motion_loop(
            MotionPolicy::Reduced,
            MotionLoopState::Ready
        ));
        assert!(!should_run_motion_loop(
            MotionPolicy::Frozen,
            MotionLoopState::Ready
        ));
    }

    #[test]
    fn height_is_the_only_layout_exception_and_gpui_names_gaps() {
        assert!(is_layout_motion_property(MotionProperty::Height));
        assert!(!is_layout_motion_property(MotionProperty::TranslateY));
        let height = gpui_motion_plan(&[MotionProperty::Height]);
        assert_eq!(height.approximation, GpuiApproximation::StaticEndpoint);
        assert!(height.applied.is_empty());
        // Translation is realized (relative inset), so a toast enter needs no
        // approximation at all.
        let toast = gpui_motion_plan(&[MotionProperty::Opacity, MotionProperty::TranslateY]);
        assert_eq!(toast.approximation, GpuiApproximation::None);
        assert_eq!(
            toast.applied,
            vec![MotionProperty::Opacity, MotionProperty::TranslateY]
        );
        assert!(toast.dropped.is_empty());
        // Scale still has no channel and keeps the named opacity stand-in.
        let scaled = gpui_motion_plan(&[MotionProperty::Opacity, MotionProperty::ScaleX]);
        assert_eq!(scaled.approximation, GpuiApproximation::OpacityStandIn);
        assert_eq!(scaled.applied, vec![MotionProperty::Opacity]);
        assert_eq!(scaled.dropped, vec![MotionProperty::ScaleX]);
        let spin = gpui_motion_plan(&[MotionProperty::Rotate]);
        assert_eq!(spin.approximation, GpuiApproximation::None);
    }
}
