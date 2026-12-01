//! ListContainer — a page-level paginated list shell.
//!
//! Contract: `docs/contracts/components/list-container.md`
//!
//! Composes the real `page_header`, `callout`, `empty_state`, `pagination`,
//! and `pagination_summary` rather than hand-rolling header/state/pager
//! chrome. Root gap is `space.stack.lg`; the filters/batch/content/state/
//! pagination regions each use `space.stack.md`, matching contract §7/§8.

use std::sync::Arc;

use poodle_node::{LayoutDirection, LayoutSizing, Node, NodeRole};
use poodle_specs::{
    CallOutSpec, CalloutAnnounceMode, EmptyStateSpec, ListContainerSpec, ListContainerState,
    PageHeaderSpec, PaginationSpec, PaginationSummarySpec, StatusTone,
};

use crate::callout::{callout, CalloutHandlers};
use crate::context::{RenderContext, SlotBuilder};
use crate::empty_state::{empty_state, EmptyStateHandlers};
use crate::page_header::page_header;
use crate::pagination::pagination;
use crate::pagination_summary::pagination_summary;

/// Host-composed slots for the list container. All optional; `content`,
/// `filters`, and `batch` are pre-built `Node` clusters rendered in the
/// container's own regions, while `breadcrumbs` and `actions` forward into
/// the composed `PageHeader` — whose web pair builds slot content inside its
/// UiPresentationProvider scope — so those two arrive as immediate child
/// builders (mirrors the laziness of the web snippets).
#[derive(Default)]
pub struct ListContainerSlots<'a> {
    pub content: Option<Node>,
    pub filters: Option<Node>,
    pub batch: Option<Node>,
    pub breadcrumbs: Option<SlotBuilder<'a>>,
    pub actions: Option<SlotBuilder<'a>>,
}

fn region(gap: f32, child: Node) -> Node {
    let mut r = Node::container();
    {
        let s = &mut r.style;
        s.descriptor.layout.direction = LayoutDirection::Column;
        s.descriptor.layout.spacing.gap = gap;
    }
    r.child(child)
}

