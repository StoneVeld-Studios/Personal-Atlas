import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
const discovery = await readFile(new URL("../src/Discovery.tsx", import.meta.url), "utf8");
const editor = await readFile(new URL("../src/PageEditor.tsx", import.meta.url), "utf8");
const vite = await createServer({ server: { middlewareMode:true, hmr:false, watch:null, ws:false }, appType:"custom" });
after(() => vite.close());
const { default: GuardianPanel } = await vite.ssrLoadModule("/src/GuardianPanel.tsx");
const { default: Discovery } = await vite.ssrLoadModule("/src/Discovery.tsx");

test("Discovery remains mounted when hidden and marks its own request origin", () => {
  assert.match(app, /<Discovery visible=\{entered && discoveryOpen\}/);
  assert.doesNotMatch(app, /discoveryOpen && <Discovery/);
  assert.match(app, /kind: "page", id, origin: "discovery"/);
  assert.match(app, /kind: "new", origin: "discovery"/);
});

test("Hidden Discovery is not presented and its search effects are gated", () => {
  const html = renderToStaticMarkup(createElement(Discovery, {visible:false, favourites:[], onOpen(){}, onNew(){}, onClose(){}}));
  assert.match(html, /<section hidden=""/);
  assert.match(discovery, /if\(!visible\)return;/);
  assert.match(discovery, /if\(!visible\|\|!current/);
  assert.match(discovery, /if\(visible\) field.current\?\.focus\(\)/);
});

test("Reopening refreshes results without resetting search parameters", () => {
  assert.match(discovery, /else \{setResult\(null\);setExcerptResult\(null\);\}/);
  assert.match(discovery, /\[visible,requestKey,query,scope,onlyFavourites\]/);
  assert.match(discovery, /\[retry,visible\]/);
  const visibilityEffect = discovery.slice(discovery.indexOf("if(visible) field"), discovery.indexOf("},[visible]);"));
  assert.doesNotMatch(visibilityEffect, /setQuery|setScope|setOnlyFavourites|setRequestedPage|setActiveIndex|setAdvanced|resetPosition/);
});

test("Return action is tied to the retained Discovery request token", () => {
  assert.match(editor, /discoveryRequestToken.current = intent.origin === "discovery" \? pending.token : null/);
  assert.match(editor, /discoveryRequestToken.current !== pending.token/);
  assert.match(editor, /discoveryRequestToken.current === pendingNavigation.token \? returnToDiscovery : undefined/);
});

test("Returning cancels only navigation and opens Discovery without saving or loading", () => {
  const action = editor.slice(editor.indexOf("  function returnToDiscovery()"),editor.indexOf("  const [discardPrompt"));
  assert.match(action, /if \(!guardian.cancel\(pending.token\)\) return/);
  assert.match(action, /onReturnToDiscovery\(\)/);
  assert.match(action, /locked.current/);
  assert.doesNotMatch(action, /\b(?:savePage|checkpoint|load|open|consume|setBody|setTitle)\(/);
  assert.match(app, /onReturnToDiscovery=\{\(\) => \{ setFocusMode\(false\); setDiscoveryOpen\(true\); \}\}/);
});

test("Return to Discovery is conditional and disabled during saving", () => {
  const base = {currentTitle:"Draft",destinationTitle:"Target",destinationAction:"Requested destination",
    phase:"awaiting-decision",dirty:true,recovery:"saved",busy:false,canSave:true,onSave(){},onCancel(){}};
  const render = props => renderToStaticMarkup(createElement(GuardianPanel,{...base,...props}));
  assert.doesNotMatch(render({}),/Return to Discovery/);
  assert.match(render({onReturnToDiscovery(){}}),/Return to Discovery/);
  const saving = render({phase:"saving",onReturnToDiscovery(){}});
  assert.equal((saving.match(/<button[^>]* disabled=""/g)||[]).length,3);
});
