use super::*;

#[derive(Clone, Debug)]
enum PathToken {
    Command(char),
    Number(f64),
}

fn is_separator(byte: u8) -> bool {
    byte == b',' || byte.is_ascii_whitespace()
}

fn is_number_start(byte: u8) -> bool {
    byte.is_ascii_digit() || byte == b'+' || byte == b'-' || byte == b'.'
}

fn parse_number_at(value: &str, index: &mut usize) -> Result<f64, GeometryError> {
    let bytes = value.as_bytes();
    let start = *index;
    if matches!(bytes.get(*index), Some(b'+' | b'-')) {
        *index += 1;
    }

    let integer_start = *index;
    while bytes.get(*index).is_some_and(u8::is_ascii_digit) {
        *index += 1;
    }
    let mut digits = *index - integer_start;

    if bytes.get(*index) == Some(&b'.') {
        *index += 1;
        let fraction_start = *index;
        while bytes.get(*index).is_some_and(u8::is_ascii_digit) {
            *index += 1;
        }
        digits += *index - fraction_start;
    }
    if digits == 0 {
        return Err(GeometryError::new(
            GeometryErrorCode::MalformedPath,
            format!("unexpected number at {start}"),
        ));
    }

    if matches!(bytes.get(*index), Some(b'e' | b'E')) {
        *index += 1;
        if matches!(bytes.get(*index), Some(b'+' | b'-')) {
            *index += 1;
        }
        let exponent_start = *index;
        while bytes.get(*index).is_some_and(u8::is_ascii_digit) {
            *index += 1;
        }
        if *index == exponent_start {
            return Err(GeometryError::new(
                GeometryErrorCode::MalformedPath,
                format!("invalid exponent at {start}"),
            ));
        }
    }

    let parsed = value[start..*index]
        .parse::<f64>()
        .map_err(|_| GeometryError::new(GeometryErrorCode::InvalidNumber, &value[start..*index]))?;
    if !parsed.is_finite() {
        return Err(GeometryError::new(
            GeometryErrorCode::InvalidNumber,
            &value[start..*index],
        ));
    }
    Ok(parsed)
}

fn tokenize_path(value: &str) -> Result<Vec<PathToken>, GeometryError> {
    let bytes = value.as_bytes();
    let mut tokens = Vec::new();
    let mut index = 0;
    while index < bytes.len() {
        while index < bytes.len() && is_separator(bytes[index]) {
            index += 1;
        }
        if index == bytes.len() {
            break;
        }
        let byte = bytes[index];
        if byte.is_ascii_alphabetic() {
            let command = byte as char;
            if !matches!(
                command,
                'M' | 'm' | 'L' | 'l' | 'H' | 'h' | 'V' | 'v' | 'Z' | 'z'
            ) {
                return Err(GeometryError::new(
                    GeometryErrorCode::UnsupportedPathCommand,
                    command.to_string(),
                ));
            }
            tokens.push(PathToken::Command(command));
            index += 1;
            continue;
        }
        if !is_number_start(byte) {
            return Err(GeometryError::new(
                GeometryErrorCode::MalformedPath,
                format!("unexpected token at {index}"),
            ));
        }
        tokens.push(PathToken::Number(parse_number_at(value, &mut index)?));
    }
    Ok(tokens)
}

fn take_numbers(
    tokens: &[PathToken],
    index: &mut usize,
    count: usize,
    command: char,
) -> Result<Vec<f64>, GeometryError> {
    let mut values = Vec::with_capacity(count);
    for _ in 0..count {
        match tokens.get(*index) {
            Some(PathToken::Number(value)) => values.push(*value),
            _ => {
                return Err(GeometryError::new(
                    GeometryErrorCode::MalformedPath,
                    format!("command {command} needs {count} values"),
                ));
            }
        }
        *index += 1;
    }
    Ok(values)
}

