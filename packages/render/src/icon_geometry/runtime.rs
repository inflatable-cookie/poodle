use poodle_headless::motion_policy::{motion_key, MotionInterruption, MotionPolicy, MotionRemnant};
use poodle_specs::icon_geometry_data::{
    candidate_geometry_pairs, GeneratedContourCorrespondence, GeneratedGeometryContour,
    GeneratedIconGeometry, GeneratedIconGeometryPlan,
};

pub const ICON_GEOMETRY_ROLE: &str = "icon-geometry";
pub const ICON_GEOMETRY_CHANNEL: &str = "glyph";
pub const ICON_GEOMETRY_DURATION_MS: u32 =
    poodle_headless::motion_policy::MOTION_DURATION_STANDARD_MS;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum GeometryEndpoint {
    From,
    To,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CompactGeometryContour {
    pub closed: bool,
    pub points: Vec<(i32, i32)>,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct CompactGeometryFrame {
    pub contours: Vec<CompactGeometryContour>,
}

#[derive(Clone, Copy, Debug)]
pub struct IconGeometryPlan {
    pair_id: &'static str,
    left: &'static GeneratedIconGeometry,
    right: &'static GeneratedIconGeometry,
    plan: &'static GeneratedIconGeometryPlan,
}

impl IconGeometryPlan {
    pub fn pair_id(self) -> &'static str {
        self.pair_id
    }
}

#[derive(Clone, Debug)]
struct GeometryClock {
    key: String,
    pair_id: &'static str,
    target: GeometryEndpoint,
    progress: f32,
    duration_ms: u32,
    original_duration_ms: u32,
    axis_from: f32,
    axis_to: f32,
}

#[derive(Clone, Debug)]
pub struct IconGeometryRuntime {
    pub policy: MotionPolicy,
    owner: Option<String>,
    clock: Option<GeometryClock>,
    pair_id: Option<&'static str>,
    plan: Option<IconGeometryPlan>,
    frame: CompactGeometryFrame,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GeometryRuntimeIntent {
    pub owner: String,
    pub pair_id: String,
    pub target: GeometryEndpoint,
    pub initial: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct GeometryRuntimeDecision {
    pub key: String,
    pub schedule: bool,
    pub interruption: MotionInterruption,
    pub remnant: MotionRemnant,
    pub live_clock: bool,
    pub paint_endpoint: bool,
    pub accepted: bool,
    pub pair_id: Option<&'static str>,
}

pub fn create_icon_geometry_runtime(policy: MotionPolicy) -> IconGeometryRuntime {
    IconGeometryRuntime {
        policy,
        owner: None,
        clock: None,
        pair_id: None,
        plan: None,
        frame: CompactGeometryFrame::default(),
    }
}

pub fn live_geometry_clock_count(runtime: &IconGeometryRuntime) -> usize {
    usize::from(runtime.clock.is_some())
}

pub fn icon_geometry_clock_timing(runtime: &IconGeometryRuntime, key: &str) -> Option<(f32, u32)> {
    let clock = runtime.clock.as_ref()?;
    (clock.key == key).then_some((clock.progress, clock.duration_ms))
}

pub fn candidate_fixture_ids() -> Vec<&'static str> {
    candidate_geometry_pairs().map(|pair| pair.id).collect()
}

pub fn planned_candidate_fixture(pair_id: &str) -> Option<IconGeometryPlan> {
    let pair = candidate_geometry_pairs().find(|pair| pair.id == pair_id)?;
    Some(IconGeometryPlan {
        pair_id: pair.id,
        left: pair.geometry_left?,
        right: pair.geometry_right?,
        plan: pair.plan?,
    })
}

pub fn activate_icon_geometry(
    runtime: &mut IconGeometryRuntime,
    intent: GeometryRuntimeIntent,
) -> GeometryRuntimeDecision {
    let key = motion_key(&intent.owner, ICON_GEOMETRY_ROLE, ICON_GEOMETRY_CHANNEL);
    let same_owner = runtime.owner.as_deref() == Some(intent.owner.as_str());
    let plan = planned_candidate_fixture(&intent.pair_id);
    let Some(plan) = plan else {
        let had_clock = runtime.clock.is_some();
        clear_runtime(runtime);
        return GeometryRuntimeDecision {
            key,
            schedule: false,
            interruption: if had_clock {
                MotionInterruption::Retarget
            } else {
                MotionInterruption::None
            },
            remnant: MotionRemnant::Endpoint,
            live_clock: false,
            paint_endpoint: true,
            accepted: false,
            pair_id: None,
        };
    };

    if same_owner {
        if let Some(clock) = runtime.clock.as_ref() {
            if clock.pair_id == plan.pair_id && clock.target == intent.target {
                return GeometryRuntimeDecision {
                    key,
                    schedule: false,
                    interruption: MotionInterruption::Inert,
                    remnant: MotionRemnant::Endpoint,
                    live_clock: true,
                    paint_endpoint: false,
                    accepted: true,
                    pair_id: Some(plan.pair_id),
                };
            }
            if clock.pair_id == plan.pair_id {
                let current = clock.axis_from + (clock.axis_to - clock.axis_from) * clock.progress;
                let axis_to = axis_for_target(intent.target);
                let duration_ms =
                    ((axis_to - current).abs() * clock.original_duration_ms as f32).round() as u32;
                let schedule = duration_ms > 0 && should_schedule(runtime.policy, &intent);
                runtime.owner = Some(intent.owner);
                runtime.pair_id = Some(plan.pair_id);
                bind_plan(runtime, plan);
                if let Some(clock) = runtime.clock.as_mut() {
                    clock.key = key.clone();
                    clock.target = intent.target;
                    clock.progress = 0.0;
                    clock.duration_ms = duration_ms;
                    clock.axis_from = current;
                    clock.axis_to = axis_to;
                }
                if !schedule {
                    write_current_frame(&mut runtime.frame, plan, axis_to);
                    runtime.clock = None;
                }
                return GeometryRuntimeDecision {
                    key,
                    schedule,
                    interruption: MotionInterruption::Reverse,
                    remnant: MotionRemnant::Endpoint,
                    live_clock: schedule,
                    paint_endpoint: !schedule,
                    accepted: true,
                    pair_id: Some(plan.pair_id),
                };
            }
        }
    }

    let interruption = if runtime.clock.is_some() {
        MotionInterruption::Retarget
    } else {
        MotionInterruption::None
    };
    let schedule = should_schedule(runtime.policy, &intent);
    runtime.clock = None;
    runtime.owner = Some(intent.owner);
    runtime.pair_id = Some(plan.pair_id);
    bind_plan(runtime, plan);
    let axis_to = axis_for_target(intent.target);
    if schedule {
        runtime.clock = Some(GeometryClock {
            key: key.clone(),
            pair_id: plan.pair_id,
            target: intent.target,
            progress: 0.0,
            duration_ms: ICON_GEOMETRY_DURATION_MS,
            original_duration_ms: ICON_GEOMETRY_DURATION_MS,
            axis_from: 1.0 - axis_to,
            axis_to,
        });
        write_current_frame(&mut runtime.frame, plan, 1.0 - axis_to);
    } else {
        write_current_frame(&mut runtime.frame, plan, axis_to);
    }
    GeometryRuntimeDecision {
        key,
        schedule,
        interruption,
        remnant: MotionRemnant::Endpoint,
        live_clock: schedule,
        paint_endpoint: !schedule,
        accepted: true,
        pair_id: Some(plan.pair_id),
    }
}

pub fn sample_icon_geometry<'a>(
    runtime: &'a mut IconGeometryRuntime,
    key: &str,
    progress: f32,
) -> Option<&'a CompactGeometryFrame> {
    let plan = runtime.plan?;
    let axis = {
        let clock = runtime.clock.as_mut()?;
        if clock.key != key {
            return None;
        }
        clock.progress = progress.clamp(0.0, 1.0);
        clock.axis_from + (clock.axis_to - clock.axis_from) * clock.progress
    };
    write_current_frame(&mut runtime.frame, plan, axis);
    Some(&runtime.frame)
}

