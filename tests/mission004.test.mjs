import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import { formatMarkdown } from "../src/formatMarkdown.ts";
import { formatAlignment, toggleDecoration, formatFontSize } from "../src/fontSize.ts";
import { parseMarkdown, toggleTask, visualBlocks, replaceSourceRange } from "../src/markdownModel.ts";
import { localPreviewOptions } from "../src/markdownPreview.ts";
import { pageFacts } from "../src/connectionsModel.ts";
import { parsePreferences } from "../src/workspace.ts";
const pages = [{ id: 1, title: "Notes", notebookId: null, updatedAt: "" }];
const render = (body, onTask, visual = false) => renderToStaticMarkup(createElement(Markdown, { ...localPreviewOptions(pages, () => {}, onTask, visual), children: body }));

test("GFM tables, strikethrough and tasks use one parser; routes inside tables remain intact", () => {
  const body = "| A | B |\n| --- | --- |\n| ~~Old~~ | [Notes](atlas:page/1) |\n\n- [ ] Item";
  const html = render(body, () => {});
  assert.match(html, /<table>/);
  assert.match(html, /<del>Old<\/del>/);
  assert.match(html, /<input type="checkbox" aria-label="Mark task complete"/);
  assert.deepEqual(pageFacts(body, pages), { words: 5, targets: [1], unresolved: 0 });
  assert.match(render(body), /disabled=""/);
  assert.match(render(body, () => {}, true), /data-atlas-block="0"/);
});

test("toggle an exact task marker in nested, ordered and repeated tasks without touching code", () => {
  const body = "- [ ] same\n  - [X] same\n\n1. [ ] ordered\n\n```md\n- [ ] not a task\n```";
  const nested = body.indexOf("- [X]");
  assert.equal(toggleTask(body, nested, false), body.replace("[X]", "[ ]"));
  assert.equal(toggleTask(body, 0, true), body.replace("[ ]", "[x]"));
  assert.equal(toggleTask(body, body.indexOf("1. "), true), body.replace("1. [ ]", "1. [x]"));
  assert.equal(toggleTask(body, body.indexOf("- [ ] not"), true), body);
  assert.equal(toggleTask(body, 1, true), body);
});

test("safe decoration composes with sizing, preserves source and excludes arbitrary styling", () => {
  const body = "**Hello** world";
  const highlight = toggleDecoration(body, 2, 7, "highlight");
  assert.equal(highlight.ok, true);
  const underline = toggleDecoration(highlight.selection.body, highlight.selection.start, highlight.selection.end, "underline");
  assert.equal(underline.ok, true);
  const sized = formatFontSize(underline.selection.body, underline.selection.start, underline.selection.end, 24);
  assert.equal(sized.ok, true);
  const html = render(sized.selection.body);
  assert.match(html, /background-color:#efc451/);
  assert.match(html, /text-decoration:underline/);
  assert.match(html, /font-size:2rem/);
  assert.equal(pageFacts(sized.selection.body, []).words, 2);
  const restored = toggleDecoration(highlight.selection.body, highlight.selection.start, highlight.selection.end, "highlight");
  assert.equal(restored.selection.body, body);
  assert.doesNotMatch(render('<span style="background-color: #efc451" onclick="alert(1)">Bad</span>'), /onclick=|background-color:/);
});

test("alignment is paragraph-scoped, repeatable, and rejects cross-block selections", () => {
  const body = "Hello **world**\n\nSecond paragraph";
  const centered = formatAlignment(body, 2, 5, "center");
  assert.equal(centered.ok, true);
  assert.match(render(centered.selection.body), /display:block;text-align:center/);
  const right = formatAlignment(centered.selection.body, centered.selection.start, centered.selection.end, "right");
  assert.equal(right.ok, true);
  assert.equal(right.selection.body.match(/text-align:/g).length, 1);
  assert.equal(formatAlignment(body, 0, body.length, "justify").ok, false);
  assert.equal(formatAlignment("# title", 2, 6, "center").ok, true);
});

test("table insertion stays outside the enclosing link or paragraph and keeps the prior text", () => {
  const body = "[Notes](atlas:page/1) text\n\nNext";
  const result = formatMarkdown(body, 3, 3, "table");
  assert.ok(result.body.startsWith("[Notes](atlas:page/1) text\n\n|"));
  assert.equal(result.body.slice(result.start, result.end), "Column 1");
  assert.deepEqual(pageFacts(result.body, pages).targets, [1]);
  assert.equal(parseMarkdown(result.body).children.some(n => n.type === "table"), true);
});

test("visual editing replaces only the chosen block and preserves references, line endings and unknown markup", () => {
  const body = "# Title\r\n\r\nA lyric\r\nAnother line\r\n\r\n[Ref][note]\r\n\r\n[note]: Notes.md\r\n\r\n<custom>keep</custom>";
  const block = visualBlocks(body)[1];
  const result = replaceSourceRange(body, block, "New lyric\r\nNew line");
  assert.equal(result.body, body.replace("A lyric\r\nAnother line", "New lyric\r\nNew line"));
  assert.equal(result.body.slice(result.range.start, result.range.end), "New lyric\r\nNew line");
  assert.deepEqual(pageFacts(result.body, pages).targets, [1]);
  assert.throws(() => replaceSourceRange(body, { start: -1, end: 0 }, ""), RangeError);
  assert.equal(parsePreferences('{"editorView":"Visual"}').editorView, "Visual");
});

test("heading alignment preserves levels, decorations, Setext syntax and repeated changes", () => {
  for (const [body, level] of [["#### Another **Test** Block", 4], ["Title\n=====", 1], ["## Heading ##", 2]]) {
    const centered = formatAlignment(body, 0, body.length, "center");
    assert.equal(centered.ok, true, centered.message);
    assert.match(render(centered.selection.body), new RegExp(`<h${level}><span style="display:block;text-align:center">`));
    const right = formatAlignment(centered.selection.body, centered.selection.start, centered.selection.end, "right");
    assert.equal(right.ok, true, right.message);
    assert.equal((right.selection.body.match(/text-align:/g) || []).length, 1);
    assert.match(render(right.selection.body), /text-align:right/);
    assert.equal(pageFacts(right.selection.body, []).words, pageFacts(body, []).words);
  }
});
