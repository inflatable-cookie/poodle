//! Audio-control laws, formatting, feed integration, and serializable visual
//! state. Mirrors `packages/core/src/audio` without a framework or renderer.

mod audio_switch;
mod envelope;
mod format;
mod gain_reduction_meter;
mod geometry;
mod keyboard;
mod laws;
mod meter;
mod mod_matrix;
mod types;
mod value_controls;
mod waveform;
mod xy_pad;

pub use audio_switch::{
    audio_switch_transition, switch_visual_state, AudioSwitchContext, AudioSwitchEffect,
    AudioSwitchEvent, AudioSwitchMode, AudioSwitchVisualState,
};
pub use envelope::{
    envelope_segment_value_at, move_envelope_point, normalize_envelope_points,
    remove_envelope_point, EnvelopePoint, EnvelopePointError, EnvelopeVisualPoint,
    EnvelopeVisualState,
};
pub use format::{format_value, parse_value, AudioValueFormat};
pub use gain_reduction_meter::{
    push_gain_reduction_frame, GainReductionContext, GainReductionFrame, GainReductionVisualState,
    GAIN_REDUCTION_ATTACK_MS, GAIN_REDUCTION_RELEASE_MS,
};
pub use geometry::{
    fader_point_to_norm, hit_test_circle, hit_test_rect, knob_point_to_norm, xy_pad_point_to_norm,
    AudioPoint, AudioRect,
};
pub use keyboard::{
    keyboard_computer_key_down, keyboard_computer_key_up, keyboard_computer_note,
    keyboard_focus_note, keyboard_hit_test, keyboard_move_focus, keyboard_press, keyboard_release,
    keyboard_release_all, keyboard_retarget, keyboard_set_disabled, keyboard_set_octave_shift,
    keyboard_set_range, keyboard_velocity, keyboard_velocity_at_point, keyboard_visual_state,
    keyboard_visual_state_with_layout, merge_computer_key_map, normalize_keyboard_row_height_px,
    normalize_keyboard_scroll_offset_px, KeyboardContext, KeyboardEffect, KeyboardKeyLayout,
    KeyboardKeyVisualState, KeyboardOrientation, KeyboardVisualState, DEFAULT_COMPUTER_KEY_MAP,
};
pub use laws::{
    clamp_value, constrain_value, denormalize_value, normalize_value, snap_value,
    try_denormalize_value, try_normalize_value, AudioLawError, AudioValueLaw,
    ContinuousAudioValueLaw,
};
pub use meter::{
    amplitude_to_db, db_to_amplitude, normalize_meter_db, push_meter_frame, AudioMeterContext,
    AudioMeterMode, AudioMeterVisualState, MeterFeedFrame, RmsSlice, PEAK_DECAY_DB_PER_SECOND,
    PEAK_HOLD_MS, PPM_ATTACK_MS, PPM_RELEASE_MS, RMS_WINDOW_MS, VU_INTEGRATION_MS,
};
pub use mod_matrix::{
    ModMatrixCell, ModMatrixCellParameters, ModMatrixContext, ModMatrixError, ModMatrixHeader,
    ModMatrixVisualCell, ModMatrixVisualState,
};
pub use types::{AudioControlVisualState, AutomationState, DragState};
pub use value_controls::{
    drag_number_transition, fader_transition, knob_transition, AudioValueContext, AudioValueEffect,
    AudioValueEvent, DragNumberContext, FaderContext, FaderOrientation, KnobContext, KnobDragMode,
    ValueBound,
};
pub use waveform::{
    validate_peak_pyramid, waveform_columns, WaveformContext, WaveformPeakLevel, WaveformPeakPair,
    WaveformPeakPyramid, WaveformSelection, WaveformVisualState, WAVEFORM_MAX_COLUMNS,
};
pub use xy_pad::{
    xy_pad_transition, XYPadAxis, XYPadContext, XYPadEffect, XYPadEvent, XYPadVisualState,
};

#[cfg(test)]
fn assert_close(a: f64, b: f64) {
    assert!((a - b).abs() < 1e-9, "{a} != {b}");
}
