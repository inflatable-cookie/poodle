use crate::types::{Dimension, Inset, SpaceScale};

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GridSpec {
    pub columns: Dimension,
    pub rows: Option<Dimension>,
    pub gap: SpaceScale,
    pub padding: SpaceScale,
    pub role: Option<String>,
    pub aria_label: Option<String>,
}

impl Default for GridSpec {
    fn default() -> Self {
        Self {
            columns: Dimension::from("1fr"),
            rows: None,
            gap: SpaceScale::Md,
            padding: SpaceScale::None,
            role: None,
            aria_label: None,
        }
    }
}

/// One parsed column track from `grid-template-columns`.
///
/// Only the two forms the contract specimens use are modelled precisely; any
/// other CSS grid track syntax degrades to `Fr(1.0)` so it still renders.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum GridTrack {
    /// A fractional track (`1fr`, `2fr`). The weight drives `flex-grow`.
    Fr(f32),
    /// A fixed track with its width expressed in rem.
    Rem(f32),
}

/// Result of parsing `grid-template-columns`.
#[derive(Clone, Debug, PartialEq)]
pub enum GridColumns {
    /// Explicit ordered tracks, e.g. `1fr 2fr` → `[Fr(1.0), Fr(2.0)]`.
    Tracks(Vec<GridTrack>),
    /// A wrapping grid whose children use the `minmax()` minimum as their
    /// track basis and grow to fill the row.
    AutoFit { min_rem: f32 },
}

impl GridSpec {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_columns(mut self, columns: impl Into<Dimension>) -> Self {
        self.columns = columns.into();
        self
    }

    pub fn with_gap(mut self, gap: SpaceScale) -> Self {
        self.gap = gap;
        self
    }

    /// Column gap token. Contract §8: single `gap` value, same on both axes,
    /// resolved through the Grid `SpaceScale` map (`md`→`space-panel-y`).
    pub fn resolved_column_gap(&self) -> Option<&'static str> {
        self.gap.space_scale_token()
    }

    /// Row gap token. CSS `gap` is one value applied to both axes, so the row
    /// gap is identical to the column gap (contract §8 documents one `gap`).
    pub fn resolved_row_gap(&self) -> Option<&'static str> {
        self.gap.space_scale_token()
    }

    /// Interior padding. Contract §8 maps `padding` through the same Grid
    /// `SpaceScale` (`md`→`space-panel-y`, `lg`→`space-panel-x`), applied
    /// uniformly on both axes (CSS `padding: <value>`).
    pub fn resolved_padding(&self) -> Inset {
        self.padding.space_scale_inset()
    }

    /// Parse `columns` into a track model the Rust targets can approximate with
    /// flex. Recognises:
    /// - `repeat(auto-fit | auto-fill, minmax(<n>rem, 1fr))` → `AutoFit`
    /// - space-separated `<n>fr` / `<n>rem` tracks → `Tracks`
    /// - `repeat(<n>, 1fr)` → `n` equal `Fr(1.0)` tracks
    ///
    /// Anything unrecognised falls back to a single `Fr(1.0)` track so the grid
    /// still renders (equal-width approximation).
    pub fn parsed_columns(&self) -> GridColumns {
        parse_columns(self.columns.as_str())
    }
}

/// Upper bound on track counts expanded from `repeat(n, ...)` so malformed or
/// huge counts cannot trigger unbounded allocation.
pub const MAX_GRID_REPEAT_TRACKS: usize = 64;

fn parse_columns(raw: &str) -> GridColumns {
    let columns = raw.trim();
    let tracks = if columns.starts_with("repeat(") {
        if let Some(repeat) = parse_repeat(columns) {
            return repeat;
        }
        Vec::new()
    } else {
        columns
            .split_whitespace()
            .map(|token| parse_track(token).unwrap_or(GridTrack::Fr(1.0)))
            .collect()
    };
    GridColumns::Tracks(if tracks.is_empty() {
        vec![GridTrack::Fr(1.0)]
    } else {
        tracks
    })
}

fn parse_repeat(columns: &str) -> Option<GridColumns> {
    let inner = columns.strip_prefix("repeat(")?.strip_suffix(')')?;
    let (count, track) = inner.split_once(',')?;
    let track = track.trim();
    match count.trim() {
        "auto-fit" | "auto-fill" => {
            let inner = track.strip_prefix("minmax(")?.strip_suffix(')')?;
            let (min, max) = inner.split_once(',')?;
            if max.trim().is_empty() {
                return None;
            }
            // Native wrapping uses the minimum for any CSS maximum.
            match parse_track(min) {
                Some(GridTrack::Rem(min_rem)) => Some(GridColumns::AutoFit { min_rem }),
                _ => None,
            }
        }
        count => {
            let count = count.parse::<usize>().ok()?.min(MAX_GRID_REPEAT_TRACKS);
            let track = parse_track(track).unwrap_or(GridTrack::Fr(1.0));
            (count > 0).then(|| GridColumns::Tracks(vec![track; count]))
        }
    }
}

