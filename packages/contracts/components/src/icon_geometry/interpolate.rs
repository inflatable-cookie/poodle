use super::*;

fn canonical_frame(geometry: &NormalizedIconGeometry) -> Result<GeometryFrame, GeometryError> {
    Ok(GeometryFrame {
        contours: geometry
            .canonical
            .contours
            .iter()
            .map(|contour| {
                Ok(SampledContour {
                    closed: contour.closed,
                    points: canonical_points(contour)?,
                })
            })
            .collect::<Result<Vec<_>, GeometryError>>()?,
    })
}

pub(super) fn frame_at(
    pair: &PlannedIconGeometryPair<'_>,
    progress: f64,
) -> Result<GeometryFrame, GeometryError> {
    if !progress.is_finite() {
        return Err(GeometryError::new(
            GeometryErrorCode::PairPlanning,
            "progress is not finite",
        ));
    }
    if progress <= 0.0 {
        return canonical_frame(pair.left);
    }
    if progress >= 1.0 {
        return canonical_frame(pair.right);
    }
    let mut contours = Vec::with_capacity(pair.left.sampled.contours.len());
    for (left_index, left_contour) in pair.left.sampled.contours.iter().enumerate() {
        let mapping = pair
            .plan
            .contour_mappings
            .iter()
            .find(|mapping| mapping.left_index == left_index)
            .ok_or_else(|| {
                GeometryError::new(
                    GeometryErrorCode::PairPlanning,
                    format!("missing mapping for contour {left_index}"),
                )
            })?;
        let right_contour = &pair.right.sampled.contours[mapping.right_index];
        let right_points = oriented_points(right_contour, mapping.reversed, mapping.offset);
        contours.push(SampledContour {
            closed: left_contour.closed,
            points: left_contour
                .points
                .iter()
                .copied()
                .zip(right_points)
                .map(|(left, right)| {
                    Ok(GeometryPoint {
                        x: checked_round((left.x as f64) + (right.x - left.x) as f64 * progress)?,
                        y: checked_round((left.y as f64) + (right.y - left.y) as f64 * progress)?,
                    })
                })
                .collect::<Result<Vec<_>, GeometryError>>()?,
        });
    }
    Ok(GeometryFrame { contours })
}
