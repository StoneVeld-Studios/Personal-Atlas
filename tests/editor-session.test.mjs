import {test} from "node:test";
import assert from "node:assert/strict";
import {parseEditorSession,resolveEditorSession,restoreViewport,MAX_SESSION_TABS} from "../src/editorSession.ts";

const example={version:1,tabs:[1,2,3],activeId:2,revision:4,mode:"write",
  viewport:{start:2,end:8,direction:"backward",top:120,left:5}};
test("session stores bounded metadata, not document text",()=>{
  assert.deepEqual(parseEditorSession(JSON.stringify({...example,body:"private",title:"private"})),example);
  assert.equal(parseEditorSession("bad"),null);
  assert.equal(parseEditorSession('{"version":2}'),null);
  const many=parseEditorSession(JSON.stringify({...example,tabs:[-1,0,"1",1,1,...Array.from({length:100},(_,i)=>i+2)]}));
  assert.equal(many.tabs.length,MAX_SESSION_TABS);
  assert.equal(many.tabs[0],1);
});
test("resume filters stale tabs, preserves order and handles explicitly closed pages",()=>{
  assert.deepEqual(resolveEditorSession(example,9,[1,2,9]),{tabs:[1,2],activeId:2});
  assert.deepEqual(resolveEditorSession(example,9,[1,9]),{tabs:[1],activeId:null});
  assert.deepEqual(resolveEditorSession(null,9,[9]),{tabs:[9],activeId:9});
  assert.deepEqual(resolveEditorSession({...example,activeId:null},9,[9]),{tabs:[],activeId:null});
});
test("viewport is restored only to its exact document revision and valid range",()=>{
  const session=parseEditorSession(JSON.stringify(example));
  assert.deepEqual(restoreViewport(session,2,4,8),example.viewport);
  assert.equal(restoreViewport(session,3,4,8),null);
  assert.equal(restoreViewport(session,2,5,8),null);
  assert.equal(restoreViewport(session,2,4,7),null);
  for(const viewport of [{...example.viewport,start:9},{...example.viewport,top:-1},{...example.viewport,end:2.5},{...example.viewport,direction:"unknown"}]){
    assert.equal(parseEditorSession(JSON.stringify({...example,viewport})).viewport,null);
  }
  assert.equal(parseEditorSession(JSON.stringify({...example,mode:"preview"})).viewport,null);
});
