import { test } from "node:test";
import assert from "node:assert/strict";
import { compatibilityEnvironment } from "../scripts/tauri-launch.mjs";

const flags = { WEBKIT_DISABLE_DMABUF_RENDERER: "1", WEBKIT_DISABLE_COMPOSITING_MODE: "1" };

test("WSL dev receives the known compatibility flags", () => {
  assert.deepEqual(compatibilityEnvironment(["dev"], {}, "linux", "6.18.58.1-microsoft-standard-WSL2"), flags);
  assert.deepEqual(compatibilityEnvironment(["dev"], { WSL_DISTRO_NAME: "Arch" }, "linux", "custom"), flags);
});

test("local native systems and non-dev commands are unchanged", () => {
  assert.deepEqual(compatibilityEnvironment(["dev"], {}, "linux", "6.18.58"), {});
  assert.deepEqual(compatibilityEnvironment(["dev"], { WSL_DISTRO_NAME: "Arch" }, "win32", "10.0"), {});
  assert.deepEqual(compatibilityEnvironment(["build"], {}, "linux", "microsoft"), {});
});

test("explicit rendering settings and opt-out are respected", () => {
  assert.deepEqual(compatibilityEnvironment(["dev"], { WEBKIT_DISABLE_DMABUF_RENDERER: "0" }, "linux", "microsoft"), { WEBKIT_DISABLE_COMPOSITING_MODE: "1" });
  assert.deepEqual(compatibilityEnvironment(["dev"], { ATLAS_WSL_COMPAT: "0" }, "linux", "microsoft"), {});
});
