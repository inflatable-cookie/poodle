//! Dimensions, spacing, and layout directions.

use poodle_tokens::semantic;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Inset {
    pub horizontal: Option<&'static str>,
    pub vertical: Option<&'static str>,
}

impl Inset {
    pub const fn none() -> Self {
        Self {
            horizontal: None,
            vertical: None,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Dimension(String);

impl Dimension {
    pub fn new(value: impl Into<String>) -> Self {
        Self(value.into())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// Resolve a non-negative absolute length using the native 16px rem.
    ///
    /// Supports pixels, rems and unitless pixel values. Relative lengths and
    /// CSS expressions require a layout context and return `None`.
    pub fn length_px(&self) -> Option<f32> {
        let value = self.0.trim();
        let (number, scale) = if let Some(rem) = value.strip_suffix("rem") {
            (rem, 16.0)
        } else {
            (value.strip_suffix("px").unwrap_or(value), 1.0)
        };
        let pixels = number.trim().parse::<f32>().ok()? * scale;
        (pixels.is_finite() && pixels >= 0.0).then_some(pixels)
    }
}

impl From<&str> for Dimension {
    fn from(value: &str) -> Self {
        Self::new(value)
    }
}

impl From<String> for Dimension {
    fn from(value: String) -> Self {
        Self::new(value)
    }
}

/// A finite, non-negative length in logical pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct AbsoluteLength(f32);

impl AbsoluteLength {
    /// A whole number of pixels.
    pub const fn px(value: u16) -> Self {
        Self(value as f32)
    }

    /// A whole number of rems at the native 16px base.
    pub const fn rem(value: u16) -> Self {
        Self(value as f32 * 16.0)
    }

    pub const fn as_px(self) -> f32 {
        self.0
    }
}

/// The input could not be represented as an absolute native length.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct InvalidAbsoluteLength;

impl std::fmt::Display for InvalidAbsoluteLength {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("expected a finite, non-negative length in px or rem")
    }
}

impl std::error::Error for InvalidAbsoluteLength {}

impl std::str::FromStr for AbsoluteLength {
    type Err = InvalidAbsoluteLength;

    /// Parse a pixel or rem length, including fractional values.
    ///
    /// # Errors
    ///
    /// Rejects unsupported units and values outside the finite,
    /// non-negative pixel range.
    fn from_str(value: &str) -> Result<Self, Self::Err> {
        let value = value.trim();
        let (number, scale) = if let Some(rem) = value.strip_suffix("rem") {
            (rem, 16.0)
        } else if let Some(px) = value.strip_suffix("px") {
            (px, 1.0)
        } else {
            return Err(InvalidAbsoluteLength);
        };
        let pixels = number.parse::<f32>().map_err(|_| InvalidAbsoluteLength)? * scale;
        if pixels.is_finite() && pixels >= 0.0 {
            Ok(Self(pixels))
        } else {
            Err(InvalidAbsoluteLength)
        }
    }
}

#[cfg(test)]
mod absolute_length_tests {
    use super::{AbsoluteLength, InvalidAbsoluteLength};

    #[test]
    fn absolute_lengths_accept_fractional_pixels_and_rems() {
        for (input, expected) in [("400px", 400.0), ("0.5px", 0.5), ("12.5rem", 200.0)] {
            assert_eq!(
                input.parse::<AbsoluteLength>().map(AbsoluteLength::as_px),
                Ok(expected)
            );
        }
    }

    #[test]
    fn rejects_invalid_and_relative_lengths() {
        for input in [
            "60vh",
            "100%",
            "12",
            "calc(2rem)",
            "foo",
            "NaNpx",
            "infrem",
            "-4px",
            "3e38rem",
        ] {
            assert_eq!(
                input.parse::<AbsoluteLength>(),
                Err(InvalidAbsoluteLength),
                "{input}"
            );
        }
    }
}

/// A spacing preset shared by padding and gaps.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum SpaceScale {
    None,
    Sm,
    #[default]
    Md,
    Lg,
}

impl SpaceScale {
    /// Map the shared web `SpaceScale` to the same token on either axis.
    pub(crate) fn space_scale_token(self) -> Option<&'static str> {
        match self {
            Self::None => None,
            Self::Sm => Some(semantic::SPACE_INLINE_SM),
            Self::Md => Some(semantic::SPACE_PANEL_Y),
            Self::Lg => Some(semantic::SPACE_PANEL_X),
        }
    }

    pub(crate) fn space_scale_inset(self) -> Inset {
        let token = self.space_scale_token();
        Inset {
            horizontal: token,
            vertical: token,
        }
    }

    pub fn layout_inset(self) -> Inset {
        match self {
            Self::None => Inset::none(),
            Self::Sm => Inset {
                horizontal: Some(semantic::SPACE_INLINE_SM),
                vertical: Some(semantic::SPACE_STACK_SM),
            },
            Self::Md => Inset {
                horizontal: Some(semantic::SPACE_INLINE_MD),
                vertical: Some(semantic::SPACE_STACK_MD),
            },
            Self::Lg => Inset {
                horizontal: Some(semantic::SPACE_INLINE_LG),
                vertical: Some(semantic::SPACE_STACK_LG),
            },
        }
    }

    pub fn panel_inset(self) -> Inset {
        match self {
            Self::None => Inset::none(),
            Self::Sm => Inset {
                horizontal: Some(semantic::SPACE_INLINE_SM),
                vertical: Some(semantic::SPACE_STACK_SM),
            },
            Self::Md => Inset {
                horizontal: Some(semantic::SPACE_PANEL_X),
                vertical: Some(semantic::SPACE_PANEL_Y),
            },
            Self::Lg => Inset {
                horizontal: Some(semantic::SPACE_INLINE_LG),
                vertical: Some(semantic::SPACE_STACK_LG),
            },
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Overflow {
    Visible,
    Hidden,
    Clip,
    Auto,
    Scroll,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Orientation {
    Horizontal,
    Vertical,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Alignment {
    Start,
    Center,
    Stretch,
    End,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Direction {
    Vertical,
    Horizontal,
    Both,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Edge {
    Left,
    Right,
    Top,
    Bottom,
}
