import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const editor = await readFile(new URL("../src/PageEditor.tsx", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
const handoff = editor.slice(editor.indexOf("// Retain the protected destination"), editor.indexOf("  function createNotebook()"));

test("External handoff waits for an active, ready editor and operation lock", () => {
  assert.match(handoff, /!active \|\| handledIntent.current === intent \|\| locked.current/);
  assert.match(handoff, /evaluateNavigation\(intent, \{ ready, busy, dirty \}\)/);
  assert.match(handoff, /if \(decision === "wait"\) return/);
});
test("Protected handoff retains destination before consumption and performs no write", () => {
  const prompt = handoff.slice(handoff.indexOf('if (decision === "prompt"'), handoff.indexOf('onIntentConsumed?.(intent);', handoff.indexOf('if (decision === "prompt"')));
  assert.match(prompt, /guardian.request\(intent\)/);
  assert.match(prompt, /setPendingNavigation\(pending\)/);
  assert.doesNotMatch(prompt, /\b(?:load|open|savePage|checkpoint|consume)\(/);
});
test("Queued requests preserve the first destination and stale acknowledgements cannot clear newer requests", () => {
  assert.match(app, /setPageIntent\(previous => previous \?\? intent\)/);
  assert.match(app, /setPageIntent\(previous => previous === consumed \? null : previous\)/);
});
test("Guardian retains one request and exposes explicit cancellation", () => {
  assert.match(handoff, /if \(guardian.current && intent.kind !== "notebook"\)/);
  assert.match(editor, /guardian.cancel\(pending.token\)/);
  assert.match(editor, /onClick=\{cancelPendingNavigation\}/);
  assert.match(editor, /function load\(document: AtlasDocument \| null\) \{\s*cancelPendingNavigation\(\)/);
});
test("Handoff does not grant automatic continuation", () => {
  assert.doesNotMatch(handoff, /\b(?:beginSave|resolveSave|consume|savePage)\(/);
});

const continuation = editor.slice(editor.indexOf("  async function saveAndContinue("), editor.indexOf("  async function refreshNotebooks()"));

test("Only an explicit Guardian save creates a request-scoped receipt", () => {
  assert.match(continuation, /guardian.beginSave\(pending.token, confirmedKey !== undefined\)/);
  assert.match(continuation, /await savePage\(confirmedKey, document =>/);
  assert.match(continuation, /token: pending.token, id: document.id, revision: document.revision/);
  assert.match(continuation, /guardian.resolveSave\(pending.token, attempt, outcome\)/);
  assert.match(editor, /onClick=\{\(\) => void saveAndContinue\(\)\}/);
});

test("Continuation validates the current render before consuming authorization", () => {
  const check = continuation.indexOf("!mayContinue(receipt");
  const consume = continuation.indexOf("guardian.consume(pending.token)");
  assert.ok(check >= 0 && consume > check);
  assert.match(continuation, /pending.phase !== "authorized" \|\| busy \|\| locked.current/);
  assert.match(continuation, /saved, title, body/);
  assert.match(continuation, /if \(outcome !== "saved"\) navigationReceipt.current = null/);
  assert.match(continuation, /if \(!destination\) return/);
});

test("Ordinary save cancels retained navigation instead of granting permission", () => {
  const ordinary = editor.slice(editor.indexOf("  function save() {"), editor.indexOf("  async function savePage("));
  assert.match(ordinary, /cancelPendingNavigation\(\);\s*void savePage\(\)/);
  assert.doesNotMatch(ordinary, /saveAndContinue|beginSave|consume/);
});

test("Duplicate confirmation stays scoped to the Guardian request", () => {
  assert.match(editor, /guardian.current\?\.phase === "confirmation-required"\) void saveAndContinue\(duplicatePrompt.key\)/);
  assert.match(editor, /guardian.current\?\.phase === "confirmation-required"\) cancelPendingNavigation\(\)/);
});

test("Unsettled title or Visual input cannot authorize continuation", () => {
  assert.match(continuation, /titleField.current.value !== title/);
  assert.match(continuation, /mode === "visual" && activeBlock !== null/);
  assert.match(continuation, /composing: composing.current/);
});

test("Editor input callbacks respect the synchronous operation lock", () => {
  assert.match(editor, /onChange=\{event => \{ if \(locked.current\) return; setBody\(event.target.value\)/);
  assert.match(editor, /onChange=\{value => \{ if \(!locked.current\) setBody\(value\)/);
  assert.match(editor, /onChange=\{event => \{\s*if \(locked.current\) return;\s*if \(guardian.current/);
  assert.match(editor, /!busy && ready && !locked.current && !composing.current\) setBody\(toggleTask/);
});

test("Direct page opening rejects unsettled input even when the draft appears clean", () => {
  const open = editor.slice(editor.indexOf("  function open("), editor.indexOf("  function closeTab("));
  assert.match(open, /locked.current \|\| composing.current/);
  assert.match(open, /titleField.current.value !== title/);
  assert.match(open, /editor.current.value !== body.replace/);
  assert.match(open, /mode === "visual" && activeBlock !== null/);
});
