import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(
  new URL("../src/PageEditor.tsx", import.meta.url),
  "utf8",
);

function extractSection(start, end) {
  const first = source.indexOf(start);
  assert.ok(first >= 0, `Missing source section: ${start}`);
  const last = source.indexOf(end, first + start.length);
  assert.ok(last > first, `Missing section boundary: ${end}`);
  return source.slice(first, last);
}

const operation = extractSection("async function perform<T>", "async function refresh()");
const save = extractSection("async function savePage(", "async function refreshNotebooks()");

test("Editor operations explicitly report blocked execution", () => {
  assert.match(operation, /if \(locked\.current\) return \{ status: "blocked" \}/);
});
test("Editor operations await existing recovery writes", () => {
  assert.match(operation, /await queue\.current;\s*const value = await action\(\)/);
});
test("Editor operations return completed values", () => {
  assert.match(operation, /return \{ status: "completed", value \}/);
});
test("Editor operation failures are reported explicitly", () => {
  assert.match(operation, /catch \(error\)\s*\{[\s\S]*?return \{ status: "failed" \}/);
});
test("Editor operation lock is released in finally", () => {
  assert.match(operation, /finally\s*\{\s*locked\.current = false;\s*setBusy\(false\)/);
});
test("Save exposes the Guardian-compatible outcome contract", () => {
  assert.match(save, /Promise<GuardianSaveOutcome>/);
});
test("Save blocks incomplete and unavailable editor states", () => {
  assert.match(save, /!dirty \|\| !title\.trim\(\) \|\| busy \|\| !ready/);
  assert.match(save, /locked\.current \|\| composing\.current/);
});
test("Write-mode save rejects unsettled editor input", () => {
  assert.match(save, /editor\.current\.value !== body\.replace/);
  assert.match(save, /Editor input is still settling/);
});
test("Editor wires confirmation, recovery and native save into the coordinator", () => {
  assert.match(save, /return runGuardianSave\(\{/);
  assert.match(save, /confirm: async \(\) =>/);
  assert.match(save, /setDuplicatePrompt\(\{key,count:conflicts.length\}\);\s*return false/);
  assert.match(save, /checkpoint: \(\) => checkpoint\(next\)/);
  assert.match(save, /commit: \(\) => documents\.save\(next, generation\.current\)/);
});
test("Editor acknowledges the saved revision and generation", () => {
  assert.match(save, /acknowledge: result => \{\s*generation\.current \+= 1;\s*persisted\.current = null/);
  assert.match(save, /setSaved\(result\)/);
});
test("Editor reports post-commit acknowledgement failure separately", () => {
  assert.match(save, /onAcknowledgementFailure: error =>/);
  assert.match(save, /Document saved locally, but the editor update failed/);
});
test("Editor reports list refresh failure separately", () => {
  assert.match(save, /onRefreshFailure: \(\) => setNotice\("Saved locally\. Refresh the list/);
});
test("Blocked and failed operations cannot report saved", () => {
  assert.match(save, /operation\.status === "blocked"\) return "blocked"/);
  assert.match(save, /operation\.status === "failed"\) return "failed"/);
});
test("Save lifecycle does not initiate automatic navigation", () => {
  assert.doesNotMatch(save, /\b(?:open|load|navigate|consume)\s*\(/);
});