pub fn current_icon_geometry_frame(runtime: &IconGeometryRuntime) -> Option<&CompactGeometryFrame> {
    if runtime.plan.is_none() || runtime.frame.contours.is_empty() {
        None
    } else {
        Some(&runtime.frame)
    }
}

pub fn complete_icon_geometry(
    runtime: &mut IconGeometryRuntime,
    key: &str,
) -> GeometryRuntimeDecision {
    if let Some(clock) = runtime.clock.as_ref().filter(|clock| clock.key == key) {
        if let Some(plan) = runtime.plan {
            write_current_frame(&mut runtime.frame, plan, clock.axis_to);
        }
        runtime.clock = None;
    }
    let live_clock = runtime.clock.is_some();
    GeometryRuntimeDecision {
        key: key.to_string(),
        schedule: false,
        interruption: MotionInterruption::None,
        remnant: MotionRemnant::Endpoint,
        live_clock,
        paint_endpoint: !live_clock,
        accepted: runtime.plan.is_some(),
        pair_id: runtime.pair_id,
    }
}

pub fn set_icon_geometry_policy(
    runtime: &mut IconGeometryRuntime,
    policy: MotionPolicy,
) -> Vec<GeometryRuntimeDecision> {
    runtime.policy = policy;
    let Some(clock) = runtime.clock.clone() else {
        return Vec::new();
    };
    let snap = policy != MotionPolicy::Full;
    if snap {
        if let Some(plan) = runtime.plan {
            write_current_frame(&mut runtime.frame, plan, clock.axis_to);
        }
        runtime.clock = None;
    }
    vec![GeometryRuntimeDecision {
        key: clock.key,
        schedule: !snap,
        interruption: MotionInterruption::None,
        remnant: MotionRemnant::Endpoint,
        live_clock: !snap,
        paint_endpoint: snap,
        accepted: true,
        pair_id: Some(clock.pair_id),
    }]
}

