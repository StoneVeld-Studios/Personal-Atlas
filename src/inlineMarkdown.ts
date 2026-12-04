import { parseMarkdown, type SourceRange } from "./markdownModel.ts";

export type InlineFormat = "bold" | "italic" | "strike";
type Kind = "strong" | "emphasis" | "delete";
const kinds: Record<InlineFormat, Kind> = { bold: "strong", italic: "emphasis", strike: "delete" };
const markers: Record<InlineFormat, string> = { bold: "**", italic: "*", strike: "~~" };
const formattingNodes = new Set<string>(Object.values(kinds));

interface Node {
  type: string;
  value?: string;
  children?: Node[];
  position?: { start: { offset?: number }; end: { offset?: number } };
}
interface Edit extends SourceRange { replacement: string; selection: SourceRange; }
export interface InlineResult extends SourceRange { body: string; message?: string; }

function range(node: Node): SourceRange | null {
  const start = node.position?.start.offset, end = node.position?.end.offset;
  return start === undefined || end === undefined ? null : { start, end };
}
function contents(node: Node): SourceRange | null {
  const a = node.children?.[0], b = node.children?.at(-1);
  const first = a && range(a), last = b && range(b);
  return first && last ? { start: first.start, end: last.end } : null;
}
function overlaps(a: SourceRange, b: SourceRange) { return a.start < b.end && a.end > b.start; }

/** Ignore only the requested style and positions, never list or link structure. */
function canonical(node: Node, kind: Kind): unknown {
  const { position: _position, children: _children, ...rest } = node;
  if (!node.children) return rest;
  const children: Record<string, unknown>[] = [];
  function add(child: Node) {
    if (child.type === kind) { child.children?.forEach(add); return; }
    const value = canonical(child, kind) as Record<string, unknown>;
    const previous = children.at(-1);
    if (child.type === "text" && previous?.type === "text") previous.value = String(previous.value) + String(value.value);
    else children.push(value);
  }
  node.children.forEach(add);
  return { ...rest, children };
}

/** Find a style covering exactly the selection, including nested style runs. */
function exactMark(node: Node, selected: SourceRange): boolean {
  const starts = new Set<number>(), ends = new Set<number>();
  let current: Node | undefined = node;
  while (current) {
    const outer = range(current), inner = contents(current);
    if (!outer || !inner) break;
    starts.add(outer.start); starts.add(inner.start);
    ends.add(outer.end); ends.add(inner.end);
    const child: Node | undefined = current.children?.length === 1 ? current.children[0] : undefined;
    current = child && formattingNodes.has(child.type) ? child : undefined;
  }
  return starts.has(selected.start) && ends.has(selected.end);
}
function findMarks(root: Node, kind: Kind, selected: SourceRange): Node[] {
  const result: Node[] = [];
  function visit(node: Node) {
    const r = range(node);
    if (node.type === kind && r && overlaps(r, selected)) result.push(node);
    node.children?.forEach(visit);
  }
  visit(root);
  return result;
}

/** Match an enclosing style chain even if the user selected the outer
 * marker of a different style (e.g. the whole ***bold italic*** run). */
function exactStyle(root: Node, kind: Kind, selected: SourceRange): Node | undefined {
  let result: Node | undefined;
  function visit(node: Node) {
    if (formattingNodes.has(node.type) && exactMark(node, selected)) {
      let current: Node | undefined = node;
      while (current && formattingNodes.has(current.type)) {
        if (current.type === kind) { result = current; return; }
        current = current.children?.length === 1 ? current.children[0] : undefined;
      }
    }
    if (!result) node.children?.forEach(child => { if (!result) visit(child); });
  }
  visit(root);
  return result;
}

/** Collect only actual phrasing containers. Selection may include list markers,
 * heading markers or indentation, but these bytes are never wrapped. */
function selectedPhrases(root: Node, body: string, selected: SourceRange): SourceRange[] | null {
  const pieces: SourceRange[] = [];
  let unsupported = false;
  function visit(node: Node) {
    const r = range(node);
    if (r && !overlaps(r, selected)) return;
    if (["paragraph", "heading", "tableCell"].includes(node.type)) {
      const content = contents(node);
      if (!content) return;
      let start = Math.max(content.start, selected.start);
      let end = Math.min(content.end, selected.end);
      while (start < end && /\s/.test(body[start]!)) start++;
      while (end > start && /\s/.test(body[end - 1]!)) end--;
      if (start < end) pieces.push({ start, end });
    } else if (node.children) node.children.forEach(visit);
    else if (r) unsupported = true;
  }
  visit(root);
  return unsupported ? null : pieces;
}

