import { TextInput } from "../../packages/react/components/src/TextInput";

const longValue = "A single line value long enough to run under the character count at this width";
const paragraph =
  "First line of a description\nSecond line of the description that wraps onto more text";
const failsOnBlur = (value: string) =>
  value.length < 3
    ? { valid: false, message: "Use at least 3 characters." }
    : { valid: true, message: "" };

export function Harness() {
  return (
    <section data-framework="react">
      <div className="case" data-case="single">
        <TextInput
          ariaLabel="React single"
          size="md"
          maxLength={280}
          showCharCount
          defaultValue="Short title"
        />
      </div>
      <div className="case narrow" data-case="single-long">
        <TextInput
          ariaLabel="React long"
          size="md"
          maxLength={280}
          showCharCount
          defaultValue={longValue}
        />
      </div>
      <div className="case" data-case="single-suffix">
        <TextInput
          ariaLabel="React suffix"
          size="md"
          maxLength={280}
          showCharCount
          suffix=".example"
          defaultValue="name"
        />
      </div>
      <div className="case" data-case="single-invalid">
        <TextInput
          ariaLabel="React invalid"
          size="md"
          maxLength={280}
          showCharCount
          validate={failsOnBlur}
          validateOnBlur
          defaultValue="ab"
        />
      </div>
      <div className="case" data-case="xs">
        <TextInput
          ariaLabel="React xs"
          size="xs"
          maxLength={280}
          showCharCount
          defaultValue="Extra small"
        />
      </div>
      <div className="case" data-case="sm">
        <TextInput
          ariaLabel="React sm"
          size="sm"
          maxLength={280}
          showCharCount
          defaultValue="Small"
        />
      </div>
      <div className="case" data-case="lg">
        <TextInput
          ariaLabel="React lg"
          size="lg"
          maxLength={280}
          showCharCount
          defaultValue="Large"
        />
      </div>
      <div className="case" data-case="xl">
        <TextInput
          ariaLabel="React xl"
          size="xl"
          maxLength={280}
          showCharCount
          defaultValue="Extra large"
        />
      </div>
      <div className="case" data-case="multiline">
        <TextInput
          ariaLabel="React multiline"
          type="multiline"
          rows={3}
          maxLength={280}
          showCharCount
          defaultValue={paragraph}
        />
      </div>
      <div className="case" data-case="multiline-both">
        <TextInput
          ariaLabel="React multiline both"
          type="multiline"
          rows={3}
          resize="both"
          maxLength={280}
          showCharCount
          defaultValue={paragraph}
        />
      </div>
      <div className="case" data-case="multiline-invalid">
        <TextInput
          ariaLabel="React multiline invalid"
          type="multiline"
          rows={3}
          maxLength={280}
          showCharCount
          validate={failsOnBlur}
          validateOnBlur
          defaultValue="ab"
        />
      </div>
    </section>
  );
}
