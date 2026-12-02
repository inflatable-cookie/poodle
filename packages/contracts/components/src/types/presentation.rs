//! Control sizing, density, announcements, and inline typography.

use poodle_tokens::semantic;

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ControlSize {
    Xs,
    Sm,
    #[default]
    Md,
    Lg,
    Xl,
}

impl ControlSize {
    pub fn icon_size_token(self) -> &'static str {
        match self {
            Self::Xs => semantic::SIZE_ICON_XS,
            Self::Sm => semantic::SIZE_ICON_SM,
            Self::Md => semantic::SIZE_ICON_MD,
            Self::Lg => semantic::SIZE_ICON_LG,
            Self::Xl => semantic::SIZE_ICON_XL,
        }
    }
}

/// Semantic size role relative to the inherited presentation scale.
/// `Chrome` steps down above `Sm`, `Prominent` steps up through `Xl`,
/// and `Control` keeps the inherited size.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum SemanticControlSizeRole {
    Chrome,
    #[default]
    Control,
    Prominent,
}

/// Resolve a concrete control size from the inherited size scale and a
/// semantic role.
///
/// Mirrors the Svelte `resolveSemanticControlSize`.
pub fn resolve_semantic_control_size(
    size: ControlSize,
    role: SemanticControlSizeRole,
) -> ControlSize {
    match (size, role) {
        (_, SemanticControlSizeRole::Control) => size,

        (ControlSize::Xs, SemanticControlSizeRole::Chrome) => ControlSize::Xs,
        (ControlSize::Sm, SemanticControlSizeRole::Chrome) => ControlSize::Sm,
        (ControlSize::Md, SemanticControlSizeRole::Chrome) => ControlSize::Sm,
        (ControlSize::Lg, SemanticControlSizeRole::Chrome) => ControlSize::Md,
        (ControlSize::Xl, SemanticControlSizeRole::Chrome) => ControlSize::Lg,

        (ControlSize::Xs, SemanticControlSizeRole::Prominent) => ControlSize::Sm,
        (ControlSize::Sm, SemanticControlSizeRole::Prominent) => ControlSize::Md,
        (ControlSize::Md, SemanticControlSizeRole::Prominent) => ControlSize::Lg,
        (ControlSize::Lg | ControlSize::Xl, SemanticControlSizeRole::Prominent) => ControlSize::Xl,
    }
}

/// Density mode controlling container padding and sibling gaps.
/// See docs/contracts/components/size-and-density.md for the global rules.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ControlDensity {
    Compact,
    #[default]
    Default,
    Comfortable,
}

/// ARIA live-region urgency for component announcements.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum AnnouncementMode {
    #[default]
    None,
    Polite,
    Assertive,
}

impl AnnouncementMode {
    pub fn accessibility_role(self) -> Option<&'static str> {
        match self {
            Self::None => None,
            Self::Polite => Some("status"),
            Self::Assertive => Some("alert"),
        }
    }
}

/// Typography mode for inline text-like primitives.
///
/// `Default` uses the primitive's own token-owned typography metrics.
/// `Inherit` asks the runtime to scale from the surrounding inline context.
/// CSS runtimes should implement that literally. Non-CSS runtimes may use a
/// ratio-preserving approximation when true parent-relative inline layout is
/// not available yet.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum InlineTypographyMode {
    #[default]
    Default,
    Inherit,
}

#[cfg(test)]
mod semantic_size_tests {
    use super::*;

    /// The full table, transcribed from the Svelte `resolveSemanticControlSize`.
    #[test]
    fn matches_the_svelte_size_role_table() {
        use ControlSize::*;
        use SemanticControlSizeRole::*;

        let cases = [
            (Xs, Chrome, Xs),
            (Sm, Chrome, Sm),
            (Md, Chrome, Sm),
            (Lg, Chrome, Md),
            (Xl, Chrome, Lg),
            (Xs, Control, Xs),
            (Sm, Control, Sm),
            (Md, Control, Md),
            (Lg, Control, Lg),
            (Xl, Control, Xl),
            (Xs, Prominent, Sm),
            (Sm, Prominent, Md),
            (Md, Prominent, Lg),
            (Lg, Prominent, Xl),
            (Xl, Prominent, Xl),
        ];

        for (size, role, expected) in cases {
            assert_eq!(
                resolve_semantic_control_size(size, role),
                expected,
                "{size:?} + {role:?}",
            );
        }
    }
}
