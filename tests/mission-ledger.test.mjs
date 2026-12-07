import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLedger, readMissionLedger } from "../src/missionLedger.ts";

const pending = { outcome: "pending", reason: "reserved", policyVersion: 1, platform: null };
const snapshot = entries => ({ available: true, entries, hasMore: false });

test("mission evidence contains only approved fields", () => {
  assert.deepEqual(parseLedger({ ...snapshot([{ ...pending, scopeId: "secret", requestId: "private" }]), path: "/secret" }), snapshot([pending]));
  assert.deepEqual(parseLedger(snapshot([{ outcome: "complete", reason: "inspection_complete", policyVersion: 1, platform: "windows" }])), snapshot([{ outcome: "complete", reason: "inspection_complete", policyVersion: 1, platform: "windows" }]));
});

test("incompatible or corrupt receipts fail closed", () => {
  for (const entry of [
    { ...pending, outcome: "__proto__" }, { ...pending, reason: "private text" },
    { ...pending, platform: "linux" }, { ...pending, policyVersion: 2 },
    { ...pending, outcome: "complete", reason: "inspection_complete" },
  ]) assert.throws(() => parseLedger(snapshot([entry])));
  assert.throws(() => parseLedger(snapshot(Array(51).fill(pending))));
  assert.throws(() => parseLedger({ available: false, entries: [pending], hasMore: false }));
  assert.throws(() => parseLedger({ ...snapshot([]), hasMore: true }));
});

test("missing, empty and bounded ledgers are distinct", () => {
  assert.deepEqual(parseLedger({ available: false, entries: [], hasMore: false }), { available: false, entries: [], hasMore: false });
  assert.deepEqual(parseLedger(snapshot([])), snapshot([]));
  assert.equal(parseLedger({ ...snapshot(Array(50).fill(pending)), hasMore: true }).hasMore, true);
});

test("browser preview never creates synthetic evidence; native command takes no arguments", async () => {
  globalThis.window = { setTimeout, clearTimeout };
  assert.deepEqual(await readMissionLedger(), { kind: "browser" });
  const calls = [];
  window.__TAURI__ = { core: { invoke: async (...args) => { calls.push(args); return snapshot([pending]); } } };
  assert.deepEqual(await readMissionLedger(), { kind: "snapshot", snapshot: snapshot([pending]) });
  assert.deepEqual(calls, [["read_mission_ledger"]]);
  window.__TAURI__.core.invoke = async () => { throw new Error("private path"); };
  assert.deepEqual(await readMissionLedger(), { kind: "unavailable" });
  delete window.__TAURI__;
});

test("Command Centre renders honest states and only read controls", async () => {
  const { createServer } = await import("vite");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    appType: "custom", optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const { CommandCentreView } = await vite.ssrLoadModule("/src/CommandCentre.tsx");
    const render = view => renderToStaticMarkup(createElement(CommandCentreView, { view, onRefresh() {} }));
    assert.match(render({ kind: "browser" }), /Open the native desktop application/);
    assert.match(render({ kind: "unavailable" }), /Ledger unavailable/);
    assert.match(render({ kind: "snapshot", snapshot: { available: false, entries: [], hasMore: false } }), /No host ledger has been created/);
    assert.match(render({ kind: "snapshot", snapshot: snapshot([]) }), /no recorded missions/);
    const html = render({ kind: "snapshot", snapshot: snapshot([pending]) });
    assert.match(html, /Reserved does not mean running/);
    assert.match(html, /Disabled/);
    assert.match(html, /Read only/);
    assert.equal((html.match(/<button\b/g) || []).length, 1);
    assert.match(html, />Refresh<\/button>/);
    assert.match(render({ kind: "loading" }), /disabled=""/);
  } finally {
    await vite.close();
  }
});
