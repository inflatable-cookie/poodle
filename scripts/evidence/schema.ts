// oxlint-disable-next-line quality/no-unsafe-dictionary-type -- Field validators narrow values from unparsed input.
export type JsonObject = Record<string, unknown>;

export function assert(condition: unknown, message: string, errors: Array<string>): void {
  if (!condition) {
    errors.push(message);
  }
}

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function assertExactObject(
  value: unknown,
  label: string,
  required: ReadonlyArray<string>,
  optional: ReadonlyArray<string>,
  errors: Array<string>,
): value is JsonObject {
  if (!isJsonObject(value)) {
    errors.push(`${label} must be an object`);
    return false;
  }
  const initialErrorCount = errors.length;
  const allowed = new Set([...required, ...optional]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      errors.push(`${label} has unexpected property ${key}`);
    }
  }
  for (const key of required) {
    if (!Object.hasOwn(value, key)) {
      errors.push(`${label} is missing required property ${key}`);
    }
  }
  return errors.length === initialErrorCount;
}

export function assertArray(
  value: unknown,
  label: string,
  errors: Array<string>,
): value is Array<unknown> {
  if (!Array.isArray(value)) {
    errors.push(`${label} must be an array`);
    return false;
  }
  return true;
}