pub fn abort_icon_geometry(
    runtime: &mut IconGeometryRuntime,
    key: Option<&str>,
) -> Vec<GeometryRuntimeDecision> {
    cancel_clock(runtime, key, MotionRemnant::Endpoint)
}

pub fn teardown_icon_geometry(
    runtime: &mut IconGeometryRuntime,
    key: Option<&str>,
) -> Vec<GeometryRuntimeDecision> {
    let decisions = cancel_clock(runtime, key, MotionRemnant::None);
    if key.is_none() || runtime.clock.is_none() {
        clear_runtime(runtime);
    }
    decisions
}

pub(crate) fn compact_frame_point_caps(runtime: &IconGeometryRuntime) -> Vec<usize> {
    runtime
        .frame
        .contours
        .iter()
        .map(|contour| contour.points.capacity())
        .collect()
}

pub(crate) fn compact_frame_point_ptrs(runtime: &IconGeometryRuntime) -> Vec<*const (i32, i32)> {
    runtime
        .frame
        .contours
        .iter()
        .map(|contour| contour.points.as_ptr())
        .collect()
}

fn should_schedule(policy: MotionPolicy, intent: &GeometryRuntimeIntent) -> bool {
    policy == MotionPolicy::Full && !intent.initial
}

fn axis_for_target(target: GeometryEndpoint) -> f32 {
    match target {
        GeometryEndpoint::To => 1.0,
        GeometryEndpoint::From => 0.0,
    }
}

fn bind_plan(runtime: &mut IconGeometryRuntime, plan: IconGeometryPlan) {
    runtime.plan = Some(plan);
    reserve_for_plan(&mut runtime.frame, plan);
}

fn write_current_frame(frame: &mut CompactGeometryFrame, plan: IconGeometryPlan, axis: f32) {
    write_generated_frame(plan, axis as f64, frame);
}

