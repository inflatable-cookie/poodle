//! Domain-math conformance: date and color vectors generated from the
//! TypeScript core (`vectors/domain.json`); the Rust mirror must reproduce
//! every expectation exactly.

use serde_json::{json, Value};

use poodle_headless::color::*;
use poodle_headless::date::*;
use poodle_headless::rating::trim_rating_fraction;
use poodle_headless::slider::default_visible_value_text;

#[path = "conformance/fixtures.rs"]
#[allow(dead_code, reason = "the machine runner also uses this fixture module")]
mod fixtures;

use fixtures::{document, Fixture};

fixtures::fixture_tests!(include_str!("../vectors/domain.json"), "domain.json";
    date_conformance("date"),
    color_conformance("color"),
    pagination_conformance("pagination"),
    tree_conformance("tree", "treeNodes"),
    duration_conformance("duration"),
    nav_conformance("nav"),
    time_input_conformance("timeInput"),
    number_input_conformance("numberInput"),
    slider_display_vectors_match("sliderDisplay"),
    rating_display_vectors_match("ratingDisplay"),
    file_size_vectors_match("fileSize"),
    rating_clamp_vectors_match("ratingClamp"),
    token_merge_vectors_match("tokenMerge"),
    token_split_vectors_match("tokenSplit"),
    file_accept_vectors_match("fileAccept"),
    inbound_accept_vectors_match("inboundAccept"),
    utf16_cap_vectors_match("utf16Caps"),
);

fn s<'a>(case: &Fixture<'a>, key: &str) -> &'a str {
    case.get(key).string()
}

fn slider_display_vectors_match(group: &Fixture<'_>) {
    for case in &group.rows() {
        assert_eq!(
            default_visible_value_text(
                case.get("value").number(),
                case.get("min").number(),
                case.get("step").number(),
            ),
            s(case, "expect"),
            "{}",
            s(case, "name")
        );
    }
}

fn rating_display_vectors_match(group: &Fixture<'_>) {
    for case in &group.rows() {
        assert_eq!(
            trim_rating_fraction(case.get("value").number()),
            s(case, "expect"),
            "{}",
            s(case, "name")
        );
    }
}

fn week_start(case: &Fixture<'_>) -> WeekStart {
    case.get("weekStartsOn")
        .parse(&[("sunday", WeekStart::Sunday), ("monday", WeekStart::Monday)])
}

fn date_conformance(group: &Fixture<'_>) {
    for case in &group.rows() {
        let op = s(case, "op");
        let expect = &case.get("expect");

        match op {
            "addDays" => {
                let date = parse_iso_date(s(case, "iso"))
                    .unwrap_or_else(|| case.fail("iso must be a valid date"));
                let result = format_iso_date(add_days(date, case.get("amount").integer()));
                assert_eq!(result, expect.string(), "addDays {case}");
            }
            "addMonths" => {
                let date = parse_iso_date(s(case, "iso"))
                    .unwrap_or_else(|| case.fail("iso must be a valid date"));
                let result = format_iso_date(add_months(date, case.get("amount").i32()));
                assert_eq!(result, expect.string(), "addMonths {case}");
            }
            "parse" => {
                let result = case
                    .get("iso")
                    .nullable(Fixture::string)
                    .and_then(parse_iso_date)
                    .map(format_iso_date);
                let expected = expect.nullable(|field| field.string().to_owned());
                assert_eq!(result, expected, "parse {case}");
            }
            "compare" => {
                let result = compare_iso_date(s(case, "left"), s(case, "right"))
                    .unwrap_or_else(|| case.fail("expected comparable ISO dates"));
                assert_eq!(i64::from(result), expect.integer(), "compare {case}");
            }
            "monthAnchor" => {
                assert_eq!(
                    month_anchor_iso(s(case, "iso"))
                        .unwrap_or_else(|| case.fail("expected a valid month anchor")),
                    expect.string(),
                    "monthAnchor {case}"
                );
            }
            "normalizeRange" => {
                let (start, end) =
                    normalize_date_range(Some(s(case, "start")), Some(s(case, "end")));
                assert_eq!(
                    start.as_deref(),
                    expect.get("start").nullable(Fixture::string),
                    "normalizeRange start {case}"
                );
                assert_eq!(
                    end.as_deref(),
                    expect.get("end").nullable(Fixture::string),
                    "normalizeRange end {case}"
                );
            }
            "withinRange" => {
                let result = is_iso_date_within_range(
                    s(case, "iso"),
                    Some(s(case, "start")),
                    Some(s(case, "end")),
                );
                assert_eq!(result, expect.bool(), "withinRange {case}");
            }
            "startOfWeek" => {
                let date = parse_iso_date(s(case, "iso"))
                    .unwrap_or_else(|| case.fail("iso must be a valid date"));
                let result = format_iso_date(start_of_week(date, week_start(case)));
                assert_eq!(result, expect.string(), "startOfWeek {case}");
            }
            "weekBoundaryDelta" => {
                let boundary = case
                    .get("edge")
                    .parse(&[("start", WeekBoundary::Start), ("end", WeekBoundary::End)]);
                let result =
                    day_delta_for_week_boundary(s(case, "iso"), week_start(case), boundary);
                assert_eq!(
                    i64::from(result),
                    expect.integer(),
                    "weekBoundaryDelta {case}"
                );
            }
            "daysBetween" => {
                let result = days_between(s(case, "start"), s(case, "end"))
                    .unwrap_or_else(|| case.fail("expected valid start and end dates"));
                assert_eq!(result, expect.integer(), "daysBetween {case}");
            }
            "calendarWeeks" => {
                // today far outside every vector month so isToday never fires
                let weeks =
                    build_calendar_weeks(s(case, "visibleMonth"), week_start(case), "1900-01-01");
                let actual: Value = json!(weeks
                    .iter()
                    .map(|week| week
                        .iter()
                        .map(|day| json!({ "iso": day.iso, "label": day.label, "inMonth": day.in_month, "selectable": day.selectable }))
                        .collect::<Vec<_>>())
                    .collect::<Vec<_>>());
                expect.assert_value(&actual);
            }
            other => case.fail(&format!("unknown date op {other}")),
        }
    }
}

