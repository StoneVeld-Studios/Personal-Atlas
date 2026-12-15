import { AtlasIcon } from "./AtlasIcon";
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import Markdown from "react-markdown";
import { visualBlocks, replaceSourceRange, rearrangeBlock, type BlockAction, type SourceRange } from "./markdownModel";
import { localPreviewOptions } from "./markdownPreview";
import { revealSelection } from "./editorSelection";
import type { FormattedSelection } from "./formatMarkdown";
import type { DocumentSummary } from "./documents";

export interface VisualEditorHandle {
  selection: () => SourceRange | null;
  renderedSelection: () => SourceRange | null;
  applyAlignment: (result: FormattedSelection, block: SourceRange) => boolean;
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
  onCompositionChange?: (value: boolean) => void;
  onOpen: (id: number) => void;
  onTask?: (offset: number, checked: boolean) => void;
  onUndo: (redo?: boolean) => void;
  onBlockChange: (block: number | null) => void;
  onSelectionChange: (range: SourceRange) => void;
}

/** Edit one exact source range; the rest of the document stays untouched. */
export default function VisualEditor({ ref, body, pages, disabled, preserveLines, spellcheck, wordWrap, onChange, onCompositionChange, onOpen, onTask, onUndo, onBlockChange, onSelectionChange }: Props) {
  const blocks = useMemo(() => visualBlocks(body), [body]);
  const [range, setRange] = useState<SourceRange | null>(null);
  const [message, setMessage] = useState("");
  const expected = useRef(body);
  const field = useRef<HTMLTextAreaElement>(null);
  const rendered = useRef<HTMLDivElement>(null);
  const separator = useRef("");
  const current = expected.current === body ? range : null;
  const selectedIndex = current ? blocks.findIndex(block => block.start === current.start && block.end === current.end) : -1;
  const canRearrange = !disabled && selectedIndex >= 0 && blocks[selectedIndex]?.label !== "Markdown block";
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
  /** A DOM selection identifies a whole rendered block for alignment only.
   * Never guess character offsets from rendered text with hidden Markdown. */
  function renderedSelection(): SourceRange | null {
    if (disabled || !rendered.current) return null;
    const selected = window.getSelection();
    if (!selected || selected.isCollapsed || selected.rangeCount !== 1) return null;
    const domRange = selected.getRangeAt(0);
    const element = (node: globalThis.Node) => node instanceof Element ? node : node.parentElement;
    const start = element(domRange.startContainer)?.closest("[data-atlas-block]");
    const end = element(domRange.endContainer)?.closest("[data-atlas-block]");
    if (!start || start !== end || !rendered.current.contains(start)) return null;
    const block = blocks.find(candidate => candidate.start === Number(start.getAttribute("data-atlas-block")));
    if (!block || !["Heading", "Paragraph"].includes(block.label)) return null;
    return { start: block.start, end: block.end };
  }

  function applyAlignment(result: FormattedSelection, block: SourceRange): boolean {
    if (disabled || !blocks.some(candidate => candidate.start === block.start && candidate.end === block.end)) return false;
    const nextEnd = block.end + result.body.length - body.length;
    if (!result.body.startsWith(body.slice(0, block.start)) || result.body.slice(nextEnd) !== body.slice(block.end)) return false;
    if (current && current.start === block.start && current.end === block.end) return apply(result);
    // Keep the full-page Visual view instead of opening a source editor.
    expected.current = result.body;
    setRange(null);
    separator.current = "";
    onChange(result.body);
    return true;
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
  function rearrange(action: BlockAction) {
    if (!current || !canRearrange || separator.current) return;
    const result = rearrangeBlock(body, current, action);
    if (!result.ok) { setMessage(result.message); return; }
    update(result.body, result.range);
    setMessage(action === "duplicate" ? "Block duplicated. Undo is available." : "Block moved. Undo is available.");
    requestAnimationFrame(() => {
      rendered.current?.querySelector(`[data-atlas-block="${result.range.start}"]`)?.scrollIntoView({ block: "nearest" });
      field.current?.focus({ preventScroll: true });
      field.current?.setSelectionRange(0, 0);
    });
  }
  function finish() {
    setRange(null); setMessage(""); separator.current = "";
  }
  useImperativeHandle(ref, () => ({
    selection, renderedSelection, applyAlignment, apply, selectBlock, appendParagraph, finish,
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
        <div className="visual-block-header"><strong>Selected block</strong><button type="button" onClick={finish}><AtlasIcon name="check"/>Done</button></div>
        <div className="visual-block-actions" role="group" aria-label="Block arrangement">
          <button type="button" disabled={!canRearrange || selectedIndex === 0} onClick={() => rearrange("up")}><AtlasIcon name="up"/>Move up</button>
          <button type="button" disabled={!canRearrange || selectedIndex === blocks.length - 1} onClick={() => rearrange("down")}><AtlasIcon name="down"/>Move down</button>
          <button type="button" disabled={!canRearrange} onClick={() => rearrange("duplicate")}><AtlasIcon name="pages"/>Duplicate</button>
        </div>
        <textarea ref={field} aria-label="Selected block text" disabled={disabled} spellCheck={spellcheck} wrap={wordWrap ? "soft" : "off"}
          value={body.slice(current.start, current.end)} onChange={event => replace(event.target.value)}
          onCompositionStart={() => onCompositionChange?.(true)} onCompositionEnd={() => onCompositionChange?.(false)}
          onSelect={() => { const selected = selection(); if (selected) onSelectionChange(selected); }}
          onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && ["z", "y"].includes(event.key.toLowerCase())) { event.preventDefault(); onUndo(event.shiftKey || event.key.toLowerCase() === "y"); } }} />
        <small className="muted">Live preview · select text and use Format above.</small>
        {message && <p role="status">{message}</p>}
      </section>}
    </div>
  </div>;
}
