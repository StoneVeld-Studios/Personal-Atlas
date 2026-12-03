import { fromMarkdown } from "mdast-util-from-markdown";
import type { Root } from "mdast";
import type { FormattedSelection } from "./formatMarkdown.ts";

/** Standard document point sizes. The default option removes explicit sizing. */
export const fontSizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 48, 60, 72] as const;
export type FontSize = typeof fontSizes[number];
type Size = FontSize | "default";
const closing = "</span>";
const opening = (size: FontSize) => `<span style="font-size: ${size}pt">`;
const validSize = (size: number): size is FontSize => fontSizes.some(value => value === size);

interface Node {
  type: string;
  value?: string;
  children?: Node[];
  position?: { start: { offset?: number }; end: { offset?: number } };
  data?: { hName: string; hProperties: { style: string } };
}
interface FontSpan { start: number; contentStart: number; contentEnd: number; end: number; size: FontSize; }

function readSize(node: Node): FontSize | undefined {
  if (node.type !== "html") return undefined;
  const match = /^<span style="font-size: (\d{1,2})pt">$/.exec(node.value ?? "");
  const size = Number(match?.[1]);
  return validSize(size) && node.value === opening(size) ? size : undefined;
}

/** Convert only paired, allowlisted inline tags into inert span nodes. All other HTML
 * stays subject to the preview's existing skipHtml policy. No raw HTML renderer. */
function transform(node: Node, spans: FontSpan[]): void {
  if (!node.children) return;
  const output: Node[] = [];
  const stack: { node: Node; size: FontSize; children: Node[] }[] = [];
  const append = (child: Node) => (stack.at(-1)?.children ?? output).push(child);
  for (const child of node.children) {
    transform(child, spans);
    const size = readSize(child);
    if (size !== undefined) {
      stack.push({ node: child, size, children: [] });
    } else if (child.type === "html" && child.value === closing && stack.length) {
      const frame = stack.pop()!;
      const start = frame.node.position?.start.offset;
      const contentStart = frame.node.position?.end.offset;
      const contentEnd = child.position?.start.offset;
      const end = child.position?.end.offset;
      if (start !== undefined && contentStart !== undefined && contentEnd !== undefined && end !== undefined) {
        spans.push({ start, contentStart, contentEnd, end, size: frame.size });
      }
      // rem scales with the existing workspace accessibility setting; 12pt = 1rem.
      append({ type: "atlasFontSize", children: frame.children,
        data: { hName: "span", hProperties: { style: `font-size: ${frame.size / 12}rem` } } });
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
  const root = fromMarkdown(body) as unknown as Node;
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

/** Report an exact sized phrase's current setting when reopening the menu. */
export function selectedFontSize(body: string, start: number, end: number): FontSize | undefined {
  if (start === end) return undefined;
  return analyze(body).spans.find(span => (start === span.contentStart && end === span.contentEnd) ||
    (start === span.start && end === span.end))?.size;
}

export type FontSizeResult = { ok: true; selection: FormattedSelection } | { ok: false; message: string };

/** Format a selection without changing its content or other Markdown structure. */
export function formatFontSize(body: string, from: number, to: number, size: Size): FontSizeResult {
  if (size !== "default" && !validSize(size)) return { ok: false, message: "Choose a supported font size." };
  const start = Math.max(0, Math.min(body.length, from, to));
  const end = Math.max(start, Math.min(body.length, Math.max(from, to)));
  if (!body.slice(start, end).trim()) return { ok: false, message: "Highlight the words you want to resize first." };
  const { root, spans } = analyze(body);
  const existing = spans.find(span => (start === span.contentStart && end === span.contentEnd) || (start === span.start && end === span.end));
  const content = existing ? body.slice(existing.contentStart, existing.contentEnd) : body.slice(start, end);
  if (size === "default" && !existing) return { ok: false, message: "Select the whole sized phrase to restore its default size." };
  const editStart = existing?.start ?? start;
  const editEnd = existing?.end ?? end;
  const prefix = size === "default" ? "" : opening(size);
  const suffix = size === "default" ? "" : closing;
  const next = body.slice(0, editStart) + prefix + content + suffix + body.slice(editEnd);
  const parsed = analyze(next);
  if ((size !== "default" && !parsed.spans.some(span => span.start === editStart && span.end === editStart + prefix.length + content.length + suffix.length && span.size === size)) ||
      JSON.stringify(canonical(root)) !== JSON.stringify(canonical(parsed.root))) {
    return { ok: false, message: "Select text within one paragraph or line without splitting Markdown markers or code." };
  }
  return { ok: true, selection: { body: next, start: editStart + prefix.length, end: editStart + prefix.length + content.length } };
}