fn rgb_json(rgb: Rgb) -> Value {
    json!({ "r": rgb.r, "g": rgb.g, "b": rgb.b })
}

#[test]
fn hex_parser_rejects_invalid_digits_before_slicing() {
    for hex in ["€", "ab€x", "abc€01", "+f0000"] {
        assert_eq!(hex_to_rgb(hex), None, "{hex}");
    }
}

fn color_conformance(group: &Fixture<'_>) {
    for case in &group.rows() {
        let op = s(case, "op");
        let expect = &case.get("expect");
        let ri = || case.get("r").unsigned();
        let gi = || case.get("g").unsigned();
        let bi = || case.get("b").unsigned();
        let hf = || case.get("h").number();
        let sf = || case.get("s").number();

        match op {
            "normalizeHex" => assert_eq!(normalize_hex(s(case, "hex")), expect.string(), "{case}"),
            "isValidHex" => assert_eq!(is_valid_hex(s(case, "hex")), expect.bool(), "{case}"),
            "hexToRgb" => {
                let (rgb, alpha) =
                    hex_to_rgb(s(case, "hex")).unwrap_or_else(|| case.fail("expected a color"));
                expect.shape(&["r", "g", "b", "a"]);
                expect.get("r").assert_value(&json!(rgb.r));
                expect.get("g").assert_value(&json!(rgb.g));
                expect.get("b").assert_value(&json!(rgb.b));
                if let Some(expected) = expect.optional("a") {
                    let actual =
                        alpha.unwrap_or_else(|| expected.fail("expected an alpha channel"));
                    assert!(
                        (actual - expected.number()).abs() < 1e-9,
                        "{expected}: alpha mismatch"
                    );
                } else {
                    assert_eq!(alpha, None, "{case}: unexpected alpha channel");
                }
            }
            "rgbToHex" => assert_eq!(
                rgb_to_hex(
                    Rgb {
                        r: ri(),
                        g: gi(),
                        b: bi()
                    },
                    None
                ),
                expect.string(),
                "{case}"
            ),
            "rgbToHexAlpha" => {
                let a = case.get("a").number();
                assert_eq!(
                    rgb_to_hex(
                        Rgb {
                            r: ri(),
                            g: gi(),
                            b: bi()
                        },
                        Some(a)
                    ),
                    expect.string(),
                    "{case}"
                );
            }
            "rgbToHsv" => {
                let hsv = rgb_to_hsv(Rgb {
                    r: ri(),
                    g: gi(),
                    b: bi(),
                });
                assert_eq!(
                    json!({ "h": hsv.h, "s": hsv.s, "v": hsv.v }),
                    *expect.value,
                    "rgbToHsv {case}"
                );
            }
            "rgbToHsl" => {
                let hsl = rgb_to_hsl(Rgb {
                    r: ri(),
                    g: gi(),
                    b: bi(),
                });
                assert_eq!(
                    json!({ "h": hsl.h, "s": hsl.s, "l": hsl.l }),
                    *expect.value,
                    "rgbToHsl {case}"
                );
            }
            "hsvToRgb" => {
                let v = case.get("v").number();
                assert_eq!(
                    rgb_json(hsv_to_rgb(hf(), sf(), v)),
                    *expect.value,
                    "hsvToRgb {case}"
                );
            }
            "hsvToHex" => {
                let v = case.get("v").number();
                assert_eq!(
                    hsv_to_hex(hf(), sf(), v, None),
                    expect.string(),
                    "hsvToHex {case}"
                );
            }
            "hslToRgb" => {
                let l = case.get("l").number();
                assert_eq!(
                    rgb_json(hsl_to_rgb(hf(), sf(), l)),
                    *expect.value,
                    "hslToRgb {case}"
                );
            }
            "hexToHsv" => {
                let hsv =
                    hex_to_hsv(s(case, "hex")).unwrap_or_else(|| case.fail("expected a color"));
                assert_eq!(
                    json!({ "h": hsv.h, "s": hsv.s, "v": hsv.v }),
                    *expect.value,
                    "hexToHsv {case}"
                );
            }
            other => case.fail(&format!("unknown color op {other}")),
        }
    }
}

