<script lang="ts">
  import type { ProseMirrorDocumentJSON } from "@inflatable-cookie/poodle-core/internal";
  import BlockEditor from "../../packages/svelte/components/src/BlockEditor.svelte";
  import MediaThumbnail from "../../packages/svelte/components/src/MediaThumbnail.svelte";
  import RichTextEditor from "../../packages/svelte/components/src/RichTextEditor.svelte";
  import Select from "../../packages/svelte/components/src/Select.svelte";

  const options = [
    { value: "a", label: "Alpha" },
    { value: "b", label: "Beta" },
  ];
  const blockTypes = [
    { type: "text", label: "Text", icon: "align-left" },
    { type: "callout", label: "Callout", icon: "info" },
  ];
  const blocks = [{ id: "b1", type: "text", content: "First" }];
  const doc: ProseMirrorDocumentJSON = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "alpha beta" }] }],
  };
</script>

<section data-framework="svelte">
  <button type="button" data-before>before svelte</button>
  <div data-case="native"><Select variant="ghost" native ariaLabel="Native ghost" {options} value="a" /></div>
  <div data-case="custom"><Select variant="ghost" native={false} ariaLabel="Custom ghost" {options} value="a" /></div>
  <div data-case="searchable"><Select variant="ghost" searchable ariaLabel="Searchable ghost" {options} value="a" /></div>
  <div data-case="editor"><RichTextEditor value={doc} ariaLabel="Svelte editor" /></div>
  <div data-case="blocks"><BlockEditor {blocks} {blockTypes} ariaLabel="Svelte blocks" /></div>
  <div class="media-frame" data-case="media">
    <MediaThumbnail state="error" title="Clip" stateMessage="The preview could not be loaded for this clip." />
  </div>
</section>
