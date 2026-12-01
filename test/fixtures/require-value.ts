/** Fail at the missing fixture value, before a later operation can obscure it. */
export function requireValue<T>(value: T, description: string): NonNullable<T> {
  if (value === undefined || value === null) {
    throw new Error(`Missing ${description}`);
  }
  return value;
}

function hasOwnKey<T extends object>(object: T, key: PropertyKey): key is keyof T {
  return Object.hasOwn(object, key);
}

/** Look up a runtime key while retaining the declared keys of the fixture. */
export function findOwn<T extends object>(object: T, key: PropertyKey): T[keyof T] | undefined {
  return hasOwnKey(object, key) ? object[key] : undefined;
}
