import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

test("TypeScript module stems are unique on case-insensitive filesystems", () => {
  const root = fileURLToPath(new URL("../src/", import.meta.url));
  const seen = new Map();
  function walk(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.tsx?$/i.test(entry.name)) {
        const name = relative(root, path).replaceAll("\\", "/");
        const stem = name.replace(/\.tsx?$/i, "").toLowerCase();
        assert.ok(!seen.has(stem), `Ambiguous module paths: ${seen.get(stem)} and ${name}`);
        seen.set(stem, name);
      }
    }
  }
  walk(root);
});
