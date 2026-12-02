type HeadingBody = { heading: string; body: string };

export function headingBody(markdown: string, start: RegExp): HeadingBody {
  const lines = markdown.split("\n");
  const index = lines.findIndex((line) => start.test(line));
  const headingLine = index >= 0 ? lines[index] : undefined;
  if (headingLine === undefined) {
    return { heading: "", body: "" };
  }
  const level = (headingLine.match(/^(#+)/)?.[1] ?? "#").length;
  let end = lines.length;
  for (let i = index + 1; i < lines.length; i++) {
    const match = lines[i]?.match(/^(#+)\s/);
    if (match?.[1] !== undefined && match[1].length <= level) {
      end = i;
      break;
    }
  }
  return {
    heading: headingLine.replace(/^#+\s*/, "").trim(),
    body: lines.slice(index + 1, end).join("\n"),
  };
}

export function parseTable(markdown: string, heading: string): Array<Array<string>> {
  const headingIndex = markdown.indexOf(heading);
  if (headingIndex < 0) {
    throw new Error(`Missing ledger section ${heading}.`);
  }
  const lines = markdown.slice(headingIndex).split(/\r?\n/);
  const headerIndex = lines.findIndex((line) => line.startsWith("| "));
  if (headerIndex < 0) {
    throw new Error(`Missing table under ${heading}.`);
  }

  const rows: Array<Array<string>> = [];
  for (const line of lines.slice(headerIndex)) {
    if (!line.startsWith("| ")) {
      if (rows.length > 0) {
        break;
      }
      continue;
    }
    if (/^\|\s*-+/.test(line)) {
      continue;
    }
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((value) => value.trim());
    if (cells.length > 0) {
      rows.push(cells);
    }
  }
  return rows;
}

export function pathRef(relativePath: string, fragment?: string): string {
  return `\`${relativePath}${fragment === undefined ? "" : `#${fragment}`}\``;
}

export function tableRow(cells: ReadonlyArray<string | number | undefined>): string {
  return `| ${cells.join(" | ")} |`;
}

export function tableHeader(columns: ReadonlyArray<string>): string {
  return [tableRow(columns), tableRow(columns.map(() => "---"))].join("\n");
}
