import { visualBlocks } from "./markdownModel.ts";
/** Formatting commands edit source, never generate HTML or execute content. */
export type Format = "bold" | "italic" | "heading" | "list" | "strike" | "checklist" | "numbered" | "quote" | "table";
export interface FormattedSelection { body: string; start: number; end: number; }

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
    const marker = format === "bold" ? "**" : format === "strike" ? "~~" : "*";
    const selected = body.slice(start, end) || "your words";
    return {
      body: body.slice(0, start) + marker + selected + marker + body.slice(end),
      start: start + marker.length,
      end: start + marker.length + selected.length,
    };
  }
  // Apply block formatting to full lines, rather than inserting a line marker
  // halfway through a sentence. An ending newline belongs to the next line.
  const lineStart = start === 0 ? 0 : body.lastIndexOf("\n", start - 1) + 1;
  const afterSelection = end > start && body[end - 1] === "\n" ? end - 1 : end;
  const nextBreak = body.indexOf("\n", afterSelection);
  const lineEnd = nextBreak < 0 ? body.length : nextBreak;
  const prefix = format === "heading" ? "## " : format === "checklist" ? "- [ ] " : format === "numbered" ? "1. " : format === "quote" ? "> " : "- ";
  const lines = body.slice(lineStart, lineEnd).split("\n");
  const toggleOff = lines.every(line => line.startsWith(prefix));
  const formatted = lines.map(line => toggleOff ? line.slice(prefix.length) :
    line.startsWith(prefix) ? line : prefix + line).join("\n");
  return {
    body: body.slice(0, lineStart) + formatted + body.slice(lineEnd),
    start: lineStart + (toggleOff ? 0 : prefix.length),
    end: lineStart + formatted.length,
  };
}
