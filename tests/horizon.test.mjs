import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null, ws: false }, appType: "custom" });
after(() => vite.close());
const { horizonView, decidePageIntent } = await vite.ssrLoadModule("/src/horizonModel.ts");

test("Horizon derives live notebook counts and six recent pages without altering storage", () => {
  const pages = Array.from({ length: 8 }, (_, i) => ({
    id: 8 - i, title: `Page ${8 - i}`, notebookId: i === 0 ? null : 10,
    updatedAt: `2026-12-0${8 - i}T12:00:00Z`,
  }));
  const notebooks = [{ id: 10, name: "Notes", pageCount: 99 }, { id: 20, name: "Empty", pageCount: 99 }];
  const view = horizonView({ pages, notebooks });
  assert.equal(view.pageCount, 8);
  assert.equal(view.notebookCount, 2);
  assert.equal(view.looseCount, 1);
  assert.deepEqual(view.worlds.map(world => world.count), [7, 0]);
  assert.deepEqual(view.recent.map(page => page.id), [8, 7, 6, 5, 4, 3]);
  assert.equal(view.recent[0].notebookName, "Loose pages");
  assert.equal(view.recent[1].notebookName, "Notes");
  assert.equal(pages.length, 8);
  assert.equal(notebooks[0].pageCount, 99);
});

test("Horizon stays honest when no local pages exist", () => {
  const view = horizonView({ pages: [], notebooks: [] });
  assert.equal(view.pageCount, 0);
  assert.equal(view.notebookCount, 0);
  assert.equal(view.looseCount, 0);
  assert.deepEqual(view.recent, []);
  assert.deepEqual(view.worlds, []);
});

test("Horizon navigation protects drafts but permits read-only notebook inspection", () => {
  assert.equal(decidePageIntent({ kind: "page", id: 3 }, true), "protect");
  assert.equal(decidePageIntent({ kind: "page", id: 3 }, false), "open");
  assert.equal(decidePageIntent({ kind: "notebook", filter: 5 }, true), "inspect");
  assert.equal(decidePageIntent({ kind: "notebook", filter: "all" }, false), "inspect");
});

test("quick capture protects an existing unsaved draft", () => {
  assert.equal(decidePageIntent({ kind: "new" }, true), "protect");
  assert.equal(decidePageIntent({ kind: "new" }, false), "open");
});

test("Universe rename and move entry points never replace an unsafe draft", () => {
  for (const kind of ["rename", "organize"]) {
    assert.equal(decidePageIntent({ kind, id: 7 }, true), "protect");
    assert.equal(decidePageIntent({ kind, id: 7 }, false), "open");
  }
});