fn parse_path(value: &str) -> Result<Vec<RawContour>, GeometryError> {
    let tokens = tokenize_path(value)?;
    let mut contours = Vec::new();
    let mut token_index = 0;
    let mut command = None;
    let mut command_needs_values = false;
    let mut current: Option<RawContour> = None;
    let mut point = [0.0, 0.0];
    let mut start = [0.0, 0.0];

    while token_index < tokens.len() {
        if let PathToken::Command(next) = tokens[token_index] {
            command = Some(next);
            command_needs_values = true;
            token_index += 1;
            if matches!(next, 'Z' | 'z') {
                let contour = current.as_mut().ok_or_else(|| {
                    GeometryError::new(GeometryErrorCode::MalformedPath, "closepath has no moveto")
                })?;
                if contour.points.len() < 2 {
                    return Err(GeometryError::new(
                        GeometryErrorCode::EmptyContour,
                        "closepath has no segment",
                    ));
                }
                contour.closed = true;
                point = start;
                command = None;
                command_needs_values = false;
            }
            continue;
        }

        let active = command.ok_or_else(|| {
            GeometryError::new(
                GeometryErrorCode::MalformedPath,
                "numbers require a command",
            )
        })?;
        let absolute = active.is_ascii_uppercase();

        match active {
            'M' | 'm' => {
                let values = take_numbers(&tokens, &mut token_index, 2, active)?;
                if let Some(previous) = current.take() {
                    if previous.points.len() < 2 {
                        return Err(GeometryError::new(
                            GeometryErrorCode::EmptyContour,
                            "a contour needs at least one segment",
                        ));
                    }
                    contours.push(previous);
                }
                point = if absolute {
                    [values[0], values[1]]
                } else {
                    [point[0] + values[0], point[1] + values[1]]
                };
                start = point;
                current = Some(RawContour {
                    points: vec![point],
                    closed: false,
                });
                command = Some(if absolute { 'L' } else { 'l' });
                command_needs_values = false;
            }
            'L' | 'l' => {
                let values = take_numbers(&tokens, &mut token_index, 2, active)?;
                let contour = current.as_mut().ok_or_else(|| {
                    GeometryError::new(GeometryErrorCode::MalformedPath, "lineto has no moveto")
                })?;
                if contour.closed {
                    return Err(GeometryError::new(
                        GeometryErrorCode::MalformedPath,
                        "drawing after closepath requires moveto",
                    ));
                }
                point = if absolute {
                    [values[0], values[1]]
                } else {
                    [point[0] + values[0], point[1] + values[1]]
                };
                contour.points.push(point);
                command_needs_values = false;
            }
            'H' | 'h' => {
                let values = take_numbers(&tokens, &mut token_index, 1, active)?;
                let contour = current.as_mut().ok_or_else(|| {
                    GeometryError::new(
                        GeometryErrorCode::MalformedPath,
                        "horizontal lineto has no moveto",
                    )
                })?;
                if contour.closed {
                    return Err(GeometryError::new(
                        GeometryErrorCode::MalformedPath,
                        "drawing after closepath requires moveto",
                    ));
                }
                point = if absolute {
                    [values[0], point[1]]
                } else {
                    [point[0] + values[0], point[1]]
                };
                contour.points.push(point);
                command_needs_values = false;
            }
            'V' | 'v' => {
                let values = take_numbers(&tokens, &mut token_index, 1, active)?;
                let contour = current.as_mut().ok_or_else(|| {
                    GeometryError::new(
                        GeometryErrorCode::MalformedPath,
                        "vertical lineto has no moveto",
                    )
                })?;
                if contour.closed {
                    return Err(GeometryError::new(
                        GeometryErrorCode::MalformedPath,
                        "drawing after closepath requires moveto",
                    ));
                }
                point = if absolute {
                    [point[0], values[0]]
                } else {
                    [point[0], point[1] + values[0]]
                };
                contour.points.push(point);
                command_needs_values = false;
            }
            _ => {
                return Err(GeometryError::new(
                    GeometryErrorCode::UnsupportedPathCommand,
                    active.to_string(),
                ));
            }
        }
    }

    if command_needs_values {
        return Err(GeometryError::new(
            GeometryErrorCode::MalformedPath,
            format!("command {:?} has no values", command),
        ));
    }
    if let Some(last) = current {
        if last.points.len() < 2 {
            return Err(GeometryError::new(
                GeometryErrorCode::EmptyContour,
                "a contour needs at least one segment",
            ));
        }
        contours.push(last);
    }
    if contours.is_empty() {
        return Err(GeometryError::new(
            GeometryErrorCode::EmptyContour,
            "path has no contours",
        ));
    }
    Ok(contours)
}

