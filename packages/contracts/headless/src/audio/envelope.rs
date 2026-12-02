//! Envelope curve interpolation and point editing.

#[derive(Clone, Debug, PartialEq)]
pub struct EnvelopePoint {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub curve: f64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum EnvelopePointError {
    EmptyId,
    DuplicateId(String),
}

impl std::fmt::Display for EnvelopePointError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::EmptyId => f.write_str("envelope point ids must be non-empty"),
            Self::DuplicateId(id) => write!(f, "duplicate envelope point id {id:?}"),
        }
    }
}

impl std::error::Error for EnvelopePointError {}

#[derive(Clone, Debug, PartialEq)]
pub struct EnvelopeVisualPoint {
    pub id: String,
    pub x_norm: f64,
    pub y_norm: f64,
    pub curve: f64,
    pub selected: bool,
    pub dragging: bool,
}
#[derive(Clone, Debug, PartialEq)]
pub struct EnvelopeVisualState {
    pub points: Vec<EnvelopeVisualPoint>,
    pub hover_point_id: Option<String>,
    pub focus: bool,
    pub enabled: bool,
}
pub fn envelope_segment_value_at(from: &EnvelopePoint, to: &EnvelopePoint, t: f64) -> f64 {
    let t = finite_or_zero(t).clamp(0.0, 1.0);
    let shaped = if from.curve == 0.0 {
        t
    } else if from.curve > 0.0 {
        t.powf(1.0 + from.curve * 4.0)
    } else {
        1.0 - (1.0 - t).powf(1.0 + from.curve.abs() * 4.0)
    };
    from.y + (to.y - from.y) * shaped
}

fn finite_or_zero(value: f64) -> f64 {
    if value.is_finite() {
        value
    } else {
        0.0
    }
}

fn normalize_envelope_points_in_place(
    points: &mut [EnvelopePoint],
) -> Result<(), EnvelopePointError> {
    let mut seen = std::collections::HashSet::with_capacity(points.len());
    for point in points.iter() {
        if point.id.is_empty() {
            return Err(EnvelopePointError::EmptyId);
        }
        if !seen.insert(point.id.as_str()) {
            return Err(EnvelopePointError::DuplicateId(point.id.clone()));
        }
    }
    for point in points.iter_mut() {
        point.x = finite_or_zero(point.x).clamp(0.0, 1.0) + 0.0;
        point.y = finite_or_zero(point.y).clamp(0.0, 1.0) + 0.0;
        point.curve = finite_or_zero(point.curve).clamp(-1.0, 1.0);
    }
    points.sort_by(|a, b| a.x.total_cmp(&b.x));
    Ok(())
}

/// Clamp point coordinates and curves, and sort by x. Non-finite values become zero.
///
/// # Errors
///
/// Returns an error if any id is empty or appears more than once.
pub fn normalize_envelope_points(
    points: &[EnvelopePoint],
) -> Result<Vec<EnvelopePoint>, EnvelopePointError> {
    let mut next = points.to_vec();
    normalize_envelope_points_in_place(&mut next)?;
    Ok(next)
}

/// Move a point and normalize the result.
///
/// # Errors
///
/// Returns an error if any id is empty or appears more than once.
pub fn move_envelope_point(
    points: &[EnvelopePoint],
    id: &str,
    x: f64,
    y: f64,
) -> Result<Vec<EnvelopePoint>, EnvelopePointError> {
    let mut next = points.to_vec();
    if let Some(point) = next.iter_mut().find(|point| point.id == id) {
        point.x = x;
        point.y = y;
    }
    normalize_envelope_points_in_place(&mut next)?;
    Ok(next)
}

/// Remove a point from a normalized envelope.
///
/// # Errors
///
/// Returns an error if any id is empty or appears more than once.
pub fn remove_envelope_point(
    points: &[EnvelopePoint],
    id: &str,
) -> Result<Vec<EnvelopePoint>, EnvelopePointError> {
    let mut next = normalize_envelope_points(points)?;
    next.retain(|point| point.id != id);
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::super::assert_close;
    use super::{
        envelope_segment_value_at, normalize_envelope_points, remove_envelope_point, EnvelopePoint,
        EnvelopePointError,
    };

    #[test]
    fn envelope_curve_golden_values_match_web() {
        let from = EnvelopePoint {
            id: "a".into(),
            x: 0.0,
            y: 0.0,
            curve: 0.5,
        };
        let to = EnvelopePoint {
            id: "b".into(),
            x: 1.0,
            y: 1.0,
            curve: 0.0,
        };
        assert_close(envelope_segment_value_at(&from, &to, 0.5), 0.125);
    }

    #[test]
    fn envelope_mutations_normalize_non_finite_values_and_reject_invalid_ids() {
        let points = vec![
            EnvelopePoint {
                id: "b".into(),
                x: 1.2,
                y: 0.5,
                curve: 2.0,
            },
            EnvelopePoint {
                id: "a".into(),
                x: f64::NAN,
                y: f64::INFINITY,
                curve: f64::NEG_INFINITY,
            },
        ];
        let normalized = normalize_envelope_points(&points).unwrap();
        assert_eq!(
            normalized[0],
            EnvelopePoint {
                id: "a".into(),
                x: 0.0,
                y: 0.0,
                curve: 0.0
            }
        );
        assert_eq!(normalized[1].x, 1.0);
        assert_eq!(normalized[1].curve, 1.0);
        assert_eq!(remove_envelope_point(&normalized, "a").unwrap().len(), 1);
        let duplicates = [points[1].clone(), points[1].clone()];
        assert_eq!(
            normalize_envelope_points(&duplicates),
            Err(EnvelopePointError::DuplicateId("a".into()))
        );
        assert_eq!(
            remove_envelope_point(&duplicates, "a"),
            Err(EnvelopePointError::DuplicateId("a".into()))
        );
        let empty_id = EnvelopePoint {
            id: String::new(),
            ..points[0].clone()
        };
        assert_eq!(
            normalize_envelope_points(&[empty_id]),
            Err(EnvelopePointError::EmptyId)
        );
    }
}
