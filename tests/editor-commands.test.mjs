import { test } from "node:test";
import assert from "node:assert/strict";
import { editorCommands, toolbarPresets, parseToolbar, reorderPin } from "../src/editorCommands.ts";
import { parsePreferences, resetPreferences } from "../src/workspace.ts";

test("old preferences retain the existing quick formatting commands", () => {
  assert.deepEqual(parsePreferences("{}").toolbarPins, toolbarPresets.General);
  assert.deepEqual(parseToolbar(null), toolbarPresets.General);
  assert.deepEqual(parseToolbar([]), []);
});
test("pin preferences discard unknown or duplicate commands and retain order", () => {
  const toolbarPins = ["table", "bold", "table", "__proto__", "constructor", null, 1, "unknown"];
  assert.deepEqual(parsePreferences(JSON.stringify({toolbarPins})).toolbarPins, ["table","bold"]);
  assert.deepEqual(resetPreferences(parsePreferences(JSON.stringify({toolbarPins}))).toolbarPins, toolbarPresets.General);
});
test("each preset references only implemented commands without duplication", () => {
  for (const pins of Object.values(toolbarPresets)) {
    assert.equal(new Set(pins).size, pins.length);
    assert.ok(pins.every(id => Object.hasOwn(editorCommands,id)));
  }
});
test("pin reordering never mutates the source or wraps beyond its boundary", () => {
  const pins = ["bold","italic","table"];
  assert.deepEqual(reorderPin(pins,"table",-1), ["bold","table","italic"]);
  assert.deepEqual(reorderPin(pins,"bold",-1), pins);
  assert.deepEqual(reorderPin(pins,"table",1), pins);
  assert.deepEqual(reorderPin(pins,"quote",1), pins);
  assert.deepEqual(pins,["bold","italic","table"]);
});

test("context commands are independent of pins and hide inline styles at a caret", async () => {
  const { contextCommandIds, commandIds } = await import("../src/editorCommands.ts");
  assert.deepEqual(contextCommandIds(true),commandIds);
  assert.deepEqual(contextCommandIds(false),["list","numbered","quote","checklist","table"]);
});
