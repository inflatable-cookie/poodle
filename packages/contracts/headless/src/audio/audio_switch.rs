//! Latch, momentary, and multi-state audio switch transitions.

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum AudioSwitchMode {
    #[default]
    Latch,
    Momentary,
    Multi,
}
#[derive(Clone, Debug, PartialEq)]
pub struct AudioSwitchVisualState {
    pub state: usize,
    pub state_count: usize,
    pub pressed: bool,
    pub lamp_on: bool,
    pub hover: bool,
    pub focus: bool,
    pub enabled: bool,
}
pub fn switch_visual_state(
    mode: AudioSwitchMode,
    state: usize,
    count: usize,
    pressed: bool,
    lamp: Option<bool>,
    enabled: bool,
) -> AudioSwitchVisualState {
    let count = count.max(2);
    let state = state.min(count - 1);
    let _ = mode;
    AudioSwitchVisualState {
        state,
        state_count: count,
        pressed,
        lamp_on: lamp.unwrap_or(state > 0),
        hover: false,
        focus: false,
        enabled,
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct AudioSwitchContext {
    pub mode: AudioSwitchMode,
    pub state: usize,
    pub state_count: usize,
    pub lamp_on: Option<bool>,
    pub pressed: bool,
    pub disabled: bool,
}
impl Default for AudioSwitchContext {
    fn default() -> Self {
        Self {
            mode: AudioSwitchMode::Latch,
            state: 0,
            state_count: 2,
            lamp_on: None,
            pressed: false,
            disabled: false,
        }
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AudioSwitchEvent {
    Press,
    Release,
    Cancel,
    Previous,
    Next,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AudioSwitchEffect {
    StateChange(usize),
    StateCommit(usize),
}

pub fn audio_switch_transition(
    mut context: AudioSwitchContext,
    event: AudioSwitchEvent,
) -> (AudioSwitchContext, Vec<AudioSwitchEffect>) {
    context.state_count = context.state_count.max(2);
    context.state = context.state.min(context.state_count - 1);
    match (context.mode, event) {
        (_, AudioSwitchEvent::Press) if context.disabled || context.pressed => (context, vec![]),
        (AudioSwitchMode::Momentary, AudioSwitchEvent::Press) => {
            context.pressed = true;
            context.state = 1;
            (context, vec![AudioSwitchEffect::StateChange(1)])
        }
        (_, AudioSwitchEvent::Press) => {
            context.pressed = true;
            (context, vec![])
        }
        (AudioSwitchMode::Momentary, AudioSwitchEvent::Release | AudioSwitchEvent::Cancel)
            if context.pressed =>
        {
            context.pressed = false;
            context.state = 0;
            (
                context,
                vec![
                    AudioSwitchEffect::StateChange(0),
                    AudioSwitchEffect::StateCommit(0),
                ],
            )
        }
        (_, AudioSwitchEvent::Release) if context.disabled => {
            context.pressed = false;
            (context, vec![])
        }
        (AudioSwitchMode::Latch, AudioSwitchEvent::Release) if context.pressed => {
            context.pressed = false;
            context.state = usize::from(context.state == 0);
            let state = context.state;
            (
                context,
                vec![
                    AudioSwitchEffect::StateChange(state),
                    AudioSwitchEffect::StateCommit(state),
                ],
            )
        }
        (AudioSwitchMode::Multi, AudioSwitchEvent::Release) if context.pressed => {
            context.pressed = false;
            context.state = (context.state + 1) % context.state_count;
            let state = context.state;
            (
                context,
                vec![
                    AudioSwitchEffect::StateChange(state),
                    AudioSwitchEffect::StateCommit(state),
                ],
            )
        }
        (_, AudioSwitchEvent::Cancel) => {
            context.pressed = false;
            (context, vec![])
        }
        (_, AudioSwitchEvent::Previous | AudioSwitchEvent::Next) if !context.disabled => {
            context.state = if event == AudioSwitchEvent::Next {
                (context.state + 1) % context.state_count
            } else if context.state == 0 {
                context.state_count - 1
            } else {
                context.state - 1
            };
            let state = context.state;
            (
                context,
                vec![
                    AudioSwitchEffect::StateChange(state),
                    AudioSwitchEffect::StateCommit(state),
                ],
            )
        }
        _ => (context, vec![]),
    }
}

#[cfg(test)]
mod tests {
    use super::{
        audio_switch_transition, AudioSwitchContext, AudioSwitchEffect, AudioSwitchEvent,
        AudioSwitchMode,
    };

    #[test]
    fn audio_switch_commits_its_state_on_release() {
        let (pressed, _) =
            audio_switch_transition(AudioSwitchContext::default(), AudioSwitchEvent::Press);
        let (released, effects) = audio_switch_transition(pressed, AudioSwitchEvent::Release);
        assert_eq!(released.state, 1);
        assert_eq!(effects.last(), Some(&AudioSwitchEffect::StateCommit(1)));
    }

    #[test]
    fn disabling_switch_mid_press_allows_terminal_cleanup() {
        for mode in [
            AudioSwitchMode::Momentary,
            AudioSwitchMode::Latch,
            AudioSwitchMode::Multi,
        ] {
            for terminal in [AudioSwitchEvent::Release, AudioSwitchEvent::Cancel] {
                let (mut pressed, _) = audio_switch_transition(
                    AudioSwitchContext {
                        mode,
                        ..Default::default()
                    },
                    AudioSwitchEvent::Press,
                );
                pressed.disabled = true;
                let (released, effects) = audio_switch_transition(pressed, terminal);
                assert!(!released.pressed);
                assert_eq!(released.state, 0);
                if mode == AudioSwitchMode::Momentary {
                    assert_eq!(
                        effects,
                        [
                            AudioSwitchEffect::StateChange(0),
                            AudioSwitchEffect::StateCommit(0)
                        ]
                    );
                } else {
                    assert!(effects.is_empty());
                }
                assert!(audio_switch_transition(released, terminal).1.is_empty());
            }
        }
    }
}
