import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({
  server: {
    middlewareMode: true,
    hmr: false,
    watch: null,
    ws: false,
  },
  appType: "custom",
});

after(() => vite.close());

const {
  evaluateNavigation,
  evaluateSaveOutcome,
} = await vite.ssrLoadModule("/src/guardianModel.ts");

const ready = Object.freeze({
  ready: true,
  busy: false,
  dirty: false,
});

const dirty = Object.freeze({
  ...ready,
  dirty: true,
});

const intents = [
  { kind: "page", id: 7 },
  { kind: "new" },
  { kind: "rename", id: 7 },
  { kind: "organize", id: 7 },
];

test("Guardian allows clean document navigation", () => {
  for (const intent of intents) {
    assert.equal(evaluateNavigation(intent, ready), "allow");
  }
});

test("Guardian protects every document-replacing intent", () => {
  for (const intent of intents) {
    assert.equal(evaluateNavigation(intent, dirty), "prompt");
  }
});

test("Guardian permits read-only notebook inspection", () => {
  const intent = { kind: "notebook", filter: "all" };

  assert.equal(evaluateNavigation(intent, ready), "inspect");
  assert.equal(evaluateNavigation(intent, dirty), "inspect");
});

test("Guardian waits while the editor initializes", () => {
  for (const intent of intents) {
    assert.equal(
      evaluateNavigation(intent, { ...ready, ready: false }),
      "wait",
    );
  }
});

test("Guardian waits during active storage operations", () => {
  for (const intent of intents) {
    assert.equal(
      evaluateNavigation(intent, { ...dirty, busy: true }),
      "wait",
    );
  }
});

test("Guardian also waits before busy notebook inspection", () => {
  assert.equal(
    evaluateNavigation(
      { kind: "notebook", filter: "all" },
      { ...ready, busy: true },
    ),
    "wait",
  );
});

test("Guardian continues after confirmed save only", () => {
  assert.equal(evaluateSaveOutcome("saved"), "continue");
});

test("Guardian waits for duplicate-title confirmation", () => {
  assert.equal(
    evaluateSaveOutcome("confirmation-required"),
    "await-confirmation",
  );
});

test("Guardian retains work following failed or blocked saves", () => {
  for (const outcome of ["failed", "blocked"]) {
    assert.equal(
      evaluateSaveOutcome(outcome),
      "retain-draft",
    );
  }
});

test("Guardian rejects unexpected save outcomes", () => {
  for (const outcome of [
    undefined,
    null,
    "pending",
    "draft-protected",
  ]) {
    assert.equal(
      evaluateSaveOutcome(outcome),
      "retain-draft",
    );
  }
});

test("Guardian does not modify the navigation request or context", () => {
  const intent = Object.freeze({ kind: "page", id: 42 });

  evaluateNavigation(intent, dirty);

  assert.deepEqual(intent, { kind: "page", id: 42 });
  assert.equal(dirty.dirty, true);
});