fn parse_number_attribute(
    attrs: &BTreeMap<String, String>,
    key: &str,
    fallback: Option<f64>,
) -> Result<f64, GeometryError> {
    let Some(raw) = attrs.get(key) else {
        return fallback.ok_or_else(|| {
            GeometryError::new(GeometryErrorCode::InvalidNumber, format!("missing {key}"))
        });
    };
    let raw = raw.trim();
    let mut end = 0;
    let value = parse_number_at(raw, &mut end).map_err(|_| {
        GeometryError::new(
            GeometryErrorCode::InvalidNumber,
            format!("{key} is not a valid SVG number"),
        )
    })?;
    if end != raw.len() {
        return Err(GeometryError::new(
            GeometryErrorCode::InvalidNumber,
            format!("{key} is not a valid SVG number"),
        ));
    }
    if !value.is_finite() {
        return Err(GeometryError::new(
            GeometryErrorCode::InvalidNumber,
            format!("{key} is not finite"),
        ));
    }
    Ok(value)
}

fn validate_attributes(
    tag: &str,
    attrs: &BTreeMap<String, String>,
    allowed: &[&str],
) -> Result<(), GeometryError> {
    for key in attrs.keys() {
        if key == "transform" {
            return Err(GeometryError::new(
                GeometryErrorCode::UnsupportedTransform,
                format!("{tag}.{key}"),
            ));
        }
        if !allowed.contains(&key.as_str()) {
            return Err(GeometryError::new(
                GeometryErrorCode::UnsupportedAttribute,
                format!("{tag}.{key}"),
            ));
        }
    }
    Ok(())
}

fn parse_point_list(value: &str) -> Result<Vec<FloatPoint>, GeometryError> {
    let bytes = value.as_bytes();
    let mut values = Vec::new();
    let mut index = 0;
    while index < bytes.len() {
        while index < bytes.len() && is_separator(bytes[index]) {
            index += 1;
        }
        if index == bytes.len() {
            break;
        }
        if !is_number_start(bytes[index]) {
            return Err(GeometryError::new(
                GeometryErrorCode::MalformedPath,
                format!("invalid points at {index}"),
            ));
        }
        values.push(parse_number_at(value, &mut index)?);
    }
    let (points, remainder) = values.as_chunks::<2>();
    if points.len() < 2 || !remainder.is_empty() {
        return Err(GeometryError::new(
            GeometryErrorCode::MalformedPath,
            "points must contain coordinate pairs",
        ));
    }
    Ok(points.to_vec())
}

