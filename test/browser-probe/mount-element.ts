export function requireMountElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (element === null) {
    throw new Error(`Browser fixture is missing its #${id} mount element`);
  }
  return element;
}
