import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import { formatFontSize, selectedFontSize } from "../src/fontSize.ts";
import { localPreviewOptions } from "../src/markdownPreview.ts";
import { pageFacts } from "../src/connectionsModel.ts";
const pages = [{ id: 2, title: "Song", notebookId: 1, updatedAt: "" }];
const render = body => renderToStaticMarkup(createElement(Markdown, { ...localPreviewOptions(pages, () => {}), children: body }));

test("only selected words receive a document point size; Unicode is retained", () => {
  const body = "Hello 🌍 world!";
  const result = formatFontSize(body, 9, 14, 24);
  assert.equal(result.ok, true);
  const { selection } = result;
  assert.equal(selection.body, 'Hello 🌍 <span style="font-size: 24pt">world</span>!');
  assert.equal(selection.body.slice(selection.start, selection.end), "world");
  assert.equal(render(selection.body), '<p>Hello 🌍 <span style="font-size:2rem">world</span>!</p>');
  assert.equal(pageFacts(selection.body, pages).words, pageFacts(body, pages).words);
});

test("resizing and restoring a selected phrase do not accumulate wrappers", () => {
  const first = formatFontSize("one two", 4, 7, 18).selection;
  const resized = formatFontSize(first.body, first.start, first.end, 36).selection;
  assert.equal(selectedFontSize(resized.body, resized.start, resized.end), 36);
  assert.equal(resized.body, 'one <span style="font-size: 36pt">two</span>');
  assert.equal(formatFontSize(resized.body, resized.start, resized.end, "default").selection.body, "one two");
  assert.equal(formatFontSize(resized.body, 4, resized.body.length, "default").selection.body, "one two");
});

test("bold, headings and jump links retain their Markdown structure", () => {
  const bold = formatFontSize("**Hello**", 2, 7, 18).selection;
  assert.match(render(bold.body), /<strong><span style="font-size:1.5rem">Hello<\/span><\/strong>/);
  const h = formatFontSize("# Hello", 2, 7, 20).selection;
  assert.match(render(h.body), /<h1><span style=/);
  const link = formatFontSize("[Song](atlas:page/2)", 1, 5, 16).selection;
  assert.match(render(link.body), /<button[^>]*><span style=/);
  assert.deepEqual(pageFacts(link.body, pages).targets, [2]);
});

test("unsupported selections and sizes leave source unchanged", () => {
  for (const [body, start, end, size] of [
    ["hello", 0, 0, 18], ["a\n\nb", 0, 4, 18], ["hello", 0, 5, 999],
    ["`hello`", 1, 5, 18], ["**hello**", 1, 4, 18],
    ["[Song](atlas:page/2)", 7, 15, 18], ["hello", 0, 5, "default"],
  ]) assert.equal(formatFontSize(body, start, end, size).ok, false);
});

test("only exact paired allowlisted spans are active; raw HTML stays disabled", () => {
  const body = [
    '<span style="font-size: 24pt">Safe</span>',
    '<span style="font-size: 999pt">Invalid</span>',
    '<span style="font-size: 24pt; background: url(https://example.com)">Unsafe</span>',
    '<span style="font-size: 24pt" onclick="alert(1)">Unsafe</span>',
    '<span style="font-size: 24pt">Unclosed',
    '`<span style="font-size: 24pt">Code</span>`',
  ].join("\n\n");
  const markup = render(body);
  assert.equal((markup.match(/<span style=/g) || []).length, 1);
  assert.doesNotMatch(markup, /onclick=|url\(/);
  assert.match(markup, /<code>&lt;span/);
});

test("a soft line break in lyrics stays intact and partial word sizing does not change counts", () => {
  const verse = "Sing along\nUnder the stars";
  const sized = formatFontSize(verse, 0, verse.length, 18);
  assert.equal(sized.ok, true);
  assert.match(render(sized.selection.body), /Sing along\nUnder the stars/);
  const partial = formatFontSize("Universe", 1, 4, 18);
  assert.equal(partial.ok, true);
  assert.equal(pageFacts(partial.selection.body, pages).words, 1);
});
