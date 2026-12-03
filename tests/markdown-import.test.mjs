import { test } from "node:test";
import assert from "node:assert/strict";
import { importMarkdown } from "../src/markdownImport.ts";

test("imports exact UTF-8 Markdown text as a draft", async () => {
  const body = "# Heading 🌍\r\n\r\n<script>plain source</script>\n";
  assert.deepEqual(await importMarkdown(new File([body], "My Page.MD")), { title: "My Page", body });
});

test("rejects wrong extension, malformed UTF-8, and oversized files", async () => {
  await assert.rejects(importMarkdown(new File(["# Hello"], "a.html")), /Choose a .md/);
  await assert.rejects(importMarkdown(new File([new Uint8Array([0xff])], "a.md")), /valid UTF-8/);
  await assert.rejects(importMarkdown(new File([new Uint8Array(4 * 1024 * 1024 + 1)], "a.md")), /4 MiB/);
});

test("bounds the imported title", async () => {
  const page = await importMarkdown(new File(["content"], "a".repeat(250) + ".markdown"));
  assert.equal(page.title.length, 200);
});
