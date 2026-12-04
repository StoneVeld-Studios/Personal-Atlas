import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import type { Root, RootContent } from "mdast";

/** Use the same Markdown dialect for source edits, metrics and rendering. */
export function parseMarkdown(body: string): Root {
  return fromMarkdown(body, { extensions: [gfm({ singleTilde: false })], mdastExtensions: [gfmFromMarkdown()] });
}

export interface SourceRange { start: number; end: number; }
export interface VisualBlock extends SourceRange { label: string; }
/** Exact top-level source ranges; never reserialize imported Markdown. */
export function visualBlocks(body: string): VisualBlock[] {
  return parseMarkdown(body).children.flatMap(node => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) return [];
    return [{ start, end, label: node.type === "heading" ? "Heading" : node.type === "paragraph" ? "Paragraph" : node.type === "list" ? "List" : node.type === "table" ? "Table" : node.type === "code" ? "Code" : node.type === "blockquote" ? "Quote" : "Markdown block" }];
  });
}

/** Only an actual parsed task marker is editable, not a lookalike in code. */
export function toggleTask(body: string, offset: number, checked: boolean): string {
  let marker: number | undefined;
  function visit(node: Root | RootContent) {
    if (node.type === "listItem" && typeof node.checked === "boolean" && node.position?.start.offset === offset) {
      const match = /^(?:[-+*]|\d{1,9}[.)])[ \t]+\[([ xX])\]/.exec(body.slice(offset));
      if (match) marker = offset + match[0].lastIndexOf("[") + 1;
    }
    if ("children" in node) for (const child of node.children) visit(child);
  }
  visit(parseMarkdown(body));
  if (marker === undefined) return body;
  return body.slice(0, marker) + (checked ? "x" : " ") + body.slice(marker + 1);
}

/** Patch only the active block while leaving all other source bytes intact. */
export function replaceSourceRange(body: string, range: SourceRange, replacement: string): { body: string; range: SourceRange } {
  if (!Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end) || range.start < 0 || range.end < range.start || range.end > body.length) {
    throw new RangeError("Invalid Markdown block range.");
  }
  return {
    body: body.slice(0, range.start) + replacement + body.slice(range.end),
    range: { start: range.start, end: range.start + replacement.length },
  };
}

export interface DocumentHeading extends SourceRange { depth: number; title: string; }

/** Build a source-position outline from actual headings, excluding code and
 * escaped hash characters. Inline decorations do not leak into the labels. */
export function documentHeadings(body: string): DocumentHeading[] {
  const headings: DocumentHeading[] = [];
  function visibleText(node: Root | RootContent): string {
    if (node.type === "text" || node.type === "inlineCode") return node.value;
    if (node.type === "image" || node.type === "imageReference") return node.alt ?? "";
    if (node.type === "break") return " ";
    return "children" in node ? node.children.map(visibleText).join("") : "";
  }
  function visit(node: Root | RootContent) {
    if (node.type === "heading" && node.position?.start.offset !== undefined && node.position.end.offset !== undefined) {
      headings.push({ start: node.position.start.offset, end: node.position.end.offset,
        depth: node.depth, title: visibleText(node).replace(/\s+/g, " ").trim() || "(Untitled heading)" });
    }
    if ("children" in node) node.children.forEach(visit);
  }
  visit(parseMarkdown(body));
  return headings;
}
