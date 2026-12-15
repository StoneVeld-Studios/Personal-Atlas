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

test("size and colour apply to multiple selected list items without altering markers", async () => {
  const { formatFontColour } = await import("../src/fontSize.ts");
  const body = "# Products\n\n- Product 1\n- Product 2\n- Product 3\n\nEnd";
  const start = body.indexOf("- Product");
  const end = body.indexOf("\n\nEnd");
  const size = formatFontSize(body, start, end, 24);
  assert.equal(size.ok, true, size.message);
  assert.equal((render(size.selection.body).match(/font-size:2rem/g) || []).length, 3);
  assert.equal((render(size.selection.body).match(/<li>/g) || []).length, 3);
  const resized = formatFontSize(size.selection.body, size.selection.start, size.selection.end, 36);
  assert.equal(resized.ok, true, resized.message);
  assert.equal((resized.selection.body.match(/font-size:/g) || []).length, 3);
  const colour = formatFontColour(resized.selection.body, resized.selection.start, resized.selection.end, "Rose");
  assert.equal(colour.ok, true, colour.message);
  assert.equal((render(colour.selection.body).match(/--ink-rose/g) || []).length, 3);
  assert.equal(pageFacts(colour.selection.body, []).words, pageFacts(body, []).words);
  const reset = formatFontSize(size.selection.body, size.selection.start, size.selection.end, "default");
  assert.equal(reset.ok, true, reset.message);
  assert.equal(reset.selection.body, body);
});

test("nested underline and highlight toggle independently without duplicate wrappers", async () => {
  const { toggleDecoration } = await import("../src/fontSize.ts");
  const original = "A **styled** phrase 🌍";
  let selection = { body: original, start: 0, end: original.length };
  for (const [kind, underlines, highlights] of [
    ["underline",1,0], ["highlight",1,1], ["underline",0,1],
    ["underline",1,1], ["highlight",1,0], ["underline",0,0],
  ]) {
    const result = toggleDecoration(selection.body, selection.start, selection.end, kind);
    assert.equal(result.ok, true, result.message);
    selection = result.selection;
    assert.equal((selection.body.match(/text-decoration: underline/g) || []).length, underlines);
    assert.equal((selection.body.match(/background-color: #efc451/g) || []).length, highlights);
    assert.match(render(selection.body), /<strong>styled<\/strong>/);
  }
  assert.equal(selection.body, original);
});

test("duplicate coextensive decorations can be removed without stripping other styles", async () => {
  const { toggleDecoration } = await import("../src/fontSize.ts");
  const u = '<span style="text-decoration: underline">';
  const h = '<span style="background-color: #efc451">';
  const body = u + h + u + "word</span></span></span>";
  const result = toggleDecoration(body, body.indexOf("word"), body.indexOf("word") + 4, "underline");
  assert.equal(result.ok, true, result.message);
  assert.equal(result.selection.body, h + "word</span>");
});

test("partial decorated text is not wrapped again or silently expanded", async () => {
  const { toggleDecoration } = await import("../src/fontSize.ts");
  const body = '<span style="text-decoration: underline">hello world</span>';
  const start = body.indexOf("world");
  assert.equal(toggleDecoration(body, start, start + 5, "underline").ok, false);
});

test("persistent document fonts and highlight colours replace rather than stack", async () => {
  const { formatFontFamily, formatHighlight, toggleDecoration, documentFonts, highlightColours } = await import("../src/fontSize.ts");
  const original = "A **styled** phrase";
  let selection = {body:original,start:0,end:original.length};
  function apply(fn,value) {
    const result = fn(selection.body,selection.start,selection.end,value);
    assert.equal(result.ok,true,result.message);
    selection = result.selection;
    assert.match(render(selection.body), /<strong>styled<\/strong>/);
  }
  for (const font of Object.keys(documentFonts)) {
    apply(formatFontFamily,font);
    assert.equal((selection.body.match(/font-family:/g)||[]).length,1);
    assert.ok(render(selection.body).includes("font-family:"+documentFonts[font]));
  }
  for (const colour of Object.keys(highlightColours)) {
    apply(formatHighlight,colour);
    assert.equal((selection.body.match(/background-color:/g)||[]).length,1);
    assert.ok(render(selection.body).includes("background-color:"+highlightColours[colour]));
  }
  apply(formatFontFamily,"Georgia");
  assert.equal((selection.body.match(/font-family:/g)||[]).length,1);
  apply(formatHighlight,"default");
  assert.doesNotMatch(selection.body,/background-color:/);
  apply(formatFontFamily,"default");
  assert.equal(selection.body,original);
  const gold = toggleDecoration(original,0,original.length,"highlight");
  assert.equal(gold.ok,true);
  assert.match(gold.selection.body,/background-color: #efc451/);
  const recolour = formatHighlight(gold.selection.body,gold.selection.start,gold.selection.end,"Green");
  assert.equal(recolour.ok,true);
  assert.doesNotMatch(recolour.selection.body,/#efc451/);
});

test("document appearance rejects arbitrary CSS and partial existing marks", async () => {
  const { formatFontFamily, formatHighlight } = await import("../src/fontSize.ts");
  assert.equal(formatFontFamily("word",0,4,"Arial; background:url(https://example.com)").ok,false);
  assert.equal(formatHighlight("word",0,4,"#ffffff").ok,false);
  assert.doesNotMatch(render('<span style="font-family: Arial, sans-serif" onclick="alert(1)">word</span>'),/font-family:|onclick=/);
  const body = '<span style="background-color: #9ac88e">hello world</span>';
  const start = body.indexOf("world");
  assert.equal(formatHighlight(body,start,start+5,"Red").ok,false);
});
