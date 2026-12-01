import { useEffect, useRef, useState } from "react";
import type { ModelCatalogueItem, TreeReorderAuthority } from "@inflatable-cookie/poodle-core";

import { BlockEditor } from "../../packages/react/components/src/BlockEditor";
import { DockRegion } from "../../packages/react/components/src/DockRegion";
import { EditableList } from "../../packages/react/components/src/EditableList";
import { DragDropProvider } from "../../packages/react/components/src/drag-drop";
import { ModelCatalogueEditor } from "../../packages/react/components/src/ModelCatalogueEditor";
import { OrderBy } from "../../packages/react/components/src/OrderBy";
import { Tree } from "../../packages/react/components/src/Tree";
import type { EditorBlock, OrderByValue } from "../../packages/react/components/src/types";

function model(id: string, label: string): ModelCatalogueItem {
  return {
    id,
    label,
    providerLabel: null,
    description: null,
    badges: [],
    visible: true,
    isDisabled: false,
  };
}

const initialCatalogue = () => [
  model("alpha", "Alpha"),
  model("beta", "Beta"),
  model("gamma", "Gamma"),
];

export function ComponentsHarness() {
  // Deliberately colliding ids across two instances under ONE provider.
  const [catalogueA, setCatalogueA] = useState<Array<ModelCatalogueItem>>(initialCatalogue);
  const [catalogueB, setCatalogueB] = useState<Array<ModelCatalogueItem>>(initialCatalogue);
  const [orderA, setOrderA] = useState<Array<string>>([]);
  const [orderB, setOrderB] = useState<Array<string>>([]);
  const [orderACount, setOrderACount] = useState(0);
  const [hides, setHides] = useState<Array<string>>([]);
  const [pendingA, setPendingA] = useState(false);
  const [dragEnabledC, setDragEnabledC] = useState(true);
  const [catalogueC, setCatalogueC] = useState<Array<ModelCatalogueItem>>(() => [
    model("alpha", "Alpha"),
    { ...model("beta", "Beta"), isDisabled: true },
    model("gamma", "Gamma"),
  ]);
  const [orderC, setOrderC] = useState<Array<string>>([]);
  const [orderCCount, setOrderCCount] = useState(0);

  const [blocks, setBlocks] = useState<Array<EditorBlock>>([
    { id: "b1", type: "paragraph", content: "one", data: {} },
    { id: "b2", type: "paragraph", content: "two", data: {} },
    { id: "b3", type: "paragraph", content: "three", data: {} },
  ]);
  const [blockCount, setBlockCount] = useState(0);

  const [sort, setSort] = useState<OrderByValue>([
    { key: "title", direction: "asc" },
    { key: "updated", direction: "desc" },
    { key: "size", direction: "asc" },
  ]);
  const [sortCount, setSortCount] = useState(0);

  const [rows, setRows] = useState([
    { id: "r1", label: "One" },
    { id: "r2", label: "Two" },
    { id: "r3", label: "Three" },
  ]);
  const [rowCount, setRowCount] = useState(0);

  const treeNodes = [
    { value: "a.ts", label: "a.ts" },
    { value: "b.ts", label: "b.ts" },
    { value: "c.ts", label: "c.ts" },
  ];
  const selectNodes = [
    { value: "alpha", label: "Alpha selectable row label" },
    { value: "beta", label: "Beta selectable row label" },
    { value: "gamma", label: "Gamma selectable row label" },
  ];
  const [treeSelected, setTreeSelected] = useState<Array<string>>(["a.ts"]);
  const [treeDrops, setTreeDrops] = useState(0);
  const [treeMoving, setTreeMoving] = useState("");
  const [treeDest, setTreeDest] = useState("");
  const [selectSelected, setSelectSelected] = useState<Array<string>>([]);
  const [staticSelected, setStaticSelected] = useState<Array<string>>([]);
  const treeRefuseRef = useRef(false);
  const treeAuthority: TreeReorderAuthority = {
    projectMovingValues: (source, selected) =>
      selected.includes(source) && selected.length > 0 ? [...selected] : [source],
    canDrop: (candidate) =>
      treeRefuseRef.current
        ? { accepted: false, reason: "occupied" }
        : { accepted: true, intent: candidate.intent },
    onDrop: (candidate) => {
      setTreeMoving(candidate.subject.movingValues.join(","));
      const dest = candidate.intent.destination ?? {
        targetId: candidate.intent.targetId,
        position: candidate.intent.position,
      };
      setTreeDest(`${dest.targetId}:${dest.position}`);
      setTreeDrops((count) => count + 1);
      return { status: "committed" };
    },
  };

  useEffect(() => {
    (window as unknown as Record<string, unknown>).__reactFixture = {
      removeCatalogueItem(id: string) {
        setCatalogueA((current) => current.filter((item) => item.id !== id));
      },
      replaceCatalogue(ids: Array<string>) {
        setCatalogueA((current) =>
          ids.map((id) => current.find((item) => item.id === id)!).filter(Boolean),
        );
      },
      lockCatalogue() {
        setPendingA(true);
      },
      disableDragC() {
        setDragEnabledC(false);
      },
      replaceBlocks(ids: Array<string>) {
        setBlocks((current) =>
          ids.map((id) => current.find((entry) => entry.id === id)!).filter(Boolean),
        );
      },
      selectTree(values: Array<string>) {
        setTreeSelected(values);
      },
      refuseTree() {
        treeRefuseRef.current = true;
      },
    };
  }, []);

  return (
    <div id="react-root">
      <div
        id="react-probe"
        data-order-a={orderA.join(",")}
        data-order-b={orderB.join(",")}
        data-order-a-count={orderACount}
        data-hides={hides.join(",")}
        data-blocks={blocks.map((entry) => entry.id).join(",")}
        data-blocks-count={blockCount}
        data-sort={sort.map((entry) => entry.key).join(",")}
        data-sort-count={sortCount}
        data-rows={rows.map((row) => row.id).join(",")}
        data-rows-count={rowCount}
        data-order-c={orderC.join(",")}
        data-order-c-count={orderCCount}
        data-tree-drops={treeDrops}
        data-tree-moving={treeMoving}
        data-tree-dest={treeDest}
        data-tree-select={selectSelected.join(",")}
        data-tree-static-select={staticSelected.join(",")}
      />

      <div
        id="react-dock"
        style={{
          width: 280,
          height: 160,
          ["--poodle-radius-surface" as string]: "12px",
          ["--poodle-radius-control" as string]: "4px",
          ["--poodle-border-width-focus" as string]: "2px",
          ["--poodle-color-accent-focusRing" as string]: "rgb(0, 0, 255)",
        }}
      >
        <DockRegion
          edge="left"
          items={[
            { value: "explorer", label: "Explorer" },
            { value: "search", label: "Search" },
          ]}
          value="explorer"
        />
      </div>

      {/* One provider, two catalogues, the same three model ids. */}
      <DragDropProvider>
        <div id="react-mce-a">
          <ModelCatalogueEditor
            items={catalogueA}
            isPending={pendingA}
            onOrderChange={(ids) => {
              setOrderA(ids);
              setOrderACount((count) => count + 1);
              setCatalogueA((current) =>
                ids.map((id) => current.find((item) => item.id === id)!).filter(Boolean),
              );
            }}
            onVisibilityChange={(change) =>
              setHides((current) => [...current, `${change.id}:${change.visible}`])
            }
          />
        </div>
        <div id="react-mce-c">
          <ModelCatalogueEditor
            items={catalogueC}
            isDragEnabled={dragEnabledC}
            onOrderChange={(ids) => {
              setOrderC(ids);
              setOrderCCount((count) => count + 1);
              setCatalogueC((current) =>
                ids.map((id) => current.find((item) => item.id === id)!).filter(Boolean),
              );
            }}
          />
        </div>
        <div id="react-mce-b">
          <ModelCatalogueEditor items={catalogueB} onOrderChange={setOrderB} />
        </div>
      </DragDropProvider>

      <div id="react-blocks">
        <BlockEditor
          blocks={blocks}
          blockTypes={[{ type: "paragraph", label: "Paragraph" }]}
          onChange={(next) => {
            setBlocks(next);
            setBlockCount((count) => count + 1);
          }}
        />
      </div>

      {/* An EditableList owns its own provider; it is the web keyboard-pickup route. */}
      <div id="react-list">
        <EditableList
          items={rows}
          ariaLabel="Rows"
          reorderable
          onReorder={(next) => {
            setRows(next);
            setRowCount((count) => count + 1);
          }}
        />
      </div>

      {/* OrderBy inside an ambient provider: its panel is portalled out of that
          provider's root, so it must still reorder on its own controller. */}
      <DragDropProvider>
        <div id="react-order">
          <OrderBy
            fields={[
              { key: "title", label: "Title" },
              { key: "updated", label: "Updated" },
              { key: "size", label: "Size" },
            ]}
            value={sort}
            onChange={(next) => {
              setSort(next);
              setSortCount((count) => count + 1);
            }}
          />
        </div>
      </DragDropProvider>

      <div id="react-tree-auth">
        <Tree
          nodes={treeNodes}
          selectedValues={treeSelected}
          reorderable
          reorderAuthority={treeAuthority}
          ariaLabel="Authority tree"
        />
      </div>
      <div id="react-tree-select">
        <Tree
          nodes={selectNodes}
          selectedValues={selectSelected}
          reorderable
          onReorder={() => {}}
          onSelectionChange={setSelectSelected}
          ariaLabel="Reorderable selection tree"
        />
      </div>
      <div id="react-tree-static">
        <Tree
          nodes={selectNodes}
          selectedValues={staticSelected}
          onSelectionChange={setStaticSelected}
          ariaLabel="Static selection tree"
        />
      </div>
    </div>
  );
}
