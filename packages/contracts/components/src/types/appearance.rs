//! Visual variants, tones, and token recipes.

use poodle_tokens::semantic;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ButtonVariant {
    Primary,
    Secondary,
    Ghost,
}

/// Button tone (default, danger, success, or warning). The tone modifies variant
/// colors. Contract: variant × tone combinations produce different visual
/// treatments. `Success` and `Warning` mirror `Danger` but resolve the
/// `color.status.success` / `color.status.warning` families respectively
/// (button.md §8 Tone: warning; icon-button.md §8 Tone: success).
#[derive(Clone, Copy, Debug, Eq, PartialEq, Default)]
pub enum ButtonTone {
    #[default]
    Default,
    Danger,
    Success,
    Warning,
}

impl ButtonVariant {
    /// Resolve fill token accounting for tone modifier.
    pub fn fill_token(self, tone: ButtonTone) -> &'static str {
        match (self, tone) {
            (Self::Ghost, _) => semantic::COLOR_BACKGROUND_SURFACE, // transparent in component
            (Self::Primary, ButtonTone::Danger) => semantic::COLOR_STATUS_DANGER_SOLID,
            (Self::Primary, ButtonTone::Success) => semantic::COLOR_STATUS_SUCCESS_SOLID,
            (Self::Primary, ButtonTone::Warning) => semantic::COLOR_STATUS_WARNING_SOLID,
            // Secondary success/danger/warning return surface here; the
            // status-tinted color-mix (16% status, surface) is applied in the
            // component.
            (Self::Secondary, ButtonTone::Danger | ButtonTone::Success | ButtonTone::Warning) => {
                semantic::COLOR_BACKGROUND_SURFACE
            }
            (Self::Primary, ButtonTone::Default) => semantic::COLOR_ACCENT_BASE,
            (Self::Secondary, ButtonTone::Default) => semantic::COLOR_BACKGROUND_SURFACE,
        }
    }

    /// Resolve border token accounting for tone modifier.
    pub fn border_token(self, tone: ButtonTone) -> &'static str {
        match (self, tone) {
            (Self::Ghost, _) => semantic::COLOR_BORDER_SUBTLE, // transparent in component
            (Self::Primary, ButtonTone::Danger) => semantic::COLOR_STATUS_DANGER_SOLID,
            (Self::Primary, ButtonTone::Success) => semantic::COLOR_STATUS_SUCCESS_SOLID,
            (Self::Primary, ButtonTone::Warning) => semantic::COLOR_STATUS_WARNING_SOLID,
            (Self::Secondary, ButtonTone::Danger) => semantic::COLOR_STATUS_DANGER,
            (Self::Secondary, ButtonTone::Success) => semantic::COLOR_STATUS_SUCCESS,
            (Self::Secondary, ButtonTone::Warning) => semantic::COLOR_STATUS_WARNING,
            (Self::Primary, ButtonTone::Default) => semantic::COLOR_ACCENT_BASE,
            (Self::Secondary, ButtonTone::Default) => semantic::COLOR_BORDER_DEFAULT,
        }
    }

    /// Hover and press tokens for a solid fill. `None` where the variant mixes
    /// its states in the renderer.
    pub fn state_fill_tokens(self, tone: ButtonTone) -> Option<(&'static str, &'static str)> {
        match (self, tone) {
            (Self::Primary, ButtonTone::Danger) => Some((
                semantic::COLOR_STATUS_DANGER_SOLID_HOVER,
                semantic::COLOR_STATUS_DANGER_SOLID_ACTIVE,
            )),
            (Self::Primary, ButtonTone::Success) => Some((
                semantic::COLOR_STATUS_SUCCESS_SOLID_HOVER,
                semantic::COLOR_STATUS_SUCCESS_SOLID_ACTIVE,
            )),
            (Self::Primary, ButtonTone::Warning) => Some((
                semantic::COLOR_STATUS_WARNING_SOLID_HOVER,
                semantic::COLOR_STATUS_WARNING_SOLID_ACTIVE,
            )),
            (Self::Primary, ButtonTone::Default) => {
                Some((semantic::COLOR_ACCENT_HOVER, semantic::COLOR_ACCENT_ACTIVE))
            }
            (Self::Ghost | Self::Secondary, _) => None,
        }
    }

    /// Resolve text token accounting for tone modifier.
    pub fn text_token(self, tone: ButtonTone) -> &'static str {
        match (self, tone) {
            (Self::Ghost, ButtonTone::Danger) => semantic::COLOR_STATUS_DANGER,
            (Self::Ghost, ButtonTone::Success) => semantic::COLOR_STATUS_SUCCESS,
            (Self::Ghost, ButtonTone::Warning) => semantic::COLOR_STATUS_WARNING,
            (Self::Ghost, ButtonTone::Default) => semantic::COLOR_TEXT_PRIMARY,
            (Self::Secondary, ButtonTone::Danger | ButtonTone::Success | ButtonTone::Warning) => {
                semantic::COLOR_TEXT_PRIMARY
            }
            (Self::Primary, ButtonTone::Danger) => semantic::COLOR_STATUS_DANGER_ON,
            (Self::Primary, ButtonTone::Default) => semantic::COLOR_ACCENT_ON,
            (Self::Primary, ButtonTone::Success) => semantic::COLOR_STATUS_SUCCESS_ON,
            (Self::Primary, ButtonTone::Warning) => semantic::COLOR_STATUS_WARNING_ON,
            (Self::Secondary, ButtonTone::Default) => semantic::COLOR_TEXT_PRIMARY,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BadgeVariant {
    Accent,
    Muted,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum StatusTone {
    Neutral,
    Info,
    Success,
    Warning,
    Danger,
    Pending,
}

/// Surface fill treatment shared by tone-bearing components.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ToneFill {
    #[default]
    Tint,
    Solid,
}

impl StatusTone {
    pub fn color_token(self) -> &'static str {
        match self {
            // Contract: neutral uses text-secondary (not accent)
            Self::Neutral => semantic::COLOR_TEXT_SECONDARY,
            // Info = the dedicated status-info color (matches Svelte
            // `--poodle-color-status-info`); pending stays accent.
            Self::Info => semantic::COLOR_STATUS_INFO,
            Self::Pending => semantic::COLOR_ACCENT_BASE,
            Self::Success => semantic::COLOR_STATUS_SUCCESS,
            Self::Warning => semantic::COLOR_STATUS_WARNING,
            Self::Danger => semantic::COLOR_STATUS_DANGER,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SurfaceTone {
    Canvas,
    Panel,
    Elevated,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SurfaceBorder {
    None,
    Subtle,
    Default,
}

impl SurfaceBorder {
    pub fn color_token(self) -> Option<&'static str> {
        match self {
            Self::None => None,
            Self::Subtle => Some(semantic::COLOR_BORDER_SUBTLE),
            Self::Default => Some(semantic::COLOR_BORDER_DEFAULT),
        }
    }

    pub fn width_token(self) -> Option<&'static str> {
        match self {
            Self::None => None,
            Self::Subtle | Self::Default => Some(semantic::BORDER_WIDTH_DEFAULT),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SurfaceRole {
    Group,
    Region,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum RuleTone {
    Subtle,
    Default,
}

impl RuleTone {
    pub fn color_token(self) -> &'static str {
        match self {
            Self::Subtle => semantic::COLOR_BORDER_SUBTLE,
            Self::Default => semantic::COLOR_BORDER_DEFAULT,
        }
    }
}
