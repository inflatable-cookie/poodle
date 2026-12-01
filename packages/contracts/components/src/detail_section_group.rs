use crate::{ControlDensity, Dimension};

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum DetailSectionGroupLayout {
    #[default]
    Grid,
    Stack,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DetailSectionGroupSpec {
    /// Omitted (`None`) inherits from the presentation context; an explicit
    /// value always wins.
    pub density: Option<ControlDensity>,
    pub layout: DetailSectionGroupLayout,
    pub min_column_width: Dimension,
    pub item_min_column_width: Dimension,
    pub max_columns: u8,
    pub aria_label: Option<String>,
}

impl Default for DetailSectionGroupSpec {
    fn default() -> Self {
        Self {
            density: None,
            layout: DetailSectionGroupLayout::Grid,
            min_column_width: Dimension::from("14rem"),
            item_min_column_width: Dimension::from("12rem"),
            max_columns: 4,
            aria_label: None,
        }
    }
}

impl DetailSectionGroupSpec {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_density(mut self, density: ControlDensity) -> Self {
        self.density = Some(density);
        self
    }

    pub fn with_layout(mut self, layout: DetailSectionGroupLayout) -> Self {
        self.layout = layout;
        self
    }

    pub fn with_max_columns(mut self, max_columns: u8) -> Self {
        self.max_columns = max_columns.clamp(2, 5);
        self
    }

    pub fn with_min_column_width(mut self, min_column_width: impl Into<Dimension>) -> Self {
        self.min_column_width = min_column_width.into();
        self
    }

    pub fn with_item_min_column_width(
        mut self,
        item_min_column_width: impl Into<Dimension>,
    ) -> Self {
        self.item_min_column_width = item_min_column_width.into();
        self
    }

    pub fn with_aria_label(mut self, aria_label: impl Into<String>) -> Self {
        self.aria_label = Some(aria_label.into());
        self
    }

    /// Inter-section gap in rem for the resolved density (contract §7).
    pub fn gap_rem(&self, density: ControlDensity) -> f32 {
        match density {
            ControlDensity::Compact => 0.75,
            ControlDensity::Default => 1.0,
            ControlDensity::Comfortable => 1.25,
        }
    }
}
