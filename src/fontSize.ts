import { parseMarkdown } from "./markdownModel.ts";
import type { Root } from "mdast";
import type { FormattedSelection } from "./formatMarkdown.ts";

/** Standard document point sizes. The default option removes explicit sizing. */
export const fontSizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 48, 60, 72] as const;
export type FontSize = typeof fontSizes[number];
type Size = FontSize | "default";
export const fontColours = { Gold: "#efc451", Rose: "#f4a7ad", Mint: "#c8e8bd", Sky: "#a9caff", Violet: "#d6b7ff" } as const;
export type FontColour = keyof typeof fontColours;
/** Document styles are fixed, portable CSS values, not arbitrary user CSS. */
export const documentFonts = { Sans: "sans-serif", Serif: "serif", Mono: "monospace",
  Arial: "Arial, sans-serif", Georgia: "Georgia, serif", Verdana: "Verdana, sans-serif",
  "Courier New": "Courier New, monospace" } as const;
export type DocumentFont = keyof typeof documentFonts;
export const highlightColours = { Gold: "#efc451", Green: "#9ac88e", Red: "#df8b83",
  Purple: "#ba9ad2", Orange: "#e9ac73", Teal: "#a6c8cd" } as const;
export type HighlightColour = keyof typeof highlightColours;
export type Alignment = "left" | "center" | "right" | "justify";
const alignments: readonly Alignment[] = ["left", "center", "right", "justify"];
type Mark = { kind: "size"; value: FontSize } | { kind: "colour"; value: FontColour } |
  { kind: "underline"; value: true } | { kind: "highlight"; value: HighlightColour } | { kind: "family"; value: DocumentFont } | { kind: "alignment"; value: Alignment };
type MarkKind = Mark["kind"];
const closing = "</span>";
const opening = (mark: Mark) => {
  switch (mark.kind) {
    case "size": return `<span style="font-size: ${mark.value}pt">`;
    case "colour": return `<span style="color: ${fontColours[mark.value]}">`;
    case "underline": return '<span style="text-decoration: underline">';
    case "highlight": return `<span style="background-color: ${highlightColours[mark.value]}">`;
    case "family": return `<span style="font-family: ${documentFonts[mark.value]}">`;
    case "alignment": return `<span style="text-align: ${mark.value}">`;
  }
};
function safeStyle(mark: Mark): string {
  switch (mark.kind) {
    case "size": return `font-size: ${mark.value / 12}rem`;
    case "colour": return `color: var(--ink-${mark.value.toLowerCase()}, ${fontColours[mark.value]})`;
    case "underline": return "text-decoration: underline";
    case "highlight": return `background-color: ${highlightColours[mark.value]}; color: #16120b`;
    case "family": return `font-family: ${documentFonts[mark.value]}`;
    case "alignment": return `display: block; text-align: ${mark.value}`;
  }
}
const validSize = (size: number): size is FontSize => fontSizes.some(value => value === size);

interface Node {
  type: string;
  value?: string;
  children?: Node[];
  position?: { start: { offset?: number }; end: { offset?: number } };
  data?: { hName: string; hProperties: { style: string } };
}
interface FontSpan { start: number; contentStart: number; contentEnd: number; end: number; mark: Mark; }

function readMark(node: Node): Mark | undefined {
  if (node.type !== "html") return undefined;
  const match = /^<span style="font-size: (\d{1,2})pt">$/.exec(node.value ?? "");
  const size = Number(match?.[1]);
  if (validSize(size)) {
    const mark: Mark = { kind: "size", value: size };
    if (node.value === opening(mark)) return mark;
  }
  for (const colour of Object.keys(fontColours) as FontColour[]) {
    const mark: Mark = { kind: "colour", value: colour };
    if (node.value === opening(mark)) return mark;
  }
  const additional: Mark[] = [{ kind: "underline", value: true },
    ...(Object.keys(highlightColours) as HighlightColour[]).map(value => ({ kind: "highlight" as const, value })),
    ...(Object.keys(documentFonts) as DocumentFont[]).map(value => ({ kind: "family" as const, value })),
    ...alignments.map(value => ({ kind: "alignment" as const, value }))];
  return additional.find(mark => node.value === opening(mark));
}

/** Convert only paired, allowlisted inline tags into inert span nodes. All other HTML
 * stays subject to the preview's existing skipHtml policy. No raw HTML renderer. */
