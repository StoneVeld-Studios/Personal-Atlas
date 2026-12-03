import { test } from "node:test";
import assert from "node:assert/strict";
import { symbols, searchSymbols, insertSymbol } from "../src/symbols.ts";

test("catalogue searches offline by name, glyph and category", () => {
  assert.equal(searchSymbols("", "All").length, symbols.length);
  assert.ok(searchSymbols("heart", "Feelings").some(entry => entry.character === "❤️"));
  assert.ok(searchSymbols("π", "Math").some(entry => entry.name === "Pi"));
  assert.deepEqual(searchSymbols("heart", "Math"), []);
  assert.equal(new Set(symbols.map(entry => entry.character)).size, symbols.length);
});
test("inserts without removing existing text and returns the correct UTF-16 caret", () => {
  assert.deepEqual(insertSymbol("Hello world", 5, "🌍"), { body: "Hello🌍 world", cursor: 7 });
  assert.deepEqual(insertSymbol("a🌍b", 2, "✓"), { body: "a🌍✓b", cursor: 4 });
  assert.deepEqual(insertSymbol("", 0, "❤️"), { body: "❤️", cursor: 2 });
  assert.deepEqual(insertSymbol("abc", 99, "π"), { body: "abcπ", cursor: 4 });
});
