use poodle_tokens::semantic;

use crate::types::{ControlSize, SemanticControlSizeRole};

/// Icon size variants matching the contract.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Default)]
pub enum IconSize {
    Xs,
    Sm,
    #[default]
    Md,
    Lg,
    Xl,
}

impl IconSize {
    pub fn size_token(self) -> &'static str {
        match self {
            Self::Xs => semantic::SIZE_ICON_XS,
            Self::Sm => semantic::SIZE_ICON_SM,
            Self::Md => semantic::SIZE_ICON_MD,
            Self::Lg => semantic::SIZE_ICON_LG,
            Self::Xl => semantic::SIZE_ICON_XL,
        }
    }
}

impl From<ControlSize> for IconSize {
    fn from(size: ControlSize) -> Self {
        match size {
            ControlSize::Xs => IconSize::Xs,
            ControlSize::Sm => IconSize::Sm,
            ControlSize::Md => IconSize::Md,
            ControlSize::Lg => IconSize::Lg,
            ControlSize::Xl => IconSize::Xl,
        }
    }
}

/// Spec for the Icon component per the contract.
///
/// A sized, accessible inline SVG icon element that resolves names
/// from an icon registry.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct IconSpec {
    /// Icon registry identifier (e.g., "plus", "chevron-down").
    pub name: String,
    /// Omission resolves from the inherited presentation and size role.
    pub size: Option<IconSize>,
    /// Accessible name; absence triggers decorative mode.
    pub aria_label: Option<String>,
    /// Presentation axes (contract §3): size is intrinsic; size_role resolves
    /// size from the inherited presentation.
    pub size_role: SemanticControlSizeRole,
}

impl IconSpec {
    pub fn with_size_role(mut self, size_role: SemanticControlSizeRole) -> Self {
        self.size_role = size_role;
        self
    }

    pub fn new(name: impl Into<String>) -> Self {
        Self {
            name: name.into(),
            size: None,
            aria_label: None,
            size_role: SemanticControlSizeRole::Chrome,
        }
    }

    pub fn with_size(mut self, size: IconSize) -> Self {
        self.size = Some(size);
        self
    }

    pub fn with_aria_label(mut self, label: impl Into<String>) -> Self {
        self.aria_label = Some(label.into());
        self
    }

    /// Whether this icon is decorative (no accessible name).
    pub fn is_decorative(&self) -> bool {
        self.aria_label.is_none()
    }
}

impl From<IconSize> for ControlSize {
    fn from(size: IconSize) -> Self {
        match size {
            IconSize::Xs => Self::Xs,
            IconSize::Sm => Self::Sm,
            IconSize::Md => Self::Md,
            IconSize::Lg => Self::Lg,
            IconSize::Xl => Self::Xl,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn control_size_maps_one_to_one_without_endpoint_collapse() {
        assert_eq!(IconSize::from(ControlSize::Xs), IconSize::Xs);
        assert_eq!(IconSize::from(ControlSize::Xl), IconSize::Xl);
    }
}
