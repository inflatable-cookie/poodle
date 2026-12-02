use super::*;

pub(super) fn checked_round(value: f64) -> Result<i64, GeometryError> {
    let rounded = value.round();
    // i64::MAX rounds up to 2^63 as f64, so the upper bound is exclusive.
    if !rounded.is_finite()
        || !(-9_223_372_036_854_775_808.0..9_223_372_036_854_775_808.0).contains(&rounded)
    {
        return Err(GeometryError::new(
            GeometryErrorCode::InvalidNumber,
            "coordinate or cost cannot be represented",
        ));
    }
    Ok(rounded as i64)
}

fn quantize(value: f64) -> Result<i64, GeometryError> {
    checked_round(value * QUANTIZATION_SCALE)
}

fn quantize_point(point: FloatPoint) -> Result<GeometryPoint, GeometryError> {
    let result = GeometryPoint {
        x: quantize(point[0])?,
        y: quantize(point[1])?,
    };
    let max = GRID_SIZE * QUANTIZATION_SCALE as i64;
    if result.x < 0 || result.x > max || result.y < 0 || result.y > max {
        return Err(GeometryError::new(
            GeometryErrorCode::OutOfBounds,
            format!("{},{}", point[0], point[1]),
        ));
    }
    Ok(result)
}

fn canonicalize_contour(raw: &RawContour) -> Result<CanonicalContour, GeometryError> {
    if raw.points.is_empty() {
        return Err(GeometryError::new(
            GeometryErrorCode::EmptyContour,
            "contour has no points",
        ));
    }
    let mut points = raw
        .points
        .iter()
        .copied()
        .map(quantize_point)
        .collect::<Result<Vec<_>, _>>()?;
    if raw.closed && points.first() == points.last() {
        points.pop();
    }
    if points.len() < 2 {
        return Err(GeometryError::new(
            GeometryErrorCode::EmptyContour,
            "a contour has fewer than two points",
        ));
    }

    let mut segments = Vec::new();
    for pair in points.windows(2) {
        if pair[0] == pair[1] {
            return Err(GeometryError::new(
                GeometryErrorCode::DegenerateContour,
                "a contour contains a zero-length segment",
            ));
        }
        segments.push(GeometrySegment {
            start: pair[0],
            end: pair[1],
            closing: false,
        });
    }
    if raw.closed {
        let (Some(&first), Some(&last)) = (points.first(), points.last()) else {
            return Err(GeometryError::new(
                GeometryErrorCode::EmptyContour,
                "a contour has fewer than two points",
            ));
        };
        if last == first {
            return Err(GeometryError::new(
                GeometryErrorCode::DegenerateContour,
                "a closed contour has no closing segment",
            ));
        }
        segments.push(GeometrySegment {
            start: last,
            end: first,
            closing: true,
        });
    }
    Ok(CanonicalContour {
        closed: raw.closed,
        segments,
    })
}

pub(super) fn canonical_points(
    contour: &CanonicalContour,
) -> Result<Vec<GeometryPoint>, GeometryError> {
    let first = contour.segments.first().ok_or_else(|| {
        GeometryError::new(GeometryErrorCode::EmptyContour, "contour has no segments")
    })?;
    let mut points = vec![first.start];
    points.extend(
        contour
            .segments
            .iter()
            .filter(|segment| !segment.closing)
            .map(|segment| segment.end),
    );
    Ok(points)
}

pub(super) fn distance(left: GeometryPoint, right: GeometryPoint) -> f64 {
    let x = (left.x - right.x) as f64;
    let y = (left.y - right.y) as f64;
    (x * x + y * y).sqrt()
}

fn sample_contour(contour: &CanonicalContour) -> Result<SampledContour, GeometryError> {
    let lengths = contour
        .segments
        .iter()
        .map(|segment| distance(segment.start, segment.end))
        .collect::<Vec<_>>();
    let total = lengths.iter().sum::<f64>();
    if total <= 0.0 {
        return Err(GeometryError::new(
            GeometryErrorCode::DegenerateContour,
            "contour has no length",
        ));
    }

    let mut points = Vec::with_capacity(SAMPLE_COUNT);
    for index in 0..SAMPLE_COUNT {
        let target = if contour.closed {
            index as f64 / SAMPLE_COUNT as f64 * total
        } else {
            index as f64 / (SAMPLE_COUNT - 1) as f64 * total
        };
        let mut cursor = 0.0;
        let mut edge_index = lengths.len() - 1;
        for (candidate, length) in lengths.iter().enumerate() {
            if target <= cursor + length || candidate == lengths.len() - 1 {
                edge_index = candidate;
                break;
            }
            cursor += length;
        }
        let edge = &contour.segments[edge_index];
        let ratio = if lengths[edge_index] == 0.0 {
            0.0
        } else {
            (target - cursor) / lengths[edge_index]
        };
        points.push(GeometryPoint {
            x: checked_round((edge.start.x as f64) + (edge.end.x - edge.start.x) as f64 * ratio)?,
            y: checked_round((edge.start.y as f64) + (edge.end.y - edge.start.y) as f64 * ratio)?,
        });
    }
    Ok(SampledContour {
        closed: contour.closed,
        points,
    })
}

fn validate_input(input: &IconGeometryInput) -> Result<(), GeometryError> {
    if input.view_box != [0.0, 0.0, 24.0, 24.0] {
        return Err(GeometryError::new(
            GeometryErrorCode::InvalidViewBox,
            "expected 0 0 24 24",
        ));
    }
    if input.fill != "none"
        || input.stroke != "currentColor"
        || input.stroke_width != 2.0
        || input.stroke_linecap != "round"
        || input.stroke_linejoin != "round"
    {
        return Err(GeometryError::new(
            GeometryErrorCode::InvalidPaint,
            "expected the canonical Lucide stroke paint",
        ));
    }
    Ok(())
}

pub(super) fn normalize_icon_geometry(
    input: &IconGeometryInput,
) -> Result<NormalizedIconGeometry, GeometryError> {
    validate_input(input)?;
    let mut raw_contours = Vec::new();
    let mut element_types = Vec::new();
    for (tag, attrs) in &input.nodes {
        element_types.push(tag.clone());
        raw_contours.extend(lower_node(tag, attrs)?);
    }
    if raw_contours.is_empty() {
        return Err(GeometryError::new(
            GeometryErrorCode::EmptyContour,
            "icon has no geometry",
        ));
    }
    if raw_contours.len() > MAX_CONTOURS {
        return Err(GeometryError::new(
            GeometryErrorCode::TooManyContours,
            format!("{} contours", raw_contours.len()),
        ));
    }
    let canonical_contours = raw_contours
        .iter()
        .map(canonicalize_contour)
        .collect::<Result<Vec<_>, _>>()?;
    let sampled_contours = canonical_contours
        .iter()
        .map(sample_contour)
        .collect::<Result<Vec<_>, _>>()?;
    let sample_total = sampled_contours
        .iter()
        .map(|contour| contour.points.len())
        .sum::<usize>();
    if sample_total > MAX_SAMPLES {
        return Err(GeometryError::new(
            GeometryErrorCode::TooManySamples,
            format!("{sample_total} samples"),
        ));
    }
    Ok(NormalizedIconGeometry {
        topology: GeometryTopology {
            closed: canonical_contours
                .iter()
                .map(|contour| contour.closed)
                .collect(),
            segment_counts: canonical_contours
                .iter()
                .map(|contour| contour.segments.len())
                .collect(),
        },
        canonical: CanonicalGeometry {
            contours: canonical_contours,
        },
        sampled: SampledGeometry {
            contours: sampled_contours,
        },
        element_types,
    })
}
