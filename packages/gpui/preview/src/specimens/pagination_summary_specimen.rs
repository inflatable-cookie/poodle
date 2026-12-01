use crate::node_compat::{Eyebrow, PaginationSummary};
use gpui::*;
use poodle_gpui::GpuiThemeProvider;
use poodle_specs::EyebrowSpec;
use poodle_specs::PaginationSummarySpec;

pub(crate) fn render(theme: &GpuiThemeProvider) -> Div {
    div()
        .flex()
        .flex_col()
        .gap(px(24.0))
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(8.0))
                .child(Eyebrow::from_spec(
                    EyebrowSpec::new().with_content("Default"),
                    theme,
                ))
                .child(PaginationSummary::from_spec(
                    PaginationSummarySpec::new(1, 20, 156, 8),
                    theme,
                )),
        )
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(8.0))
                .child(Eyebrow::from_spec(
                    EyebrowSpec::new().with_content("Single page"),
                    theme,
                ))
                .child(PaginationSummary::from_spec(
                    PaginationSummarySpec::new(1, 20, 12, 1),
                    theme,
                )),
        )
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(8.0))
                .child(Eyebrow::from_spec(
                    EyebrowSpec::new().with_content("Large dataset"),
                    theme,
                ))
                .child(PaginationSummary::from_spec(
                    PaginationSummarySpec::new(5, 20, 1000, 50),
                    theme,
                )),
        )
}
