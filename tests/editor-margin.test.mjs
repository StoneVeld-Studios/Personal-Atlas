import {test} from "node:test";
import assert from "node:assert/strict";
import {sourceLines,cursorPosition,compareLines,revisionLineStates} from "../src/editorMargin.ts";
import {parsePreferences} from "../src/workspace.ts";

test("logical lines and cursor positions preserve CRLF, blank lines and Unicode",()=>{
  assert.deepEqual(sourceLines("one\r\n\r\nthree\n"),["one","","three",""]);
  assert.deepEqual(cursorPosition("first\r\n🌍a",9),{line:2,column:2});
  assert.deepEqual(cursorPosition("first\r\n🌍a",10),{line:2,column:3});
  assert.deepEqual(cursorPosition("",0),{line:1,column:1});
});
test("insertions do not mark unchanged following lines",()=>{
  assert.deepEqual(compareLines(["one","two","three"],["one","new","two","three"]),{matches:[0,null,1,2],deleted:0});
  assert.deepEqual(compareLines(["one","two","three"],["one","three"]),{matches:[0,2],deleted:1});
});
test("only a confirmed saved baseline produces saved markers",()=>{
  assert.deepEqual(revisionLineStates("one\nnew","one\nold",null).states,["unchanged","unsaved"]);
  assert.deepEqual(revisionLineStates("one\nnew","one\nnew","one\nold").states,["unchanged","saved"]);
  assert.deepEqual(revisionLineStates("one\nnew\nextra","one\nnew","one\nold").states,["unchanged","saved","unsaved"]);
  assert.deepEqual(revisionLineStates("one\nnew","one\nnew",null).states,["unchanged","unchanged"]);
  assert.deepEqual(revisionLineStates("new","",null),{states:["unsaved"],removed:0,savedComparisonAvailable:true});
  assert.deepEqual(revisionLineStates("","",null).states,["unchanged"]);
});
test("line comparison has a bounded cost and never invents markers",()=>{
  const before=Array.from({length:600},(_,i)=>"old"+i);
  const after=Array.from({length:600},(_,i)=>"new"+i);
  assert.equal(compareLines(before,after),null);
  assert.equal(revisionLineStates(after.join("\n"),before.join("\n"),null).states,null);
  assert.equal(compareLines(before,["inserted",...before]).deleted,0);
});
test("line margin preferences are independent and opt-in",()=>{
  assert.equal(parsePreferences(null).showLineNumbers,false);
  assert.equal(parsePreferences(null).showLineChanges,false);
  const p=parsePreferences('{"showLineNumbers":true,"showLineChanges":true}');
  assert.equal(p.showLineNumbers,true);
  assert.equal(p.showLineChanges,true);
  assert.equal(p.wordWrap,true);
});

test("current line tint follows the caret and clips at viewport boundaries", async()=>{
  const {currentLineBand}=await import("../src/editorMargin.ts");
  assert.deepEqual(currentLineBand(1,20,8,0,100),{top:8,height:20});
  assert.deepEqual(currentLineBand(4,20,8,70,100),{top:0,height:18});
  assert.deepEqual(currentLineBand(5,20,8,0,100),{top:88,height:12});
  assert.deepEqual(currentLineBand(7,20,8,0,100),{top:100,height:0});
  assert.deepEqual(currentLineBand(1,20,8,50,100),{top:0,height:0});
  assert.deepEqual(currentLineBand(1,NaN,8,0,100),{top:0,height:0});
  assert.equal(parsePreferences(null).highlightCurrentLine,false);
  assert.equal(parsePreferences('{"highlightCurrentLine":true}').highlightCurrentLine,true);
});
