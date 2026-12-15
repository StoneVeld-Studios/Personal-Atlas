import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedSection, availableSections, defaultPreferences, parsePreferences, resetPreferences, textSizes } from "../src/workspace.ts";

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
  assert.deepEqual(parsePreferences('{"level":"Explorer","textSize":"150","age":10}'), { ...defaultPreferences, level: "Explorer", textSize: "150" });
  assert.deepEqual(parsePreferences('{"level":"Advanced","textSize":200}'), { ...defaultPreferences, level: "Advanced", textSize: "100" });
});

test("nickname and favourites persist without changing old preferences", () => {
  assert.deepEqual(parsePreferences(JSON.stringify({ level: "Explorer", textSize: "125", nickname: " Leon ", favourites: [7,7,8,-2,"3",0] })), { ...defaultPreferences, level: "Explorer", textSize: "125", nickname: "Leon", favourites: [7,8] });
});

test("word wrap defaults on and can be disabled without changing a document", () => {
  assert.equal(parsePreferences(null).wordWrap, true);
  assert.equal(parsePreferences('{"wordWrap":false}').wordWrap, false);
  assert.equal(parsePreferences('{"wordWrap":"false"}').wordWrap, true);
});

test("compact workspace scales persist without changing the default or document preferences", () => {
  assert.deepEqual(textSizes, ["80", "90", "95", "100", "125", "150", "200"]);
  for (const textSize of textSizes) {
    const chosen = parsePreferences(JSON.stringify({ textSize, nickname: "Reviewer", writingFont: "Mono", largeControls: true }));
    assert.equal(chosen.textSize, textSize);
    assert.equal(chosen.writingFont, "Mono");
    assert.equal(chosen.largeControls, true);
    assert.deepEqual(parsePreferences(JSON.stringify(chosen)), chosen);
    assert.equal(resetPreferences(chosen).textSize, "100");
  }
  for (const textSize of ["0", "79", "90.5", "201", "80%", 80, null]) {
    assert.equal(parsePreferences(JSON.stringify({ textSize })).textSize, "100");
  }
});

test("local standard font families persist and unknown fonts fall back", () => {
  for (const writingFont of ["Original", "Sans", "Serif", "Mono", "Arial", "Georgia", "Verdana", "Courier New"]) {
    assert.equal(parsePreferences(JSON.stringify({writingFont})).writingFont, writingFont);
  }
  assert.equal(parsePreferences('{"writingFont":"unknown"}').writingFont, "Original");
});
