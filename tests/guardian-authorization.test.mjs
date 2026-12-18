import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null, ws: false }, appType: "custom" });
after(() => vite.close());
const { mayContinue } = await vite.ssrLoadModule("/src/guardianAuthorization.ts");

function fixture() {
  const token = Symbol("request");
  const saved = { id: 42, revision: 3, title: "Page", body: "Saved text", notebookId: null, updatedAt: "" };
  const receipt = { token, id: saved.id, revision: saved.revision, title: saved.title, body: saved.body };
  const state = { token, active: true, ready: true, busy: false, locked: false, composing: false, dirty: false, inputSettled: true, saved, title: saved.title, body: saved.body };
  return { receipt, state };
}

test("Guardian authorizes the exact settled saved revision", () => {
  const { receipt, state } = fixture();
  assert.equal(mayContinue(receipt, state), true);
});

for (const [field, value] of [
  ["active", false], ["ready", false], ["busy", true], ["locked", true],
  ["composing", true], ["dirty", true], ["inputSettled", false],
  ["token", Symbol("other request")], ["saved", null],
  ["title", "New title"], ["body", "New text"],
]) {
  test("Guardian blocks continuation when " + field + " differs", () => {
    const { receipt, state } = fixture();
    assert.equal(mayContinue(receipt, { ...state, [field]: value }), false);
  });
}

for (const [field, value] of [["id", 43], ["revision", 4], ["title", "Other"], ["body", "Other"]]) {
  test("Guardian blocks a different saved " + field, () => {
    const { receipt, state } = fixture();
    assert.equal(mayContinue(receipt, { ...state, saved: { ...state.saved, [field]: value } }), false);
  });
}

test("Guardian rejects invalid receipt identity even if state agrees", () => {
  const { receipt, state } = fixture();
  assert.equal(mayContinue({ ...receipt, id: 0 }, { ...state, saved: { ...state.saved, id: 0 } }), false);
});
