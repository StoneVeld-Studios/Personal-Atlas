import { useEffect, useMemo, useRef, useState } from "react";
import Markdown from "react-markdown";
import { visualBlocks, replaceSourceRange, type SourceRange } from "./markdownModel";
import { localPreviewOptions } from "./markdownPreview";
import { formatMarkdown, type Format, type FormattedSelection } from "./formatMarkdown";
import { fontSizes, fontColours, formatFontSize, formatFontColour, toggleDecoration, formatAlignment, type FontSize, type FontColour, type Alignment, type FontSizeResult } from "./fontSize";
import type { DocumentSummary } from "./documents";

interface Props {
  body: string;
  pages: readonly DocumentSummary[];
  disabled: boolean;
  preserveLines: boolean;
  spellcheck: boolean;
  onChange: (value: string) => void;
  onOpen: (id: number) => void;
  onTask?: (offset: number, checked: boolean) => void;
  onUndo: (redo?: boolean) => void;
}

/** Visual block workspace. Only the selected source range is ever replaced;
 * references, unfamiliar markup and the rest of the document remain untouched. */
export default function VisualEditor({ body, pages, disabled, preserveLines, spellcheck, onChange, onOpen, onTask, onUndo }: Props) {
  const blocks = useMemo(() => visualBlocks(body), [body]);
  const [range, setRange] = useState<SourceRange | null>(null);
  const [message, setMessage] = useState("");
  const expected = useRef(body);
  const field = useRef<HTMLTextAreaElement>(null);
  const selection = useRef({ start: 0, end: 0 });
  const separator = useRef("");
  // An external undo, navigation or checklist edit must not leave stale offsets.
  useEffect(() => {
    if (expected.current !== body) { expected.current = body; setRange(null); setMessage(""); separator.current = ""; }
  }, [body]);
  const current = expected.current === body ? range : null;
  function update(next: string, nextRange: SourceRange) {
    expected.current = next;
    setRange(nextRange);
    onChange(next);
  }
  function selectBlock(index: number) {
    const block = blocks[index];
    if (!block) return;
    separator.current = "";
    setRange({ start: block.start, end: block.end });
    selection.current = { start: 0, end: 0 };
    setMessage("");
    requestAnimationFrame(() => field.current?.focus());
  }
  function appendParagraph() {
    const prefix = body.length === 0 || body.endsWith("\n\n") ? "" : body.endsWith("\n") ? "\n" : "\n\n";
    // No source modification until the user actually writes content.
    separator.current = prefix;
    setRange({ start: body.length, end: body.length });
    selection.current = { start: 0, end: 0 };
    requestAnimationFrame(() => field.current?.focus());
  }
  function replace(value: string) {
    if (!current || disabled) return;
    if (separator.current) {
      if (!value) return;
      const start = current.start + separator.current.length;
      const next = body.slice(0, current.start) + separator.current + value + body.slice(current.end);
      separator.current = "";
      update(next, { start, end: start + value.length });
      return;
    }
    const changed = replaceSourceRange(body, current, value);
    update(changed.body, changed.range);
  }
  function rememberSelection() {
    if (field.current) selection.current = { start: field.current.selectionStart, end: field.current.selectionEnd };
  }
  function apply(result: FormattedSelection | FontSizeResult) {
    if (!current || disabled || separator.current) return;
    if ("ok" in result) {
      if (!result.ok) { setMessage(result.message); return; }
      result = result.selection;
    }
    const delta = result.body.length - body.length;
    const nextEnd = current.end + delta;
    if (!result.body.startsWith(body.slice(0, current.start)) ||
        result.body.slice(nextEnd) !== body.slice(current.end)) {
      setMessage("Choose a block that contains the complete formatting selection, or use Write."); return;
    }
    update(result.body, { start: current.start, end: nextEnd });
    setMessage("");
    selection.current = { start: result.start - current.start, end: result.end - current.start };
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(selection.current.start, selection.current.end);
    });
  }
  function selected() {
    return { start: (current?.start ?? 0) + selection.current.start, end: (current?.start ?? 0) + selection.current.end };
  }
  function format(command: Format) {
    const { start, end } = selected();
    apply(formatMarkdown(body, start, end, command));
  }
  return <div className="visual-writing">
    <div className="visual-controls">
      <label>Choose a block <select aria-label="Choose a block to edit" value={current ? String(blocks.findIndex(block => block.start === current.start)) : ""} disabled={disabled}
        onChange={event => selectBlock(Number(event.target.value))}>
        <option value="" disabled>Select a paragraph, heading or list…</option>
        {current && !blocks.some(block => block.start === current.start) && <option value="-1">New or edited block</option>}
        {blocks.map((block, index) => <option key={block.start} value={index}>{index + 1}. {block.label} — {body.slice(block.start, block.end).slice(0, 65).split("\n")[0]}</option>)}
      </select></label>
      <button type="button" disabled={disabled} onClick={appendParagraph}>＋ Paragraph</button>
      {current && <button type="button" onClick={() => { setRange(null); setMessage(""); separator.current = ""; }}>Done</button>}
    </div>
    <div className={`visual-columns${current ? " editing" : ""}`}>
      <div className={`markdown-preview visual-render${preserveLines ? " preserve-lines" : ""}`} aria-label="Live document" onDoubleClick={event => {
        if (disabled || !(event.target instanceof Element) || event.target.closest("button, input")) return;
        const block = event.target.closest("[data-atlas-block]");
        if (!block) return;
        const offset = Number(block.getAttribute("data-atlas-block"));
        selectBlock(blocks.findIndex(candidate => candidate.start === offset));
      }}>
        {body.trim() ? <Markdown {...localPreviewOptions(pages, onOpen, onTask, true)}>{body}</Markdown> : <p className="muted">Choose ＋ Paragraph to start writing.</p>}
      </div>
      {current && <section className="visual-block-editor" aria-label="Edit selected block">
        <strong>Selected block · live preview</strong>
        <fieldset className="visual-format" disabled={disabled || !!separator.current} aria-label="Block formatting">
          {([["bold", "Bold"], ["italic", "Italic"], ["strike", "Strike"], ["heading", "Heading"], ["list", "List"], ["checklist", "Checklist"]] as const).map(([command, label]) =>
            <button key={command} type="button" disabled={disabled} onMouseDown={event => event.preventDefault()} onClick={() => format(command)}>{label}</button>)}
          {(["underline", "highlight"] as const).map(kind => <button type="button" key={kind} disabled={disabled} onMouseDown={event => event.preventDefault()} onClick={() => { const { start, end } = selected(); apply(toggleDecoration(body, start, end, kind)); }}>{kind === "underline" ? "Underline" : "Highlight"}</button>)}
          <select aria-label="Selected font size" value="" disabled={disabled} onChange={event => { const { start, end } = selected(); apply(formatFontSize(body, start, end, event.target.value === "default" ? "default" : Number(event.target.value) as FontSize)); }}>
            <option value="" disabled>Size</option><option value="default">Default</option>{fontSizes.map(size => <option key={size} value={size}>{size} pt</option>)}
          </select>
          <select aria-label="Selected font colour" value="" disabled={disabled} onChange={event => { const { start, end } = selected(); apply(formatFontColour(body, start, end, event.target.value as FontColour | "default")); }}>
            <option value="" disabled>Colour</option><option value="default">Default</option>{Object.keys(fontColours).map(colour => <option key={colour}>{colour}</option>)}
          </select>
          <select aria-label="Paragraph alignment" value="" disabled={disabled} onChange={event => { const { start, end } = selected(); apply(formatAlignment(body, start, end, event.target.value as Alignment)); }}>
            <option value="" disabled>Align</option>{["left", "center", "right", "justify"].map(value => <option key={value}>{value}</option>)}
          </select>
        </fieldset>
        <textarea ref={field} aria-label="Selected block text" disabled={disabled} spellCheck={spellcheck}
          value={body.slice(current.start, current.end)} onChange={event => { rememberSelection(); replace(event.target.value); }} onSelect={rememberSelection}
          onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && ["z", "y"].includes(event.key.toLowerCase())) { event.preventDefault(); onUndo(event.shiftKey || event.key.toLowerCase() === "y"); } }} />
        <small className="muted">Edit just this block. Formatting appears immediately on the document; double-click a block to edit it, or use Write for full Markdown and Jump links.</small>
        {message && <p role="status">{message}</p>}
      </section>}
    </div>
  </div>;
}
