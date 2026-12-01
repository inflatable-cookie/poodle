//! Token and recipe references, resolved against `poodle-tokens`.
//!
//! Serves `CROSS-09` (theme axis with semantic token paths resolved per
//! theme; the recipe-hook override chain `--poodle-recipe-*` → component var
//! → token) and the per-component token rows (`BTN-22`, `RNG-21`, `TXT-27`),
//! per spec 063 "Component IR" ("semantic token and appearance-recipe hook
//! references") and `docs/architecture/007-appearance-recipe-contract.md`.
//!
//! `poodle-tokens` is this crate's only in-repo dependency; [`TokenRef`]
//! paths are validated against the actual generated semantic constants, so a
//! token rename or removal breaks validation, not silently the fixture.

use std::sync::LazyLock;

use serde::{Deserialize, Serialize};

/// A token reference (`CROSS-09`). Validation resolves `path` within `group`
/// and reports an `InvalidReference` finding when it is missing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TokenRef {
    /// Lookup key for the declared [`TokenGroup`], e.g. `color.accent.base`.
    pub path: String,
    /// Token group the path belongs to.
    pub group: TokenGroup,
    /// Why the component references this token, citing the contract section.
    pub description: String,
}

/// Token group, mirroring the `poodle-tokens` module surface.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TokenGroup {
    /// Semantic token path (`poodle_tokens::semantic::*`), e.g.
    /// `color.accent.base` (`CROSS-09`).
    #[serde(rename = "semantic")]
    Semantic,
    /// Generated typed primitive constant name, e.g. `COLOR_NEUTRAL_0`
    /// (`poodle_tokens::typed::primitives`).
    #[serde(rename = "primitive")]
    Primitive,
    /// Theme preset (`poodle_tokens::themes::*`), e.g. `clay`, `cobalt`
    /// (`SHELL-01`).
    #[serde(rename = "theme")]
    Theme,
    /// Density or control-size definition (`poodle_tokens::density::*`),
    /// e.g. `compact`, `xs` (`CROSS-08`, `SHELL-03`).
    #[serde(rename = "density")]
    Density,
    /// Generated metadata constant name, e.g. `ALIASES`
    /// (`poodle_tokens::metadata`).
    #[serde(rename = "metadata")]
    Metadata,
}

/// A recipe-hook reference — the `--poodle-recipe-*` override chain
/// (`CROSS-09`; `B/R/T §8` recipe hooks;
/// `docs/architecture/007-appearance-recipe-contract.md`).
///
/// The chain is declared first-class: recipe hook → component variable →
/// token, in resolution order, e.g. the Button fill chain
/// `--poodle-recipe-button-fill` → `--poodle-button-fill` →
/// `color.accent.base` (`BTN-22`), the RangeSlider 11-hook family
/// (`RNG-21`), the TextInput fill/border/shadow family (`TXT-27`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecipeHookRef {
    /// The recipe hook name, e.g. `--poodle-recipe-button-fill` (`BTN-22`).
    pub hook: String,
    /// The override chain in resolution order (`CROSS-09`; the documented
    /// "recipe hook → component var → token" precedence).
    pub chain: Vec<RecipeLink>,
    /// What the hook controls, citing the contract section.
    pub description: String,
}

/// One link in a recipe override chain (`CROSS-09`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecipeLink {
    /// Link kind.
    pub kind: RecipeLinkKind,
    /// Target name: `--poodle-recipe-*` hook, component custom property, or
    /// token path.
    pub target: String,
}

/// Kind of a recipe override link (`CROSS-09`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum RecipeLinkKind {
    /// The `--poodle-recipe-*` hook itself.
    #[serde(rename = "recipe-hook")]
    RecipeHook,
    /// The component-level custom property, e.g. `--poodle-button-fill`.
    #[serde(rename = "component-variable")]
    ComponentVariable,
    /// A semantic token path resolved against `poodle-tokens`.
    #[serde(rename = "token")]
    Token,
}

