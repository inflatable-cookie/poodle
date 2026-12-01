interface ComponentFixture {
  removeCatalogueItem(id: string): void;
  replaceCatalogue(ids: Array<string>): void;
  lockCatalogue(): void;
  disableDragC(): void;
  replaceBlocks(ids: Array<string>): void;
  selectTree(values: Array<string>): void;
  refuseTree(): void;
}

declare global {
  interface Window {
    __reactFixture?: ComponentFixture;
    __svelteFixture?: ComponentFixture;
    __poodlePointerId?: number | null;
  }
}

export {};
