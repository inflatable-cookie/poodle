mod correspondence;
mod interpolate;
mod normalize;
mod parse;

use correspondence::oriented_points;
#[cfg(test)]
use correspondence::{plan_icon_geometry_pair, reverse_pair_plan};
#[cfg(test)]
use interpolate::frame_at;
#[cfg(test)]
use normalize::normalize_icon_geometry;
use normalize::{canonical_points, checked_round, distance};
use parse::lower_node;

use std::collections::BTreeMap;
use std::fmt;

const GRID_SIZE: i64 = 24;
const QUANTIZATION_SCALE: f64 = 10_000.0;
const SAMPLE_COUNT: usize = 64;
const MAX_CONTOURS: usize = 8;
const MAX_SAMPLES: usize = 512;
const CIRCLE_SEGMENTS: usize = 32;
const COST_EPSILON: f64 = 1e-12;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct GeometryPoint {
    pub x: i64,
    pub y: i64,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GeometrySegment {
    pub start: GeometryPoint,
    pub end: GeometryPoint,
    pub closing: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct CanonicalContour {
    closed: bool,
    segments: Vec<GeometrySegment>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct CanonicalGeometry {
    contours: Vec<CanonicalContour>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct SampledContour {
    closed: bool,
    points: Vec<GeometryPoint>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct SampledGeometry {
    contours: Vec<SampledContour>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct GeometryTopology {
    closed: Vec<bool>,
    segment_counts: Vec<usize>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct NormalizedIconGeometry {
    canonical: CanonicalGeometry,
    sampled: SampledGeometry,
    topology: GeometryTopology,
    element_types: Vec<String>,
}

#[derive(Clone, Debug)]
struct IconGeometryInput {
    view_box: [f64; 4],
    fill: String,
    stroke: String,
    stroke_width: f64,
    stroke_linecap: String,
    stroke_linejoin: String,
    nodes: Vec<(String, BTreeMap<String, String>)>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum GeometryErrorCode {
    InvalidViewBox,
    InvalidPaint,
    UnsupportedElement,
    UnsupportedAttribute,
    UnsupportedTransform,
    UnsupportedPathCommand,
    MalformedPath,
    InvalidNumber,
    RoundedRect,
    EmptyContour,
    DegenerateContour,
    OutOfBounds,
    TooManyContours,
    TooManySamples,
    PairContourCount,
    PairClosure,
    PairPlanning,
}

impl GeometryErrorCode {
    fn as_str(self) -> &'static str {
        match self {
            Self::InvalidViewBox => "invalid-view-box",
            Self::InvalidPaint => "invalid-paint",
            Self::UnsupportedElement => "unsupported-element",
            Self::UnsupportedAttribute => "unsupported-attribute",
            Self::UnsupportedTransform => "unsupported-transform",
            Self::UnsupportedPathCommand => "unsupported-path-command",
            Self::MalformedPath => "malformed-path",
            Self::InvalidNumber => "invalid-number",
            Self::RoundedRect => "rounded-rect",
            Self::EmptyContour => "empty-contour",
            Self::DegenerateContour => "degenerate-contour",
            Self::OutOfBounds => "out-of-bounds",
            Self::TooManyContours => "too-many-contours",
            Self::TooManySamples => "too-many-samples",
            Self::PairContourCount => "pair-contour-count",
            Self::PairClosure => "pair-closure",
            Self::PairPlanning => "pair-planning",
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct GeometryError {
    code: GeometryErrorCode,
    message: String,
}

impl GeometryError {
    fn new(code: GeometryErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl fmt::Display for GeometryError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}: {}", self.code.as_str(), self.message)
    }
}

impl std::error::Error for GeometryError {}

type FloatPoint = [f64; 2];

#[derive(Clone, Debug)]
struct RawContour {
    points: Vec<FloatPoint>,
    closed: bool,
}

struct PlannedIconGeometryPair<'a> {
    left: &'a NormalizedIconGeometry,
    right: &'a NormalizedIconGeometry,
    plan: &'a IconGeometryPairPlan,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct GeometryFrame {
    contours: Vec<SampledContour>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct IconGeometryPairPlan {
    contour_mappings: Vec<ContourCorrespondence>,
    cost_micros: i64,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct ContourCorrespondence {
    left_index: usize,
    right_index: usize,
    reversed: bool,
    offset: usize,
    cost_micros: i64,
}

fn geometry_wire_text(geometry: &NormalizedIconGeometry) -> String {
    let mut fields = vec![
        "icon-geometry-wire-v1".to_owned(),
        "schema=1".to_owned(),
        "normalizer=1.0.0".to_owned(),
        format!("elements={}", geometry.element_types.join(",")),
        format!("contours={}", geometry.canonical.contours.len()),
        format!("sample-count={SAMPLE_COUNT}"),
    ];
    for (index, contour) in geometry.canonical.contours.iter().enumerate() {
        let sampled = &geometry.sampled.contours[index];
        fields.push(format!(
            "contour-{index}-closed={}",
            if contour.closed { 1 } else { 0 }
        ));
        fields.push(format!(
            "contour-{index}-segments={}",
            contour
                .segments
                .iter()
                .map(|segment| {
                    format!(
                        "{},{},{},{},{}",
                        segment.start.x,
                        segment.start.y,
                        segment.end.x,
                        segment.end.y,
                        if segment.closing { 1 } else { 0 }
                    )
                })
                .collect::<Vec<_>>()
                .join(";")
        ));
        fields.push(format!(
            "contour-{index}-samples={}",
            sampled
                .points
                .iter()
                .map(|point| format!("{},{}", point.x, point.y))
                .collect::<Vec<_>>()
                .join(";")
        ));
    }
    fields.push(format!(
        "topology-closed={}",
        geometry
            .topology
            .closed
            .iter()
            .map(|closed| if *closed { "1" } else { "0" })
            .collect::<Vec<_>>()
            .join(",")
    ));
    fields.push(format!(
        "topology-segments={}",
        geometry
            .topology
            .segment_counts
            .iter()
            .map(usize::to_string)
            .collect::<Vec<_>>()
            .join(",")
    ));
    fields.join("|")
}

fn fnv1a64(value: &str) -> String {
    let mut hash = 0xcbf29ce484222325_u64;
    for byte in value.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3_u64);
    }
    format!("{hash:016x}")
}

fn geometry_wire_digest(geometry: &NormalizedIconGeometry) -> String {
    fnv1a64(&geometry_wire_text(geometry))
}

fn pair_wire_digest(
    left: &NormalizedIconGeometry,
    right: &NormalizedIconGeometry,
    plan: &IconGeometryPairPlan,
) -> String {
    let mappings = plan
        .contour_mappings
        .iter()
        .map(|mapping| {
            format!(
                "{},{},{},{},{}",
                mapping.left_index,
                mapping.right_index,
                if mapping.reversed { 1 } else { 0 },
                mapping.offset,
                mapping.cost_micros
            )
        })
        .collect::<Vec<_>>()
        .join(";");
    fnv1a64(&format!(
        "icon-geometry-pair-wire-v1|left={}|right={}|mappings={}|cost={}",
        geometry_wire_text(left),
        geometry_wire_text(right),
        mappings,
        plan.cost_micros
    ))
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum GeneratedPairStatus {
    Candidate,
    Accepted,
    Rejected,
}

#[derive(Clone, Copy, Debug)]
pub struct GeneratedGeometryContour {
    pub closed: bool,
    pub segments: &'static [GeometrySegment],
    pub samples: &'static [GeometryPoint],
}

#[derive(Clone, Copy, Debug)]
pub struct GeneratedIconGeometry {
    pub(crate) element_types: &'static [&'static str],
    pub contours: &'static [GeneratedGeometryContour],
}

#[derive(Clone, Copy, Debug)]
pub struct GeneratedContourCorrespondence {
    pub left_index: usize,
    pub right_index: usize,
    pub reversed: bool,
    pub offset: usize,
    pub(crate) cost_micros: i64,
}

#[derive(Clone, Copy, Debug)]
pub struct GeneratedIconGeometryPlan {
    pub(crate) cost_micros: i64,
    pub contour_mappings: &'static [GeneratedContourCorrespondence],
}

#[derive(Clone, Copy, Debug)]
pub struct GeneratedIconGeometryPair {
    pub id: &'static str,
    pub(crate) authored_from: &'static str,
    pub(crate) authored_to: &'static str,
    pub(crate) canonical_from: &'static str,
    pub(crate) canonical_to: &'static str,
    pub(crate) semantic: &'static str,
    pub(crate) status: GeneratedPairStatus,
    pub(crate) source_digest_left: &'static str,
    pub(crate) source_digest_right: &'static str,
    pub(crate) asset_digest_left: &'static str,
    pub(crate) asset_digest_right: &'static str,
    pub(crate) normalizer_version: &'static str,
    pub(crate) schema_version: u32,
    pub(crate) quality_status: &'static str,
    pub(crate) quality_notes: &'static str,
    pub(crate) rejection_reason: Option<&'static str>,
    pub(crate) diagnostic_code: Option<&'static str>,
    pub(crate) derived_digest: Option<&'static str>,
    pub(crate) payload_bytes: usize,
    pub geometry_left: Option<&'static GeneratedIconGeometry>,
    pub geometry_right: Option<&'static GeneratedIconGeometry>,
    pub plan: Option<&'static GeneratedIconGeometryPlan>,
}

include!("../icon_geometry.generated.rs");
/// Iterate the generated fixtures available to the private renderer.
pub fn candidate_geometry_pairs() -> impl Iterator<Item = &'static GeneratedIconGeometryPair> {
    ICON_GEOMETRY_REGISTRY
        .iter()
        .filter(|pair| pair.status == GeneratedPairStatus::Candidate)
}

#[cfg(test)]
mod tests;