pub(super) fn lower_node(
    tag: &str,
    attrs: &BTreeMap<String, String>,
) -> Result<Vec<RawContour>, GeometryError> {
    match tag {
        "path" => {
            validate_attributes(tag, attrs, &["d"])?;
            let Some(value) = attrs.get("d").filter(|value| !value.is_empty()) else {
                return Err(GeometryError::new(
                    GeometryErrorCode::MalformedPath,
                    "path has no d attribute",
                ));
            };
            parse_path(value)
        }
        "line" => {
            validate_attributes(tag, attrs, &["x1", "x2", "y1", "y2"])?;
            Ok(vec![RawContour {
                points: vec![
                    [
                        parse_number_attribute(attrs, "x1", None)?,
                        parse_number_attribute(attrs, "y1", None)?,
                    ],
                    [
                        parse_number_attribute(attrs, "x2", None)?,
                        parse_number_attribute(attrs, "y2", None)?,
                    ],
                ],
                closed: false,
            }])
        }
        "polyline" => {
            validate_attributes(tag, attrs, &["points"])?;
            Ok(vec![RawContour {
                points: parse_point_list(attrs.get("points").map_or("", String::as_str))?,
                closed: false,
            }])
        }
        "polygon" => {
            validate_attributes(tag, attrs, &["points"])?;
            Ok(vec![RawContour {
                points: parse_point_list(attrs.get("points").map_or("", String::as_str))?,
                closed: true,
            }])
        }
        "rect" => {
            validate_attributes(tag, attrs, &["x", "y", "width", "height", "rx", "ry"])?;
            let rx = parse_number_attribute(attrs, "rx", Some(0.0))?;
            let ry = parse_number_attribute(attrs, "ry", Some(0.0))?;
            if rx != 0.0 || ry != 0.0 {
                return Err(GeometryError::new(
                    GeometryErrorCode::RoundedRect,
                    "rounded rectangles are unsupported",
                ));
            }
            let x = parse_number_attribute(attrs, "x", Some(0.0))?;
            let y = parse_number_attribute(attrs, "y", Some(0.0))?;
            let width = parse_number_attribute(attrs, "width", None)?;
            let height = parse_number_attribute(attrs, "height", None)?;
            if width <= 0.0 || height <= 0.0 {
                return Err(GeometryError::new(
                    GeometryErrorCode::DegenerateContour,
                    "rect has no area",
                ));
            }
            Ok(vec![RawContour {
                points: vec![
                    [x, y],
                    [x + width, y],
                    [x + width, y + height],
                    [x, y + height],
                ],
                closed: true,
            }])
        }
        "circle" => {
            validate_attributes(tag, attrs, &["cx", "cy", "r"])?;
            let cx = parse_number_attribute(attrs, "cx", Some(0.0))?;
            let cy = parse_number_attribute(attrs, "cy", Some(0.0))?;
            let radius = parse_number_attribute(attrs, "r", None)?;
            if radius <= 0.0 {
                return Err(GeometryError::new(
                    GeometryErrorCode::DegenerateContour,
                    "circle has no radius",
                ));
            }
            Ok(vec![RawContour {
                points: (0..CIRCLE_SEGMENTS)
                    .map(|index| {
                        let angle =
                            index as f64 * (std::f64::consts::PI * 2.0) / CIRCLE_SEGMENTS as f64;
                        [cx + radius * angle.cos(), cy + radius * angle.sin()]
                    })
                    .collect(),
                closed: true,
            }])
        }
        "ellipse" => {
            validate_attributes(tag, attrs, &["cx", "cy", "rx", "ry"])?;
            let cx = parse_number_attribute(attrs, "cx", Some(0.0))?;
            let cy = parse_number_attribute(attrs, "cy", Some(0.0))?;
            let rx = parse_number_attribute(attrs, "rx", None)?;
            let ry = parse_number_attribute(attrs, "ry", None)?;
            if rx <= 0.0 || ry <= 0.0 {
                return Err(GeometryError::new(
                    GeometryErrorCode::DegenerateContour,
                    "ellipse has no area",
                ));
            }
            Ok(vec![RawContour {
                points: (0..CIRCLE_SEGMENTS)
                    .map(|index| {
                        let angle =
                            index as f64 * (std::f64::consts::PI * 2.0) / CIRCLE_SEGMENTS as f64;
                        [cx + rx * angle.cos(), cy + ry * angle.sin()]
                    })
                    .collect(),
                closed: true,
            }])
        }
        _ => Err(GeometryError::new(
            GeometryErrorCode::UnsupportedElement,
            tag,
        )),
    }
}
