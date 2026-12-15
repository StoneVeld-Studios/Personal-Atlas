import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {completeSafeClose} from "../src/safeClose.ts";

test("normal close waits for the latest checkpoint and passes its generation",async()=>{
  const calls=[];
  let confirm;
  const pending=new Promise(resolve=>{confirm=resolve});
  const close=completeSafeClose(true,async()=>{calls.push("checkpoint");await pending;return {generation:7,release:()=>calls.push("release")}},
    async()=>{throw Error("must use editor checkpoint")},async generation=>calls.push(generation));
  assert.deepEqual(calls,["checkpoint"]);
  confirm();
  await close;
  assert.deepEqual(calls,["checkpoint",7]);
});
test("close without an opened editor reads but never clears the existing draft",async()=>{
  const calls=[];
  await completeSafeClose(false,null,async()=>{calls.push("read");return {generation:9}},async generation=>calls.push(generation));
  assert.deepEqual(calls,["read",9]);
});
test("failed or unready checkpoints never authorize native close",async()=>{
  let finished=false;
  const finish=async()=>{finished=true};
  await assert.rejects(completeSafeClose(true,null,async()=>({generation:1}),finish),/initializing/);
  await assert.rejects(completeSafeClose(true,async()=>{throw Error("disk full")},async()=>({generation:1}),finish),/disk full/);
  assert.equal(finished,false);
});
test("native rejection releases the editor lock, preserving retry capability",async()=>{
  let released=0;
  const checkpoint=async()=>({generation:4,release:()=>released++});
  await assert.rejects(completeSafeClose(true,checkpoint,async()=>({generation:0}),async()=>{throw Error("generation changed")}),/generation changed/);
  assert.equal(released,1);
});
test("native close is intercepted and its narrow completion command confirms the recovery generation",async()=>{
  const main=await readFile(new URL("../src-tauri/src/main.rs",import.meta.url),"utf8");
  assert.match(main,/WindowEvent::CloseRequested[\s\S]*?api\.prevent_close\(\)/);
  assert.match(main,/async fn finish_close[\s\S]*?confirm_recovery_generation\(generation\)[\s\S]*?window\.destroy\(\)/);
  assert.match(main,/window\.label\(\) != "main"/);
});