fn pagination_conformance(group: &Fixture<'_>) {
    use poodle_headless::pagination::*;

    for case in &group.rows() {
        let op = s(case, "op");
        let expect = &case.get("expect");

        match op {
            "visiblePages" => {
                let pages = build_visible_pages(
                    case.get("page").index(),
                    case.get("count").index(),
                    case.get("siblings").index(),
                );
                let actual: Vec<Value> = pages
                    .iter()
                    .map(|item| match item {
                        VisiblePage::Page(page) => json!(page),
                        VisiblePage::Ellipsis => json!("ellipsis"),
                    })
                    .collect();
                assert_eq!(json!(actual), *expect.value, "visiblePages {case}");
            }
            "canRequestPage" => {
                let result = can_request_page(
                    case.get("next").integer(),
                    case.get("current").integer(),
                    case.get("total").integer(),
                );
                assert_eq!(result, expect.bool(), "canRequestPage {case}");
            }
            other => case.fail(&format!("unknown pagination op {other}")),
        }
    }
}

// ── Tree ──

struct VecNode {
    value: String,
    children: Vec<VecNode>,
    is_branch: bool,
    is_disabled: bool,
}

impl poodle_headless::tree::TreeNodeLike for VecNode {
    fn value(&self) -> &str {
        &self.value
    }
    fn children(&self) -> &[Self] {
        &self.children
    }
    fn is_branch_flag(&self) -> bool {
        self.is_branch
    }
    fn is_disabled(&self) -> bool {
        self.is_disabled
    }
}

fn nodes_from(value: &Fixture<'_>) -> Vec<VecNode> {
    value
        .array()
        .iter()
        .map(|entry| VecNode {
            value: s(entry, "value").to_owned(),
            children: entry
                .optional("children")
                .map_or_else(Vec::new, |children| nodes_from(&children)),
            is_branch: entry.optional("isBranch").is_some_and(|flag| flag.bool()),
            is_disabled: entry.optional("isDisabled").is_some_and(|flag| flag.bool()),
        })
        .collect()
}

