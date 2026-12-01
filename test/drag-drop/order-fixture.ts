export function orderFixtureItems<T extends { id: string }>(
  items: ReadonlyArray<T>,
  ids: ReadonlyArray<string>,
): Array<T> {
  return ids.flatMap((id) => {
    const item = items.find((entry) => entry.id === id);
    return item === undefined ? [] : [item];
  });
}
