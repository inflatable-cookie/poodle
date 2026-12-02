import { useState } from "react";
import { RichTextEditor } from "../../packages/react/components/src/RichTextEditor";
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

export function Harness() {
  const [document, setDocument] = useState<ProseMirrorDocumentJSON>(INITIAL);
  return (
    <section data-framework="react">
      <button type="button" data-before>
        before react
      </button>
      <div className="editor-frame" data-part="controlled-editor">
        <RichTextEditor
          value={document}
          features={["formatting", "tables"]}
          ariaLabel="React controlled editor"
          onChange={setDocument}
        />
      </div>
      <pre className="readout" data-part="host-document">
        {JSON.stringify(document)}
      </pre>
    </section>
  );
}