fn tree_conformance(group: &Fixture<'_>, tree_nodes: &Fixture<'_>) {
    use poodle_headless::tree::*;

    let nodes = nodes_from(tree_nodes);

    for case in &group.rows() {
        let op = s(case, "op");
        let expect = &case.get("expect");

        match op {
            "flatten" => {
                let rows = flatten_visible_tree_rows(&nodes, &case.get("expanded").strings());
                let actual: Vec<Value> = rows
                    .iter()
                    .map(|row| json!({ "value": row.value, "depth": row.depth, "parent": row.parent, "disabled": row.disabled }))
                    .collect();
                assert_eq!(json!(actual), *expect.value, "flatten {case}");
            }
            "checkState" => {
                let node = find_tree_node(&nodes, s(case, "value"))
                    .unwrap_or_else(|| case.fail("value does not identify a tree node"));
                let state = tree_check_state(node, &case.get("checked").strings());
                let name = match state {
                    TreeCheckState::Checked => "checked",
                    TreeCheckState::Unchecked => "unchecked",
                    TreeCheckState::Mixed => "mixed",
                };
                assert_eq!(name, expect.string(), "checkState {case}");
            }
            "toggleCheck" => {
                let node = find_tree_node(&nodes, s(case, "value"))
                    .unwrap_or_else(|| case.fail("value does not identify a tree node"));
                let mut next = tree_toggle_check(node, &case.get("checked").strings());
                next.sort();
                assert_eq!(json!(next), *expect.value, "toggleCheck {case}");
            }
            "range" => {
                let rows = flatten_visible_tree_rows(&nodes, &case.get("expanded").strings());
                let range = tree_range_selection(&rows, Some(s(case, "anchor")), s(case, "to"));
                assert_eq!(json!(range), *expect.value, "range {case}");
            }
            "siblingTarget" => {
                let siblings = case.get("siblings").strings();
                let direction = if case.get("up").bool() {
                    TreeReorderDirection::Up
                } else {
                    TreeReorderDirection::Down
                };
                let target = tree_sibling_reorder_target(&siblings, s(case, "value"), direction);
                let actual = target.map(|step| {
                    let position = match step.position {
                        TreeReorderPosition::Before => "before",
                        TreeReorderPosition::After => "after",
                    };
                    json!({ "target": step.target, "position": position })
                });
                assert_eq!(json!(actual), *expect.value, "siblingTarget {case}");
            }
            "keydown" => {
                let expanded = case.get("expanded").strings();
                let rows = flatten_visible_tree_rows(&nodes, &expanded);
                let shift = case.get("shift").bool();
                let intent = tree_keydown_intent(
                    &rows,
                    s(case, "value"),
                    s(case, "key"),
                    TreeKeyModifiers { alt: false, shift },
                    TreeReorderMode::Fixed,
                    &expanded,
                );
                let actual = intent.map(|intent| match intent {
                    TreeKeyIntent::Focus { value, extend_selection } => {
                        json!({ "type": "focus", "value": value, "extendSelection": extend_selection })
                    }
                    TreeKeyIntent::Expand { value } => json!({ "type": "expand", "value": value }),
                    TreeKeyIntent::Collapse { value } => json!({ "type": "collapse", "value": value }),
                    TreeKeyIntent::FocusParent { parent } => json!({ "type": "focusParent", "parent": parent }),
                    TreeKeyIntent::MoveSibling { direction } => {
                        let delta = match direction {
                            TreeReorderDirection::Up => -1,
                            TreeReorderDirection::Down => 1,
                        };
                        json!({ "type": "moveSibling", "direction": delta })
                    }
                    TreeKeyIntent::Activate => json!({ "type": "activate" }),
                    TreeKeyIntent::ToggleSelection => json!({ "type": "toggleSelection" }),
                    TreeKeyIntent::StartRename => json!({ "type": "startRename" }),
                });
                assert_eq!(json!(actual), *expect.value, "keydown {case}");
            }
            "virtualWindow" => {
                let window = tree_virtual_window(
                    case.get("rowCount").index(),
                    case.get("rowHeight").number(),
                    case.get("scrollTop").number(),
                    case.get("viewport").number(),
                    case.get("overscan").index(),
                    case.optional("pinIndex").map(|index| index.index()),
                );
                let actual = json!({
                    "startIndex": window.start_index,
                    "endIndex": window.end_index,
                    "offsetY": window.offset_y,
                    "totalHeight": window.total_height,
                });
                expect.assert_value(&actual);
            }
            other => case.fail(&format!("unknown tree op {other}")),
        }
    }
}

// ── Duration ──

fn duration_conformance(group: &Fixture<'_>) {
    use poodle_headless::duration::*;

    fn duration_value_from(value: &Fixture<'_>) -> DurationValue {
        DurationValue {
            hours: value.get("hours").unsigned(),
            minutes: value.get("minutes").unsigned(),
            seconds: value.get("seconds").unsigned(),
        }
    }

    fn duration_value_to_json(value: DurationValue) -> Value {
        json!({
            "hours": value.hours,
            "minutes": value.minutes,
            "seconds": value.seconds,
        })
    }

    for case in &group.rows() {
        let op = s(case, "op");
        let expect = &case.get("expect");

        match op {
            "totalSeconds" => {
                let result = duration_total_seconds(duration_value_from(&case.get("value")));
                assert_eq!(result, expect.count(), "totalSeconds {case}");
            }
            "adjust" => {
                let segment = case.get("segment").parse(&[
                    ("hours", DurationSegment::Hours),
                    ("minutes", DurationSegment::Minutes),
                    ("seconds", DurationSegment::Seconds),
                ]);
                let result = adjust_duration_segment(
                    duration_value_from(&case.get("value")),
                    segment,
                    case.get("delta").integer(),
                    case.get("maxHours").unsigned(),
                );
                assert_eq!(
                    duration_value_to_json(result),
                    *expect.value,
                    "adjust {case}"
                );
            }
            "set" => {
                let segment = case.get("segment").parse(&[
                    ("hours", DurationSegment::Hours),
                    ("minutes", DurationSegment::Minutes),
                    ("seconds", DurationSegment::Seconds),
                ]);
                let result = set_duration_segment(
                    duration_value_from(&case.get("value")),
                    segment,
                    case.get("raw").integer(),
                    case.get("maxHours").unsigned(),
                );
                assert_eq!(duration_value_to_json(result), *expect.value, "set {case}");
            }
            "pad" => {
                let result = pad_duration_segment(case.get("value").unsigned());
                assert_eq!(result, expect.string(), "pad {case}");
            }
            other => case.fail(&format!("unknown duration op {other}")),
        }
    }
}

