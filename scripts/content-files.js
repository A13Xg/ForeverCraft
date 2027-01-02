// Reads and writes the content files. The review record is part of the content, and is kept in git.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { emptyReview } from "../src/core/content.js";

export const DATA_DIR = resolve(fileURLToPath(new URL("..", import.meta.url)), "src/data");
export const ENV_FILE = resolve(DATA_DIR, "../../.env"); // settings and keys, never in git
const WIDTH = 100; // Prettier's printWidth
const FILES = {
  items: "items/starter.json",
  recipes: "recipes/starter.json",
  clashes: "review/clashes.json",
  none: "review/no-result.json",
  suggestions: "review/suggestions.json",
  denied: "review/auto-denied.json",
};

// JSON the way Prettier formats it: a list of strings goes on one line when it fits.
export function formatJson(records) {
  const list = /^( *"[^"]+": )\[\s+("(?:[^"\\]|\\.)*"(?:,\s+"(?:[^"\\]|\\.)*")*)\s+\](,?)$/gm;
  const text = JSON.stringify(records, null, 2).replace(list, (whole, key, body, comma) => {
    const line = `${key}[${body.replace(/,\s+(?=")/g, ", ")}]${comma}`;
    return line.length <= WIDTH ? line : whole;
  });
  return `${text}\n`;
}

const mapFiles = (run) =>
  Object.fromEntries(Object.entries(FILES).map(([kind, file]) => [kind, run(kind, file)]));

// The text of each file. A missing review file reads as an empty one.
export function readTexts(dataDir) {
  const empty = emptyReview();
  return mapFiles((kind, file) => {
    const path = join(dataDir, file);
    return kind in empty && !existsSync(path)
      ? formatJson(empty[kind])
      : readFileSync(path, "utf8");
  });
}

export const parseTexts = (texts) => mapFiles((kind) => JSON.parse(texts[kind]));
export const formatContent = (content) => mapFiles((kind) => formatJson(content[kind]));

// Writes every file next to its target first, so a failed write leaves the old ones whole.
export function writeTexts(dataDir, texts) {
  const paths = Object.values(mapFiles((kind, file) => [join(dataDir, file), texts[kind]]));
  for (const [path, text] of paths) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(`${path}.tmp`, text);
  }
  for (const [path] of paths) renameSync(`${path}.tmp`, path);
}
