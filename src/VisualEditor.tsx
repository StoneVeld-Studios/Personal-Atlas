import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import Markdown from "react-markdown";
import { visualBlocks, replaceSourceRange, type SourceRange } from "./markdownModel";
import { localPreviewOptions } from "./markdownPreview";
import { revealSelection } from "./editorSelection";
import type { FormattedSelection } from "./formatMarkdown";
import type { DocumentSummary } from "./documents";

export interface VisualEditorHandle {
  selection: () => SourceRange | null;
  apply: (result: FormattedSelection) => boolean;
  selectBlock: (index: number) => void;
  appendParagraph: () => void;
  finish: () => void;
  jumpHeading: (offset: number) => void;
}
interface Props {
  ref: Ref<VisualEditorHandle>;
  body: string;
  pages: readonly DocumentSummary[];
  disabled: boolean;
  preserveLines: boolean;
  spellcheck: boolean;
  wordWrap: boolean;
  onChange: (value: string) => void;
  onOpen: (id: number) => void;
  onTask?: (offset: number, checked: boolean) => void;
  onUndo: (redo?: boolean) => void;
  onBlockChange: (block: number | null) => void;
  onSelectionChange: (range: SourceRange) => void;
}

/** Edit one exact source range; the rest of the document stays untouched. */
export default function VisualEditor({ ref, body, pages, disabled, preserveLines, spellcheck, wordWrap, onChange, onOpen, onTask, onUndo, onBlockChange, onSelectionChange }: Props) {
  const blocks = useMemo(() => visualBlocks(body), [body]);
  const [range, setRange] = useState<SourceRange | null>(null);
  const [message, setMessage] = useState("");
  const expected = useRef(body);
  const field = useRef<HTMLTextAreaElement>(null);
  const rendered = useRef<HTMLDivElement>(null);
  const separator = useRef("");
  const current = expected.current === body ? range : null;
  useEffect(() => {
    if (expected.current !== body) {
      expected.current = body; setRange(null); setMessage(""); separator.current = "";
    }
  }, [body]);
  useEffect(() => {
    onBlockChange(current ? blocks.findIndex(block => block.start === current.start) : null);
  }, [current, blocks, onBlockChange]);

  function update(next: string, nextRange: SourceRange) {
    expected.current = next;
    setRange(nextRange);
    onChange(next);
  }
  function selectBlock(index: number) {
    const block = blocks[index];
    if (!block || disabled) return;
    separator.current = "";
    setRange({ start: block.start, end: block.end });
    setMessage("");
    requestAnimationFrame(() => {
      const target = rendered.current?.querySelector(`[data-atlas-block="${block.start}"]`);
      target?.scrollIntoView({ block: "nearest" });
      field.current?.focus({ preventScroll: true });
      field.current?.setSelectionRange(0, 0);
    });
  }
  function appendParagraph() {
    if (disabled) return;
    separator.current = body.length === 0 || body.endsWith("\n\n") ? "" : body.endsWith("\n") ? "\n" : "\n\n";
    setRange({ start: body.length, end: body.length });
    setMessage("");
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
  function selection(): SourceRange | null {
    if (!current || !field.current || disabled || separator.current) return null;
    return { start: current.start + field.current.selectionStart, end: current.start + field.current.selectionEnd };
  }
  function apply(result: FormattedSelection): boolean {
    if (!current || disabled || separator.current) return false;
    const delta = result.body.length - body.length;
    const nextEnd = current.end + delta;
    if (!result.body.startsWith(body.slice(0, current.start)) ||
        result.body.slice(nextEnd) !== body.slice(current.end)) {
      setMessage("Choose a block containing the complete selection, or use Write."); return false;
    }
    update(result.body, { start: current.start, end: nextEnd });
    setMessage("");
    requestAnimationFrame(() => {
      if (field.current) revealSelection(field.current, result.start - current.start, result.end - current.start);
    });
    return true;
  }
  function finish() {
    setRange(null); setMessage(""); separator.current = "";
  }
  useImperativeHandle(ref, () => ({
    selection, apply, selectBlock, appendParagraph, finish,
    jumpHeading: offset => rendered.current?.querySelector(`[data-atlas-heading="${offset}"]`)?.scrollIntoView({ block: "start" }),
  }));

  return <div className="visual-writing">
    <div className={`visual-columns${current ? " editing" : ""}`}>
      <div ref={rendered} className={`markdown-preview visual-render${preserveLines ? " preserve-lines" : ""}`} aria-label="Live document" onDoubleClick={event => {
        if (disabled || !(event.target instanceof Element) || event.target.closest("button, input")) return;
        const block = event.target.closest("[data-atlas-block]");
        if (block) selectBlock(blocks.findIndex(candidate => candidate.start === Number(block.getAttribute("data-atlas-block"))));
      }}>
        {body.trim() ? <Markdown {...localPreviewOptions(pages, onOpen, onTask, true)}>{body}</Markdown> : <p className="muted">Choose Paragraph ▾ to start writing.</p>}
      </div>
      {current && <section className="visual-block-editor" aria-label="Edit selected block">
        <div className="visual-block-header"><strong>Selected block</strong><button type="button" onClick={finish}>Done</button></div>
        <textarea ref={field} aria-label="Selected block text" disabled={disabled} spellCheck={spellcheck} wrap={wordWrap ? "soft" : "off"}
          value={body.slice(current.start, current.end)} onChange={event => replace(event.target.value)}
          onSelect={() => { const selected = selection(); if (selected) onSelectionChange(selected); }}
          onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && ["z", "y"].includes(event.key.toLowerCase())) { event.preventDefault(); onUndo(event.shiftKey || event.key.toLowerCase() === "y"); } }} />
        <small className="muted">Live preview · select text and use Format above.</small>
        {message && <p role="status">{message}</p>}
      </section>}
    </div>
  </div>;
}
