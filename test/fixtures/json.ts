// oxlint-disable-next-line quality/no-unsafe-dictionary-type -- Each boundary reader validates the fields it consumes.
export type UnparsedObject = Record<string, unknown>;

export function isUnparsedObject(value: unknown): value is UnparsedObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseObject(text: string, description: string): UnparsedObject {
  return requireObject(JSON.parse(text), description);
}

export function requireObject(value: unknown, description: string): UnparsedObject {
  if (!isUnparsedObject(value)) {
    throw new Error(`Expected an object for ${description}`);
  }
  return value;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
