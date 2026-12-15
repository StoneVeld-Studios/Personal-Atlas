import { test } from "node:test";
import assert from "node:assert/strict";
import { textSizes } from "../src/workspace.ts";
import { settingGroups, searchSettings } from "../src/settingsModel.ts";
import { readFile } from "node:fs/promises";

const ids = query => searchSettings(query).flatMap(group => group.items.map(item => item.id));

test("settings catalogue exposes each option once, including workspace zoom", () => {
  const all = ids("");
  assert.equal(new Set(all).size, all.length);
  assert.equal(all.filter(id => id === "textSize").length, 1);
  assert.equal(settingGroups.length, 8);
  assert.deepEqual(ids("   "), all);
});
test("settings search matches labels, categories, synonyms and option values", () => {
  assert.deepEqual(ids(" FoNt "), ["writingFont", "textSize"]);
  assert.ok(ids("BACKUP").includes("storage"));
  assert.ok(ids("Parchment").includes("theme"));
  for (const size of textSizes) assert.ok(ids(size + "%").includes("textSize"));
  assert.ok(ids("appearance colour").includes("theme"));
  assert.ok(ids("focus").includes("shortcuts"));
  assert.ok(ids("réset defaults").includes("reset"));
  assert.deepEqual(ids("writing & editing"), ["showLineNumbers", "highlightCurrentLine", "showLineChanges", "toolbarPins", "writingFont", "lineSpacing", "pageWidth", "editorView", "spellcheck", "preserveLines"]);
  assert.deepEqual(ids("customize toolbar"), ["toolbarPins"]);
  assert.deepEqual(ids("not a setting"), []);
  assert.deepEqual(ids(".*"), []);
});
test("Gateway keeps entry outside the scrollable panel and uses an adaptive layout", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
  const settings = await readFile(new URL("../src/Settings.tsx", import.meta.url), "utf8");
  assert.match(app, /<Settings[\s\S]*?\/>\s*<footer className="gateway-footer">[\s\S]*?Enter workspace/);
  assert.match(css, /\.gateway\s*\{[^}]*grid-template-rows:\s*auto minmax\(0, 1fr\) auto/);
  assert.match(css, /\.settings-categories\s*\{[^}]*overflow:\s*auto/);
  assert.match(css, /data-text-size="200"\] \.settings-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(settings, /confirmReset \? .*Confirm reset/s);
  assert.match(settings, /role="status"/);
});

test("every selectable nondefault workspace scale has a matching root CSS rule", async () => {
  const css = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
  for (const size of textSizes.filter(size => size !== "100")) {
    assert.ok(css.includes(`:root[data-text-size="${size}"] { font-size: ${size}%; }`), `Missing CSS scale ${size}%`);
  }
});
