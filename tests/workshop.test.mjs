import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
const vite=await createServer({server:{middlewareMode:true,hmr:false,watch:null,ws:false},appType:"custom"});
after(()=>vite.close());
const {workshopTools,filterWorkshop,inspectSavedPage}=await vite.ssrLoadModule("/src/workshopModel.ts");
test("Workshop distinguishes actual read-only inspections from planned and locked tools",()=>{
  assert.equal(workshopTools.length,10);
  assert.deepEqual(workshopTools.filter(t=>t.status==="available").map(t=>t.id),["statistics","headings","references"]);
  assert.deepEqual(filterWorkshop("dependency","Technical").map(t=>t.id),["dependencies"]);
  assert.deepEqual(filterWorkshop("","Protection").map(t=>t.id),["snapshot","restore"]);
});
const pages=[{id:1,title:"Research",notebookId:null,updatedAt:""},{id:2,title:"Notes",notebookId:3,updatedAt:""}];
test("inspection reuses real saved Markdown semantics",()=>{
  const body="# Heading\n\n[Notes](atlas:page/2) [Missing](atlas:page/99)\n\n`# Not heading`";
  const data=inspectSavedPage(body,pages);
  assert.equal(data.lines,5);
  assert.equal(data.headings.length,1);
  assert.equal(data.headings[0].title,"Heading");
  assert.deepEqual(data.facts.targets,[2]);
  assert.equal(data.facts.unresolved,1);
});
test("Workshop has no worker execution controls and Nexus retains real directional lanes",async()=>{
  const {default:Workshop}=await vite.ssrLoadModule("/src/Workshop.tsx");
  const markup=renderToStaticMarkup(createElement(Workshop,{}));
  assert.match(markup,/Worker execution is not enabled/);
  assert.match(markup,/Document Statistics/);
  assert.doesNotMatch(markup,/>Run(?: tool)?</);
  const {ConnectionRoutes}=await vite.ssrLoadModule("/src/Connections.tsx");
  const snapshot={pages,notebooks:[{id:3,name:"Lab",pageCount:1}],facts:new Map([[1,{words:4,targets:[2],unresolved:0}],[2,{words:2,targets:[],unresolved:0}]])};
  const nexus=renderToStaticMarkup(createElement(ConnectionRoutes,{snapshot,id:1,onOpen:()=>{}}));
  assert.match(nexus,/nexus-core/);
  assert.match(nexus,/SELECTED PAGE/);
  assert.match(nexus,/data-incoming="false"/);
  assert.match(nexus,/data-outgoing="true"/);
  assert.match(nexus,/Lab · Page #2/);
});