/// Parse a single non-negative, finite track.
fn parse_track(token: &str) -> Option<GridTrack> {
    let token = token.trim();
    let (number, track): (&str, fn(f32) -> GridTrack) =
        if let Some(number) = token.strip_suffix("fr") {
            (number, GridTrack::Fr)
        } else {
            (token.strip_suffix("rem")?, GridTrack::Rem)
        };
    let value: f32 = number.parse().ok()?;
    (value.is_finite() && value >= 0.0).then(|| track(value))
}

#[cfg(test)]
mod tests {
    use super::*;
    use poodle_tokens::semantic;

    #[test]
    fn gap_resolves_contract_space_scale() {
        // Contract §8: none→0, sm→inline-sm, md→panel-y, lg→panel-x.
        assert_eq!(
            GridSpec::new()
                .with_gap(SpaceScale::None)
                .resolved_column_gap(),
            None
        );
        assert_eq!(
            GridSpec::new()
                .with_gap(SpaceScale::Sm)
                .resolved_column_gap(),
            Some(semantic::SPACE_INLINE_SM)
        );
        assert_eq!(
            GridSpec::new()
                .with_gap(SpaceScale::Md)
                .resolved_column_gap(),
            Some(semantic::SPACE_PANEL_Y)
        );
        assert_eq!(
            GridSpec::new()
                .with_gap(SpaceScale::Lg)
                .resolved_column_gap(),
            Some(semantic::SPACE_PANEL_X)
        );
    }

    #[test]
    fn padding_resolves_contract_space_scale_both_axes() {
        let inset = GridSpec {
            padding: SpaceScale::Md,
            ..GridSpec::new()
        }
        .resolved_padding();
        assert_eq!(inset.horizontal, Some(semantic::SPACE_PANEL_Y));
        assert_eq!(inset.vertical, Some(semantic::SPACE_PANEL_Y));

        let none = GridSpec {
            padding: SpaceScale::None,
            ..GridSpec::new()
        }
        .resolved_padding();
        assert_eq!(none, Inset::none());
    }

    #[test]
    fn parses_equal_fr_tracks() {
        let cols = GridSpec::new().with_columns("1fr 1fr 1fr").parsed_columns();
        assert_eq!(
            cols,
            GridColumns::Tracks(vec![
                GridTrack::Fr(1.0),
                GridTrack::Fr(1.0),
                GridTrack::Fr(1.0)
            ])
        );
    }

    #[test]
    fn parses_mixed_ratio_tracks() {
        let cols = GridSpec::new().with_columns("1fr 2fr").parsed_columns();
        assert_eq!(
            cols,
            GridColumns::Tracks(vec![GridTrack::Fr(1.0), GridTrack::Fr(2.0)])
        );
    }

    #[test]
    fn parses_repeat_count() {
        let cols = GridSpec::new()
            .with_columns("repeat(3, 1fr)")
            .parsed_columns();
        assert_eq!(
            cols,
            GridColumns::Tracks(vec![
                GridTrack::Fr(1.0),
                GridTrack::Fr(1.0),
                GridTrack::Fr(1.0)
            ])
        );
    }

    #[test]
    fn parses_auto_fit_minmax() {
        for columns in [
            "repeat(auto-fit, minmax(8rem, 1fr))",
            "repeat(auto-fit, minmax(8rem, 3fr))",
            "repeat(auto-fill, minmax(8rem, 2.5fr))",
            "repeat(auto-fill, minmax(8rem, 16rem))",
        ] {
            assert_eq!(
                GridSpec::new().with_columns(columns).parsed_columns(),
                GridColumns::AutoFit { min_rem: 8.0 },
                "{columns}"
            );
        }
    }

    #[test]
    fn parses_fixed_rem_track() {
        let cols = GridSpec::new().with_columns("8rem").parsed_columns();
        assert_eq!(cols, GridColumns::Tracks(vec![GridTrack::Rem(8.0)]));
    }

    #[test]
    fn unrecognised_columns_fall_back_to_single_fr() {
        let cols = GridSpec::new().with_columns("auto").parsed_columns();
        assert_eq!(cols, GridColumns::Tracks(vec![GridTrack::Fr(1.0)]));
    }

    #[test]
    fn malformed_or_non_finite_repeat_does_not_create_invalid_tracks() {
        for columns in [
            "repeat(3, 1fr",
            "repeat(auto-fit, minmax(8rem))",
            "repeat(auto-fit, minmax(8rem, ))",
            "repeat(auto-fill, minmax(NaNrem, 1fr))",
            "repeat(auto-fit, minmax(-8rem, 1fr))",
            "-8rem",
            "inffr",
        ] {
            assert_eq!(
                GridSpec::new().with_columns(columns).parsed_columns(),
                GridColumns::Tracks(vec![GridTrack::Fr(1.0)]),
                "{columns}"
            );
        }
    }

    #[test]
    fn huge_repeat_count_is_capped() {
        let cols = GridSpec::new()
            .with_columns("repeat(1000000000, 1fr)")
            .parsed_columns();
        assert_eq!(
            cols,
            GridColumns::Tracks(vec![GridTrack::Fr(1.0); MAX_GRID_REPEAT_TRACKS])
        );
    }
}
