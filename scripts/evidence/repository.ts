import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dir, "../..");

export function sha256Hex(text: string | Uint8Array): string {
  return createHash("sha256").update(text).digest("hex");
}

export function read(root: string, relativePath: string): string {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

export function readJson<T>(root: string, relativePath: string, parse: (value: unknown) => T): T {
  const raw: unknown = JSON.parse(read(root, relativePath));
  return parse(raw);
}

export function exists(root: string, relativePath: string): boolean {
  return fs.existsSync(path.join(root, relativePath));
}

export function writeFile(root: string, relativePath: string, content: string): void {
  const absolute = path.join(root, relativePath);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content);
}
