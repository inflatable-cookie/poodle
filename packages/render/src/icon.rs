//! Icon — a named SVG glyph at a token-resolved size.
//!
//! Contract: `docs/contracts/components/icon.md`
//! Rasterisation and
//! tinting are backend concerns; the node names the glyph and its box.

use poodle_node::{CrossAxisAlignment, LayoutDirection, MainAxisAlignment, Node, NodeRole};
use poodle_specs::{IconSize, IconSpec};

use crate::context::RenderContext;

pub fn icon(spec: &IconSpec, ctx: &RenderContext<'_>) -> Node {
    let size = IconSize::from(ctx.resolve_size(spec.size.map(Into::into), spec.size_role));
    let size = ctx.theme().resolve_space(size.size_token());
    let color = ctx.theme().resolve_color("color.icon.primary");

    let mut el = Node::icon(&spec.name, size);
    {
        let s = &mut el.style;
        s.descriptor.layout.direction = LayoutDirection::Row;
        s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        s.descriptor.layout.alignment.main = MainAxisAlignment::Center;
        // GPUI SVGs do not inherit a usable tint without an explicit text
        // colour. This is the old tier's default icon colour.
        s.descriptor.text_color = Some(color);
    }
    if let Some(label) = spec.aria_label.as_deref() {
        el.a11y.label = Some(label.to_string());
        el.a11y.role = Some(NodeRole::Image);
    }
    el
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inherited_chrome_size_and_explicit_icon_size_project_to_the_glyph() {
        use poodle_specs::{ControlDensity, ControlSize, SemanticControlSizeRole};

        let theme = crate::test_support::test_theme();
        let root = RenderContext::new(&theme);
        let spec = IconSpec::new("plus");
        let size = |node: Node| match node.kind {
            poodle_node::NodeKind::Icon { size, .. } => size,
            _ => panic!("expected the icon glyph"),
        };
        let themed_size = |token| poodle_adapter::ThemeProvider::resolve_space(&theme, token);
        let small = root.scoped(ControlSize::Sm, ControlDensity::Default);
        let large = root.scoped(ControlSize::Xl, ControlDensity::Default);
        assert_eq!(size(icon(&spec, &small)), themed_size("size.icon.sm"));
        assert_eq!(size(icon(&spec, &large)), themed_size("size.icon.lg"));
        let explicit = IconSpec {
            size_role: SemanticControlSizeRole::Prominent,
            ..spec.with_size(IconSize::Sm)
        };
        assert_eq!(size(icon(&explicit, &large)), themed_size("size.icon.sm"));
    }

    #[test]
    fn emits_the_explicit_gpui_svg_tint() {
        let theme = crate::test_support::test_theme();
        let ctx = RenderContext::new(&theme);
        let node = icon(&IconSpec::new("plus"), &ctx);
        assert_eq!(
            node.style.descriptor.text_color,
            Some(poodle_adapter::ThemeProvider::resolve_color(
                &theme,
                "color.icon.primary"
            ))
        );
    }

    fn paint_asset_exists(name: &str) -> bool {
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("assets/icons")
            .join(format!("{name}.svg"))
            .is_file()
    }

    #[test]
    fn default_specimen_icons_have_paint_assets() {
        for name in ["audio-waveform", "piano"] {
            assert!(paint_asset_exists(name), "{name} must have an SVG asset");
        }
    }

    #[test]
    fn custom_icon_names_pass_through() {
        let theme = crate::test_support::test_theme();
        let ctx = RenderContext::new(&theme);
        let node = icon(&IconSpec::new("company-logo"), &ctx);
        assert!(matches!(
            &node.kind,
            poodle_node::NodeKind::Icon { name, .. } if name == "company-logo"
        ));
    }
}