// ── Nav ──

fn nav_conformance(group: &Fixture<'_>) {
    use poodle_headless::nav::*;

    for case in &group.rows() {
        let op = s(case, "op");
        let expect = &case.get("expect");
        let disabled: Vec<_> = case
            .get("disabled")
            .array()
            .iter()
            .map(Fixture::bool)
            .collect();

        match op {
            "findNext" => {
                let result = find_next_enabled_index(
                    &disabled,
                    case.get("startIndex").index(),
                    case.get("direction").i32(),
                );
                let actual = json!(result);
                assert_eq!(actual, *expect.value, "findNext {case}");
            }
            "firstEnabled" => {
                let result = first_enabled_index(&disabled);
                let actual = json!(result);
                assert_eq!(actual, *expect.value, "firstEnabled {case}");
            }
            other => case.fail(&format!("unknown nav op {other}")),
        }
    }
}

// ── TimeInput ──

fn time_input_conformance(group: &Fixture<'_>) {
    use poodle_headless::time_input::*;

    fn parts_from(value: &Fixture<'_>) -> TimeParts {
        TimeParts {
            hour: value.get("hour").unsigned(),
            minute: value.get("minute").unsigned(),
            second: value.get("second").unsigned(),
        }
    }

    fn parts_json(parts: TimeParts) -> Value {
        json!({
            "hour": parts.hour,
            "minute": parts.minute,
            "second": parts.second,
        })
    }

    fn draft_from(value: &Fixture<'_>) -> Option<TimeInputDraft> {
        if value.value.is_null() {
            return None;
        }

        Some(TimeInputDraft {
            hour: value.get("hour").string().to_string(),
            minute: value.get("minute").string().to_string(),
            second: value.get("second").string().to_string(),
        })
    }

    fn context_from(value: &Fixture<'_>) -> TimeInputContext {
        TimeInputContext {
            committed: value
                .get("committed")
                .nullable(|field| field.string().to_owned()),
            default_value: value
                .get("defaultValue")
                .nullable(|field| field.string().to_owned()),
            draft: draft_from(&value.get("draft")),
            min: value.get("min").nullable(|field| field.string().to_owned()),
            max: value.get("max").nullable(|field| field.string().to_owned()),
            step: value.get("step").number(),
            disabled: value.get("disabled").bool(),
        }
    }

    fn context_json(context: &TimeInputContext) -> Value {
        json!({
            "committed": context.committed,
            "defaultValue": context.default_value,
            "draft": context.draft.as_ref().map(|draft| json!({
                "hour": draft.hour,
                "minute": draft.minute,
                "second": draft.second,
            })),
            "min": context.min,
            "max": context.max,
            "step": context.step,
            "disabled": context.disabled,
        })
    }

    fn segment_from(value: &Fixture<'_>) -> TimeSegment {
        value.get("segment").parse(&[
            ("hour", TimeSegment::Hour),
            ("minute", TimeSegment::Minute),
            ("second", TimeSegment::Second),
        ])
    }

    fn event_from(value: &Fixture<'_>) -> TimeInputEvent {
        match s(value, "type") {
            "DIGIT" => TimeInputEvent::Digit {
                segment: segment_from(value),
                digit: value.get("digit").unsigned(),
            },
            "CLEAR_SEGMENT" => TimeInputEvent::ClearSegment {
                segment: segment_from(value),
            },
            "CLEAR_ALL" => TimeInputEvent::ClearAll,
            "STEP" => TimeInputEvent::Step {
                direction: if value.get("direction").integer() < 0 {
                    TimeStepDirection::Decrement
                } else {
                    TimeStepDirection::Increment
                },
            },
            "BLUR" => TimeInputEvent::Blur,
            "ESCAPE" => TimeInputEvent::Escape,
            "REPLACE" => TimeInputEvent::Replace {
                value: value
                    .get("value")
                    .nullable(|field| field.string().to_owned()),
            },
            "COMMIT_TEXT" => TimeInputEvent::CommitText {
                text: s(value, "text").to_string(),
            },
            "SET_DISABLED" => TimeInputEvent::SetDisabled {
                disabled: value.get("disabled").bool(),
            },
            "SET_CONSTRAINTS" => TimeInputEvent::SetConstraints {
                min: value.get("min").nullable(|field| field.string().to_owned()),
                max: value.get("max").nullable(|field| field.string().to_owned()),
                step: value.get("step").number(),
                default_value: value
                    .get("defaultValue")
                    .nullable(|field| field.string().to_owned()),
            },
            other => value.fail(&format!("unknown timeInput event {other}")),
        }
    }

    fn effects_json(effects: &[TimeInputEffect]) -> Value {
        Value::Array(
            effects
                .iter()
                .map(|effect| match effect {
                    TimeInputEffect::EmitValueChange { value } => json!({
                        "type": "emitValueChange",
                        "value": value,
                    }),
                })
                .collect(),
        )
    }

    for case in &group.rows() {
        let op = s(case, "op");
        let expect = &case.get("expect");

        match op {
            "parse" => {
                let result =
                    parse_time(case.get("value").nullable(Fixture::string)).map(parts_json);
                let actual = json!(result);
                assert_eq!(actual, *expect.value, "parse {case}");
            }
            "format" => {
                let result = format_time(
                    parts_from(&case.get("parts")),
                    if case.get("seconds").bool() {
                        TimeDisplayPrecision::Seconds
                    } else {
                        TimeDisplayPrecision::Minutes
                    },
                );
                assert_eq!(result, expect.string(), "format {case}");
            }
            "secondsVisible" => {
                let result = time_display_precision(
                    case.get("committed").nullable(Fixture::string),
                    case.get("defaultValue").nullable(Fixture::string),
                    case.get("min").nullable(Fixture::string),
                    case.get("max").nullable(Fixture::string),
                    case.get("step").number(),
                );
                assert_eq!(
                    result == TimeDisplayPrecision::Seconds,
                    expect.bool(),
                    "secondsVisible {case}"
                );
            }
            "inBounds" => {
                let result = time_in_bounds(
                    parts_from(&case.get("parts")),
                    case.get("min").nullable(Fixture::string),
                    case.get("max").nullable(Fixture::string),
                );
                assert_eq!(result, expect.bool(), "inBounds {case}");
            }
            "stepAligned" => {
                let result = time_step_aligned(
                    parts_from(&case.get("parts")),
                    case.get("min").nullable(Fixture::string),
                    case.get("step").number(),
                );
                assert_eq!(result, expect.bool(), "stepAligned {case}");
            }
            "step" => {
                let current =
                    parse_time(case.get("current").nullable(Fixture::string)).map(time_to_seconds);
                let min = case.get("min").nullable(Fixture::string);
                let max = case.get("max").nullable(Fixture::string);
                let step = case.get("step").number();
                let next = step_time_seconds(
                    current,
                    if case.get("direction").integer() <= 0 {
                        TimeStepDirection::Decrement
                    } else {
                        TimeStepDirection::Increment
                    },
                    min,
                    max,
                    step,
                );
                let precision = time_display_precision(
                    case.get("current").nullable(Fixture::string),
                    None,
                    min,
                    max,
                    step,
                );
                let actual =
                    json!(next.map(|seconds| format_time(seconds_to_time(seconds), precision)));
                assert_eq!(actual, *expect.value, "step {case}");
            }
            "transition" => {
                let (context, effects) = time_input_transition(
                    context_from(&case.get("context")),
                    event_from(&case.get("event")),
                );
                let actual = json!({
                    "context": context_json(&context),
                    "effects": effects_json(&effects),
                    "invalid": time_input_invalid(&context),
                });
                expect.assert_value(&actual);
            }
            other => case.fail(&format!("unknown timeInput op {other}")),
        }
    }
}

