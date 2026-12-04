import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { readFileSync, readdirSync } from "node:fs";

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null, ws: false }, appType: "custom" });
after(() => vite.close());
const { AtlasIcon, sectionIcons, settingsIcons, formatIcons, symbolIcons } = await vite.ssrLoadModule("/src/AtlasIcon.tsx");

test("Atlas icons render as decorative, non-focusable local vectors with real geometry", () => {
  for (const name of new Set([...Object.values(sectionIcons), ...Object.values(settingsIcons), ...Object.values(formatIcons), ...Object.values(symbolIcons), "comet", "planet", "moon", "save", "close", "jump"])) {
    const markup = renderToStaticMarkup(createElement(AtlasIcon, { name }));
    assert.match(markup, /aria-hidden="true"/);
    assert.match(markup, /focusable="false"/);
    assert.match(markup, /viewBox="0 0 24 24"/);
    assert.match(markup, /<(path|circle|ellipse|rect)\b/);
    assert.doesNotMatch(markup, /https?:|<image\b/);
  }
});

test("every app chrome button contains an Atlas icon, excluding actual symbol insertions", () => {
  for (const file of readdirSync("src").filter(file => file.endsWith(".tsx"))) {
    const source = ts.createSourceFile(file, readFileSync("src/" + file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    function visit(node) {
      if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === "button") {
        const content = node.children.map(child => child.getText(source)).join("");
        if (!(file === "PageEditor.tsx" && content === "{entry.character}")) {
          assert.match(content, /<AtlasIcon\b/, file + ": " + content);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
});
