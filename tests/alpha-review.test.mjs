import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

test("Alpha overrides identity and window only, retaining the local security policy", () => {
  const base = json("../src-tauri/tauri.conf.json");
  const alpha = json("../src-tauri/tauri.alpha.conf.json");
  assert.deepEqual(Object.keys(alpha).sort(), ["app", "identifier", "mainBinaryName", "productName"]);
  assert.equal(alpha.identifier, "za.co.stoneveldstudios.inkveld-alpha");
  assert.notEqual(alpha.identifier, base.identifier);
  assert.equal(alpha.mainBinaryName, "inkveld-alpha");
  assert.deepEqual(Object.keys(alpha.app), ["windows"]);
  assert.deepEqual(alpha.app.windows, [{
    ...base.app.windows[0], title: "Inkveld Alpha — Development Review", devtools: false,
  }]);
  assert.equal(base.app.security.capabilities[0], "atlas-shell");
  assert.equal(base.bundle.active, false);
  assert.equal(base.build.frontendDist, "../dist");
});
