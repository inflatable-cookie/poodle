<script lang="ts">
  import RichTextEditor from "../../packages/svelte/components/src/RichTextEditor.svelte";
  import type { ProseMirrorDocumentJSON } from "@inflatable-cookie/poodle-core/internal";

  const INITIAL: ProseMirrorDocumentJSON = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "alpha beta" }] },
      { type: "paragraph", content: [{ type: "text", text: "second block" }] },
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: ["Name", "Status"].map((text) => ({
            type: "tableHeader",
            content: [{ type: "paragraph", content: [{ type: "text", text }] }],
          })),
        },
      ],
    },
    ],
  };

  let document = $state<ProseMirrorDocumentJSON>(INITIAL);
</script>

<section data-framework="svelte">
  <button type="button" data-before>before svelte</button>
  <div class="editor-frame" data-part="controlled-editor">
    <RichTextEditor
      value={document}
      features={["formatting", "tables"]}
      ariaLabel="Svelte controlled editor"
      onChange={(next) => (document = next)}
    />
  </div>
  <pre class="readout" data-part="host-document">{JSON.stringify(document)}</pre>
</section>
