import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMarkdown } from "../src/formatMarkdown.ts";

test("bold and italic preserve surrounding Unicode and select the formatted text", () => {
  const result = formatMarkdown("Hi 🌍 world", 6, 11, "bold");
  assert.equal(result.body, "Hi 🌍 **world**");
  assert.equal(result.body.slice(result.start, result.end), "world");
  const italic = formatMarkdown("hello", 5, 5, "italic");
  assert.equal(italic.body, "hello*your words*");
  assert.equal(italic.body.slice(italic.start, italic.end), "your words");
});

test("heading and list format complete lines without disrupting other lines", () => {
  const heading = formatMarkdown("first\nsecond\nthird", 8, 10, "heading");
  assert.equal(heading.body, "first\n## second\nthird");
  const list = formatMarkdown("one\ntwo\nthree", 0, 8, "list");
  assert.equal(list.body, "- one\n- two\nthree");
  assert.equal(formatMarkdown(list.body, 0, 11, "list").body, "one\ntwo\nthree");
});

test("empty text, end of line and reversed selections remain valid", () => {
  assert.deepEqual(formatMarkdown("", 0, 0, "heading"), { body: "## ", start: 3, end: 3 });
  assert.equal(formatMarkdown("first\n", 6, 6, "list").body, "first\n- ");
  assert.equal(formatMarkdown("abc", 3, 0, "bold").body, "**abc**");
});

test("bold italic and strike toggle off, and combined marks preserve the other style", () => {
  const original = "Another Test Block";
  let x = { body: original, start: 0, end: original.length };
  for (const [style, expected] of [["bold","**Another Test Block**"],["italic","***Another Test Block***"],["bold","*Another Test Block*"],["italic",original],["strike","~~Another Test Block~~"],["strike",original]]) {
    x = formatMarkdown(x.body, x.start, x.end, style);
    assert.equal(x.message, undefined);
    assert.equal(x.body, expected);
    assert.equal(x.body.slice(x.start, x.end), original);
  }
});

test("semantic styles preserve list markers and existing size spans across repeated combinations", () => {
  const items = ['<span style="font-size: 20pt">Software no 1</span>', '<span style="font-size: 20pt">Software no 2</span>'];
  const list = marker => items.map(text => "- " + marker + text + marker).join("\n");
  const original = list("");
  let x = { body: original, start: 0, end: original.length };
  for (const [style, expected] of [["bold",list("**")],["italic",list("***")],["bold",list("*")],["italic",original],["strike",list("~~")],["strike",original]]) {
    x = formatMarkdown(x.body, x.start, x.end, style);
    assert.equal(x.message, undefined);
    assert.equal(x.body, expected);
  }
});

test("partial formatted selections, code and broken links fail safely", () => {
  for (const [body, start, end] of [["**hello**", 3, 5], ["`code`", 1, 5], ["[page](atlas:page/2)", 8, 12]]) {
    const result = formatMarkdown(body, start, end, "bold");
    assert.equal(result.body, body);
    assert.ok(result.message);
  }
});

test("mixed list formatting adds missing styles first, then removes all", () => {
  const body = "- **One**\n- Two\n- Three";
  const a = formatMarkdown(body, 0, body.indexOf("\n- Three"), "bold");
  assert.equal(a.body, "- **One**\n- **Two**\n- Three");
  const b = formatMarkdown(a.body, a.start, a.end, "bold");
  assert.equal(b.body, "- One\n- Two\n- Three");
});

test("ordered, task and star bullets stay intact, with whitespace outside delimiters", () => {
  const body = "1. One\n2. Two\n\n* [ ] Task A\n* [x] Task B";
  const selected = formatMarkdown(body, 0, body.length, "italic");
  assert.equal(selected.message, undefined);
  assert.equal(selected.body, "1. *One*\n2. *Two*\n\n* [ ] *Task A*\n* [x] *Task B*");
  assert.equal(formatMarkdown(selected.body, selected.start, selected.end, "italic").body, body);
  const word = formatMarkdown("A  word  B", 1, 9, "bold");
  assert.equal(word.body, "A  **word**  B");
});

test("a selected heading toggles without moving its heading marker", () => {
  const body = "#### Another Test Block";
  const bold = formatMarkdown(body, 0, body.length, "bold");
  assert.equal(bold.body, "#### **Another Test Block**");
  assert.equal(formatMarkdown(bold.body, bold.start, bold.end, "bold").body, body);
});

test("paragraph commands convert rather than accumulate incompatible markers", () => {
  const original = "Example **paragraph** 🌍";
  let result = {body: original, start: 0, end: original.length};
  for (const [format, prefix] of [["heading", "## "], ["list", "- "], ["checklist", "- [ ] "], ["numbered", "1. "], ["quote", "> "], ["heading", "## "], ["heading", ""]]) {
    result = formatMarkdown(result.body, result.start, result.end, format);
    assert.equal(result.message, undefined);
    assert.equal(result.body, prefix + original);
    assert.equal(result.body.slice(result.start, result.end), original);
  }
});

test("each simple paragraph type converts to every other type and toggles off", () => {
  const types = [["heading", "## "], ["list", "- "], ["checklist", "- [ ] "], ["numbered", "1. "], ["quote", "> "]];
  for (const [source, before] of types) for (const [target, after] of types) {
    const input = before + "Text";
    const result = formatMarkdown(input, before.length, input.length, target);
    assert.equal(result.message, undefined, source + " to " + target);
    assert.equal(result.body, (source === target ? "" : after) + "Text");
  }
});

test("block conversions preserve surrounding source, line endings and inline styling", () => {
  const input = "Before\r\n\r\n- **One**\r\n- Two\r\n\r\nAfter";
  const a = formatMarkdown(input, input.indexOf("- **One**"), input.indexOf("- Two") + 5, "checklist");
  assert.equal(a.message, undefined);
  assert.equal(a.body, "Before\r\n\r\n- [ ] **One**\r\n- [ ] Two\r\n\r\nAfter");
  const b = formatMarkdown(a.body, a.start, a.end, "checklist");
  assert.equal(b.body, "Before\r\n\r\n**One**\r\nTwo\r\n\r\nAfter");
});

test("complex existing structures are not silently flattened", () => {
  for (const body of ["- Parent\n  - Child", "> - Nested", "    code", "```js\nconst a = 1;\n```", "| A | B |\n| --- | --- |\n| C | D |", "Title\n=====", "[ref]: https://example.com"]) {
    const result = formatMarkdown(body, 0, body.length, "heading");
    assert.equal(result.body, body);
    assert.ok(result.message, body);
  }
});