function transform(node: Node, spans: FontSpan[]): void {
  if (!node.children) return;
  const output: Node[] = [];
  const stack: { node: Node; mark: Mark; children: Node[] }[] = [];
  const append = (child: Node) => (stack.at(-1)?.children ?? output).push(child);
  for (const child of node.children) {
    transform(child, spans);
    const mark = readMark(child);
    if (mark !== undefined) {
      stack.push({ node: child, mark, children: [] });
    } else if (child.type === "html" && child.value === closing && stack.length) {
      const frame = stack.pop()!;
      const start = frame.node.position?.start.offset;
      const contentStart = frame.node.position?.end.offset;
      const contentEnd = child.position?.start.offset;
      const end = child.position?.end.offset;
      if (start !== undefined && contentStart !== undefined && contentEnd !== undefined && end !== undefined) {
        spans.push({ start, contentStart, contentEnd, end, mark: frame.mark });
      }
      // rem scales with the existing workspace accessibility setting; 12pt = 1rem.
      append({ type: "atlasFontSize", children: frame.children,
        data: { hName: "span", hProperties: { style: safeStyle(frame.mark) } } });
    } else append(child);
  }
  // Unclosed tags remain ordinary disabled HTML, never silently style the rest of a page.
  while (stack.length) {
    const frame = stack.pop()!;
    append(frame.node);
    for (const child of frame.children) append(child);
  }
  node.children = output;
}

/** Remark plugin: never enable arbitrary user-provided HTML, CSS or attributes. */
export function remarkFontSize() {
  return (tree: Root) => transform(tree as unknown as Node, []);
}

function analyze(body: string) {
  const root = parseMarkdown(body) as unknown as Node;
  const spans: FontSpan[] = [];
  transform(root, spans);
  return { root, spans };
}

/** Compare rendered Markdown structure ignoring only font-size wrappers and source offsets. */
function canonical(node: Node): unknown {
  const children: Record<string, unknown>[] = [];
  function add(child: Node) {
    if (child.type === "atlasFontSize") { child.children?.forEach(add); return; }
    const value = canonical(child) as Record<string, unknown>;
    const prev = children.at(-1);
    if (child.type === "text" && prev?.type === "text") {
      prev.value = String(prev.value) + String(value.value);
    } else children.push(value);
  }
  node.children?.forEach(add);
  const { position: _position, children: _children, ...rest } = node;
  return node.children ? { ...rest, children } : rest;
}

/** Report an exact styled phrase's current setting when reopening the menu. */
export function selectedFontSize(body: string, start: number, end: number): FontSize | undefined {
  if (start === end) return undefined;
  const span = analyze(body).spans.find(span => span.mark.kind === "size" && ((start === span.contentStart && end === span.contentEnd) ||
    (start === span.start && end === span.end)));
  return span?.mark.kind === "size" ? span.mark.value : undefined;
}

export type FontSizeResult = { ok: true; selection: FormattedSelection } | { ok: false; message: string };

/** Format a selection without changing its content or other Markdown structure. */
export function formatFontSize(body: string, from: number, to: number, size: Size): FontSizeResult {
  if (size !== "default" && !validSize(size)) return { ok: false, message: "Choose a supported font size." };
  return formatMark(body, from, to, "size", size === "default" ? null : { kind: "size", value: size });
}
export function formatFontColour(body: string, from: number, to: number, colour: FontColour | "default"): FontSizeResult {
  if (colour !== "default" && !Object.hasOwn(fontColours, colour)) return { ok: false, message: "Choose a supported text colour." };
  return formatMark(body, from, to, "colour", colour === "default" ? null : { kind: "colour", value: colour });
}
/** Set or remove a persistent document font or highlight using the same source validator. */
export function formatFontFamily(body: string, from: number, to: number, value: DocumentFont | "default"): FontSizeResult {
  if (value !== "default" && !Object.hasOwn(documentFonts, value)) return { ok: false, message: "Choose a supported font." };
  return formatMark(body, from, to, "family", value === "default" ? null : { kind: "family", value });
}
export function formatHighlight(body: string, from: number, to: number, value: HighlightColour | "default"): FontSizeResult {
  if (value !== "default" && !Object.hasOwn(highlightColours, value)) return { ok: false, message: "Choose a supported highlight colour." };
  return formatMark(body, from, to, "highlight", value === "default" ? null : { kind: "highlight", value });
}

