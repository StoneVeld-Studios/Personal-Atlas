import type { SourceRange } from "./markdownModel.ts";

export interface FormatTarget {
  body: string;
  mode: "write" | "preview" | "visual";
  range: SourceRange;
}

/** A native menu can blur or collapse the live selection; never use stale
 * offsets after a document or mode change. */
export function formattingRange(target: FormatTarget | null, body: string, mode: FormatTarget["mode"]): SourceRange | null {
  return target?.body === body && target.mode === mode ? target.range : null;
}

/** Select an exact UTF-16 source range and reveal it, including wrapped lines.
 * A textarea's native selection APIs do not guarantee scrolling on WebKit. */
export function revealSelection(field: HTMLTextAreaElement, start: number, end: number): void {
  field.focus({ preventScroll: true });
  field.setSelectionRange(start, end);
  field.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (field.clientWidth <= 0 || field.clientHeight <= 0) return;

  const computed = getComputedStyle(field);
  const mirror = document.createElement("div");
  // Match the editable content box, excluding scrollbar and border thickness.
  // Keep the entire text in one node so wrapping and glyph shaping are measured
  // identically on both sides of the selection.
  const props = ["font-family", "font-size", "font-weight", "font-style", "font-variant", "font-stretch",
    "font-kerning", "font-feature-settings", "font-variation-settings", "letter-spacing", "word-spacing",
    "line-height", "text-align", "text-indent", "text-transform", "direction", "tab-size",
    "padding-top", "padding-right", "padding-bottom", "padding-left", "white-space", "overflow-wrap", "word-break"];
  for (const prop of props) mirror.style.setProperty(prop, computed.getPropertyValue(prop));
  Object.assign(mirror.style, { position: "fixed", visibility: "hidden", pointerEvents: "none", left: "0", top: "0",
    boxSizing: "border-box", width: `${field.clientWidth}px`, height: "auto", border: "0", overflow: "visible" });
  if (field.wrap === "off") mirror.style.whiteSpace = "pre";
  else { mirror.style.whiteSpace = "pre-wrap"; mirror.style.overflowWrap = "break-word"; }
  const content = document.createTextNode(field.value + "\u200b");
  mirror.append(content);
  document.body.append(mirror);
  try {
    const range = document.createRange();
    range.setStart(content, field.selectionStart);
    range.setEnd(content, Math.max(field.selectionStart + 1, field.selectionEnd));
    const first = range.getClientRects()[0];
    if (!first) return;
    const origin = mirror.getBoundingClientRect();
    const top = first.top - origin.top;
    const bottom = first.bottom - origin.top;
    if (top < field.scrollTop || bottom > field.scrollTop + field.clientHeight) {
      field.scrollTop = Math.max(0, top - (field.clientHeight - first.height) / 2);
    }
    if (field.wrap === "off") {
      const left = first.left - origin.left;
      if (left < field.scrollLeft || left + first.width > field.scrollLeft + field.clientWidth) {
        field.scrollLeft = Math.max(0, left - field.clientWidth / 3);
      }
    }
  } finally { mirror.remove(); }
}

export interface ContextTarget extends FormatTarget {
  pageId: number | null;
  direction: "forward" | "backward" | "none";
}

/** Reject stale snapshots even if another document happens to share the text. */
export function contextRange(target: ContextTarget | null, body: string, mode: FormatTarget["mode"],
  pageId: number | null): SourceRange | null {
  if (!target || mode !== "write" || target.pageId !== pageId) return null;
  const range = formattingRange(target, body, mode);
  if (!range || !Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end) ||
      range.start < 0 || range.end < range.start || range.end > body.length) return null;
  return range;
}