/// A declared metric value on an axis ladder or density adjustment
/// (`CROSS-07`, `CROSS-08`; `BTN-23`, `BTN-05`, `RNG-09`, `TXT-15`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum MetricValue {
    /// A rem dimension, e.g. `0.125` for `0.125rem` (`BTN-23` fixed rem
    /// heights; `TXT-15` density deltas).
    #[serde(rename = "rem")]
    Rem(f64),
    /// A pixel dimension, e.g. focus-ring widths.
    #[serde(rename = "px")]
    Px(f64),
    /// A unitless fraction, e.g. `0.5` opacity or ratio (`BTN-10` chevron
    /// opacity `0.5`).
    #[serde(rename = "fraction")]
    Fraction(f64),
    /// A text value, e.g. a font-family name or easing curve.
    #[serde(rename = "text")]
    Text(String),
}

// The generated Rust sources are the registry of record. Semantic constants
// store paths, while the primitive and metadata modules expose names.
const SEMANTIC: &str = include_str!("../../tokens/src/generated/semantic.rs");
const PRIMITIVES: &str = include_str!("../../tokens/src/generated/typed/primitives.rs");
const METADATA: &str = include_str!("../../tokens/src/generated/metadata.rs");

fn constants(source: &str) -> impl Iterator<Item = (&str, &str)> {
    source.lines().filter_map(|line| {
        let (name, declaration) = line.trim().strip_prefix("pub const ")?.split_once(':')?;
        let (_, value) = declaration.split_once(" = ")?;
        Some((name, value))
    })
}

static SEMANTIC_PATHS: LazyLock<Vec<&str>> = LazyLock::new(|| {
    constants(SEMANTIC)
        .filter_map(|(_, value)| value.strip_prefix('"')?.strip_suffix("\";"))
        .collect()
});

/// All semantic token paths from the generated `poodle-tokens` registry.
pub fn semantic_token_paths() -> Vec<&'static str> {
    SEMANTIC_PATHS.clone()
}

pub(crate) fn resolves_token(group: TokenGroup, path: &str) -> bool {
    match group {
        TokenGroup::Semantic => SEMANTIC_PATHS.contains(&path),
        TokenGroup::Primitive => constants(PRIMITIVES).any(|(name, _)| name == path),
        TokenGroup::Theme => theme_names().contains(&path),
        TokenGroup::Density => {
            density_names().contains(&path) || control_size_names().contains(&path)
        }
        TokenGroup::Metadata => constants(METADATA).any(|(name, _)| name == path),
    }
}

/// Registry of valid theme preset names, from the generated
/// `poodle-tokens` theme definitions (`SHELL-01` theme selection; `CROSS-09`
/// theme axis).
pub fn theme_names() -> Vec<&'static str> {
    vec![
        poodle_tokens::themes::CLAY.name,
        poodle_tokens::themes::COBALT.name,
        poodle_tokens::themes::ECLIPSE.name,
        poodle_tokens::themes::FOREST.name,
        poodle_tokens::themes::GRAPHITE.name,
        poodle_tokens::themes::HORNET.name,
        poodle_tokens::themes::ICEBERG.name,
        poodle_tokens::themes::MEADOW.name,
        poodle_tokens::themes::MIDNIGHT.name,
        poodle_tokens::themes::NORD.name,
        poodle_tokens::themes::ROSE.name,
        poodle_tokens::themes::SOLARIZED.name,
        poodle_tokens::themes::SOLARIZED_LIGHT.name,
    ]
}

/// Registry of valid density preset names, from the generated `poodle-tokens`
/// density definitions (`SHELL-03`; `CROSS-08`).
pub fn density_names() -> Vec<&'static str> {
    vec![
        poodle_tokens::density::COMPACT.name,
        poodle_tokens::density::DEFAULT.name,
        poodle_tokens::density::COMFORTABLE.name,
    ]
}

/// Registry of valid control-size names, from the generated `poodle-tokens`
/// control-size definitions (`SHELL-02`; `CROSS-07`).
pub fn control_size_names() -> Vec<&'static str> {
    vec![
        poodle_tokens::density::CONTROL_SIZE_XS.name,
        poodle_tokens::density::CONTROL_SIZE_SM.name,
        poodle_tokens::density::CONTROL_SIZE_MD.name,
        poodle_tokens::density::CONTROL_SIZE_LG.name,
        poodle_tokens::density::CONTROL_SIZE_XL.name,
    ]
}
