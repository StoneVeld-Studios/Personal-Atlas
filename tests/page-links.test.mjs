import { test } from "node:test";
import assert from "node:assert/strict";
import { pageLink, resolvePageLink } from "../src/pageLinks.ts";
const page = { id: 7, title: "Engine [notes]", notebookId: 1, updatedAt: "" };
test("generated links are stable through rename and movement", () => {
  assert.equal(pageLink(page), "[Engine \\[notes\\]](atlas:page/7)");
  const renamed = { ...page, title: "New title", notebookId: 2 };
  assert.equal(resolvePageLink("atlas:page/7", [renamed]), renamed);
});
test("relative title links resolve only to a unique local page", () => {
  assert.equal(resolvePageLink("./Engine%20%5Bnotes%5D.md", [page]), page);
  assert.equal(resolvePageLink("Engine%20%5Bnotes%5D.md", [page, { ...page, id: 8 }]), undefined);
  for (const url of ["../Engine%20%5Bnotes%5D.md", "file:///Engine%20%5Bnotes%5D.md", "javascript:alert(1)", "https://bad.test/Engine.md", "%2FEngine.md", "atlas:page/8", "%zz.md"]) {
    assert.equal(resolvePageLink(url, [page]), undefined);
  }
});

test("duplicate-title warnings are scoped by notebook, exclude the current page and normalize Unicode", async()=>{
  const {duplicateTitles,duplicateTitleKey,jumpCandidates}=await import("../src/pageLinks.ts");
  const pages=[
    {id:1,title:"Café",notebookId:2,updatedAt:""},
    {id:2,title:"CAFE\u0301",notebookId:2,updatedAt:""},
    {id:3,title:"Café",notebookId:3,updatedAt:""},
    {id:4,title:"Café",notebookId:null,updatedAt:""},
  ];
  assert.deepEqual(duplicateTitles(pages," café ",2,1).map(p=>p.id),[2]);
  assert.deepEqual(duplicateTitles(pages,"Café",2,null).map(p=>p.id),[1,2]);
  assert.deepEqual(duplicateTitles(pages,"Café",null,null).map(p=>p.id),[4]);
  assert.deepEqual(duplicateTitles(pages,"Café",99,null),[]);
  assert.notEqual(duplicateTitleKey("Café",2,1,[pages[1]]),duplicateTitleKey("Café",2,1,[pages[1],pages[0]]));
  assert.deepEqual(jumpCandidates(pages,"café",1).map(p=>p.id),[3,4]);
  assert.deepEqual(jumpCandidates(pages,"",1).map(p=>p.id),[2,3,4]);
});
