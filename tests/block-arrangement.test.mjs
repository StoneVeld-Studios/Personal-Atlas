import { test } from "node:test";
import assert from "node:assert/strict";
import { rearrangeBlock, visualBlocks } from "../src/markdownModel.ts";
import { newHistory, recordEdit, undoEdit, redoEdit } from "../src/editHistory.ts";
import { pageFacts } from "../src/connectionsModel.ts";

const act = (body, index, action) => rearrangeBlock(body, visualBlocks(body)[index], action);
const selected = result => result.body.slice(result.range.start, result.range.end);

test("move exact blocks in either direction, preserving surrounding whitespace", () => {
  const body = "# Title\r\n\r\nFirst **paragraph**\r\n\r\n\r\nSecond 🌍\r\n\r\n# End\r\n";
  const up = act(body, 2, "up");
  assert.equal(up.ok, true);
  assert.equal(up.body, "# Title\r\n\r\nSecond 🌍\r\n\r\n\r\nFirst **paragraph**\r\n\r\n# End\r\n");
  assert.equal(selected(up), "Second 🌍");
  const down = rearrangeBlock(up.body, up.range, "down");
  assert.equal(down.ok, true);
  assert.equal(down.body, body);
  assert.equal(selected(down), "Second 🌍");
});

test("duplicate a paragraph, select its copy, keep the original link and one undo step", () => {
  const body = "# Writing\r\n\r\nRead [Notes](atlas:page/1).\r\n\r\nFinal";
  const result = act(body, 1, "duplicate");
  assert.equal(result.ok, true);
  assert.equal(result.body, "# Writing\r\n\r\nRead [Notes](atlas:page/1).\r\n\r\nRead [Notes](atlas:page/1).\r\n\r\nFinal");
  assert.equal(result.range.start, result.body.lastIndexOf("Read"));
  assert.equal(selected(result), "Read [Notes](atlas:page/1).");
  assert.deepEqual(pageFacts(result.body, [{id:1,title:"Notes"}]).targets, [1]);
  const history = recordEdit(newHistory(body), result.body);
  const undone = undoEdit(history);
  assert.equal(undone.present, body);
  assert.equal(redoEdit(undone).present, result.body);
});

test("copy last block without adding a trailing newline; retain code and table structure", () => {
  const body = "# Title\n\n```js\nconst x = 1;\n```\n\n| A | B |\n| --- | --- |\n| 1 | 2 |";
  const result = act(body, 2, "duplicate");
  assert.equal(result.ok, true);
  assert.equal(result.body, body + "\n\n" + selected(result));
  assert.deepEqual(visualBlocks(result.body).map(x => x.label), ["Heading", "Code", "Table", "Table"]);
  assert.equal(act(body, 1, "up").ok, true);
});

test("reject stale ranges, unsupported reference definitions, indentation and boundaries", () => {
  const body = "First\n\n[ref]: Notes.md\n\nSecond";
  assert.equal(act("Same\n\nSame", 0, "down").ok, false);
  assert.equal(act(body, 0, "up").ok, false);
  assert.equal(act(body, 2, "down").ok, false);
  assert.equal(act(body, 1, "duplicate").ok, false);
  assert.equal(act(body, 0, "down").ok, false);
  assert.equal(rearrangeBlock(body, {start:0,end:2}, "duplicate").ok, false);
  assert.equal(act("  Indented paragraph\n\nNext", 0, "down").ok, false);
  const nested = "> [ref]: Notes.md\n\n[Ref][ref]";
  assert.equal(act(nested, 0, "duplicate").ok, false);
  assert.equal(act(nested, 1, "up").ok, false);
});

test("do not merge Markdown lists, consume following text, or alter block types", () => {
  assert.equal(act("- One\n- Two", 0, "duplicate").ok, false);
  assert.equal(act("```js\nUnclosed code", 0, "duplicate").ok, false);
  const body = "First\n# Heading\nSecond";
  assert.equal(act(body, 1, "up").ok, false); // adjacent paragraphs would merge
  assert.equal(act(body, 1, "down").ok, false);
});