// ── NumberInput ──

fn number_input_conformance(group: &Fixture<'_>) {
    use poodle_headless::number_input::*;

    fn context_from(value: &Fixture<'_>) -> NumberInputContext {
        NumberInputContext {
            committed: value.get("committed").nullable(Fixture::number),
            default_value: value.get("defaultValue").nullable(Fixture::number),
            draft: value
                .get("draft")
                .nullable(|field| field.string().to_owned()),
            min: value.get("min").nullable(Fixture::number),
            max: value.get("max").nullable(Fixture::number),
            step: value.get("step").nullable(Fixture::number),
            precision: value.get("precision").nullable(Fixture::number),
            disabled: value.get("disabled").bool(),
            read_only: value.get("readOnly").bool(),
        }
    }

    fn context_json(context: &NumberInputContext) -> Value {
        json!({
            "committed": context.committed,
            "defaultValue": context.default_value,
            "draft": context.draft,
            "min": context.min,
            "max": context.max,
            "step": context.step,
            "precision": context.precision,
            "disabled": context.disabled,
            "readOnly": context.read_only,
        })
    }

    fn event_from(value: &Fixture<'_>) -> NumberInputEvent {
        match s(value, "type") {
            "RAW_EDIT" => NumberInputEvent::RawEdit {
                text: s(value, "text").to_string(),
            },
            "CLEAR" => NumberInputEvent::Clear,
            "ENTER" => NumberInputEvent::Enter,
            "BLUR" => NumberInputEvent::Blur,
            "ESCAPE" => NumberInputEvent::Escape,
            "STEP" => NumberInputEvent::Step {
                direction: if value.get("direction").integer() < 0 {
                    NumberStepDirection::Decrement
                } else {
                    NumberStepDirection::Increment
                },
            },
            "HOME" => NumberInputEvent::Home,
            "END" => NumberInputEvent::End,
            "REPLACE" => NumberInputEvent::Replace {
                value: value.get("value").nullable(Fixture::number),
            },
            "SET_DISABLED" => NumberInputEvent::SetDisabled {
                disabled: value.get("disabled").bool(),
            },
            "SET_READ_ONLY" => NumberInputEvent::SetReadOnly {
                read_only: value.get("readOnly").bool(),
            },
            "SET_CONSTRAINTS" => NumberInputEvent::SetConstraints {
                min: value.get("min").nullable(Fixture::number),
                max: value.get("max").nullable(Fixture::number),
                step: value.get("step").nullable(Fixture::number),
                precision: value.get("precision").nullable(Fixture::number),
                default_value: value.get("defaultValue").nullable(Fixture::number),
            },
            other => value.fail(&format!("unknown numberInput event {other}")),
        }
    }

    fn effects_json(effects: &[NumberInputEffect]) -> Value {
        Value::Array(
            effects
                .iter()
                .map(|effect| match effect {
                    NumberInputEffect::EmitDraftValueChange { draft } => json!({
                        "type": "emitDraftValueChange",
                        "draft": draft,
                    }),
                    NumberInputEffect::EmitValueChange { value } => json!({
                        "type": "emitValueChange",
                        "value": value,
                    }),
                    NumberInputEffect::EmitCommit { value } => json!({
                        "type": "emitCommit",
                        "value": value,
                    }),
                })
                .collect(),
        )
    }

    fn kind_str(kind: NumberDraftKind) -> &'static str {
        match kind {
            NumberDraftKind::Empty => "empty",
            NumberDraftKind::Incomplete => "incomplete",
            NumberDraftKind::Malformed => "malformed",
            NumberDraftKind::Complete => "complete",
        }
    }

    for case in &group.rows() {
        let op = s(case, "op");
        let expect = &case.get("expect");

        match op {
            "classify" => {
                let classified = classify_number_draft(s(case, "value"));
                let mut actual = json!({
                    "kind": kind_str(classified.kind),
                    "fractionalDigits": classified.fractional_digits,
                    "value": classified.decimal.map(number_decimal_to_number),
                });
                // Oversized coefficients lose f64 exactness; vectors may omit
                // `value` and assert draft kind / scale only.
                if expect.optional("value").is_none() {
                    actual
                        .as_object_mut()
                        .expect("classified draft is an object")
                        .remove("value");
                }
                expect.assert_value(&actual);
            }
            "configValid" => {
                let context = NumberInputContext {
                    committed: None,
                    default_value: None,
                    draft: None,
                    min: case.get("min").nullable(Fixture::number),
                    max: case.get("max").nullable(Fixture::number),
                    step: case.get("step").nullable(Fixture::number),
                    precision: case.get("precision").nullable(Fixture::number),
                    disabled: false,
                    read_only: false,
                };
                let actual = number_input_config_valid(&context);
                assert_eq!(actual, expect.bool(), "configValid {case}");
            }
            "inBounds" => {
                let actual = number_in_bounds(
                    case.get("value").number(),
                    case.get("min").nullable(Fixture::number),
                    case.get("max").nullable(Fixture::number),
                );
                assert_eq!(actual, expect.bool(), "inBounds {case}");
            }
            "stepAligned" => {
                let actual = number_step_aligned(
                    case.get("value").number(),
                    case.get("min").nullable(Fixture::number),
                    case.get("step").nullable(Fixture::number),
                );
                assert_eq!(actual, expect.bool(), "stepAligned {case}");
            }
            "draftValid" => {
                let actual = number_draft_constraint_valid(
                    s(case, "value"),
                    case.get("min").nullable(Fixture::number),
                    case.get("max").nullable(Fixture::number),
                    case.get("step").nullable(Fixture::number),
                    case.get("precision").nullable(Fixture::number),
                );
                assert_eq!(actual, expect.bool(), "draftValid {case}");
            }
            "format" => {
                let actual = format_number_committed(
                    case.get("value").nullable(Fixture::number),
                    case.get("precision").nullable(Fixture::number),
                );
                assert_eq!(actual, expect.string(), "format {case}");
            }
            "step" => {
                let actual = step_number_value(
                    case.get("current").nullable(Fixture::number),
                    if case.get("direction").integer() <= 0 {
                        NumberStepDirection::Decrement
                    } else {
                        NumberStepDirection::Increment
                    },
                    case.get("min").nullable(Fixture::number),
                    case.get("max").nullable(Fixture::number),
                    case.get("step").nullable(Fixture::number),
                    case.get("precision").nullable(Fixture::number),
                );
                let actual = json!(actual);
                expect.assert_value(&actual);
            }
            "transition" => {
                let (context, effects) = number_input_transition(
                    context_from(&case.get("context")),
                    event_from(&case.get("event")),
                );
                let actual = json!({
                    "context": context_json(&context),
                    "effects": effects_json(&effects),
                    "invalid": number_input_invalid(&context),
                });
                expect.assert_value(&actual);
            }
            other => case.fail(&format!("unknown numberInput op {other}")),
        }
    }
}

