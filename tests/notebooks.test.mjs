import { test } from "node:test";
import assert from "node:assert/strict";
import { filterPages, notebookCards } from "../src/notebooks.ts";
import { documents } from "../src/documents.ts";

const pages = [
  { id: 1, notebookId: null, title: "Loose", updatedAt: "" },
  { id: 2, notebookId: 5, title: "Story", updatedAt: "" },
  { id: 3, notebookId: 7, title: "School", updatedAt: "" },
];
test("all pages remain available independently of their notebook", () => {
  assert.deepEqual(filterPages(pages, "all"), pages);
  assert.deepEqual(filterPages(pages, "loose"), [pages[0]]);
  assert.deepEqual(filterPages(pages, 5), [pages[1]]);
  assert.deepEqual(filterPages(pages, 999), []);
  assert.equal(pages.length, 3);
});
test("notebook bridge sends explicit previous and target membership", async () => {
  const calls = [];
  globalThis.window = { setTimeout, clearTimeout, __TAURI__: { core: { invoke: async (command, args) => {
    calls.push([command, args]); return undefined;
  } } } };
  await documents.moveDocument(2, 5, null);
  assert.deepEqual(calls, [["move_document", { id: 2, expectedNotebookId: 5, notebookId: null }]]);
});

test("inspector counts stay accurate after moves without relying on stale server counts", () => {
  const notebooks = [
    { id: 5, name: "Stories", pageCount: 99 },
    { id: 7, name: "School", pageCount: 99 },
    { id: 8, name: "Empty", pageCount: 99 },
  ];
  assert.deepEqual(notebookCards(pages, notebooks), [
    { id: "all", name: "All pages", count: 3 },
    { id: "loose", name: "Loose pages", count: 1 },
    { id: 5, name: "Stories", count: 1 },
    { id: 7, name: "School", count: 1 },
    { id: 8, name: "Empty", count: 0 },
  ]);
  const moved = pages.map(page => page.id === 1 ? { ...page, notebookId: 5 } : page);
  assert.deepEqual(notebookCards(moved, notebooks).map(card => card.count), [3, 0, 2, 1, 0]);
  assert.equal(filterPages(moved, 5).length, 2);
  assert.equal(pages[0].notebookId, null);
});
