use super::*;

#[derive(Clone, Copy, Debug)]
struct ContourMetrics {
    length: f64,
    centroid: [f64; 2],
    bounds: [i64; 4],
}

fn contour_metrics(contour: &SampledContour) -> ContourMetrics {
    let first = contour.points[0];
    let mut metrics = ContourMetrics {
        length: 0.0,
        centroid: [0.0, 0.0],
        bounds: [first.x, first.y, first.x, first.y],
    };
    for (index, point) in contour.points.iter().copied().enumerate() {
        metrics.centroid[0] += point.x as f64;
        metrics.centroid[1] += point.y as f64;
        metrics.bounds[0] = metrics.bounds[0].min(point.x);
        metrics.bounds[1] = metrics.bounds[1].min(point.y);
        metrics.bounds[2] = metrics.bounds[2].max(point.x);
        metrics.bounds[3] = metrics.bounds[3].max(point.y);
        if index + 1 < contour.points.len() || contour.closed {
            metrics.length += distance(point, contour.points[(index + 1) % contour.points.len()]);
        }
    }
    metrics.centroid[0] /= contour.points.len() as f64;
    metrics.centroid[1] /= contour.points.len() as f64;
    metrics
}

pub(super) fn oriented_index(offset: usize, index: usize, len: usize, reversed: bool) -> usize {
    let offset = offset.rem_euclid(len);
    if reversed {
        if offset >= index {
            offset - index
        } else {
            len - (index - offset)
        }
    } else if index >= len - offset {
        index - (len - offset)
    } else {
        offset + index
    }
}

pub(super) fn oriented_points(
    contour: &SampledContour,
    reversed: bool,
    offset: usize,
) -> Vec<GeometryPoint> {
    contour
        .points
        .iter()
        .enumerate()
        .map(|(index, _)| {
            contour.points[oriented_index(offset, index, contour.points.len(), reversed)]
        })
        .collect()
}

fn contour_cost(
    left: &SampledContour,
    right: &SampledContour,
    right_points: &[GeometryPoint],
) -> f64 {
    let left_metrics = contour_metrics(left);
    let right_metrics = contour_metrics(&SampledContour {
        closed: right.closed,
        points: right_points.to_vec(),
    });
    let grid = (GRID_SIZE * QUANTIZATION_SCALE as i64) as f64;
    let length_cost = (left_metrics.length - right_metrics.length).abs() / grid;
    let centroid_x = left_metrics.centroid[0] - right_metrics.centroid[0];
    let centroid_y = left_metrics.centroid[1] - right_metrics.centroid[1];
    let centroid_cost = (centroid_x * centroid_x + centroid_y * centroid_y).sqrt() / grid;
    let bounds_cost = (0..4)
        .map(|index| (left_metrics.bounds[index] - right_metrics.bounds[index]).abs() as f64)
        .sum::<f64>()
        / (grid * 4.0);
    let shape_cost = left
        .points
        .iter()
        .copied()
        .zip(right_points.iter().copied())
        .map(|(left, right)| distance(left, right).powi(2))
        .sum::<f64>()
        / (left.points.len() as f64 * grid * grid);
    length_cost + centroid_cost + bounds_cost + shape_cost
}

#[derive(Clone, Debug)]
struct CorrespondenceOption {
    correspondence: ContourCorrespondence,
    cost: f64,
}

fn better_option(
    candidate: &ContourCorrespondence,
    candidate_cost: f64,
    current: Option<&CorrespondenceOption>,
) -> bool {
    let Some(current) = current else { return true };
    if candidate_cost < current.cost - COST_EPSILON {
        return true;
    }
    if (candidate_cost - current.cost).abs() > COST_EPSILON {
        return false;
    }
    if candidate.reversed != current.correspondence.reversed {
        return !candidate.reversed;
    }
    candidate.offset < current.correspondence.offset
}

fn best_correspondence(
    left: &SampledContour,
    right: &SampledContour,
    left_index: usize,
    right_index: usize,
) -> Result<CorrespondenceOption, GeometryError> {
    let offsets = if right.closed {
        (0..right.points.len()).collect::<Vec<_>>()
    } else {
        vec![0]
    };
    let mut best = None;
    for reversed in [false, true] {
        for offset in &offsets {
            let actual_offset = if reversed && !right.closed {
                right.points.len() - 1
            } else {
                *offset
            };
            let right_points = oriented_points(right, reversed, actual_offset);
            let cost = contour_cost(left, right, &right_points);
            let correspondence = ContourCorrespondence {
                left_index,
                right_index,
                reversed,
                offset: actual_offset,
                cost_micros: checked_round(cost * 1_000_000.0)?,
            };
            if better_option(&correspondence, cost, best.as_ref()) {
                best = Some(CorrespondenceOption {
                    correspondence,
                    cost,
                });
            }
        }
    }
    best.ok_or_else(|| {
        GeometryError::new(GeometryErrorCode::PairPlanning, "no correspondence option")
    })
}

