//! Calendar preferences and date, time, and timezone values.

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CalendarWeekStart {
    Sunday,
    Monday,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DateRangeValue {
    pub start: Option<String>,
    pub end: Option<String>,
}

impl DateRangeValue {
    pub fn new(start: Option<String>, end: Option<String>) -> Self {
        Self { start, end }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DateTimeValue {
    pub date: Option<String>,
    pub time: Option<String>,
}

impl DateTimeValue {
    pub fn new(date: Option<String>, time: Option<String>) -> Self {
        Self { date, time }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DateTimeRangeValue {
    pub start: DateTimeValue,
    pub end: DateTimeValue,
}

impl DateTimeRangeValue {
    pub fn new(start: DateTimeValue, end: DateTimeValue) -> Self {
        Self { start, end }
    }
}

/// Structured value for a `DateTimeZonePicker`: a local date, a local time, and
/// a timezone identifier. Each field is independently optional so partial values
/// (e.g. date committed but time/zone still empty) are representable, matching
/// the Svelte `ZonedDateTimeValue` shape.
#[derive(Clone, Debug, Eq, PartialEq, Default)]
pub struct ZonedDateTimeValue {
    pub date: Option<String>,
    pub time: Option<String>,
    pub time_zone: Option<String>,
}

impl ZonedDateTimeValue {
    pub fn new(date: Option<String>, time: Option<String>, time_zone: Option<String>) -> Self {
        Self {
            date,
            time,
            time_zone,
        }
    }

    /// True when no constituent field has been committed yet.
    pub fn is_empty(&self) -> bool {
        self.date.is_none() && self.time.is_none() && self.time_zone.is_none()
    }
}

/// A curated timezone option for a `DateTimeZonePicker` / `TimeZoneSelect`,
/// matching the Svelte `TimeZoneOption` shape (`value` + display `label`).
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TimeZoneOption {
    pub value: String,
    pub label: String,
}

impl TimeZoneOption {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
        }
    }
}
