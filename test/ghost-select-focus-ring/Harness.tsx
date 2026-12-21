import type { ProseMirrorDocumentJSON } from "@inflatable-cookie/poodle-core/internal";

import { BlockEditor } from "../../packages/react/components/src/BlockEditor";
import { MediaThumbnail } from "../../packages/react/components/src/MediaThumbnail";
import { RichTextEditor } from "../../packages/react/components/src/RichTextEditor";
import { Select } from "../../packages/react/components/src/Select";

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

export function Harness() {
  return (
    <section data-framework="react">
      <button type="button" data-before>
        before react
      </button>
      <div data-case="native">
        <Select variant="ghost" native ariaLabel="Native ghost" options={options} value="a" />
      </div>
      <div data-case="custom">
        <Select
          variant="ghost"
          native={false}
          ariaLabel="Custom ghost"
          options={options}
          value="a"
        />
      </div>
      <div data-case="searchable">
        <Select
          variant="ghost"
          searchable
          ariaLabel="Searchable ghost"
          options={options}
          value="a"
        />
      </div>
      <div data-case="editor">
        <RichTextEditor value={doc} ariaLabel="React editor" />
      </div>
      <div data-case="blocks">
        <BlockEditor blocks={blocks} blockTypes={blockTypes} ariaLabel="React blocks" />
      </div>
      <div className="media-frame" data-case="media">
        <MediaThumbnail
          state="error"
          title="Clip"
          stateMessage="The preview could not be loaded for this clip."
        />
      </div>
    </section>
  );
}
