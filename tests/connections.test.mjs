import { test } from "node:test";
import assert from "node:assert/strict";
import { pageFacts, connectionRoutes } from "../src/connectionsModel.ts";
const pages = [
  { id: 1, title: "Engine", notebookId: 1, updatedAt: "" },
  { id: 2, title: "Song", notebookId: 2, updatedAt: "" },
  { id: 3, title: "Lesson", notebookId: null, updatedAt: "" },
];
test("real Markdown links are deduplicated and resolved across notebooks", () => {
  const facts = pageFacts("[Song](atlas:page/2) [same](Song.md) [Lesson][learn]\n\n[learn]: ./Lesson.md", pages);
  assert.deepEqual(facts.targets, [2, 3]);
  assert.equal(facts.unresolved, 0);
  assert.equal(facts.words, 3);
});
test("literal examples, image URLs and external links do not create routes", () => {
  const facts = pageFacts('\\[Example](atlas:page/2)\n\n`[code](atlas:page/2)`\n\n~~~md\n[code](atlas:page/2)\n~~~\n\n![image](Song.md) [web](https://example.org/Song.md)\n\n<a href="atlas:page/2">HTML</a>', pages);
  assert.deepEqual(facts.targets, []);
  assert.equal(facts.unresolved, 0);
});
test("missing and ambiguous local links are identified", () => {
  const facts = pageFacts("[Missing](atlas:page/99) [Ambiguous](Song.md)", [...pages, { ...pages[1], id: 4 }]);
  assert.deepEqual(facts.targets, []);
  assert.equal(facts.unresolved, 2);
});
test("word count handles normal lyrics, accents and Markdown formatting", () => {
  assert.equal(pageFacts("# My song\n\n**Café** night's light\nWe sing along\n🎵", pages).words, 8);
});
test("incoming and outgoing routes reflect saved link direction", () => {
  const snapshot = { pages, notebooks: [], facts: new Map([
    [1, pageFacts("[song](atlas:page/2)", pages)],
    [2, pageFacts("[lesson](atlas:page/3)", pages)],
    [3, pageFacts("", pages)],
  ]) };
  assert.deepEqual(connectionRoutes(snapshot, 2).incoming.map(p => p.id), [1]);
  assert.deepEqual(connectionRoutes(snapshot, 2).outgoing.map(p => p.id), [3]);
  assert.deepEqual(connectionRoutes(snapshot, 3).outgoing, []);
});
