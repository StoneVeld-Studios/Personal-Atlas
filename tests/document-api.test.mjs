import { test } from "node:test";
import assert from "node:assert/strict";
import { documents, readWithDeadline } from "../src/documents.ts";

// Node's timers stand in for the browser timers. No native writes are mocked.
globalThis.window = { setTimeout, clearTimeout };
test("read deadline returns successful response", async () => {
  assert.equal(await readWithDeadline(Promise.resolve("page"), 100), "page");
});
test("read deadline surfaces native errors", async () => {
  await assert.rejects(readWithDeadline(Promise.reject(new Error("native failure")), 100), /native failure/);
});
test("hung read returns a retryable error", async () => {
  await assert.rejects(readWithDeadline(new Promise(() => {}), 10), /did not respond in time/);
});

test("saved page lookup forwards the numeric ID without writing", async () => {
  const calls = [];
  const page = { id: 17, title: "Existing page", body: "# Saved content", revision: 1, updatedAt: "" };
  globalThis.window.__TAURI__ = { core: { invoke: async (command, args) => {
    calls.push([command, args]);
    return page;
  } } };
  try {
    assert.deepEqual(await documents.get(17), page);
    assert.deepEqual(calls, [["get_document", { id: 17 }]]);
  } finally {
    delete globalThis.window.__TAURI__;
  }
});
