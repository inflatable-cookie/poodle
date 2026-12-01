/** Read the GPUI version selected by the preview crate's Cargo.lock. */
export function gpuiVersionFromCargoLock(lockfile: string): string {
  const entries = lockfile.split("[[package]]").filter((entry) =>
    entry.split(/\r?\n/).some((line) => line === 'name = "gpui-unofficial"'),
  );
  if (entries.length !== 1) {
    throw new Error(`expected one gpui-unofficial lock entry, found ${entries.length}`);
  }

  const [entry] = entries;
  if (entry === undefined) {
    throw new Error("gpui-unofficial lock entry is missing");
  }

  const versionLine = entry.split(/\r?\n/).find((line) => line.startsWith("version = "));
  const version = versionLine?.match(/^version = "([^"]+)"$/)?.[1];
  if (version === undefined) {
    throw new Error("gpui-unofficial lock entry has no valid version");
  }

  return version;
}
