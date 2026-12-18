import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null, ws: false }, appType: "custom" });
after(() => vite.close());
const { runGuardianSave } = await vite.ssrLoadModule("/src/guardianSave.ts");
const { evaluateSaveOutcome } = await vite.ssrLoadModule("/src/guardianModel.ts");

function fixture(overrides = {}) {
  const calls = [];
  const result = { id: 42, revision: 8 };
  const steps = {
    confirm: async () => { calls.push("confirm"); return true; },
    checkpoint: async () => { calls.push("checkpoint"); },
    commit: async () => { calls.push("commit"); return result; },
    acknowledge: value => { assert.equal(value, result); calls.push("acknowledge"); },
    refresh: async () => { calls.push("refresh"); },
    onRefreshFailure: () => { calls.push("refresh-failed"); },
    onAcknowledgementFailure: error => { assert.match(error.message, /UI/); calls.push("ack-failed"); },
    ...overrides,
  };
  return { calls, steps };
}

test("Save coordinator confirms, protects, commits and acknowledges in order", async () => {
  const { calls, steps } = fixture();
  assert.equal(await runGuardianSave(steps), "saved");
  assert.deepEqual(calls, ["confirm", "checkpoint", "commit", "acknowledge", "refresh"]);
});

test("Duplicate confirmation does not write recovery or commit", async () => {
  const { calls, steps } = fixture({ confirm: async () => false });
  assert.equal(await runGuardianSave(steps), "confirmation-required");
  assert.deepEqual(calls, []);
});

test("Failed confirmation read does not write", async () => {
  const { calls, steps } = fixture({ confirm: async () => { throw Error("read failed"); } });
  await assert.rejects(runGuardianSave(steps), /read failed/);
  assert.deepEqual(calls, []);
});

test("Failed recovery checkpoint prevents native save", async () => {
  const { calls, steps } = fixture({ checkpoint: async () => { throw Error("disk full"); } });
  await assert.rejects(runGuardianSave(steps), /disk full/);
  assert.deepEqual(calls, ["confirm"]);
});

test("Native rejection prevents acknowledgement and refresh", async () => {
  const { calls, steps } = fixture({ commit: async () => { throw Error("revision conflict"); } });
  await assert.rejects(runGuardianSave(steps), /revision conflict/);
  assert.deepEqual(calls, ["confirm", "checkpoint"]);
});

test("Post-commit UI failure reports saved but blocks continuation", async () => {
  const { calls, steps } = fixture({ acknowledge: () => { throw Error("UI failed"); } });
  const outcome = await runGuardianSave(steps);
  assert.equal(outcome, "saved-editor-blocked");
  assert.equal(evaluateSaveOutcome(outcome), "retain-draft");
  assert.deepEqual(calls, ["confirm", "checkpoint", "commit", "ack-failed"]);
});

test("List refresh failure retains durable save acknowledgement", async () => {
  const { calls, steps } = fixture({ refresh: async () => { throw Error("refresh failed"); } });
  assert.equal(await runGuardianSave(steps), "saved");
  assert.deepEqual(calls, ["confirm", "checkpoint", "commit", "acknowledge", "refresh-failed"]);
});

test("No save acknowledgement occurs before native transaction resolves", async () => {
  let complete;
  const pending = new Promise(resolve => { complete = resolve; });
  const { calls, steps } = fixture({ commit: () => pending, acknowledge: () => calls.push("acknowledge") });
  const save = runGuardianSave(steps);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ["confirm", "checkpoint"]);
  complete({ id: 42, revision: 8 });
  assert.equal(await save, "saved");
  assert.deepEqual(calls, ["confirm", "checkpoint", "acknowledge", "refresh"]);
});

test("A failing post-commit error reporter cannot turn a commit into a failed write", async () => {
  const { calls, steps } = fixture({
    acknowledge: () => { throw Error("UI failed"); },
    onAcknowledgementFailure: () => { throw Error("reporter failed"); },
  });
  assert.equal(await runGuardianSave(steps), "saved-editor-blocked");
  assert.deepEqual(calls, ["confirm", "checkpoint", "commit"]);
});

test("A failing refresh reporter retains committed status but blocks continuation", async () => {
  const { calls, steps } = fixture({
    refresh: async () => { throw Error("refresh failed"); },
    onRefreshFailure: () => { throw Error("reporter failed"); },
  });
  assert.equal(await runGuardianSave(steps), "saved-editor-blocked");
  assert.deepEqual(calls, ["confirm", "checkpoint", "commit", "acknowledge"]);
});