export function toggleDecoration(body: string, from: number, to: number, kind: "underline" | "highlight"): FontSizeResult {
  const start = Math.max(0, Math.min(body.length, from, to));
  const end = Math.max(start, Math.min(body.length, Math.max(from, to)));
  const { root, spans } = analyze(body);
  // Follow coextensive allowlisted wrappers, irrespective of their nesting order.
  // A selection inside a wrapper is not necessarily the whole styled phrase.
  let left = start, right = end;
  let changed = true;
  while (changed) {
    changed = false;
    for (const span of spans) {
      if ((left === span.start || left === span.contentStart) &&
          (right === span.end || right === span.contentEnd) &&
          (left !== span.start || right !== span.end)) {
        left = span.start; right = span.end; changed = true;
      }
    }
  }
  const contained = spans.filter(span => span.mark.kind === kind && span.start >= left && span.end <= right);
  // Remove every coextensive duplicate, preserving all other style tags.
  const boundaries = new Set([left, start]);
  const ends = new Set([right, end]);
  changed = true;
  while (changed) {
    changed = false;
    for (const span of spans) {
      if (boundaries.has(span.start) && ends.has(span.end)) {
        if (!boundaries.has(span.contentStart) || !ends.has(span.contentEnd)) changed = true;
        boundaries.add(span.contentStart); ends.add(span.contentEnd);
      }
    }
  }
  const uniform = contained.some(span => boundaries.has(span.start) && ends.has(span.end));
  if (uniform) {
    const cuts = contained.flatMap(span => [{ start: span.start, end: span.contentStart },
      { start: span.contentEnd, end: span.end }]).sort((a,b) => b.start - a.start);
    let next = body;
    for (const cut of cuts) next = next.slice(0, cut.start) + next.slice(cut.end);
    if (JSON.stringify(canonical(root)) !== JSON.stringify(canonical(analyze(next).root))) {
      return { ok: false, message: "This selection crosses Markdown syntax." };
    }
    return { ok: true, selection: { body: next, start: left, end: right + next.length - body.length } };
  }
  // Do not nest another mark around an already decorated partial selection.
  if (spans.some(span => span.mark.kind === kind && span.start < end && span.end > start)) {
    return { ok: false, message: "Select a complete decorated phrase or unformatted text." };
  }
  return formatMark(body, start, end, kind, kind === "highlight" ? { kind, value: "Gold" } : { kind, value: true });
}

/** Align one complete paragraph or heading, preserving its Markdown structure. */
export function formatAlignment(body: string, from: number, to: number, value: Alignment): FontSizeResult {
  if (!alignments.includes(value)) return { ok: false, message: "Choose a supported alignment." };
  const block = parseMarkdown(body).children.find(node =>
    (node.type === "paragraph" || node.type === "heading") &&
    (node.position?.start.offset ?? Infinity) <= from && (node.position?.end.offset ?? -1) >= to);
  if (!block || (block.type !== "paragraph" && block.type !== "heading")) {
    return { ok: false, message: "Choose one paragraph or heading to align." };
  }
  // Only wrap phrasing content, not the # marker or Setext underline.
  const start = block.children[0]?.position?.start.offset;
  const end = block.children.at(-1)?.position?.end.offset;
  if (start === undefined || end === undefined) return { ok: false, message: "Choose a non-empty paragraph or heading." };
  return formatMark(body, start, end, "alignment", { kind: "alignment", value });
}
function formatMark(body: string, from: number, to: number, kind: MarkKind, mark: Mark | null): FontSizeResult {
  const single = formatSingleMark(body, from, to, kind, mark);
  if (single.ok || kind === "alignment") return single;

  // A list marker is structural Markdown, not text. Apply the mark inside
  // each selected item's paragraph instead of wrapping the entire list.
  const start = Math.max(0, Math.min(body.length, from, to));
  const end = Math.max(start, Math.min(body.length, Math.max(from, to)));
  const tree = parseMarkdown(body) as unknown as Node;
  let list: Node | undefined;
  function enclosing(node: Node) {
    if (node.type === "list" && (node.position?.start.offset ?? Infinity) <= start &&
        (node.position?.end.offset ?? -1) >= end - (body.slice(start, end).match(/\s*$/)?.[0].length ?? 0)) list = node;
    node.children?.forEach(enclosing);
  }
  enclosing(tree);
  if (!list || start === end) return single;
  const ranges: { start: number; end: number }[] = [];
  let unsupported = false;
  function collect(node: Node) {
    const a = node.position?.start.offset;
    const b = node.position?.end.offset;
    if (a === undefined || b === undefined || b <= start || a >= end) return;
    if (node.type === "paragraph") {
      const left = Math.max(start, a);
      const right = Math.min(end, b);
      if (body.slice(left, right).trim()) ranges.push({ start: left, end: right });
    } else if (node.type === "list" || node.type === "listItem") node.children?.forEach(collect);
    else unsupported = true;
  }
  collect(list);
  if (unsupported || !ranges.length) return single;

  let next = body;
  // Work backwards so source offsets for earlier items remain valid. Reject
  // the entire operation if any item's syntax cannot be safely preserved.
  for (const range of ranges.reverse()) {
    const result = formatSingleMark(next, range.start, range.end, kind, mark);
    if (!result.ok) return result;
    next = result.selection.body;
  }
  if (JSON.stringify(canonical(analyze(body).root)) !== JSON.stringify(canonical(analyze(next).root))) return single;
  return { ok: true, selection: { body: next, start, end: end + next.length - body.length } };
}

