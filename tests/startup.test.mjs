import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

test("startup shell is visible without relying on React or stylesheet imports", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /<section id="atlas-startup" role="status"/);
  assert.match(html, /Starting workspace/);
  assert.match(html, /<div id="root" hidden>/);
  assert.match(html, /src="\/src\/startup.ts"/);
});

test("Gateway and Page editor module graph imports and renders", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    appType: "custom", optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const { default: App } = await vite.ssrLoadModule("/src/App.tsx");
    const { default: PageEditor } = await vite.ssrLoadModule("/src/PageEditor.tsx");
    const { default: SelectionTools } = await vite.ssrLoadModule("/src/SelectionTools.tsx");
    const selectedTools = renderToStaticMarkup(React.createElement(SelectionTools, {selectedText:"Important phrase"}));
    assert.match(selectedTools,/aria-label="Selection tools"/);
    assert.match(selectedTools,/Important phrase/);
    assert.match(selectedTools,/Find selected text/);
    assert.match(selectedTools,/aria-label="Selection highlight colour"/);
    const caretTools = renderToStaticMarkup(React.createElement(SelectionTools,{selectedText:""}));
    assert.match(caretTools,/Line &amp; paragraph tools/);
    assert.doesNotMatch(caretTools,/Find selected text|aria-label="Selection font"/);
    assert.match(caretTools,/Insert table/);
    const gateway = renderToStaticMarkup(React.createElement(App));
    assert.match(gateway, /Enter workspace/);
    for (const category of ["Personalization", "Appearance", "Writing &amp; editing", "Accessibility", "Keyboard shortcuts", "Storage &amp; recovery", "Privacy &amp; security", "About Atlas"]) {
      assert.ok(gateway.includes(category), category);
    }
    for (const level of ["Essential", "Explorer", "Advanced"]) {
      const editor = renderToStaticMarkup(React.createElement(PageEditor, { level }));
      assert.match(editor, /Notebooks/);
      assert.match(editor, /document-body/);
      assert.match(editor, /Format/); assert.match(editor, /Jump link/);
      assert.match(editor, /Find \/ replace/); assert.match(editor, /Focus/);
      assert.match(editor, /Visual/); assert.match(editor, /Print \/ PDF/);
      assert.match(editor, /aria-label="Heading outline"/);
      assert.doesNotMatch(editor, /aria-label="Logical line margin"/);
      const marginPreferences = { ...((await vite.ssrLoadModule("/src/workspace.ts")).defaultPreferences), showLineNumbers: true, showLineChanges: true, wordWrap: false };
      const marginEditor = renderToStaticMarkup(React.createElement(PageEditor, { level, preferences: marginPreferences }));
      assert.match(marginEditor, /aria-label="Logical line margin"/);
      const wrappedEditor = renderToStaticMarkup(React.createElement(PageEditor, { level, preferences: {...marginPreferences, wordWrap:true} }));
      assert.doesNotMatch(wrappedEditor, /aria-label="Logical line margin"/);
      assert.match(wrappedEditor, /Line display paused/);
      for (const label of ["Undo last text edit", "Redo text edit", "Writing font (workspace)", "Quick font size for selected text", "Document font for selected text", "Highlight colour for selected text", "Bold", "Italic", "Underline", "Strikethrough", "Highlight"]) {
        assert.ok(editor.includes(`aria-label="${label}"`), label);
      }
      const focused = renderToStaticMarkup(React.createElement(PageEditor, { level, focusMode: true }));
      assert.match(focused, /aria-label="Editing history"/);
      assert.match(focused, /class="writing-tools" hidden/);
      const preview = renderToStaticMarkup(React.createElement(PageEditor, { level, preferences: { ...((await vite.ssrLoadModule("/src/workspace.ts")).defaultPreferences), editorView: "Preview" } }));
      assert.doesNotMatch(preview, /aria-label="Quick formatting"/);
      const visual = renderToStaticMarkup(React.createElement(PageEditor, { level, preferences: { ...((await vite.ssrLoadModule("/src/workspace.ts")).defaultPreferences), editorView: "Visual" } }));
      assert.match(visual, /Paragraph ▾/);
      assert.match(visual, /aria-label="Live document"/);
      assert.doesNotMatch(visual, /Choose a block to edit/);
    }
  } finally {
    await vite.close();
  }
});

test("floating Tools renders all categories and protects draft-sensitive actions", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    appType: "custom", optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const { default: PageTools } = await vite.ssrLoadModule("/src/PageTools.tsx");
    const noop = () => {};
    const base = {
      panelRef: null, simple: true, busy: false, dirty: false, ready: true,
      savedRevision: 2,
      history: [
        { revision: 2, title: "Example page", updatedAt: "2026-12-03T12:00:00Z" },
        { revision: 1, title: "Earlier title", updatedAt: "2026-12-02T12:00:00Z" },
      ],
      onSection: noop, onClose: noop, onHistory: noop, onRevision: noop,
      onBackup: noop, onImport: noop, onExport: noop,
    };
    const render = (section, changes = {}) =>
      renderToStaticMarkup(React.createElement(PageTools, { ...base, section, ...changes }))
        .replace(/<span class="atlas-icon"[^>]*><svg[\s\S]*?<\/svg><\/span>/g, "");
    const history = render("history");
    assert.match(history, /class="notebook-panel page-tools-panel"/);
    assert.match(history, /aria-current="true" disabled=""/);
    assert.match(history, /Earlier title/);
    assert.match(history, /Older versions open as drafts/);
    assert.match(render("history", { savedRevision: null }), /Save a page to see its versions/);
    assert.match(render("backup"), /<button class="tool-action" type="button">Create backup/);
    assert.match(render("backup", { dirty: true }), /<button class="tool-action" type="button" disabled="">Create backup/);
    const files = render("files", { simple: false });
    assert.match(files, /type="button">Import Markdown/);
    assert.match(files, /type="button">Export Markdown/);
    const newPage = render("files", { savedRevision: null, simple: false });
    assert.match(newPage, /type="button">Import Markdown/);
    assert.match(newPage, /type="button" disabled="">Export Markdown/);
    const dirty = render("files", { dirty: true, simple: false });
    assert.match(dirty, /type="button" disabled="">Import Markdown/);
    assert.match(dirty, /type="button" disabled="">Export Markdown/);
  } finally {
    await vite.close();
  }
});

test("Horizon renders real notebook and recent-page metadata and truthful empty states", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null, ws: false }, appType: "custom", optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const { HorizonView } = await vite.ssrLoadModule("/src/Horizon.tsx");
    const base = { nickname: "", favourites: [], onWrite() {}, onNavigate() {}, onRefresh() {}, loading: false, error: "" };
    const render = snapshot => renderToStaticMarkup(React.createElement(HorizonView, { ...base, snapshot }));
    const populated = render({
      pages: [{ id: 1, title: "Example page", notebookId: 2, updatedAt: "2026-12-03" }],
      notebooks: [{ id: 2, name: "Example collection", pageCount: 1 }],
    });
    assert.match(populated, /Your Universe/);
    assert.match(populated, /Example collection/);
    assert.match(populated, /Example page/);
    assert.match(populated, /Recent pages/);
    const empty = render({ pages: [], notebooks: [] });
    assert.match(empty, /No notebooks yet/);
    assert.match(empty, /Your pages will appear here/);
    const failure = renderToStaticMarkup(React.createElement(HorizonView, { ...base, snapshot: null, error: "Read failed" }));
    assert.match(failure, /Read failed/);
    assert.doesNotMatch(failure, /Your pages will appear here/);
  } finally {
    await vite.close();
  }
});
