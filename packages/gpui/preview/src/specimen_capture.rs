use gpui::{
    point, px, App, Bounds, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, Pixels,
    PlatformInput, Point, Window,
};
use poodle_gpui_node_backend::bounds_for;

pub(crate) const BREADCRUMBS_TARGET: &str = "capture-breadcrumbs-home";
pub(crate) const TREE_TARGET: &str = "capture-tree-src";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum CaptureState {
    Rest,
    Hover,
    Press,
    PopupOpen,
}

impl CaptureState {
    pub(crate) const VALUES: &str = "rest, hover, press, or popup-open";

    pub(crate) fn parse(value: &str) -> Result<Self, String> {
        match value {
            "rest" => Ok(Self::Rest),
            "hover" => Ok(Self::Hover),
            "press" => Ok(Self::Press),
            "popup-open" => Ok(Self::PopupOpen),
            _ => Err(format!(
                "unknown capture state {value:?}; expected {}",
                Self::VALUES
            )),
        }
    }

    pub(crate) fn validate(self, slug: &str) -> Result<(), String> {
        if self == Self::Rest || self.target(slug).is_some() {
            Ok(())
        } else {
            Err(format!(
                "specimen {slug:?} does not support this capture state"
            ))
        }
    }

    fn target(self, slug: &str) -> Option<&'static str> {
        match (self, slug) {
            (Self::PopupOpen, "menu") => Some(MENU_TRIGGER),
            (Self::PopupOpen | Self::Hover | Self::Press, "select") => Some(SELECT_TRIGGER),
            (Self::Hover | Self::Press, "menu") => Some(MENU_ITEM),
            (Self::Hover | Self::Press, "icon-button") => Some("specimen-icon-button-add"),
            (Self::Hover | Self::Press, "tabs") => Some("tabs:specimen-card-default:tab:features"),
            (Self::Hover | Self::Press, "sidebar-nav") => Some("sidebar-nav-button"),
            (Self::Hover | Self::Press, "tree") => Some(TREE_TARGET),
            (Self::Hover | Self::Press, "breadcrumbs") => Some(BREADCRUMBS_TARGET),
            _ => None,
        }
    }

    pub(crate) fn apply(self, slug: &str, window: &mut Window, cx: &mut App) -> Result<(), String> {
        self.validate(slug)?;
        // Lay out against the current theme, size, and any preceding CLI actions.
        draw(window, cx);
        let popup = match (self, slug) {
            (Self::PopupOpen | Self::Hover | Self::Press, "menu") => {
                Some((MENU_TRIGGER, MENU_ITEM))
            }
            (Self::PopupOpen, "select") => Some((SELECT_TRIGGER, "select:select-custom:listbox")),
            _ => None,
        };
        if let Some((trigger, content)) = popup {
            if target_position(content, window).is_err() {
                let position = target_position(trigger, window)?;
                move_pointer(position, window, cx);
                press(position, window, cx);
                // A click spans a repaint with the button held down.
                draw(window, cx);
                window.dispatch_event(
                    PlatformInput::MouseUp(MouseUpEvent {
                        button: MouseButton::Left,
                        position,
                        click_count: 1,
                        ..Default::default()
                    }),
                    cx,
                );
                draw(window, cx);
                target_position(content, window)
                    .map_err(|error| format!("capture did not open the {slug} popup: {error}"))?;
            }
        }
        let position = match self.target(slug) {
            Some(id) => target_position(id, window)?,
            None => point(px(-100.0), px(-100.0)),
        };
        move_pointer(position, window, cx);
        if self == Self::Press {
            press(position, window, cx);
        }
        draw(window, cx);
        Ok(())
    }
}

const MENU_TRIGGER: &str = "poodle-btn-menu-file-trigger";
const MENU_ITEM: &str = "menu-item:new";
const SELECT_TRIGGER: &str = "select:select-custom:trigger";

fn target_position(id: &str, window: &Window) -> Result<Point<Pixels>, String> {
    let viewport = Bounds::new(Point::default(), window.viewport_size());
    bounds_for(id)
        .map(|bounds| bounds.center())
        .filter(|position| viewport.contains(position))
        .ok_or_else(|| format!("capture target {id:?} is outside the painted specimen frame"))
}

fn move_pointer(position: Point<Pixels>, window: &mut Window, cx: &mut App) {
    window.dispatch_event(
        PlatformInput::MouseMove(MouseMoveEvent {
            position,
            ..Default::default()
        }),
        cx,
    );
}

fn press(position: Point<Pixels>, window: &mut Window, cx: &mut App) {
    window.dispatch_event(
        PlatformInput::MouseDown(MouseDownEvent {
            button: MouseButton::Left,
            position,
            click_count: 1,
            ..Default::default()
        }),
        cx,
    );
}

fn draw(window: &mut Window, cx: &mut App) {
    window.refresh();
    window.draw(cx).clear(cx);
}