function formatSingleMark(body: string, from: number, to: number, kind: MarkKind, mark: Mark | null): FontSizeResult {
  const start = Math.max(0, Math.min(body.length, from, to));
  const end = Math.max(start, Math.min(body.length, Math.max(from, to)));
  if (!body.slice(start, end).trim()) return { ok: false, message: "Highlight the words you want to format first." };
  const { root, spans } = analyze(body);
  // New document appearance commands replace an existing complete style,
  // even when another allowlisted style wraps the same selected phrase.
  let left = start, right = end;
  if (kind === "family" || kind === "highlight") {
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const span of spans) {
        if ((left === span.start || left === span.contentStart) &&
            (right === span.end || right === span.contentEnd) &&
            (left !== span.start || right !== span.end)) {
          left = span.start; right = span.end; expanded = true;
        }
      }
    }
    const matches = spans.filter(span => span.mark.kind === kind && span.start < right && span.end > left);
    if (matches.length) {
      // Only a coextensive chain is safe to replace; reject mixed or partial
      // ranges rather than recolouring unselected text or nesting duplicates.
      let innerLeft = left, innerRight = right;
      const chain: FontSpan[] = [];
      for (;;) {
        const span = spans.find(s => s.start === innerLeft && s.end === innerRight);
        if (!span) break;
        chain.push(span); innerLeft = span.contentStart; innerRight = span.contentEnd;
      }
      if (matches.some(span => !chain.includes(span))) return { ok: false, message: "Select a complete styled phrase to change its appearance." };
      const edits = matches.flatMap((span, i) => [
        { start: span.start, end: span.contentStart, text: i === 0 && mark ? opening(mark) : "" },
        { start: span.contentEnd, end: span.end, text: i === 0 && mark ? closing : "" },
      ]).sort((a,b) => b.start - a.start);
      let next = body;
      for (const edit of edits) next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
      const parsed = analyze(next);
      if (JSON.stringify(canonical(root)) !== JSON.stringify(canonical(parsed.root))) return { ok: false, message: "This selection crosses Markdown syntax." };
      return { ok: true, selection: { body: next, start: left, end: right + next.length - body.length } };
    }
  }
  const existing = spans.find(span => span.mark.kind === kind && ((start === span.contentStart && end === span.contentEnd) || (start === span.start && end === span.end)));
  const content = existing ? body.slice(existing.contentStart, existing.contentEnd) : body.slice(start, end);
  if (!mark && !existing) return { ok: false, message: "Select the whole formatted phrase to restore its default appearance." };
  const editStart = existing?.start ?? start;
  const editEnd = existing?.end ?? end;
  const prefix = mark ? opening(mark) : "";
  const suffix = mark ? closing : "";
  const next = body.slice(0, editStart) + prefix + content + suffix + body.slice(editEnd);
  const parsed = analyze(next);
  if ((mark && !parsed.spans.some(span => span.start === editStart && span.end === editStart + prefix.length + content.length + suffix.length && span.mark.kind === mark.kind && span.mark.value === mark.value)) ||
      JSON.stringify(canonical(root)) !== JSON.stringify(canonical(parsed.root))) {
    return { ok: false, message: "Select text within one paragraph or line without splitting Markdown markers or code." };
  }
  return { ok: true, selection: { body: next, start: editStart + prefix.length, end: editStart + prefix.length + content.length } };
}
