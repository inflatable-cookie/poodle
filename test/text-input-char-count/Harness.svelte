<script lang="ts">
  import TextInput from "../../packages/svelte/components/src/TextInput.svelte";

  const longValue = "A single line value long enough to run under the character count at this width";
  const paragraph = "First line of a description\nSecond line of the description that wraps onto more text";
  const failsOnBlur = (value: string) =>
    value.length < 3 ? { valid: false, message: "Use at least 3 characters." } : { valid: true, message: "" };
</script>

<section data-framework="svelte">
  <div class="case" data-case="single"><TextInput ariaLabel="Svelte single" size="md" maxLength={280} showCharCount defaultValue="Short title" /></div>
  <div class="case narrow" data-case="single-long"><TextInput ariaLabel="Svelte long" size="md" maxLength={280} showCharCount defaultValue={longValue} /></div>
  <div class="case" data-case="single-suffix"><TextInput ariaLabel="Svelte suffix" size="md" maxLength={280} showCharCount suffix=".example" defaultValue="name" /></div>
  <div class="case" data-case="single-invalid"><TextInput ariaLabel="Svelte invalid" size="md" maxLength={280} showCharCount validate={failsOnBlur} validateOnBlur defaultValue="ab" /></div>
  <div class="case" data-case="xs"><TextInput ariaLabel="Svelte xs" size="xs" maxLength={280} showCharCount defaultValue="Extra small" /></div>
  <div class="case" data-case="sm"><TextInput ariaLabel="Svelte sm" size="sm" maxLength={280} showCharCount defaultValue="Small" /></div>
  <div class="case" data-case="lg"><TextInput ariaLabel="Svelte lg" size="lg" maxLength={280} showCharCount defaultValue="Large" /></div>
  <div class="case" data-case="xl"><TextInput ariaLabel="Svelte xl" size="xl" maxLength={280} showCharCount defaultValue="Extra large" /></div>
  <div class="case" data-case="multiline"><TextInput ariaLabel="Svelte multiline" type="multiline" rows={3} maxLength={280} showCharCount defaultValue={paragraph} /></div>
  <div class="case" data-case="multiline-both"><TextInput ariaLabel="Svelte multiline both" type="multiline" rows={3} resize="both" maxLength={280} showCharCount defaultValue={paragraph} /></div>
  <div class="case" data-case="multiline-invalid"><TextInput ariaLabel="Svelte multiline invalid" type="multiline" rows={3} maxLength={280} showCharCount validate={failsOnBlur} validateOnBlur defaultValue="ab" /></div>
</section>
