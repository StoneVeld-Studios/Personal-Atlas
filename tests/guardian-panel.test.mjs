import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null, ws: false }, appType: "custom" });
after(() => vite.close());
const { default: GuardianPanel } = await vite.ssrLoadModule("/src/GuardianPanel.tsx");
const base = { currentTitle: "Working notes", destinationTitle: "Roadmap", destinationAction: "Requested destination",
  phase: "awaiting-decision", dirty: true, recovery: "saved", busy: false, canSave: true,
  onSave() {}, onCancel() {} };
const render = props => renderToStaticMarkup(createElement(GuardianPanel, { ...base, ...props }));
test("Guardian panel names current and destination pages with explicit actions", () => {
  const html = render({});
  for (const text of ["Guardian", "Working notes", "Roadmap", "Draft recovery confirmed", "Save and continue", "Keep working"]) assert.ok(html.includes(text));
  assert.match(html, /aria-labelledby=/);
  assert.doesNotMatch(html, /Return to Discovery|Discard/);
});
test("Guardian disables both decisions during saving and authorization", () => {
  for (const phase of ["saving", "authorized"]) assert.equal((render({phase}).match(/<button[^>]* disabled=""/g) || []).length, 2);
});
test("Guardian confirmation blocks premature save but permits cancellation", () => {
  const html = render({phase: "confirmation-required"});
  assert.match(html, /Confirm the duplicate title below/);
  assert.equal((html.match(/<button[^>]* disabled=""/g) || []).length, 1);
});
test("Guardian shows retry and truthful unconfirmed recovery after failure", () => {
  const html = render({phase:"save-failed", recovery:"failed"});
  assert.match(html, /Retry save and continue/);
  assert.match(html, /Recovery not confirmed/);
  assert.match(html, /current page remains open/);
});
test("Guardian renders a clean draft and missing title honestly", () => {
  const html = render({currentTitle:" ", dirty:false, canSave:false});
  assert.match(html, /Untitled page/);
  assert.match(html, /No unsaved changes/);
  assert.equal((html.match(/<button[^>]* disabled=""/g) || []).length, 1);
});
test("Guardian escapes untrusted page titles", () => {
  const html = render({destinationTitle:"<script>alert(1)</script>"});
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});
