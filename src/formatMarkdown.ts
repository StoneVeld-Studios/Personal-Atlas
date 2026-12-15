import { parseMarkdown, visualBlocks } from "./markdownModel.ts";
import { toggleInlineMarkdown } from "./inlineMarkdown.ts";
/** Formatting commands edit source, never generate HTML or execute content. */
export type Format = "bold" | "italic" | "heading" | "list" | "strike" | "checklist" | "numbered" | "quote" | "table";
export interface FormattedSelection { body: string; start: number; end: number; message?: string; }

export function formatMarkdown(body: string, from: number, to: number, format: Format): FormattedSelection {
  const start = Math.min(body.length, Math.max(0, Math.min(from, to)));
  const end = Math.min(body.length, Math.max(start, Math.max(from, to)));
  if (format === "table") {
    const table = "| Column 1 | Column 2 |\n| --- | --- |\n| Text | Text |";
    // Insert outside the enclosing block so a table cannot split a link,
    // code fence, or paragraph in half.
    const point = visualBlocks(body).find(block => block.start <= end && block.end >= end)?.end ?? end;
    const prefix = point === 0 ? "" : "\n\n";
    const suffix = point === body.length ? "" : "\n\n";
    const insertion = prefix + table + suffix;
    return { body: body.slice(0, point) + insertion + body.slice(point), start: point + prefix.length + 2, end: point + prefix.length + 10 };
  }
  if (format === "bold" || format === "italic" || format === "strike") {
    return toggleInlineMarkdown(body, start, end, format);
  }
  return formatBlock(body, start, end, format);
}

/** Convert only simple, flat Markdown blocks; never strip intentional nesting. */
type BlockFormat = "heading" | "list" | "checklist" | "numbered" | "quote";
function lineMarker(line: string): { kind: BlockFormat | null; prefix: string; content: string } {
  const rules: readonly [BlockFormat, RegExp][] = [
    ["checklist", /^(?:[-+*]|\d{1,9}[.)])[ \t]+\[[ xX]\][ \t]+/],
    ["heading", /^#{1,6}[ \t]+/],
    ["numbered", /^\d{1,9}[.)][ \t]+/],
    ["list", /^[-+*][ \t]+/],
    ["quote", /^>[ \t]?/],
  ];
  for (const [kind, pattern] of rules) {
    const prefix = pattern.exec(line)?.[0];
    if (prefix) return { kind, prefix, content: line.slice(prefix.length) };
  }
  return { kind: null, prefix: "", content: line };
}

function formatBlock(body: string, start: number, end: number, format: BlockFormat): FormattedSelection {
  const fail = (): FormattedSelection => ({ body, start, end, message: "Choose complete, simple text blocks. Use Write for nested or complex Markdown." });
  // Apply block formatting to full lines, rather than inserting a line marker
  // halfway through a sentence. An ending newline belongs to the next line.
  const lineStart = start === 0 ? 0 : body.lastIndexOf("\n", start - 1) + 1;
  const afterSelection = end > start && body[end - 1] === "\n" ? end - 1 : end;
  const nextBreak = body.indexOf("\n", afterSelection);
  const lineEnd = nextBreak < 0 ? body.length : nextBreak;
  const raw = body.slice(lineStart, lineEnd);
  // Preserve CRLF exactly; bare CR documents need explicit source editing.
  if (/\r(?!\n|$)/.test(raw) || /\r(?!\n)/.test(body)) return fail();
  const lines = raw.split("\n");
  const parsed = parseMarkdown(body);
  for (const node of parsed.children) {
    const a = node.position?.start.offset, b = node.position?.end.offset;
    if (a === undefined || b === undefined || b <= lineStart || a >= lineEnd) continue;
    if (node.type === "paragraph") continue;
    if (node.type === "heading") {
      if (!/^#{1,6}[ \t]+/.test(body.slice(a, b)) || /[ \t]+#+[ \t]*$/.test(body.slice(a, b))) return fail();
      continue;
    }
    if (node.type === "list") {
      // A prior line-format command can leave an unmarked lazy continuation
      // after the selected lines. Permit removing those markers, not converting
      // a partial list or touching its unselected continuation text.
      const removingLazyPrefix = a === lineStart && b > lineEnd &&
        lines.every(line => lineMarker(line).kind === format) &&
        node.children.every(item => item.children.length === 1 && item.children[0]?.type === "paragraph" &&
          (item.position?.start.line === item.position?.end.line ||
            ((item.position?.start.offset ?? Infinity) < lineEnd &&
             (item.position?.end.offset ?? 0) > lineEnd))) &&
        body.slice(lineEnd + 1, b).split(/\r?\n/).every(line => lineMarker(line).kind === null && !/^[ \t]/.test(line));
      if (!removingLazyPrefix && (a < lineStart || b > lineEnd || node.children.some(item =>
        item.children.length !== 1 || item.children[0]?.type !== "paragraph" ||
        item.position?.start.line !== item.position?.end.line))) return fail();
      continue;
    }
    if (node.type === "blockquote") {
      if (a < lineStart || b > lineEnd || node.children.length !== 1 ||
          node.children[0]?.type !== "paragraph" ||
          !body.slice(a, b).split(/\r?\n/).every(line => /^>[ \t]?/.test(line))) return fail();
      continue;
    }
    return fail();
  }
  const markers = lines.map(line => lineMarker(line.endsWith("\r") ? line.slice(0, -1) : line));
  if (markers.some(marker => /^[ \t]/.test(marker.content) && marker.content.trim() ||
      marker.kind !== null && lineMarker(marker.content).kind !== null)) return fail();
  const active = markers.filter(marker => marker.content.trim() || marker.kind !== null);
  const toggleOff = active.length > 0 && active.every(marker =>
    marker.kind === format && (format !== "heading" || /^##[ \t]+$/.test(marker.prefix)));
  const prefix = format === "heading" ? "## " : format === "checklist" ? "- [ ] " : format === "numbered" ? "1. " : format === "quote" ? "> " : "- ";
  const formatted = markers.map((marker, index) => {
    const ending = lines[index]!.endsWith("\r") ? "\r" : "";
    if (!marker.content.trim() && marker.kind === null && lines.length > 1) return marker.content + ending;
    if (toggleOff) return marker.content + ending;
    if (marker.kind === format && format !== "heading") return marker.prefix + marker.content + ending;
    return prefix + marker.content + ending;
  }).join("\n");
  const first = lineMarker(formatted.split("\n")[0]!);
  return {
    body: body.slice(0, lineStart) + formatted + body.slice(lineEnd),
    start: lineStart + first.prefix.length,
    end: lineStart + formatted.length,
  };
}
