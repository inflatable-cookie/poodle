export function isDomInstance<T>(
  value: unknown,
  constructor: new (...args: Array<never>) => T,
): value is T {
  // oxlint-disable-next-line @nkzw/no-instanceof -- Browser events and elements are nominal DOM types.
  return value instanceof constructor;
}
