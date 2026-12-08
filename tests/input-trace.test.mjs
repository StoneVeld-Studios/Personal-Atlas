import { test } from "node:test";
import assert from "node:assert/strict";
import { InputTrace, parseTrace, TRACE_KEY, TRACE_LIMIT } from "../src/inputTrace.ts";

function fixture() {
  const data = new Map();
  let time = 100;
  let fail = false;
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { if (fail) throw new Error("storage unavailable"); data.set(key, value); },
    removeItem: key => data.delete(key),
  };
  return { data, storage, trace: new InputTrace(storage, () => time), tick: () => time++, fail: () => { fail = true; } };
}

test("input trace is opt-in and does not resume recording on restart", () => {
  const { trace, storage, data, tick } = fixture();
  trace.mark("click");
  assert.equal(data.size, 0);
  assert.equal(trace.start(), true);
  tick(); trace.mark("format.enter"); trace.flush();
  const reopened = new InputTrace(storage, () => 0);
  assert.equal(reopened.recording, false);
  reopened.mark("click");
  assert.deepEqual(reopened.read(), [{ ms: 0, event: "start" }, { ms: 1, event: "format.enter" }]);
  assert.equal(reopened.clear(), true);
  assert.equal(data.size, 0);
});

test("trace is bounded, rejects unknown events and contains only fixed metadata", () => {
  const { trace, data, tick } = fixture();
  trace.start();
  for (let i = 0; i < TRACE_LIMIT * 2; i++) { tick(); trace.mark("heartbeat"); }
  trace.mark("private typed text");
  assert.equal(trace.clear(), false);
  trace.stop();
  const entries = parseTrace(data.get(TRACE_KEY));
  assert.equal(entries.length, TRACE_LIMIT);
  assert.equal(entries.at(-1).event, "stop");
  assert.ok(entries.every(entry => Object.keys(entry).join(",") === "ms,event"));
  assert.ok(!data.get(TRACE_KEY).includes("private"));
});

test("damaged, oversized or arbitrary stored traces are refused", () => {
  for (const candidate of ["not JSON", "[]".repeat(17000), JSON.stringify([{ms: 0, event: "user text"}]),
    JSON.stringify([{ms: 0, event: "click", title: "private"}]),
    JSON.stringify([{ms: -1, event: "click"}]), JSON.stringify([{ms: 2, event: "click"}, {ms: 1, event: "tab"}])]) {
    assert.deepEqual(parseTrace(candidate), []);
  }
});

test("trace storage failure is visible and never prevents application interaction", () => {
  const { trace, fail } = fixture();
  trace.start(); fail(); trace.mark("click");
  assert.equal(trace.flush(), false);
  assert.equal(trace.persistenceFailed, true);
  trace.stop();
  assert.equal(trace.recording, false);
  assert.equal(trace.read().at(-1).event, "stop");
  const unavailable = fixture(); unavailable.fail();
  assert.equal(unavailable.trace.start(), false);
  assert.equal(unavailable.trace.recording, false);
});

test("browser wiring captures only allowed keys, detaches listeners, and never resumes", async () => {
  const { startInputTrace, stopInputTrace, inputTraceSnapshot, clearInputTrace } = await import("../src/inputTrace.ts");
  const { storage } = fixture();
  const document = new EventTarget();
  const window = Object.assign(new EventTarget(), {
    localStorage: storage,
    setInterval: () => 1,
    clearInterval: () => {},
  });
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = document; globalThis.window = window;
  try {
    assert.equal(startInputTrace(), true);
    for (const key of ["secret", "a", "Escape", "Tab", "Enter"]) {
      const event = new Event("keydown");
      Object.defineProperty(event, "key", { value: key });
      document.dispatchEvent(event);
    }
    document.dispatchEvent(new Event("click"));
    stopInputTrace();
    const before = inputTraceSnapshot().entries;
    assert.deepEqual(before.map(e => e.event), ["start", "escape", "tab", "enter", "click", "stop"]);
    document.dispatchEvent(new Event("click"));
    assert.deepEqual(inputTraceSnapshot().entries, before);
    assert.equal(clearInputTrace(), true);
    assert.deepEqual(inputTraceSnapshot().entries, []);
  } finally {
    stopInputTrace();
    globalThis.document = oldDocument; globalThis.window = oldWindow;
  }
});
