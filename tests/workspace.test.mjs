import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedSection, availableSections, defaultPreferences, parsePreferences } from "../src/workspace.ts";

test("workspace levels progressively disclose sections", () => {
  assert.deepEqual(availableSections("Essential"), ["Horizon", "Page"]);
  assert.deepEqual(availableSections("Explorer"), ["Horizon", "Page", "Connections"]);
  assert.deepEqual(availableSections("Advanced"), ["Horizon", "Page", "Connections", "Workshop", "Command Centre"]);
});

test("switching workspace preserves permitted page navigation", () => {
  assert.equal(allowedSection("Essential", "Page"), "Page");
  assert.equal(allowedSection("Essential", "Command Centre"), "Horizon");
  assert.equal(allowedSection("Explorer", "Connections"), "Connections");
});

test("local preferences default safely and reject invalid values", () => {
  assert.deepEqual(parsePreferences(null), defaultPreferences);
  assert.deepEqual(parsePreferences("not JSON"), defaultPreferences);
  assert.deepEqual(parsePreferences('{"level":"unknown","textSize":"1000"}'), defaultPreferences);
  assert.deepEqual(parsePreferences('{"level":"Explorer","textSize":"150","age":10}'), { level: "Explorer", textSize: "150" });
  assert.deepEqual(parsePreferences('{"level":"Advanced","textSize":200}'), { level: "Advanced", textSize: "100" });
});