/// `on_page_change` fires with the destination page, from the composed
/// `pagination`.
pub fn list_container(
    spec: &ListContainerSpec,
    ctx: &RenderContext<'_>,
    slots: ListContainerSlots<'_>,
    instance_id: impl Into<String>,
    on_page_change: Option<Arc<dyn Fn(usize) + Send + Sync>>,
) -> Node {
    let instance_id = instance_id.into();
    // Contract §8: root gap = space.stack.lg (between major regions);
    // region gap = space.stack.md (inside filters/batch/content/state).
    let root_gap = ctx.theme().resolve_space("space.stack.lg");
    let region_gap = ctx.theme().resolve_space("space.stack.md");

    let mut container = Node::container();
    {
        let s = &mut container.style;
        s.descriptor.layout.direction = LayoutDirection::Column;
        s.descriptor.layout.spacing.gap = root_gap;
        s.descriptor.layout.width = LayoutSizing::Grow;
    }

    // ── Header — delegated to PageHeader ──────────────────────────────────────
    let mut header_spec = PageHeaderSpec::new(spec.title.clone());
    if let Some(ref subtitle) = spec.subtitle {
        header_spec = header_spec.with_subtitle(subtitle.clone());
    }
    if let Some(ref eyebrow) = spec.eyebrow {
        header_spec = header_spec.with_eyebrow(eyebrow.clone());
    }
    // Forward host-owned breadcrumbs + actions into the PageHeader (contract §2
    // places both in the header region).
    container = container.child(page_header(
        &header_spec,
        ctx,
        slots.breadcrumbs,
        slots.actions,
        None,
    ));

    // ── State-dependent body ──────────────────────────────────────────────────
    match spec.state {
        ListContainerState::Ready => {
            // Filters region (optional)
            if let Some(filters) = slots.filters {
                container = container.child(region(region_gap, filters));
            }
            // Batch region (optional)
            if let Some(batch) = slots.batch {
                container = container.child(region(region_gap, batch));
            }
            // Content region
            let mut content_region = Node::container();
            {
                let s = &mut content_region.style;
                s.descriptor.layout.direction = LayoutDirection::Column;
                s.descriptor.layout.spacing.gap = region_gap;
            }
            if let Some(content) = slots.content {
                content_region = content_region.child(content);
            }
            container = container.child(content_region);

            // Pagination region — contract §4: shouldShowPagination =
            // show_pagination && state==ready && total_pages > 1.
            if spec.show_pagination && spec.total_pages > 1 {
                let mut pager_region = Node::container();
                {
                    let s = &mut pager_region.style;
                    s.descriptor.layout.direction = LayoutDirection::Column;
                    s.descriptor.layout.spacing.gap = region_gap;
                }

                // Resolved once so the summary and the controls agree.
                let page = spec.resolved_page();

                // PaginationSummary — only when summary enabled and totals known.
                if spec.show_pagination_summary {
                    if let (Some(total_items), Some(page_size)) = (spec.total_items, spec.page_size)
                    {
                        let summary_spec = PaginationSummarySpec::new(
                            page,
                            page_size,
                            total_items,
                            spec.total_pages,
                        );
                        let mut summary = Node::container();
                        summary.style.descriptor.layout.direction = LayoutDirection::Row;
                        summary.style.fill_width = true;
                        pager_region = pager_region
                            .child(summary.child(pagination_summary(&summary_spec, ctx)));
                    }
                }

                let mut pagination_spec = PaginationSpec::new()
                    .with_current_page(page)
                    .with_total_pages(spec.total_pages)
                    .with_sibling_count(spec.sibling_count);
                pagination_spec = pagination_spec.with_aria_label(
                    spec.pagination_aria_label
                        .clone()
                        .unwrap_or_else(|| "List pagination".to_string()),
                );
                let mut controls = Node::container();
                controls.style.descriptor.layout.direction = LayoutDirection::Row;
                controls.style.descriptor.layout.alignment.main =
                    poodle_node::MainAxisAlignment::End;
                controls.style.fill_width = true;
                pager_region = pager_region.child(controls.child(pagination(
                    &pagination_spec,
                    ctx,
                    instance_id,
                    on_page_change,
                )));

                container = container.child(pager_region);
            }
        }
        ListContainerState::Loading => {
            // Contract: Callout tone="pending", message={loadingMessage}.
            let msg = spec
                .loading_message
                .clone()
                .unwrap_or_else(|| "Loading items...".to_string());
            let spec = CallOutSpec::new()
                .with_tone(StatusTone::Pending)
                .with_content(msg);
            container = container.child(region(
                region_gap,
                callout(&spec, ctx, CalloutHandlers::default()),
            ));
        }
        ListContainerState::Error => {
            // Contract: Callout tone="danger", title={errorTitle},
            // message={errorMessage}, announceMode="assertive".
            let title = spec
                .error_title
                .clone()
                .unwrap_or_else(|| "Unable to load list".to_string());
            let mut callout_spec = CallOutSpec::new()
                .with_tone(StatusTone::Danger)
                .with_title(title)
                .with_announce_mode(CalloutAnnounceMode::Assertive);
            if let Some(ref msg) = spec.error_message {
                callout_spec = callout_spec.with_content(msg.clone());
            }
            container = container.child(region(
                region_gap,
                callout(&callout_spec, ctx, CalloutHandlers::default()),
            ));
        }
        ListContainerState::Empty => {
            // Contract: EmptyState title/message/variant from the spec
            // (`emptyVariant`, default Neutral).
            let title = spec
                .empty_title
                .clone()
                .unwrap_or_else(|| "Nothing here yet".to_string());
            let mut empty = EmptyStateSpec::new(title).with_variant(spec.empty_variant);
            if let Some(ref msg) = spec.empty_message {
                empty = empty.with_message(msg.clone());
            }
            container = container.child(region(
                region_gap,
                empty_state(&empty, ctx, EmptyStateHandlers::default()),
            ));
        }
    }

    container.a11y.role = Some(NodeRole::Region);
    // Svelte: `aria-label={ariaLabel ?? title}`. `None` falls back to title;
    // `Some("")` is the explicit empty label.
    container.a11y.label = Some(
        spec.aria_label
            .as_deref()
            .unwrap_or(spec.title.as_str())
            .to_string(),
    );
    container
}

