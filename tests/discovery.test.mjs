import {test} from "node:test";
import assert from "node:assert/strict";
import {discoveryPage,discoveryLocation,discoveryExcerpt,titleMatches,DISCOVERY_PAGE_SIZE} from "../src/discoveryModel.ts";
const pages=Array.from({length:29},(_,i)=>({id:i+1,title:"Notes",notebookId:i%2?1:null,updatedAt:""}));
test("Discovery exposes later result pages and clamps out-of-range navigation",()=>{
  assert.equal(DISCOVERY_PAGE_SIZE,12);
  assert.deepEqual(discoveryPage(pages,[],false,1).items.map(p=>p.id),Array.from({length:12},(_,i)=>i+13));
  assert.deepEqual(discoveryPage(pages,[],false,99).items.map(p=>p.id),[25,26,27,28,29]);
  assert.equal(discoveryPage(pages,[29],true,2).page,0);
  assert.equal(discoveryPage(pages,[29],true,2).items[0].id,29);
  assert.equal(discoveryPage([],[],false,9).total,0);
});
test("result identity includes region, notebook and stable page ID",()=>{
  const notebooks=[{id:1,name:"Research",pageCount:2,regionId:7}];
  const regions=[{id:7,name:"Home",notebookCount:1}];
  assert.equal(discoveryLocation(pages[1],notebooks,regions),"Home · Research · Page #2");
  assert.equal(discoveryLocation(pages[1],[],[]),"Notebook #1 · Page #2");
  assert.equal(discoveryLocation(pages[0],notebooks,regions),"Loose pages · Page #1");
});
test("literal content excerpts include the source line and title matching follows SQLite case folding",()=>{
  const excerpt=discoveryExcerpt("First\r\nSecond\n100% [part].","[PART]");
  assert.equal(excerpt.match,"[part]");
  assert.equal(excerpt.line,3);
  assert.equal(discoveryExcerpt("text","missing"),null);
  assert.equal(discoveryExcerpt("text"," "),null);
  assert.equal(titleMatches("Engine [Part]","[PART]"),true);
  assert.equal(titleMatches("Café","CAFÉ"),false);
  assert.equal(titleMatches("Engine"," "),false);
});

test("Discovery restoration follows stable page identity after reordering", async()=>{
  const {restoreDiscoveryPosition}=await import("../src/discoveryModel.ts");
  const reordered=[pages[14],...pages.filter(p=>p.id!==15)];
  assert.deepEqual(restoreDiscoveryPosition(reordered,[],false,1,2,15),{page:0,index:0});
  assert.deepEqual(restoreDiscoveryPosition(pages,[15,29],true,1,2,29),{page:0,index:1});
});
test("Discovery restoration clamps missing selections and empty results",async()=>{
  const {restoreDiscoveryPosition}=await import("../src/discoveryModel.ts");
  assert.deepEqual(restoreDiscoveryPosition(pages.slice(0,3),[],false,9,10,29),{page:0,index:2});
  assert.deepEqual(restoreDiscoveryPosition([],[],false,9,10,29),{page:0,index:0});
});
