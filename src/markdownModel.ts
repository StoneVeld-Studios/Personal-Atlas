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
  return sourceBlocks(parseMarkdown(body));
}

function sourceBlocks(root: Root): VisualBlock[] {
  return root.children.flatMap(node => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) return [];
    return [{ start, end, label: node.type === "heading" ? "Heading" : node.type === "paragraph" ? "Paragraph" : node.type === "list" ? "List" : node.type === "table" ? "Table" : node.type === "code" ? "Code" : node.type === "blockquote" ? "Quote" : "Markdown block" }];
  });
}

export type BlockAction = "up" | "down" | "duplicate";
export type BlockEdit =
  | { ok: true; body: string; range: SourceRange }
  | { ok: false; message: string };

/** Reorder exact top-level source blocks, preserving all existing separators.
 * Reject any transformation that changes the parsed block boundaries. */
export function rearrangeBlock(body: string, range: SourceRange, action: BlockAction): BlockEdit {
  const root = parseMarkdown(body);
  const blocks = sourceBlocks(root);
  const index = blocks.findIndex(block => block.start === range.start && block.end === range.end);
  const block = blocks[index];
  const fail = (message: string): BlockEdit => ({ ok: false, message });
  // Definitions can occur inside quotes or lists. Moving or copying them could
  // change which definition wins elsewhere in the document.
  const hasDefinition = (node: RootContent): boolean =>
    node.type === "definition" || node.type === "footnoteDefinition"
    || ("children" in node && node.children.some(hasDefinition));
  const supported = (item: VisualBlock): boolean => item.label !== "Markdown block"
    && (item.start === 0 || /[\r\n]/.test(body[item.start - 1]!))
    && !root.children.some(node => node.position?.start.offset === item.start && hasDefinition(node));
  if (!block || !supported(block)) return fail("Choose a complete, unindented text block. Use Write for other Markdown.");
  const source = blocks.map(item => ({ text: body.slice(item.start, item.end), label: item.label }));
  let next: string;
  let destination: number;
  if (action === "duplicate") {
    // Match the existing document's line ending; do not normalize its contents.
    const newline = /\r\n|\n|\r/.exec(body)?.[0] ?? "\n";
    next = body.slice(0, block.end) + newline + newline + source[index]!.text + body.slice(block.end);
    destination = index + 1;
    source.splice(destination, 0, source[index]!);
  } else {
    destination = index + (action === "up" ? -1 : 1);
    const neighbour = blocks[destination];
    if (!neighbour) return fail("This block is already at the document boundary.");
    if (!supported(neighbour)) return fail("Use Write to move around this Markdown structure.");
    const first = Math.min(index, destination), second = first + 1;
    const left = blocks[first]!, right = blocks[second]!;
    const gap = body.slice(left.end, right.start);
    if (!/^\s+$/.test(gap)) return fail("These blocks cannot be separated safely.");
    next = body.slice(0, left.start) + source[second]!.text + gap + source[first]!.text + body.slice(right.end);
    [source[first], source[second]] = [source[second]!, source[first]!];
  }
  if (next === body) return fail("Both blocks are identical; no change is needed.");
  const parsed = visualBlocks(next);
  if (parsed.length !== source.length || parsed.some((item, i) => item.label !== source[i]?.label || next.slice(item.start, item.end) !== source[i]?.text)) {
    return fail("That change would merge or alter Markdown blocks. Use Write instead.");
  }
  const selected = parsed[destination]!;
  return { ok: true, body: next, range: { start: selected.start, end: selected.end } };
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
