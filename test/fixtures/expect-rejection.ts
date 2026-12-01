import { expect } from "bun:test";

export async function expectRejection(
  operation: PromiseLike<unknown>,
  expected: string | RegExp,
  label?: string,
): Promise<void> {
  // Bun's matcher typings describe the sync case. The rejects chain waits
  // at runtime, so keep that wait even where the matcher is typed as void.
  await Promise.resolve(expect(operation, label).rejects.toThrow(expected));
}