fn lexicographically_before(left: &[usize], right: &[usize]) -> bool {
    left.iter()
        .zip(right.iter())
        .find_map(|(left, right)| (*left != *right).then_some(left < right))
        .unwrap_or(false)
}

struct Assignment {
    assignment: Vec<usize>,
    cost: f64,
    mappings: Vec<ContourCorrespondence>,
}

fn visit_assignment(
    assignment: &mut Vec<usize>,
    used: &mut [bool],
    cost: f64,
    options: &[Vec<Option<CorrespondenceOption>>],
    best: &mut Option<Assignment>,
) {
    let left_index = assignment.len();
    if left_index == options.len() {
        let Some(mappings) = assignment
            .iter()
            .enumerate()
            .map(|(index, right_index)| {
                options
                    .get(index)?
                    .get(*right_index)?
                    .as_ref()
                    .map(|option| option.correspondence.clone())
            })
            .collect::<Option<Vec<_>>>()
        else {
            return;
        };
        let replace = best.as_ref().is_none_or(|current| {
            cost < current.cost - COST_EPSILON
                || ((cost - current.cost).abs() <= COST_EPSILON
                    && lexicographically_before(assignment, &current.assignment))
        });
        if replace {
            *best = Some(Assignment {
                assignment: assignment.clone(),
                cost,
                mappings,
            });
        }
        return;
    }
    for right_index in 0..options.len() {
        let Some(option) = options[left_index][right_index].as_ref() else {
            continue;
        };
        if used[right_index] {
            continue;
        }
        used[right_index] = true;
        assignment.push(right_index);
        visit_assignment(assignment, used, cost + option.cost, options, best);
        assignment.pop();
        used[right_index] = false;
    }
}

pub(super) fn plan_icon_geometry_pair(
    left: &NormalizedIconGeometry,
    right: &NormalizedIconGeometry,
) -> Result<IconGeometryPairPlan, GeometryError> {
    if left.sampled.contours.len() != right.sampled.contours.len() {
        return Err(GeometryError::new(
            GeometryErrorCode::PairContourCount,
            "endpoints have different contour counts",
        ));
    }
    let left_closed_count = left
        .sampled
        .contours
        .iter()
        .filter(|contour| contour.closed)
        .count();
    let right_closed_count = right
        .sampled
        .contours
        .iter()
        .filter(|contour| contour.closed)
        .count();
    if left_closed_count != right_closed_count {
        return Err(GeometryError::new(
            GeometryErrorCode::PairClosure,
            "endpoints have different closure signatures",
        ));
    }

    let options = left
        .sampled
        .contours
        .iter()
        .enumerate()
        .map(|(left_index, left_contour)| {
            right
                .sampled
                .contours
                .iter()
                .enumerate()
                .map(|(right_index, right_contour)| {
                    if left_contour.closed == right_contour.closed {
                        best_correspondence(left_contour, right_contour, left_index, right_index)
                            .map(Some)
                    } else {
                        Ok(None)
                    }
                })
                .collect::<Result<Vec<_>, GeometryError>>()
        })
        .collect::<Result<Vec<_>, GeometryError>>()?;
    let mut best = None;
    visit_assignment(
        &mut Vec::new(),
        &mut vec![false; options.len()],
        0.0,
        &options,
        &mut best,
    );
    let best = best.ok_or_else(|| {
        GeometryError::new(GeometryErrorCode::PairPlanning, "no contour assignment")
    })?;
    Ok(IconGeometryPairPlan {
        contour_mappings: best.mappings,
        cost_micros: checked_round(best.cost * 1_000_000.0)?,
    })
}

pub(super) fn reverse_pair_plan(plan: &IconGeometryPairPlan) -> IconGeometryPairPlan {
    let mut mappings = plan.contour_mappings.clone();
    mappings.sort_by_key(|mapping| mapping.right_index);
    IconGeometryPairPlan {
        contour_mappings: mappings
            .into_iter()
            .map(|mapping| ContourCorrespondence {
                left_index: mapping.right_index,
                right_index: mapping.left_index,
                reversed: mapping.reversed,
                offset: if mapping.reversed {
                    mapping.offset
                } else {
                    (SAMPLE_COUNT - mapping.offset.rem_euclid(SAMPLE_COUNT))
                        .rem_euclid(SAMPLE_COUNT)
                },
                cost_micros: mapping.cost_micros,
            })
            .collect(),
        cost_micros: plan.cost_micros,
    }
}
