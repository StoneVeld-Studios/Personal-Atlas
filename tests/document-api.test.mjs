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

test("search forwards literal terms and explicit notebook filters", async () => {
  const calls = [];
  globalThis.window.__TAURI__ = { core: { invoke: async (command, args) => { calls.push([command, args]); return []; } } };
  try {
    await documents.search("100%", 4);
    await documents.search("part", null, true);
    assert.deepEqual(calls, [["search_documents", { query: "100%", notebookId: 4, looseOnly: false }], ["search_documents", { query: "part", notebookId: null, looseOnly: true }]]);
  } finally { delete globalThis.window.__TAURI__; }
});

test("region changes carry explicit expected membership and only notebook IDs", async () => {
  const calls = [];
  globalThis.window.__TAURI__ = { core: { invoke: async (command,args) => { calls.push([command,args]); return []; } } };
  try {
    await documents.regions();
    await documents.createRegion("Home");
    await documents.moveNotebook(7, null, 5);
    await documents.moveNotebook(7, 5, null);
    assert.deepEqual(calls, [
      ["list_regions", undefined],
      ["create_region", {name:"Home"}],
      ["move_notebook", {id:7, expectedRegionId:null, regionId:5}],
      ["move_notebook", {id:7, expectedRegionId:5, regionId:null}],
    ]);
  } finally { delete globalThis.window.__TAURI__; }
});

test("rename region forwards stable identity and expected name",async()=>{
  const calls=[];
  globalThis.window.__TAURI__={core:{invoke:async(command,args)=>{calls.push([command,args]);return {id:4,name:"Research",notebookCount:2};}}};
  try {
    assert.deepEqual(await documents.renameRegion(4,"Home","Research"),{id:4,name:"Research",notebookCount:2});
    assert.deepEqual(calls,[["rename_region",{id:4,expectedName:"Home",name:"Research"}]]);
  } finally {delete globalThis.window.__TAURI__;}
});
