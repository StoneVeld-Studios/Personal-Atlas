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