/** Toggle semantic Markdown styles atomically, with exact parser validation.
 * Mixed list selection applies the style only to items that lack it. */
export function toggleInlineMarkdown(body: string, start: number, end: number, format: InlineFormat): InlineResult {
  const kind = kinds[format], marker = markers[format];
  const fail = (message: string): InlineResult => ({ body, start, end, message });
  const root = parseMarkdown(body) as unknown as Node;
  if (start === end) {
    const insertion = marker + "your words" + marker;
    const next = body.slice(0, start) + insertion + body.slice(end);
    const selected = { start: start + marker.length, end: start + marker.length + "your words".length };
    if (!findMarks(parseMarkdown(next) as unknown as Node, kind, selected).some(n => exactMark(n, selected))) return fail("Place the cursor in ordinary text or select words to format.");
    return { body: next, ...selected };
  }
  const pieces = selectedPhrases(root, body, { start, end });
  if (!pieces?.length) return fail("Select text within a paragraph, heading or list item.");
  // A multi-item selection can include only one end of a wrapper at its
  // boundary. Expand complete styled phrases before adding another style.
  if (pieces.length > 1) for (const piece of pieces) {
    for (const other of Object.values(kinds)) {
      for (const node of findMarks(root, other, piece)) {
        if (exactMark(node, piece)) {
          const outer = range(node)!;
          piece.start = Math.min(piece.start, outer.start);
          piece.end = Math.max(piece.end, outer.end);
        }
      }
    }
  }
  const marks = pieces.map(piece => findMarks(root, kind, piece));
  const exact = pieces.map(piece => exactStyle(root, kind, piece));
  // Partial mark edits need a dedicated range-splitting editor. Reject them
  // rather than generating nested duplicate delimiters or breaking syntax.
  if (marks.some((nodes, i) => nodes.length && !exact[i])) return fail("Select the complete formatted phrase to toggle its style.");
  const remove = exact.every(Boolean);
  const edits: Edit[] = [];
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i]!, node = exact[i];
    if (remove && node) {
      const outer = range(node)!, inner = contents(node)!;
      const prefix = inner.start - outer.start;
      // The parser supplies exact marker offsets, including *** combinations.
      const selection = {
        start: Math.max(outer.start, piece.start - prefix),
        end: Math.min(inner.end, piece.end) - prefix,
      };
      edits.push({ ...outer, replacement: body.slice(inner.start, inner.end), selection });
    } else if (!node) {
      edits.push({ ...piece, replacement: marker + body.slice(piece.start, piece.end) + marker,
        selection: { start: piece.start + marker.length, end: piece.end + marker.length } });
    }
  }
  let next = body;
  for (const edit of [...edits].reverse()) next = next.slice(0, edit.start) + edit.replacement + next.slice(edit.end);
  const parsed = parseMarkdown(next) as unknown as Node;
  if (JSON.stringify(canonical(root, kind)) !== JSON.stringify(canonical(parsed, kind))) return fail("This selection crosses Markdown syntax. Select the text inside the markers.");
  let delta = 0;
  const ranges = pieces.map(piece => {
    const edit = edits.find(e => overlaps(e, piece));
    if (!edit) return { start: piece.start + delta, end: piece.end + delta };
    const selected = { start: edit.selection.start + delta, end: edit.selection.end + delta };
    delta += edit.replacement.length - (edit.end - edit.start);
    return selected;
  });
  if (ranges.some(piece => {
    const nodes = findMarks(parsed, kind, piece);
    return remove ? nodes.length !== 0 : !exactStyle(parsed, kind, piece);
  })) return fail("This selection cannot be formatted safely. Select the words without splitting Markdown markers.");
  // Single phrase retains only text; across items retain all changed source
  // between the first and last selections so the operation is repeatable.
  if (pieces.length > 1) return { body: next,
    start: Math.min(start, ...edits.map(edit => edit.start)),
    end: Math.max(end, ...edits.map(edit => edit.end)) + next.length - body.length };
  return { body: next, start: ranges[0]!.start, end: ranges.at(-1)!.end };
}