fn cancel_clock(
    runtime: &mut IconGeometryRuntime,
    key: Option<&str>,
    remnant: MotionRemnant,
) -> Vec<GeometryRuntimeDecision> {
    let Some(clock) = runtime.clock.clone() else {
        return Vec::new();
    };
    if let Some(key) = key {
        if clock.key != key {
            return Vec::new();
        }
    }
    if remnant == MotionRemnant::Endpoint {
        if let Some(plan) = runtime.plan {
            if clock.pair_id == plan.pair_id {
                write_current_frame(&mut runtime.frame, plan, clock.axis_to);
            }
        }
    }
    runtime.clock = None;
    vec![GeometryRuntimeDecision {
        key: clock.key,
        schedule: false,
        interruption: MotionInterruption::None,
        remnant,
        live_clock: false,
        paint_endpoint: remnant == MotionRemnant::Endpoint,
        accepted: true,
        pair_id: Some(clock.pair_id),
    }]
}

fn clear_runtime(runtime: &mut IconGeometryRuntime) {
    runtime.owner = None;
    runtime.clock = None;
    runtime.pair_id = None;
    runtime.plan = None;
    runtime.frame.contours.clear();
}

fn reserve_for_plan(frame: &mut CompactGeometryFrame, plan: IconGeometryPlan) {
    ensure_contours(frame, plan.left.contours.len());
    for (index, left) in plan.left.contours.iter().enumerate() {
        let sampled = left.samples.len();
        let left_canonical = canonical_vertex_count(left);
        let right_canonical = canonical_vertex_count(&plan.right.contours[index]);
        ensure_points(
            &mut frame.contours[index],
            sampled.max(left_canonical).max(right_canonical),
        );
    }
}

fn mapping_for_left(
    plan: IconGeometryPlan,
    left_index: usize,
) -> &'static GeneratedContourCorrespondence {
    let mappings = plan.plan.contour_mappings;
    if let Some(direct) = mappings.get(left_index) {
        if direct.left_index == left_index {
            return direct;
        }
    }
    mappings
        .iter()
        .find(|mapping| mapping.left_index == left_index)
        .expect("candidate fixtures emit a mapping for every left contour")
}

fn write_generated_frame(plan: IconGeometryPlan, progress: f64, out: &mut CompactGeometryFrame) {
    if !progress.is_finite() {
        return;
    }
    if progress <= 0.0 {
        write_canonical(plan.left, out);
        return;
    }
    if progress >= 1.0 {
        write_canonical(plan.right, out);
        return;
    }
    ensure_contours(out, plan.left.contours.len());
    for (left_index, left_contour) in plan.left.contours.iter().enumerate() {
        let mapping = mapping_for_left(plan, left_index);
        let right_contour = &plan.right.contours[mapping.right_index];
        let dest = &mut out.contours[left_index];
        dest.closed = left_contour.closed;
        ensure_points(dest, left_contour.samples.len());
        dest.points.truncate(left_contour.samples.len());
        for (index, left_point) in left_contour.samples.iter().enumerate() {
            let source = if mapping.reversed {
                (mapping.offset as isize - index as isize)
                    .rem_euclid(right_contour.samples.len() as isize) as usize
            } else {
                (mapping.offset + index) % right_contour.samples.len()
            };
            let right_point = right_contour.samples[source];
            dest.points[index] = (
                ((left_point.x as f64) + (right_point.x - left_point.x) as f64 * progress).round()
                    as i32,
                ((left_point.y as f64) + (right_point.y - left_point.y) as f64 * progress).round()
                    as i32,
            );
        }
    }
}

fn canonical_vertex_count(contour: &GeneratedGeometryContour) -> usize {
    1 + contour
        .segments
        .iter()
        .filter(|segment| !segment.closing)
        .count()
}

