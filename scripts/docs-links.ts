import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { marked } from "marked";
import { CHANGELOG_PATH, changelogLinkLine } from "./release-versioning";

function markdownFiles(directory: string, archive: string): Array<string> {
  return readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory() && path !== archive) {
        return markdownFiles(path, archive);
      }
      return entry.isFile() && entry.name.endsWith(".md") ? [path] : [];
    })
    .sort();
}

/**
 * Every released changelog section needs its reference link to the matching
 * release note, so a missing link fails here instead of at the certificate
 * gate after the freeze is proved. Roots without a changelog skip this.
 */
function changelogLinkErrors(root: string): Array<string> {
  const changelogPath = join(root, CHANGELOG_PATH);
  if (!existsSync(changelogPath)) {
    return [];
  }
  const text = readFileSync(changelogPath, "utf8");
  const targetsByLabel = new Map<string, Array<string>>();
  for (const match of text.matchAll(/^\[([^\]]+)\]:[ \t]+(\S+)[ \t]*$/gm)) {
    const [, label, target] = match;
    if (label === undefined || target === undefined) {
      continue;
    }
    targetsByLabel.set(label, [...(targetsByLabel.get(label) ?? []), target]);
  }
  const errors: Array<string> = [];
  for (const match of text.matchAll(/^## \[([^\]]+)\]/gm)) {
    const version = match[1];
    if (version === undefined || version === "Unreleased") {
      continue;
    }
    const expected = changelogLinkLine(version);
    const expectedTarget = `docs/release-notes/${version}.md`;
    const targets = targetsByLabel.get(version) ?? [];
    if (targets.length === 0) {
      errors.push(`${CHANGELOG_PATH} release ${version} has no changelog link: ${expected}`);
    } else if (!targets.includes(expectedTarget)) {
      errors.push(
        `${CHANGELOG_PATH} release ${version} changelog link must be ${expected}, found [${version}]: ${targets[0]}`,
      );
    }
  }
  return errors;
}

export function docsLinkErrors(root: string): Array<string> {
  const docs = resolve(root, "docs");
  const knowledge = join(docs, "knowledge");
  const specs = join(knowledge, "specs");
  const archive = join(specs, "archive");
  const knowledgePages = new Set(markdownFiles(knowledge, archive));
  const pages = [
    join(docs, "README.md"),
    ...knowledgePages,
    ...markdownFiles(join(docs, "contracts"), archive),
    ...markdownFiles(join(docs, "guides"), archive),
  ];
  const links = new Map<string, Array<string>>();
  const errors: Array<string> = [];

  for (const page of pages) {
    const targets: Array<string> = [];
    const source = relative(root, page);
    void marked.walkTokens(marked.lexer(readFileSync(page, "utf8")), (token) => {
      if (token.type !== "link" && token.type !== "image") {
        return;
      }
      const href: unknown = token.href;
      if (typeof href !== "string" || /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(href)) {
        return;
      }
      const [path] = href.split(/[?#]/, 1);
      if (!path) {
        return;
      }

      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(path);
      } catch {
        errors.push(`${source} has an invalid relative target: ${href}`);
        return;
      }

      const target = resolve(dirname(page), decodedPath);
      const repoPath = relative(root, target);
      if (repoPath === ".." || repoPath.startsWith(`..${sep}`) || !existsSync(target)) {
        errors.push(`${source} links to missing local target ${href}`);
      } else if (token.type === "link") {
        targets.push(target);
      }
    });
    links.set(page, targets);
  }

  const index = join(knowledge, "README.md");
  const reachable = new Set([index]);
  // Newly discovered pages extend the traversal in insertion order.
  for (const page of reachable) {
    for (const target of links.get(page) ?? []) {
      if (knowledgePages.has(target)) {
        reachable.add(target);
      }
      const readme = join(target, "README.md");
      if (knowledgePages.has(readme)) {
        reachable.add(readme);
      }
    }
  }
  for (const page of knowledgePages) {
    if (dirname(page) === specs && /^\d+-/.test(relative(specs, page)) && !reachable.has(page)) {
      errors.push(`${relative(root, page)} is unreachable from ${relative(root, index)}`);
    }
  }
  errors.push(...changelogLinkErrors(root));

  return errors;
}

if (import.meta.main) {
  const errors = docsLinkErrors(resolve(import.meta.dir, ".."));
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  }
}
