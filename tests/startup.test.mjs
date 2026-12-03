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
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: "custom",
  });
  try {
    const { default: App } = await vite.ssrLoadModule("/src/App.tsx");
    const { default: PageEditor } = await vite.ssrLoadModule("/src/PageEditor.tsx");
    const gateway = renderToStaticMarkup(React.createElement(App));
    assert.match(gateway, /Enter workspace/);
    for (const level of ["Essential", "Explorer", "Advanced"]) {
      const editor = renderToStaticMarkup(React.createElement(PageEditor, { level }));
      assert.match(editor, /Notebooks/);
      assert.match(editor, /document-body/);
      assert.match(editor, /Symbols/);
    }
  } finally {
    await vite.close();
  }
});
