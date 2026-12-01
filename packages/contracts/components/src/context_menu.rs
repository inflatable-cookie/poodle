use crate::menu::MenuSpec;
use crate::types::{ControlDensity, ControlSize, MenuEntry, SemanticControlSizeRole};

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ContextMenuSpec {
    pub menu: MenuSpec,
    pub anchor_point: Option<(i32, i32)>,
    /// Refuses outside-interact dismissal when false. Matches Svelte
    /// `dismissOnOutsideInteract` (default `true`).
    pub dismiss_on_outside_interact: bool,
    /// Omitted (`None`) inherits from the presentation context; an explicit
    /// value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// Omitted (`None`) inherits from the presentation context; an explicit
    /// value always wins.
    pub density: Option<ControlDensity>,
    /// When false, the consumer owns invocation and supplies controlled
    /// open + anchor. Matches Svelte `trigger` (default `true`).
    pub trigger: bool,
}

impl Default for ContextMenuSpec {
    fn default() -> Self {
        Self {
            menu: MenuSpec::default(),
            anchor_point: None,
            dismiss_on_outside_interact: true,
            size: None,
            size_role: SemanticControlSizeRole::Chrome,
            density: None,
            trigger: true,
        }
    }
}

impl ContextMenuSpec {
    pub fn new(items: Vec<MenuEntry>) -> Self {
        Self {
            menu: MenuSpec::new(items),
            ..Self::default()
        }
    }

    pub fn with_open(mut self, open: bool) -> Self {
        self.menu = self.menu.with_open(open);
        self
    }

    pub fn with_default_open(mut self, default_open: bool) -> Self {
        self.menu = self.menu.with_default_open(default_open);
        self
    }

    pub fn current_open(&self) -> bool {
        self.menu.current_open()
    }
}
