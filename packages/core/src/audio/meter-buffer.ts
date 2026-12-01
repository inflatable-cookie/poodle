// Meter slots and draw rows are checked against the shared buffer capacity before use.
export function meterBufferValue(
  buffer: Float32Array | Float64Array | Int32Array | Uint8Array,
  index: number,
): number {
  // oxlint-disable-next-line typescript/no-non-null-assertion -- These hot loops share preallocated, in-bounds indices across buffers.
  return buffer[index]!;
}
