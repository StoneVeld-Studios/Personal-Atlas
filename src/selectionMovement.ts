import { parseMarkdown } from "./markdownModel.ts";

export type MoveDirection = "left" | "right" | "up" | "down";
export type SelectionDirection = "forward" | "backward" | "none";
export type MoveResult = { ok: true; body: string; start: number; end: number; direction: SelectionDirection }
  | { ok: false; message: string };

/** Move source text atomically. The first implementation deliberately limits
 * movement to ordinary text, avoiding links, code and structural Markdown. */
export function moveSelection(body: string, from: number, to: number, move: MoveDirection,
  direction: SelectionDirection = "none"): MoveResult {
  const fail = (message: string): MoveResult => ({ ok: false, message });
  const start = Math.min(from, to), end = Math.max(from, to);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end > body.length || start === end) {
    return fail("Select text to move first.");
  }
  if (typeof Intl.Segmenter !== "function") return fail("Unicode-safe movement is unavailable in this editor.");
  const boundaries = new Set<number>([body.length]);
  for (const segment of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(body)) boundaries.add(segment.index);
  if (!boundaries.has(start) || !boundaries.has(end)) return fail("Select complete characters.");
  const root = parseMarkdown(body);
  const block = root.children.find(node => node.type === "paragraph" &&
    (node.position?.start.offset ?? Infinity) <= start && (node.position?.end.offset ?? -1) >= end);
  if (!block || block.type !== "paragraph" || block.children.some(child => child.type !== "text")) {
    return fail("Move ordinary text in Write mode; protected Markdown is unchanged.");
  }
  const a = block.position!.start.offset!, b = block.position!.end.offset!;
  const plain = body.slice(a, b);
  // Refuse escaped source, HTML-like syntax and hard-break markers rather than
  // rearranging text whose rendered representation differs from its source.
  if (block.children.map(child => child.type === "text" ? child.value : "").join("").replace(/\r\n/g, "\n") !== plain.replace(/\r\n/g, "\n")) {
    return fail("This Markdown source cannot be moved safely.");
  }
  let left: number, right: number, replacement: string, selectedStart: number;
  const selected = body.slice(start, end);
  if (move === "left" || move === "right") {
    // A word is a whitespace-delimited unit, including attached punctuation.
    // Move the gap unchanged; never absorb spaces into the selected text.
    if (/\s/.test(selected[0]!) || /\s/.test(selected.at(-1)!) || /[\r\n]/.test(selected) ||
        (start > a && !/\s/.test(body[start - 1]!)) || (end < b && !/\s/.test(body[end]!))) {
      return fail("Select a complete word or phrase on one line.");
    }
    if (move === "left") {
      const match = /([^\s]+)([^\S\r\n]+)$/.exec(body.slice(a, start));
      if (!match) return fail("No word to the left on this line.");
      left = a + match.index; right = end;
      replacement = selected + match[2]! + match[1]!;
      selectedStart = left;
    } else {
      const match = /^([^\S\r\n]+)([^\s]+)/.exec(body.slice(end, b));
      if (!match) return fail("No word to the right on this line.");
      left = start; right = end + match[0].length;
      replacement = match[2]! + match[1]! + selected;
      selectedStart = left + match[0].length;
    }
  } else {
    // Vertical movement swaps complete logical lines, not wrapped screen rows.
    // Keep the original separator (LF or CRLF) and every selected byte.
    if ((start !== a && body[start - 1] !== "\n") ||
        (end !== b && !/^(?:\r\n|\n)/.test(body.slice(end)))) {
      return fail("Select complete logical lines for vertical movement.");
    }
    if (move === "up") {
      const match = /([^\r\n]+)(\r?\n)$/.exec(body.slice(a, start));
      if (!match) return fail("No preceding line in this paragraph.");
      left = a + match.index; right = end;
      replacement = selected + match[2]! + match[1]!;
      selectedStart = left;
    } else {
      const match = /^(\r?\n)([^\r\n]+)/.exec(body.slice(end, b));
      if (!match) return fail("No following line in this paragraph.");
      left = start; right = end + match[0].length;
      replacement = match[2]! + match[1]! + selected;
      selectedStart = left + match[0].length;
    }
  }
  if (!boundaries.has(left) || !boundaries.has(right)) return fail("Movement would split a character.");
  const next = body.slice(0, left) + replacement + body.slice(right);
  if (next === body) return fail("No change is needed.");
  const parsed = parseMarkdown(next);
  const index = root.children.indexOf(block);
  const target = parsed.children[index];
  // The edited paragraph must remain plain text and all other blocks must
  // retain their exact source and type. Reject accidental Markdown creation.
  if (parsed.children.length !== root.children.length || !target || target.type !== "paragraph" ||
      target.children.some(child => child.type !== "text") ||
      target.position?.start.offset !== a || target.position?.end.offset !== b ||
      parsed.children.some((node, i) => i !== index &&
        (node.type !== root.children[i]!.type ||
          next.slice(node.position?.start.offset, node.position?.end.offset) !==
          body.slice(root.children[i]!.position?.start.offset, root.children[i]!.position?.end.offset)))) {
    return fail("Movement would alter Markdown structure.");
  }
  return { ok: true, body: next, start: selectedStart, end: selectedStart + selected.length, direction };
}
