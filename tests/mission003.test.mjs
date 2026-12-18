import { test } from "node:test";
import assert from "node:assert/strict";
import { newHistory, recordEdit, undoEdit, redoEdit } from "../src/editHistory.ts";
import { findText, replaceText } from "../src/textSearch.ts";
import { parsePreferences, defaultPreferences, resetPreferences } from "../src/workspace.ts";
import { formatFontColour, formatFontSize } from "../src/fontSize.ts";
import { pageFacts } from "../src/connectionsModel.ts";
import { previewOptions } from "../src/markdownPreview.ts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
test("new settings migrate safely, validate inputs and preserve identity on reset", () => {
  const prefs = parsePreferences(JSON.stringify({ theme: "Parchment", writingFont: "Serif", lineSpacing: "Spacious", startupView: "Resume", lastPageId: 12, spellcheck: false, nickname: "Leon", favourites: [12], reducedMotion: true }));
  assert.equal(prefs.theme, "Parchment");
  assert.equal(prefs.writingFont, "Serif");
  assert.equal(prefs.lastPageId, 12);
  assert.equal(prefs.spellcheck, false);
  assert.deepEqual(resetPreferences(prefs), { ...defaultPreferences, nickname: "Leon", favourites: [12], lastPageId: 12 });
  assert.deepEqual(parsePreferences(JSON.stringify({ theme: "bad", startupView: "bad", lastPageId: -3, spellcheck: "false" })), defaultPreferences);
});
test("find wraps around and replacement is literal, including dollar signs and Unicode", () => {
  assert.equal(findText("one two one", "one", 1), 8);
  assert.equal(findText("one two one", "one", 11), 0);
  assert.equal(findText("a", "", 0), -1);
  assert.deepEqual(replaceText("a 🌍 a", "a", "$&", 0, true), { body: "$& 🌍 $&", count: 2, end: 0 });
  assert.equal(replaceText("a a", "a", "b", 2).body, "a b");
});
test("draft undo and redo track formatting, typing and replacement, and branch safely", () => {
  let h = newHistory("A");
  h = recordEdit(h, "AB");
  h = recordEdit(h, "**AB**");
  h = undoEdit(h);
  assert.equal(h.present, "AB");
  assert.equal(redoEdit(h).present, "**AB**");
  h = recordEdit(h, "ABC");
  assert.equal(redoEdit(h).present, "ABC");
  for (let i = 0; i < 100; i++) h = recordEdit(h, String(i));
  assert.ok(h.past.length <= 80);
});
test("selected colour composes with size and preserves word count, safely", () => {
  const sized = formatFontSize("hello world", 6, 11, 24).selection;
  const coloured = formatFontColour(sized.body, sized.start, sized.end, "Mint").selection;
  const rendered = renderToStaticMarkup(createElement(Markdown, { ...previewOptions, children: coloured.body }));
  assert.match(rendered, /font-size:2rem/);
  assert.match(rendered, /color:var\(--ink-mint, #c8e8bd\)/);
  assert.equal(pageFacts(coloured.body, []).words, 2);
  assert.equal(formatFontColour(coloured.body, coloured.start, coloured.end, "default").selection.body, sized.body);
  assert.equal(formatFontColour("word", 0, 4, "url(x)").ok, false);
  const malicious = renderToStaticMarkup(createElement(Markdown, { ...previewOptions, children: '<span style="color: red; background: url(https://example.com)">Unsafe</span>' }));
  assert.doesNotMatch(malicious, /style=|url\(/);
});

test("Discovery excerpt matches literal punctuation and case-insensitively", async () => {
  const { matchExcerpt } = await import("../src/textSearch.ts");
  assert.deepEqual(matchExcerpt("One [heading] 🌍", "[HEADING]"), { before: "One ", match: "[heading]", after: " 🌍" });
  assert.equal(matchExcerpt("One", "["), null);
  assert.equal(matchExcerpt("One", ""), null);
  const long = matchExcerpt("x".repeat(100) + "target" + "y".repeat(100), "target");
  assert.ok(long.before.startsWith("…") && long.after.endsWith("…"));
});

test("saving an active page retains body undo and redo across the saved baseline", () => {
  let history = newHistory("Original");
  history = recordEdit(history, "Original\n\nDuplicate");
  const savedBody = history.present;
  history = undoEdit(history);
  assert.equal(history.present, "Original");
  assert.notEqual(history.present, savedBody);
  history = redoEdit(history);
  assert.equal(history.present, savedBody);
  // Resaving an undo establishes a new baseline without deleting redo.
  history = undoEdit(history);
  const resavedBody = history.present;
  assert.notEqual(redoEdit(history).present, resavedBody);
  // Opening a different document must never inherit the prior page's history.
  assert.equal(newHistory("Other page").past.length, 0);
});
test("save acknowledgement does not reset the active document body history", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../src/PageEditor.tsx", import.meta.url), "utf8");
  const save = source.slice(source.indexOf("  function save() {"), source.indexOf("  async function refreshNotebooks()"));
  assert.match(save, /commit: \(\) => documents\.save\(next, generation\.current\)/);
  assert.match(save, /setSaved\(result\)/);
  assert.doesNotMatch(save, /\b(?:load|resetBody|setEditHistory|newHistory)\(/);
  assert.match(save, /acknowledge: result => \{[\s\S]*?setSaved\(result\)/);
  const coordinator = readFileSync(new URL("../src/guardianSave.ts", import.meta.url), "utf8");
  assert.ok(coordinator.indexOf("await steps.commit()") >= 0);
  assert.ok(coordinator.indexOf("await steps.commit()") < coordinator.indexOf("steps.acknowledge(result)"));
});
