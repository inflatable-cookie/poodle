<script lang="ts">
  import { AudioMeter, MeterSurface, type MeterBus, type MeterSurfacePainter } from "@inflatable-cookie/poodle-svelte";

  let { bus, painter }: { bus: MeterBus; painter: MeterSurfacePainter } = $props();
</script>

<MeterSurface {bus} {painter}>
  <AudioMeter surface={bus} channel="packed-channel" ariaLabel="Packed channel" segments={12} />
</MeterSurface>
