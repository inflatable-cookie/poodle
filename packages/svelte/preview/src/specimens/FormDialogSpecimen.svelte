<script lang="ts">
  import { FormDialog } from "@inflatable-cookie/poodle-svelte";
  import { Button, TextInput, Field, Select, FormActions } from "@inflatable-cookie/poodle-svelte";
  import SpecimenGroup from "../components/SpecimenGroup.svelte";
  import SpecimenLayout from "../components/SpecimenLayout.svelte";

  let basicOpen: boolean | null = $state(null);
  let errorOpen: boolean | null = $state(null);
  let shellOpen: boolean | null = $state(null);
  let submitting = $state(false);
  let error: string | null = $state(null);
  let success: string | null = $state(null);
  let name = $state("");
  let role = $state("");
  let lastAction = $state("");
  let axisOpen: Record<string, boolean> = $state({});

  const roleOptions = [
    { value: "admin", label: "Admin" },
    { value: "editor", label: "Editor" },
    { value: "viewer", label: "Viewer" },
  ];

  function handleBasicSubmit(): void {
    submitting = true;
    setTimeout(() => {
      submitting = false;
      lastAction = `Created user: ${name} (${role || "viewer"})`;
      basicOpen = false;
      name = "";
      role = "";
    }, 1200);
  }

  function handleErrorSubmit(): void {
    submitting = true;
    setTimeout(() => {
      submitting = false;
      error = "A user with this email already exists.";
    }, 800);
  }

  function handleShellSubmit(): void {
    submitting = true;
    success = null;
    setTimeout(() => {
      submitting = false;
      success = "Settings saved successfully.";
    }, 800);
  }
</script>

<SpecimenLayout>
  <SpecimenGroup label="Basic form dialog">
    <div class="poodle-specimen__row">
      <Button variant="primary" onClick={() => (basicOpen = true)}>Add user</Button>
    </div>
    <FormDialog
      open={basicOpen}
      title="Add new user"
      description="Invite a user to this workspace."
      submitLabel="Add user"
      {submitting}
      onSubmit={handleBasicSubmit}
      onCancel={() => (basicOpen = false)}
      onOpenChange={(open) => (basicOpen = open ? true : null)}
    >
      <Field label="Full name" id="form-dialog-full-name">
        <TextInput bind:value={name} placeholder="Enter name" />
      </Field>
      <Field label="Role" id="form-dialog-role">
        <Select options={roleOptions} bind:value={role} placeholder="Select role" />
      </Field>
    </FormDialog>
  </SpecimenGroup>

  <SpecimenGroup label="With error state">
    <div class="poodle-specimen__row">
      <Button variant="secondary" onClick={() => { errorOpen = true; error = null; }}>Try with error</Button>
    </div>
    <FormDialog
      open={errorOpen}
      title="Create account"
      submitLabel="Create"
      {submitting}
      {error}
      onSubmit={handleErrorSubmit}
      onCancel={() => { errorOpen = false; error = null; }}
      onOpenChange={(open) => { if (!open) { errorOpen = null; error = null; } }}
    >
      <Field label="Email" id="form-dialog-email">
        <TextInput value="existing@example.com" placeholder="Enter email" />
      </Field>
    </FormDialog>
  </SpecimenGroup>

  <SpecimenGroup label="Shell mode with custom actions">
    <div class="poodle-specimen__row">
      <Button variant="ghost" onClick={() => { shellOpen = true; success = null; }}>Open settings shell</Button>
    </div>
    <FormDialog
      open={shellOpen}
      title="Edit workspace settings"
      subtitle="Update shared defaults for this workspace."
      width="40rem"
      {submitting}
      success={success}
      showDefaultActions={false}
      onCancel={() => { shellOpen = false; success = null; }}
      onOpenChange={(open) => { shellOpen = open ? true : null; }}
    >
      {#snippet body(submitting)}
        <Field label="Workspace name" id="form-dialog-workspace-name">
          <TextInput value="Northstar" disabled={submitting} />
        </Field>
        <Field label="Default role" id="form-dialog-default-role">
          <Select options={roleOptions} value="editor" disabled={submitting} />
        </Field>
      {/snippet}
      {#snippet actions(submitting)}
        <FormActions align="end">
          <Button variant="ghost" onClick={() => { shellOpen = false; success = null; }} disabled={submitting}>Cancel</Button>
          <Button variant="primary" onClick={handleShellSubmit} disabled={submitting}>
            {submitting ? "Saving..." : "Save changes"}
          </Button>
        </FormActions>
      {/snippet}
    </FormDialog>
  </SpecimenGroup>

  {#if lastAction}
    <SpecimenGroup label="Last action">
      <p>{lastAction}</p>
    </SpecimenGroup>
  {/if}

{#snippet sizes(size)}
  <Button variant="secondary" onClick={() => (axisOpen[`size-${size}`] = true)}>Open {size} dialog</Button>
  <FormDialog
    open={axisOpen[`size-${size}`] ?? false}
    onOpenChange={(v) => (axisOpen[`size-${size}`] = v)}
    title="Add new user"
    description="Invite a user to this workspace."
    submitLabel="Add user"
    {size}
    onSubmit={() => {}}
  >
    <Field label="Full name" id={`form-dialog-axis-name-${size}`}>
      <TextInput placeholder="Enter name" />
    </Field>
  </FormDialog>
{/snippet}

{#snippet densities(density)}
  <Button variant="secondary" onClick={() => (axisOpen[`density-${density}`] = true)}>Open {density} dialog</Button>
  <FormDialog
    open={axisOpen[`density-${density}`] ?? false}
    onOpenChange={(v) => (axisOpen[`density-${density}`] = v)}
    title="Add new user"
    description="Invite a user to this workspace."
    submitLabel="Add user"
    {density}
    onSubmit={() => {}}
  >
    <Field label="Full name" id={`form-dialog-axis-name-${density}`}>
      <TextInput placeholder="Enter name" />
    </Field>
  </FormDialog>
{/snippet}
</SpecimenLayout>

<style>
  .poodle-specimen__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  p {
    margin: 0;
  }
</style>
