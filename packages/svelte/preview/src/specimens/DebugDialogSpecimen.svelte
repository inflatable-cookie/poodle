<script lang="ts">
  import { DebugDialog } from "@inflatable-cookie/poodle-svelte";
  import SpecimenGroup from "../components/SpecimenGroup.svelte";

  const value = {
    id: "asset_42",
    status: "ready",
    checks: ["metadata", "thumbnail", "permissions"],
  };
</script>

<div class="poodle-specimen">
  <SpecimenGroup label="With debug value">
    <div class="poodle-specimen__row">
      <DebugDialog {value} title="Asset payload" triggerLabel="Inspect payload" />
    </div>
  </SpecimenGroup>

  <SpecimenGroup label="Custom trigger">
    <div class="poodle-specimen__row">
      <DebugDialog
        value={value}
        title="Compact payload"
        triggerLabel="Debug"
        triggerVariant="secondary"
        triggerSize="xs"
        maxHeight="18rem"
      />
    </div>
  </SpecimenGroup>

  <SpecimenGroup label="Hidden when null">
    <DebugDialog value={null} />
  </SpecimenGroup>
</div>

<style>
  .poodle-specimen {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .poodle-specimen__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
</style>