fn file_size_vectors_match(group: &Fixture<'_>) {
    for case in &group.rows() {
        let name = s(case, "name");
        let bytes = case.get("bytes").count();
        let expected = s(case, "expect");
        assert_eq!(
            poodle_headless::file_upload::format_file_size(bytes),
            expected,
            "fileSize {name}"
        );
    }
}

fn rating_clamp_vectors_match(group: &Fixture<'_>) {
    for case in &group.rows() {
        let got = poodle_headless::rating::clamp_rating_display_value(
            case.get("value").nullable(Fixture::number),
            case.get("max").number(),
        );
        assert_eq!(
            got,
            case.get("expect").nullable(Fixture::number),
            "ratingClamp {case}"
        );
    }
}

fn token_merge_vectors_match(group: &Fixture<'_>) {
    for case in &group.rows() {
        let got = poodle_headless::token::merge_tokens(
            &case.get("current").strings(),
            &case.get("next").strings(),
            case.get("dedupe").bool(),
        );
        case.assert_eq("expect", json!(got));
    }
}

fn token_split_vectors_match(group: &Fixture<'_>) {
    use poodle_headless::token::{separator_chars, split_token_input};

    for case in &group.rows() {
        let separators = separator_chars(&case.get("separators").strings());
        let result = split_token_input(s(case, "raw"), &separators);
        case.assert_eq(
            "expect",
            json!(result.map(|split| json!({
                "committed": split.committed,
                "remainder": split.remainder,
            }))),
        );
    }
}