fn write_canonical(geometry: &GeneratedIconGeometry, out: &mut CompactGeometryFrame) {
    ensure_contours(out, geometry.contours.len());
    for (index, contour) in geometry.contours.iter().enumerate() {
        let dest = &mut out.contours[index];
        dest.closed = contour.closed;
        let count = canonical_vertex_count(contour);
        ensure_points(dest, count);
        dest.points.truncate(count);
        dest.points[0] = (
            contour.segments[0].start.x as i32,
            contour.segments[0].start.y as i32,
        );
        let mut written = 1;
        for segment in contour.segments.iter().filter(|segment| !segment.closing) {
            dest.points[written] = (segment.end.x as i32, segment.end.y as i32);
            written += 1;
        }
    }
}

fn ensure_contours(out: &mut CompactGeometryFrame, count: usize) {
    while out.contours.len() < count {
        out.contours.push(CompactGeometryContour {
            closed: false,
            points: Vec::new(),
        });
    }
    out.contours.truncate(count);
}

fn ensure_points(contour: &mut CompactGeometryContour, count: usize) {
    if contour.points.capacity() < count {
        contour.points.reserve(count - contour.points.len());
    }
    while contour.points.len() < count {
        contour.points.push((0, 0));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn runtime_paints_exact_endpoints_and_rebases_reversals() {
        use poodle_headless::motion_policy::MotionPolicy;

        let mut runtime = create_icon_geometry_runtime(MotionPolicy::Full);
        let intent = GeometryRuntimeIntent {
            owner: String::from("fixture-owner"),
            pair_id: String::from("chevron-left-to-chevron-right"),
            target: GeometryEndpoint::To,
            initial: true,
        };
        let initial = activate_icon_geometry(&mut runtime, intent.clone());
        assert!(!initial.schedule);
        assert!(initial.paint_endpoint);
        assert_eq!(live_geometry_clock_count(&runtime), 0);

        let mut live = intent;
        live.initial = false;
        let forward = activate_icon_geometry(&mut runtime, live.clone());
        assert!(forward.schedule);
        sample_icon_geometry(&mut runtime, &forward.key, 0.4);
        live.target = GeometryEndpoint::From;
        let reverse = activate_icon_geometry(&mut runtime, live);
        assert_eq!(
            reverse.interruption,
            poodle_headless::motion_policy::MotionInterruption::Reverse
        );
        assert!(reverse.schedule);
        assert_eq!(live_geometry_clock_count(&runtime), 1);

        let mut other = GeometryRuntimeIntent {
            owner: String::from("fixture-owner"),
            pair_id: String::from("circle-to-dot"),
            target: GeometryEndpoint::To,
            initial: false,
        };
        let replaced = activate_icon_geometry(&mut runtime, other.clone());
        assert_eq!(
            replaced.interruption,
            poodle_headless::motion_policy::MotionInterruption::Retarget
        );
        assert_eq!(replaced.pair_id, Some("circle-to-dot"));

        other.pair_id = String::from("menu-to-ellipsis");
        let rejected = activate_icon_geometry(&mut runtime, other);
        assert!(!rejected.accepted);
        assert_eq!(live_geometry_clock_count(&runtime), 0);
        assert!(current_icon_geometry_frame(&runtime).is_none());

        let mut frozen = create_icon_geometry_runtime(MotionPolicy::Full);
        let start = activate_icon_geometry(
            &mut frozen,
            GeometryRuntimeIntent {
                owner: String::from("fixture-owner"),
                pair_id: String::from("chevron-left-to-chevron-right"),
                target: GeometryEndpoint::To,
                initial: false,
            },
        );
        sample_icon_geometry(&mut frozen, &start.key, 0.5);
        set_icon_geometry_policy(&mut frozen, MotionPolicy::Frozen);
        assert_eq!(live_geometry_clock_count(&frozen), 0);
        teardown_icon_geometry(&mut frozen, None);
        assert!(current_icon_geometry_frame(&frozen).is_none());
    }

    #[test]
    fn hot_path_samples_reuse_buffer_capacity() {
        use poodle_headless::motion_policy::MotionPolicy;

        let mut runtime = create_icon_geometry_runtime(MotionPolicy::Full);
        let start = activate_icon_geometry(
            &mut runtime,
            GeometryRuntimeIntent {
                owner: String::from("fixture-owner"),
                pair_id: String::from("chevron-left-to-chevron-right"),
                target: GeometryEndpoint::To,
                initial: false,
            },
        );
        sample_icon_geometry(&mut runtime, &start.key, 0.2);
        let first_capacity = runtime.frame.contours[0].points.capacity();
        let first_ptr = runtime.frame.contours[0].points.as_ptr();
        sample_icon_geometry(&mut runtime, &start.key, 0.8);
        assert_eq!(runtime.frame.contours[0].points.capacity(), first_capacity);
        assert_eq!(runtime.frame.contours[0].points.as_ptr(), first_ptr);
    }

    #[test]
    fn second_owner_retargets_and_separate_runtimes_stay_independent() {
        use poodle_headless::motion_policy::MotionPolicy;

        let mut shared = create_icon_geometry_runtime(MotionPolicy::Full);
        let first = activate_icon_geometry(
            &mut shared,
            GeometryRuntimeIntent {
                owner: String::from("owner-a"),
                pair_id: String::from("chevron-left-to-chevron-right"),
                target: GeometryEndpoint::To,
                initial: false,
            },
        );
        let second = activate_icon_geometry(
            &mut shared,
            GeometryRuntimeIntent {
                owner: String::from("owner-b"),
                pair_id: String::from("circle-to-dot"),
                target: GeometryEndpoint::To,
                initial: false,
            },
        );
        assert_eq!(live_geometry_clock_count(&shared), 1);
        assert_eq!(shared.pair_id, Some("circle-to-dot"));
        assert!(sample_icon_geometry(&mut shared, &first.key, 0.5).is_none());
        let midpoint = sample_icon_geometry(&mut shared, &second.key, 0.5)
            .expect("the active owner's sample")
            .clone();
        let stale = complete_icon_geometry(&mut shared, &first.key);
        assert_eq!(stale.key, first.key);
        assert_eq!(stale.pair_id, Some("circle-to-dot"));
        assert!(stale.accepted && stale.live_clock);
        assert!(!stale.schedule && !stale.paint_endpoint);
        assert_eq!(current_icon_geometry_frame(&shared), Some(&midpoint));
        assert_eq!(
            icon_geometry_clock_timing(&shared, &second.key),
            Some((0.5, ICON_GEOMETRY_DURATION_MS))
        );
        let completed = complete_icon_geometry(&mut shared, &second.key);
        assert!(!completed.live_clock && completed.paint_endpoint);
        assert_eq!(live_geometry_clock_count(&shared), 0);

        let mut runtime_a = create_icon_geometry_runtime(MotionPolicy::Full);
        let mut runtime_b = create_icon_geometry_runtime(MotionPolicy::Full);
        let key_a = activate_icon_geometry(
            &mut runtime_a,
            GeometryRuntimeIntent {
                owner: String::from("owner-a"),
                pair_id: String::from("chevron-left-to-chevron-right"),
                target: GeometryEndpoint::To,
                initial: false,
            },
        )
        .key;
        let key_b = activate_icon_geometry(
            &mut runtime_b,
            GeometryRuntimeIntent {
                owner: String::from("owner-b"),
                pair_id: String::from("circle-to-dot"),
                target: GeometryEndpoint::To,
                initial: false,
            },
        )
        .key;
        sample_icon_geometry(&mut runtime_a, &key_a, 0.5);
        let b_mid = sample_icon_geometry(&mut runtime_b, &key_b, 0.5)
            .expect("b frame")
            .contours[0]
            .points
            .clone();
        sample_icon_geometry(&mut runtime_a, &key_a, 0.9);
        let b_again = sample_icon_geometry(&mut runtime_b, &key_b, 0.5)
            .expect("b frame")
            .contours[0]
            .points
            .clone();
        assert_eq!(b_mid, b_again);
    }
}
