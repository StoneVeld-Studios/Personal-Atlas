import { pageFacts } from "./connectionsModel.ts";
import { documentHeadings } from "./markdownModel.ts";
import type { DocumentSummary } from "./documents";

export type ToolStatus = "available" | "planned" | "locked";
export type ToolCategory = "Writing & study" | "Technical" | "Organization" | "Protection";
export interface WorkshopTool {
  id:string; name:string; category:ToolCategory; status:ToolStatus;
  purpose:string; input:string; effect:string;
}
export const workshopTools: readonly WorkshopTool[] = [
  {id:"statistics",name:"Document Statistics",category:"Writing & study",status:"available",purpose:"Count words and source lines.",input:"One saved page",effect:"Read-only summary"},
  {id:"headings",name:"Heading Inspector",category:"Writing & study",status:"available",purpose:"Inspect the saved document outline.",input:"One saved page",effect:"Read-only heading list"},
  {id:"references",name:"Reference Validator",category:"Organization",status:"available",purpose:"Identify resolved and unresolved local links.",input:"One saved page and saved page titles",effect:"Read-only link summary"},
  {id:"health",name:"Workspace Health Check",category:"Technical",status:"locked",purpose:"Inspect workspace health.",input:"Approved workspace scope",effect:"Future authorized diagnostic"},
  {id:"dependencies",name:"Dependency Inspector",category:"Technical",status:"locked",purpose:"Inspect declared dependencies.",input:"Approved project scope",effect:"Future authorized diagnostic"},
  {id:"whitespace",name:"Whitespace Formatter",category:"Writing & study",status:"planned",purpose:"Review whitespace changes.",input:"Selected document",effect:"Future preview and explicit apply"},
  {id:"normalize",name:"Heading Normaliser",category:"Writing & study",status:"planned",purpose:"Review heading consistency.",input:"Selected document",effect:"Future preview and explicit apply"},
  {id:"contents",name:"Table of Contents Generator",category:"Organization",status:"planned",purpose:"Propose a table of contents.",input:"Selected document",effect:"Future preview and explicit apply"},
  {id:"snapshot",name:"Document Snapshot",category:"Protection",status:"planned",purpose:"Protect a document revision.",input:"One document",effect:"Future verified storage workflow"},
  {id:"restore",name:"Document Restore",category:"Protection",status:"locked",purpose:"Review and restore prior work.",input:"A verified revision",effect:"Future explicit recovery workflow"},
];
export function filterWorkshop(query:string,category:string):WorkshopTool[] {
  const needle=query.trim().toLowerCase();
  return workshopTools.filter(tool=>(category==="All"||tool.category===category)&&
    [tool.name,tool.purpose,tool.category,tool.status].some(value=>value.toLowerCase().includes(needle)));
}
export function inspectSavedPage(body:string,pages:readonly DocumentSummary[]) {
  return {facts:pageFacts(body,pages),headings:documentHeadings(body),lines:body.split(/\r\n|\r|\n/).length};
}
