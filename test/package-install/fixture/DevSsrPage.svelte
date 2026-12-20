<script>
  import { Button, DataTable, IconProvider, Surface } from "@inflatable-cookie/poodle-svelte";

  let clicked = $state(false);
</script>

<main>
  <Button onClick={() => (clicked = true)}>
    <span>{clicked ? "Button clicked" : "Button element"}</span>
  </Button>
  <Surface>
    <p>Paragraph</p>
    <ul><li>List item</li></ul>
  </Surface>
  <table>
    <tbody>
      <tr><IconProvider><td>Table cell</td></IconProvider></tr>
    </tbody>
  </table>
  <DataTable
    columns={[{ id: "name", label: "Name" }]}
    rows={[{ id: "row", cells: { name: "Example" } }]}
  >
    {#snippet cell()}<p>Custom table cell content</p>{/snippet}
  </DataTable>
</main>
