import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import { documentHeadings } from "../src/markdownModel.ts";
import { localPreviewOptions } from "../src/markdownPreview.ts";
import { findText, matchPosition } from "../src/textSearch.ts";
import { revealSelection } from "../src/editorSelection.ts";

test("heading outline preserves order, source offsets and hierarchy, without code or formatting syntax", () => {
  const body = '# **First** 🌍\n\n```md\n# not an outline entry\n```\n\n\\# not a heading\n\n### <span style="text-decoration: underline">A [link](atlas:page/1)</span>\n\n> #### Nested\n\nSetext title\n------------\n\n### Same\n\n### Same';
  const headings = documentHeadings(body);
  assert.deepEqual(headings.map(h => [h.depth, h.title]), [[1, "First 🌍"], [3, "A link"], [4, "Nested"], [2, "Setext title"], [3, "Same"], [3, "Same"]]);
  assert.equal(headings[0].start, 0);
  assert.equal(body.slice(headings[1].start, headings[1].end), '### <span style="text-decoration: underline">A [link](atlas:page/1)</span>');
  assert.notEqual(headings[4].start, headings[5].start);
  const html = renderToStaticMarkup(createElement(Markdown, { ...localPreviewOptions([], () => {}, undefined, true), children: body }));
  for (const heading of headings) assert.match(html, new RegExp(`data-atlas-heading="${heading.start}"`));
  assert.doesNotMatch(html, /data-atlas-heading="\d+"[^>]*># not an outline entry/);
});

test("Find reports occurrence position and wraps using literal matching", () => {
  const body = "Heading\nOther Heading\nHeading";
  let next = 0;
  for (let ordinal = 1; ordinal <= 4; ordinal++) {
    const index = findText(body, "Heading", next);
    assert.equal(matchPosition(body, "Heading", index), `Match ${ordinal === 4 ? 1 : ordinal} of 3.`);
    next = index + "Heading".length;
  }
  assert.equal(matchPosition(body, "", -1), "No matching text.");
  assert.equal(matchPosition("a.a.a", ".", 3), "Match 2 of 2.");
});

test("selection reveal scrolls wrapped matches into view, retains the exact range and cleans up its mirror", () => {
  const field = {
    value: "first\n" + "wrapped text ".repeat(60) + "Heading",
    selectionStart: 0, selectionEnd: 0, clientWidth: 300, clientHeight: 100,
    scrollTop: 0, scrollLeft: 0, wrap: "soft",
    focus(options) { assert.equal(options.preventScroll, true); },
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; },
    scrollIntoView(options) { assert.equal(options.block, "nearest"); },
  };
  let top = 450;
  let removed = 0;
  const mirror = {
    style: { setProperty() {} }, append(node) { assert.equal(node.text, field.value + "\u200b"); },
    getBoundingClientRect: () => ({ top: 20, left: 0 }),
    remove() { removed++; },
  };
  const oldDocument = globalThis.document;
  const oldStyle = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "" });
  globalThis.document = {
    createElement: () => mirror,
    createTextNode: text => ({ text }),
    body: { append(element) { assert.equal(element, mirror); } },
    createRange: () => ({
      setStart(node, offset) { assert.equal(offset, field.selectionStart); },
      setEnd(node, offset) { assert.equal(offset, field.selectionEnd); },
      getClientRects: () => [{ top, bottom: top + 20, height: 20, left: 0, width: 40 }],
    }),
  };
  try {
    const start = field.value.indexOf("Heading");
    revealSelection(field, start, start + 7);
    assert.equal(field.selectionStart, start);
    assert.equal(field.selectionEnd, start + 7);
    assert.equal(field.scrollTop, 390);
    // A visible target must not move the viewport unnecessarily.
    revealSelection(field, start, start + 7);
    assert.equal(field.scrollTop, 390);
    // A wraparound from the end reaches the first match.
    top = 32;
    revealSelection(field, 0, 5);
    assert.equal(field.scrollTop, 0);
    assert.equal(removed, 3);
  } finally {
    globalThis.document = oldDocument;
    globalThis.getComputedStyle = oldStyle;
  }
});

test("format picker uses captured selection, rejecting changed source or mode", async () => {
  const { formattingRange } = await import("../src/editorSelection.ts");
  const target = { body: "Select these words", mode: "write", range: { start: 7, end: 12 } };
  assert.deepEqual(formattingRange(target, target.body, "write"), { start: 7, end: 12 });
  assert.equal(formattingRange(target, "Different document", "write"), null);
  assert.equal(formattingRange(target, target.body, "visual"), null);
  assert.equal(formattingRange(null, target.body, "write"), null);
});

test("context snapshots reject stale documents, modes and invalid offsets", async () => {
  const { contextRange } = await import("../src/editorSelection.ts");
  const target={body:"hello world",mode:"write",pageId:2,direction:"backward",range:{start:0,end:5}};
  assert.deepEqual(contextRange(target,target.body,"write",2),target.range);
  assert.equal(contextRange(target,target.body,"write",3),null);
  assert.equal(contextRange(target,"changed","write",2),null);
  assert.equal(contextRange(target,target.body,"visual",2),null);
  assert.equal(contextRange({...target,range:{start:5,end:3}},target.body,"write",2),null);
  assert.equal(contextRange({...target,range:{start:0,end:100}},target.body,"write",2),null);
});
