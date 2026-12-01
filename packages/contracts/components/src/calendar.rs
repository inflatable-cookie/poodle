use crate::types::{
    CalendarWeekStart, ControlDensity, ControlSize, DateRangeValue, SemanticControlSizeRole,
};

/// Selection mode for Calendar.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum CalendarMode {
    #[default]
    Single,
    Range,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CalendarSpec {
    pub mode: CalendarMode,
    pub value: Option<String>,
    pub default_value: Option<String>,
    pub range_value: Option<DateRangeValue>,
    pub default_range_value: DateRangeValue,
    pub visible_month: Option<String>,
    pub week_starts_on: CalendarWeekStart,
    pub locale: String,
    pub is_disabled: bool,
    pub aria_label: Option<String>,
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    pub density: Option<ControlDensity>,
    /// Overrides the current date, as `YYYY-MM-DD`.
    ///
    /// `None` reads the clock. Set it and the render is deterministic — which
    /// is what a pixel baseline needs, since a calendar that reads the clock
    /// produces a baseline that expires at midnight.
    pub today: Option<String>,
}

impl Default for CalendarSpec {
    fn default() -> Self {
        Self {
            mode: CalendarMode::Single,
            value: None,
            default_value: None,
            range_value: None,
            default_range_value: DateRangeValue::new(None, None),
            visible_month: None,
            week_starts_on: CalendarWeekStart::Monday,
            locale: String::from("en-US"),
            is_disabled: false,
            aria_label: None,
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            today: None,
        }
    }
}

impl CalendarSpec {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_mode(mut self, mode: CalendarMode) -> Self {
        self.mode = mode;
        self
    }

    pub fn with_value(mut self, value: impl Into<String>) -> Self {
        self.value = Some(value.into());
        self
    }

    pub fn with_visible_month(mut self, visible_month: impl Into<String>) -> Self {
        self.visible_month = Some(visible_month.into());
        self
    }

    pub fn with_week_start(mut self, week_starts_on: CalendarWeekStart) -> Self {
        self.week_starts_on = week_starts_on;
        self
    }

    pub fn with_default_range_value(mut self, default_value: DateRangeValue) -> Self {
        self.default_range_value = default_value;
        self
    }

    pub fn current_value(&self) -> Option<&str> {
        self.value.as_deref().or(self.default_value.as_deref())
    }

    pub fn current_range_value(&self) -> &DateRangeValue {
        self.range_value
            .as_ref()
            .unwrap_or(&self.default_range_value)
    }

    /// The explicit `visible_month`, else the date the mode's selection starts
    /// at: the single value, or the range start. `None` leaves it to the clock.
    pub fn effective_visible_month(&self) -> Option<&str> {
        self.visible_month.as_deref().or_else(|| match self.mode {
            CalendarMode::Single => self.current_value(),
            CalendarMode::Range => self.current_range_value().start.as_deref(),
        })
    }

    pub fn with_size(mut self, size: ControlSize) -> Self {
        self.size = Some(size);
        self
    }

    pub fn with_size_role(mut self, size_role: SemanticControlSizeRole) -> Self {
        self.size_role = size_role;
        self
    }

    pub fn with_density(mut self, density: ControlDensity) -> Self {
        self.density = Some(density);
        self
    }

    /// Pin what the calendar treats as today, as `YYYY-MM-DD`.
    pub fn with_today(mut self, today: impl Into<String>) -> Self {
        self.today = Some(today.into());
        self
    }

    /// `(year, month, day)` for the pinned date, when one is set and parses.
    pub fn today_ymd(&self) -> Option<(i32, u32, u32)> {
        let raw = self.today.as_deref()?;
        let mut parts = raw.split('-');
        let year = parts.next()?.parse().ok()?;
        let month = parts.next()?.parse().ok()?;
        let day = parts.next()?.parse().ok()?;
        (1..=12).contains(&month).then_some((year, month, day))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn range_mode_takes_the_visible_month_from_the_range_start() {
        let range = DateRangeValue::new(Some("2026-04-07".into()), Some("2026-05-12".into()));
        let spec = CalendarSpec::new()
            .with_mode(CalendarMode::Range)
            // A single value left on the spec does not steer a range calendar.
            .with_value("2025-01-01")
            .with_default_range_value(range);
        assert_eq!(spec.effective_visible_month(), Some("2026-04-07"));

        let controlled = CalendarSpec {
            range_value: Some(DateRangeValue::new(Some("2026-09-01".into()), None)),
            ..spec.clone()
        };
        assert_eq!(controlled.effective_visible_month(), Some("2026-09-01"));
        assert_eq!(
            controlled
                .with_visible_month("2027-02")
                .effective_visible_month(),
            Some("2027-02")
        );
    }

    #[test]
    fn single_mode_ignores_the_range_start() {
        let spec = CalendarSpec::new()
            .with_default_range_value(DateRangeValue::new(Some("2026-04-07".into()), None));
        assert_eq!(spec.effective_visible_month(), None);
    }
}