fn file_accept_vectors_match(group: &Fixture<'_>) {
    for case in &group.rows() {
        let got = poodle_headless::file_upload::file_accepts(
            Some(s(case, "accept")),
            s(case, "file"),
            Some(s(case, "mediaType")),
        );
        assert_eq!(got, case.get("expect").bool(), "fileAccept {case}");
    }
}

/// Whether one hover-or-drop receipt passes inbound validation.
fn inbound_accepted(
    receipt_id: &str,
    name: Option<&str>,
    media_type: &str,
    accept: Option<&str>,
) -> bool {
    use poodle_headless::external_file_drag::*;

    let batch = InboundFileBatch {
        protocol_version: INBOUND_FILE_PROTOCOL_VERSION,
        batch_id: "batch".to_string(),
        transport: InboundFileTransport::Host,
        files: vec![InboundFileReceipt {
            receipt_id: receipt_id.to_string(),
            name: name.map(str::to_string),
            media_type: media_type.to_string(),
            size: None,
        }],
    };
    let constraints = InboundFileConstraints {
        accept: accept.map(str::to_string),
        ..Default::default()
    };
    let capabilities = InboundFileCapabilities {
        files: true,
        multiple_files: false,
        transport: InboundFileTransport::Host,
        custom_data_types: Vec::new(),
    };

    validate_inbound_files(&batch, &constraints, &capabilities) == InboundFileValidation::Accepted
}

fn inbound_accept_vectors_match(group: &Fixture<'_>) {
    for case in &group.rows() {
        let got = inbound_accepted(
            "receipt",
            case.get("file").nullable(Fixture::string),
            s(case, "mediaType"),
            Some(s(case, "accept")),
        );
        assert_eq!(got, case.get("expect").bool(), "inboundAccept {case}");
    }
}

fn utf16_cap_vectors_match(group: &Fixture<'_>) {
    use poodle_headless::cross_window_drag::{
        CrossWindowDragReceipt, CROSS_WINDOW_DRAG_PROTOCOL_VERSION,
    };
    use poodle_headless::external_file_drag::is_presentable_file_name;

    for case in &group.rows() {
        let repeat = case.get("repeat").index();
        let value = s(case, "unit").repeat(repeat);
        let got = match s(case, "field") {
            "fileName" => is_presentable_file_name(&value),
            "receiptId" => inbound_accepted(&value, None, "", None),
            "mediaType" => inbound_accepted("receipt", None, &value, None),
            "token" => CrossWindowDragReceipt {
                protocol_version: CROSS_WINDOW_DRAG_PROTOCOL_VERSION,
                token: value,
            }
            .is_valid(),
            other => case.fail(&format!("unknown capped field {other}")),
        };
        assert_eq!(got, case.get("expect").bool(), "utf16Caps {case}");
    }
}