#[cfg(test)]
mod tests {
    use super::*;
    use poodle_node::MainAxisAlignment;
    use poodle_specs::EmptyStateVariant;

    #[test]
    fn ready_pager_preserves_full_width_summary_and_end_aligned_controls() {
        let theme = crate::test_support::test_theme();
        let ctx = RenderContext::new(&theme);
        let spec = ListContainerSpec::new("Items")
            .with_total_pages(3)
            .with_total_items(24)
            .with_page_size(10);
        let node = list_container(
            &spec,
            &ctx,
            ListContainerSlots::default(),
            "list-container",
            None,
        );
        let header = &node.children[0];
        let pager = node.children.last().expect("ready list renders pager");

        assert!(header.style.fill_width);
        assert_eq!(
            header.style.descriptor.layout.spacing.padding.top,
            header.style.descriptor.layout.spacing.padding.bottom
        );
        assert!(pager.children[0].style.fill_width);
        assert_eq!(
            pager.children[0].children[0].style.text_size,
            Some(poodle_adapter::ThemeProvider::resolve_space(
                &theme,
                "typography.body.size"
            ))
        );
        assert!(pager.children[1].style.fill_width);
        assert_eq!(
            pager.children[1].style.descriptor.layout.alignment.main,
            MainAxisAlignment::End
        );
        assert_eq!(node.a11y.role, Some(NodeRole::Region));
        assert_eq!(node.a11y.label.as_deref(), Some("Items"));
    }

    #[test]
    fn a_page_past_the_end_renders_one_consistent_pager() {
        let theme = crate::test_support::test_theme();
        let ctx = RenderContext::new(&theme);
        let spec = ListContainerSpec {
            current_page: 10,
            ..ListContainerSpec::new("Items")
        }
        .with_total_pages(3)
        .with_total_items(25)
        .with_page_size(10);
        let pages = Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink = Arc::clone(&pages);
        let node = list_container(
            &spec,
            &ctx,
            ListContainerSlots::default(),
            "list-container",
            Some(Arc::new(move |page| {
                sink.lock().expect("page lock").push(page);
            })),
        );

        let summary = node
            .find(&|n| n.a11y.role == Some(NodeRole::Status))
            .expect("summary");
        assert_eq!(
            summary.a11y.label.as_deref(),
            Some("Showing 21-25 of 25 across 3 pages")
        );
        // The composed pager has no total of its own, so it draws no second
        // "Showing X to Y" row.
        assert!(node
            .find(&|n| matches!(
                &n.kind,
                poodle_node::NodeKind::Text { content }
                    if content.starts_with("Showing") && content.contains(" to ")
            ))
            .is_none());
        node.find(&|n| n.a11y.label.as_deref() == Some("Previous page"))
            .and_then(|n| n.interaction.on_activate.as_ref())
            .expect("previous")();
        assert_eq!(*pages.lock().expect("page lock"), [2]);
    }

    #[test]
    fn accessible_name_prefers_aria_label_and_empty_variant_reaches_empty_state() {
        let theme = crate::test_support::test_theme();
        let ctx = RenderContext::new(&theme);
        let labelled = list_container(
            &ListContainerSpec {
                aria_label: Some("Project catalogue".into()),
                ..ListContainerSpec::new("Projects")
            },
            &ctx,
            ListContainerSlots::default(),
            "list-container",
            None,
        );
        assert_eq!(labelled.a11y.label.as_deref(), Some("Project catalogue"));

        let explicit_empty = list_container(
            &ListContainerSpec {
                aria_label: Some("".into()),
                ..ListContainerSpec::new("Projects")
            },
            &ctx,
            ListContainerSlots::default(),
            "list-container",
            None,
        );
        assert_eq!(explicit_empty.a11y.label.as_deref(), Some(""));

        let empty = list_container(
            &ListContainerSpec {
                empty_variant: EmptyStateVariant::FirstRun,
                ..ListContainerSpec::new("Projects").with_state(ListContainerState::Empty)
            },
            &ctx,
            ListContainerSlots::default(),
            "list-container",
            None,
        );
        assert!(empty
            .find(&|node| matches!(&node.kind, poodle_node::NodeKind::Icon { name, .. } if name == "plus"))
            .is_some());
    }
}
