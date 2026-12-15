import { test } from "node:test";
import assert from "node:assert/strict";
import { moveSelection } from "../src/selectionMovement.ts";
import { newHistory, recordEdit, undoEdit } from "../src/editHistory.ts";

test("move a phrase across adjacent words, retaining whitespace and reverse selection", () => {
  const body = "The  quick brown fox";
  const moved = moveSelection(body, 16, 5, "left", "backward");
  assert.equal(moved.ok, true, moved.message);
  assert.equal(moved.body, "quick brown  The fox");
  assert.equal(moved.body.slice(moved.start, moved.end), "quick brown");
  assert.equal(moved.direction, "backward");
  assert.equal(moveSelection(moved.body, moved.start, moved.end, "right").body, body);
  assert.equal(undoEdit(recordEdit(newHistory(body), moved.body)).present, body);
});

test("emoji and combining characters move intact", () => {
  const body = "one 👩‍💻 e\u0301";
  const end = body.indexOf(" e");
  const result = moveSelection(body, 4, end, "right");
  assert.equal(result.ok, true, result.message);
  assert.equal(result.body, "one e\u0301 👩‍💻");
  assert.equal(result.body.slice(result.start, result.end), "👩‍💻");
  assert.equal(moveSelection(body, 5, end, "right").ok, false);
});

test("logical lines move in either direction without changing line endings", () => {
  for (const nl of ["\n", "\r\n"]) {
    const body = ["first", "second", "third"].join(nl);
    const start = body.indexOf("second");
    const result = moveSelection(body, start, start + 6, "up");
    assert.equal(result.ok, true, result.message);
    assert.equal(result.body, ["second","first","third"].join(nl));
    assert.equal(moveSelection(result.body, result.start, result.end, "down").body, body);
  }
});

test("protected Markdown, partial words and unavailable neighbours are no-ops", () => {
  for (const [body,start,end,move] of [
    ["one two",0,3,"left"], ["one two",4,7,"right"], ["one two",1,3,"right"],
    ["**one** two",2,5,"right"], ["- one two",2,5,"right"],
    ["[one](atlas:page/2) two",1,4,"right"], ["one two",0,3,"down"],
    ["one two",0,0,"right"], ["one *",4,5,"left"],
  ]) assert.equal(moveSelection(body,start,end,move).ok,false,body);
});

test("keyboard movement is opt-in and preferences migrate safely", async () => {
  const { parsePreferences, resetPreferences } = await import("../src/workspace.ts");
  assert.equal(parsePreferences(null).keyboardProfile, "Standard");
  assert.equal(parsePreferences('{"keyboardProfile":"Movement"}').keyboardProfile, "Movement");
  assert.equal(parsePreferences('{"keyboardProfile":"unknown"}').keyboardProfile, "Standard");
  assert.equal(resetPreferences(parsePreferences('{"keyboardProfile":"Movement"}')).keyboardProfile, "Standard");
});
