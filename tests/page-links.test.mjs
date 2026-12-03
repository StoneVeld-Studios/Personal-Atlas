import { test } from "node:test";
import assert from "node:assert/strict";
import { pageLink, resolvePageLink } from "../src/pageLinks.ts";
const page = { id: 7, title: "Engine [notes]", notebookId: 1, updatedAt: "" };
test("generated links are stable through rename and movement", () => {
  assert.equal(pageLink(page), "[Engine \\[notes\\]](atlas:page/7)");
  const renamed = { ...page, title: "New title", notebookId: 2 };
  assert.equal(resolvePageLink("atlas:page/7", [renamed]), renamed);
});
test("relative title links resolve only to a unique local page", () => {
  assert.equal(resolvePageLink("./Engine%20%5Bnotes%5D.md", [page]), page);
  assert.equal(resolvePageLink("Engine%20%5Bnotes%5D.md", [page, { ...page, id: 8 }]), undefined);
  for (const url of ["../Engine%20%5Bnotes%5D.md", "file:///Engine%20%5Bnotes%5D.md", "javascript:alert(1)", "https://bad.test/Engine.md", "%2FEngine.md", "atlas:page/8", "%zz.md"]) {
    assert.equal(resolvePageLink(url, [page]), undefined);
  }
});
