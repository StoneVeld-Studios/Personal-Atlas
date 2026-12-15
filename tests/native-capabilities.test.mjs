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
  assert.equal(capability.remote, undefined, "Remote web content must not acquire native commands");
  assert.equal(capability.local, undefined, "Use the default local-only capability");
});

test("Alpha retains the isolated application identity and restrictive local CSP",()=>{
  const base=JSON.parse(read("../src-tauri/tauri.conf.json"));
  const alpha=JSON.parse(read("../src-tauri/tauri.alpha.conf.json"));
  assert.equal(alpha.identifier,"za.co.stoneveldstudios.inkveld-alpha");
  assert.equal(alpha.app.windows[0].devtools,false);
  assert.equal(alpha.app.security,undefined,"Alpha must inherit the reviewed security configuration");
  assert.deepEqual(base.app.security.capabilities,["atlas-shell"]);
  const csp=Object.fromEntries(base.app.security.csp.split(";").map(rule=>{
    const [key,...values]=rule.trim().split(/\s+/);return [key,values];
  }));
  assert.deepEqual(csp["default-src"],["'self'"]);
  assert.deepEqual(csp["script-src"],["'self'"]);
  assert.deepEqual(csp["connect-src"],["'self'","ipc:","http://ipc.localhost"]);
  for(const key of ["object-src","frame-src","base-uri","form-action"])assert.deepEqual(csp[key],["'none'"]);
});
test("document save verifies the exact protected request inside the write transaction",()=>{
  const source=read("../src-tauri/src/documents.rs");
  const save=source.slice(source.indexOf("fn save_document("),source.indexOf("impl Store {"));
  assert.match(save,/transaction_with_behavior\(TransactionBehavior::Immediate\)[\s\S]*?recovery\.draft\.as_ref\(\) != Some\(&request\)[\s\S]*?let id = match/);
  assert.match(save,/replace_draft\(&tx, generation, None\)\?[\s\S]*?tx\.commit\(\)/);
});
