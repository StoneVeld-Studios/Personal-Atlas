import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("native handlers, generated manifest and main-window capability agree exactly", () => {
  const main = read("../src-tauri/src/main.rs");
  const manifest = read("../src-tauri/build.rs");
  const capability = JSON.parse(read("../src-tauri/capabilities/atlas-shell.json"));
  const handlers = [...main.matchAll(/#\[tauri::command\]\s*async fn (\w+)\(/g)].map(match => match[1]);
  const registration = main.match(/tauri::generate_handler!\[([^\]]+)\]/s);
  const commands = manifest.match(/\.commands\(&\[([^\]]+)\]/s);
  assert.ok(registration && commands, "Native registration and manifest must exist");
  const registered = registration[1].split(",").map(value => value.trim()).filter(Boolean);
  const generated = [...commands[1].matchAll(/"(\w+)"/g)].map(match => match[1]);
  assert.ok(handlers.length > 0);
  const sorted = values => [...values].sort();
  assert.deepEqual(sorted(registered), sorted(handlers), "All handlers must be registered");
  assert.deepEqual(sorted(generated), sorted(handlers), "All handlers need generated command permissions");
  assert.deepEqual(sorted(capability.permissions), sorted(handlers.map(name => "allow-" + name.replaceAll("_", "-"))),
    "Only explicitly registered commands may be granted to the window");
  assert.deepEqual(capability.windows, ["main"]);
});
