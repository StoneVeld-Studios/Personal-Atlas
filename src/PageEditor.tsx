import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Markdown from "react-markdown";
import VisualEditor from "./VisualEditor";
import { toggleTask } from "./markdownModel";
import PageTools, { type ToolSection } from "./PageTools";
import { decidePageIntent, type PageIntent } from "./horizonModel";
import { formatMarkdown, type Format } from "./formatMarkdown";
import { newHistory, recordEdit, undoEdit, redoEdit } from "./editHistory";
import { findText, replaceText } from "./textSearch";
import { fontSizes, fontColours, formatFontSize, formatFontColour, selectedFontSize, toggleDecoration, formatAlignment, type Alignment, type FontSize, type FontColour, type FontSizeResult } from "./fontSize";
import { filterPages, notebookCards, type NotebookFilter } from "./notebooks";
import { insertSymbol, searchSymbols, symbolCategories, type SymbolCategory } from "./symbols";
import { defaultPreferences, textTones, type Preferences, type WorkspaceLevel } from "./workspace";
import { pageFacts, connectionRoutes } from "./connectionsModel";
import { useConnections } from "./useConnections";
import { ConnectionRoutes } from "./Connections";
import { importMarkdown } from "./markdownImport";
import { localPreviewOptions } from "./markdownPreview";
import { pageLink } from "./pageLinks";
import { documents, errorMessage, type AtlasDocument, type DocumentSummary, type Notebook, type RevisionSummary, type SaveRequest } from "./documents";

function sameDraft(a: SaveRequest | null, b: SaveRequest | null): boolean {
  return a === b || (a !== null && b !== null && a.id === b.id &&
    a.expectedRevision === b.expectedRevision && a.title === b.title && a.body === b.body);
}

/** Explicit document saves and independent, serialized local draft checkpoints. */
export default function PageEditor({ level, intent, onIntentConsumed, favourites, onToggleFavourite, preferences = defaultPreferences, onPreferences = () => {}, active = true, focusMode = false, onToggleFocus = () => {} }: {
  level: WorkspaceLevel;
  active?: boolean;
  focusMode?: boolean;
  onToggleFocus?: () => void;
  preferences?: Preferences;
  onPreferences?: (patch: Partial<Preferences>) => void;
  favourites: readonly number[];
  onToggleFavourite: (id: number) => void;
  intent?: PageIntent | null;
  onIntentConsumed?: () => void;
}) {
  const simple = level !== "Advanced";
  const [linksOpen, setLinksOpen] = useState(false);
  const [linkQuery, setLinkQuery] = useState("");
  const linkPanel = useRef<HTMLElement>(null);
  const linkButton = useRef<HTMLButtonElement>(null);
  const linkRange = useRef({ start: 0, end: 0 });
  const editor = useRef<HTMLTextAreaElement>(null);
  const [discardPrompt, setDiscardPrompt] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [findMessage, setFindMessage] = useState("");
  const [confirmReplaceAll, setConfirmReplaceAll] = useState(false);
  const findInput = useRef<HTMLInputElement>(null);
  const findNextOffset = useRef(0);
  const [formatOpen, setFormatOpen] = useState(false);
  const [fontFeedback, setFontFeedback] = useState("");
  const [currentFontSize, setCurrentFontSize] = useState<FontSize | undefined>();
  const fontRange = useRef({ start: 0, end: 0 });
  const [routesOpen, setRoutesOpen] = useState(false);
  const routePanel = useRef<HTMLElement>(null);
  const routeButton = useRef<HTMLButtonElement>(null);
  const [symbolsOpen, setSymbolsOpen] = useState(false);
  const [symbolQuery, setSymbolQuery] = useState("");
  const [symbolCategory, setSymbolCategory] = useState<SymbolCategory>("All");
  const symbolsButton = useRef<HTMLButtonElement>(null);
  const symbolSearch = useRef<HTMLInputElement>(null);
  const symbolPanel = useRef<HTMLElement>(null);
  const [items, setItems] = useState<DocumentSummary[]>([]);
  const [saved, setSaved] = useState<AtlasDocument | null>(null);
  const [title, setTitle] = useState("");
  const [editHistory, setEditHistory] = useState(() => newHistory(""));
  const body = editHistory.present;
  function setBody(value: string) { setEditHistory(previous => recordEdit(previous, value)); }
  function resetBody(value: string) { setEditHistory(newHistory(value)); }
  function undoBody(redo = false) {
    if (busy || !ready) return;
    setEditHistory(redo ? redoEdit : undoEdit);
    setFormatOpen(false);
    window.requestAnimationFrame(() => editor.current?.focus());
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [toolSection, setToolSection] = useState<ToolSection>("files");
  const toolsButton = useRef<HTMLButtonElement>(null);
  const toolsPanel = useRef<HTMLElement>(null);
  const [notebooksOpen, setNotebooksOpen] = useState(false);
  const [createNotebookOpen, setCreateNotebookOpen] = useState(false);
  const notebookButton = useRef<HTMLButtonElement>(null);
  const notebookPanel = useRef<HTMLElement>(null);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [notebooksLoaded, setNotebooksLoaded] = useState(false);
  const [notebookFilter, setNotebookFilter] = useState<NotebookFilter>("all");
  const [notebookName, setNotebookName] = useState("");
  const [history, setHistory] = useState<RevisionSummary[] | null>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const preferredMode = preferences.editorView === "Preview" ? "preview" : preferences.editorView === "Visual" ? "visual" : "write";
  const [mode, setMode] = useState<"write" | "preview" | "visual">(preferredMode);
  const [openTabs, setOpenTabs] = useState<number[]>([]);
  const [recoveryStatus, setRecoveryStatus] = useState<"idle" | "pending" | "saved" | "failed">("idle");
  const [recoveryError, setRecoveryError] = useState("");
  const [recoveryRetry, setRecoveryRetry] = useState(0);
  const locked = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const generation = useRef(0);
  const persisted = useRef<SaveRequest | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const dirty = title !== (saved?.title ?? "") || body !== (saved?.body ?? "");
  const deferredBody = useDeferredValue(body);
  const facts = useMemo(() => pageFacts(deferredBody, items), [deferredBody, items]);
  const index = useConnections(saved !== null, items);
  const routes = saved && index.snapshot ? connectionRoutes(index.snapshot, saved.id) : null;
  const visiblePages = items;
  const cards = notebookCards(items, notebooks);
  const notebookPages = filterPages(items, notebookFilter);
  const activeNotebook = notebooks.find(notebook => notebook.id === notebookFilter);
  const targetNotebookId = notebookFilter === "loose" ? null : typeof notebookFilter === "number" ? notebookFilter : undefined;
  const request = (): SaveRequest => ({
    id: saved?.id ?? null, expectedRevision: saved?.revision ?? null, title, body,
  });

  useEffect(() => {
    if (!pickerOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) {
        setPickerOpen(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPickerOpen(false);
        pickerButton.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [pickerOpen]);

  useEffect(() => {
    if (!notebooksOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !notebookPanel.current?.contains(event.target) &&
          !notebookButton.current?.contains(event.target)) setNotebooksOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNotebooksOpen(false);
        notebookButton.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [notebooksOpen]);

  useEffect(() => {
    if (!toolsOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !toolsPanel.current?.contains(event.target) &&
          !toolsButton.current?.contains(event.target)) setToolsOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setToolsOpen(false);
        toolsButton.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [toolsOpen]);

  useEffect(() => {
    if (!formatOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !symbolPanel.current?.contains(event.target) &&
          !symbolsButton.current?.contains(event.target)) { setFormatOpen(false); setSymbolsOpen(false); }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [formatOpen]);

  useEffect(() => {
    if (!linksOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !linkPanel.current?.contains(event.target) &&
          !linkButton.current?.contains(event.target)) setLinksOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [linksOpen]);

  useEffect(() => {
    if (!routesOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !routePanel.current?.contains(event.target) &&
          !routeButton.current?.contains(event.target)) setRoutesOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [routesOpen]);

  function cancelTimer() {
    if (timer.current !== undefined) window.clearTimeout(timer.current);
    timer.current = undefined;
  }

  // Each queued checkpoint observes the generation returned by the previous
  // one. Failed writes don't corrupt the queue or clear the unsaved editor.
  function checkpoint(next: SaveRequest | null): Promise<void> {
    const work = queue.current.then(async () => {
      if (!sameDraft(persisted.current, next)) {
        generation.current = await documents.replaceRecovery(generation.current, next);
        persisted.current = next;
      }
    });
    queue.current = work.catch(() => {});
    return work;
  }

  useEffect(() => {
    if (!ready || busy) return;
    const next = dirty ? request() : null;
    // Always enqueue, even if the current snapshot matches the last confirmed
    // one: an earlier, in-flight write may still change the recovery slot.
    setRecoveryStatus("pending");
    const timeout = window.setTimeout(() => {
      void checkpoint(next).then(() => {
        // A later edit should not be labelled recovered by an older write.
        if (timer.current === timeout) {
          setRecoveryStatus(next ? "saved" : "idle");
          setRecoveryError("");
        }
      }).catch(error => {
        if (timer.current === timeout) {
          setRecoveryStatus("failed");
          setRecoveryError(errorMessage(error));
        }
      });
    }, 300);
    timer.current = timeout;
    return () => {
      window.clearTimeout(timeout);
      if (timer.current === timeout) timer.current = undefined;
    };
  }, [ready, busy, dirty, saved, title, body, recoveryRetry]);

  useEffect(() => {
    if (!dirty || recoveryStatus === "saved") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, recoveryStatus]);

  async function perform(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setPickerOpen(false);
    setLinksOpen(false);
    setFormatOpen(false);
    setRoutesOpen(false);
    setSymbolsOpen(false);
    setDiscardPrompt(false);
    cancelTimer();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await queue.current;
      await action();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function refresh() {
    setItems(await documents.list());
  }

  async function initialize() {
    await refresh();
    const state = await documents.recovery();
    generation.current = state.generation;
    persisted.current = state.draft;
    if (state.draft) {
      const recovered = state.draft;
      // Reopen against the original revision only. Changed/missing originals
      // become an unsaved new page, never silently overwrite another revision.
      if (recovered.id !== null) {
        let original: AtlasDocument | null = null;
        try {
          original = await documents.get(recovered.id);
        } catch {
          // Preserve recovery text even when the original cannot be opened.
        }
        if (original?.revision === recovered.expectedRevision) {
          setSaved(original);
          setNotice("Recovered unsaved edits.");
        } else {
          setSaved(null);
          setNotice("Original page changed or could not be opened. Recovered as a new page to protect existing data.");
        }
      } else {
        setSaved(null);
        setNotice("Recovered unsaved new page.");
      }
      setMode("write");
      setTitle(recovered.title);
      resetBody(recovered.body);
    }
    setReady(true);
  }

  useEffect(() => {
    void perform(initialize);
  }, []);

  function load(document: AtlasDocument | null) {
    setHistory(null);
    setSymbolsOpen(false);
    setNotebooksOpen(false);
    setToolsOpen(false);
    setSaved(document);
    setTitle(document?.title ?? "");
    resetBody(document?.body ?? "");
    setMode(preferredMode);
    if (document) setOpenTabs(previous => previous.includes(document.id) ? previous : [...previous, document.id]);
    setFindOpen(false);
  }

  function open(id: number, preview = false, closeId?: number) {
    if (dirty || busy || !ready) {
      if (dirty) setNotice("Save or undo your draft before following a page link.");
      return;
    }
    setPickerOpen(false);
    void perform(async () => {
      // Read first so failed opens cannot alter the current editor or draft.
      const document = await documents.get(id);
      await checkpoint(null);
      load(document);
      if (closeId !== undefined) setOpenTabs(previous => previous.filter(value => value !== closeId));
      if (preview) setMode("preview");
      setNotice("Document opened.");
    });
  }

  function closeTab(id: number) {
    if (id !== saved?.id) { setOpenTabs(previous => previous.filter(value => value !== id)); return; }
    if (dirty || busy || !ready) return;
    const next = openTabs.find(value => value !== id && items.some(item => item.id === value));
    if (next !== undefined) open(next, false, id);
    else void perform(async () => {
      await checkpoint(null);
      load(null);
      setOpenTabs(previous => previous.filter(value => value !== id));
    });
  }

  function save() {
    if (!dirty || !title.trim() || busy || !ready) return;
    void perform(async () => {
      const next = request();
      // Recover the latest text before saving; the native transaction saves the
      // document and clears exactly this generation of the recovery slot.
      await checkpoint(next);
      const result = await documents.save(next, generation.current);
      generation.current += 1;
      persisted.current = null;
      load(result);
      setMode(mode);
      setRecoveryStatus("idle");
      setRecoveryError("");
      setNotice("Saved locally.");
      setItems(previous => [
        { id: result.id, notebookId: result.notebookId, title: result.title, updatedAt: result.updatedAt },
        ...previous.filter(item => item.id !== result.id),
      ]);
      try {
        await refresh();
      } catch {
        setNotice("Saved locally. Refresh the list to see other changes.");
      }
    });
  }

  async function refreshNotebooks() {
    const listed = await documents.notebooks();
    setNotebooks(listed);
    setNotebooksLoaded(true);
    setNotebookFilter(previous => typeof previous === "number" && !listed.some(item => item.id === previous) ? "all" : previous);
  }

  function toggleNotebooks() {
    if (notebooksOpen) { setNotebooksOpen(false); return; }
    inspectNotebook(saved ? saved.notebookId ?? "loose" : "all");
  }

  function inspectNotebook(filter: NotebookFilter) {
    setNotebooksOpen(true);
    setCreateNotebookOpen(false);
    setNotebookFilter(filter);
    setPickerOpen(false);
    setToolsOpen(false);
    setHistory(null);
    window.requestAnimationFrame(() => notebookPanel.current?.querySelector<HTMLButtonElement>('[aria-label="Close notebooks"]')?.focus());
    void perform(async () => { await refresh(); await refreshNotebooks(); });
  }

  // Wait for recovery to finish before acting on a Horizon navigation request.
  // Never replace an unsaved or recovered draft with another page.
  useEffect(() => {
    if (!intent || !ready || busy) return;
    onIntentConsumed?.();
    const decision = decidePageIntent(intent, dirty);
    if (decision === "protect") {
      setNotice("Your draft is still open. Save or undo changes before opening another page.");
    } else if (intent.kind === "page") {
      open(intent.id);
    } else if (intent.kind === "new") {
      void perform(async () => {
        await checkpoint(null);
        load(null);
        window.requestAnimationFrame(() => document.getElementById("document-title")?.focus());
      });
    } else {
      inspectNotebook(intent.filter);
    }
  }, [intent, ready, busy, dirty]);

  function createNotebook() {
    if (!ready || busy || dirty || !notebookName.trim()) return;
    void perform(async () => {
      const created = await documents.createNotebook(notebookName);
      setNotebooks(previous => [...previous, created].sort((a, b) => a.name.localeCompare(b.name)));
      setNotebookFilter(created.id);
      setNotebookName("");
      setCreateNotebookOpen(false);
      setNotice("Notebook created.");
    });
  }

  function movePage() {
    if (!saved || busy || dirty || targetNotebookId === undefined || saved.notebookId === targetNotebookId) return;
    void perform(async () => {
      await documents.moveDocument(saved.id, saved.notebookId, targetNotebookId);
      // Change only the membership metadata; the document and its revision
      // stay identical, and the editor keeps its existing body.
      setSaved({ ...saved, notebookId: targetNotebookId });
      setItems(previous => previous.map(item => item.id === saved.id ? { ...item, notebookId: targetNotebookId } : item));
      setNotice(targetNotebookId === null ? "Page moved to Loose pages. Nothing was deleted." : "Page moved to the notebook.");
      try { await refreshNotebooks(); } catch { setNotice("Page moved. Refresh notebooks to update the list."); }
    });
  }

  function closeTools() {
    setToolsOpen(false);
    toolsButton.current?.focus();
  }

  function toggleTools() {
    if (toolsOpen) { closeTools(); return; }
    setToolsOpen(true);
    setPickerOpen(false);
    setNotebooksOpen(false);
    setSymbolsOpen(false);
    setHistory(null);
    setToolSection(saved ? "history" : "files");
    window.requestAnimationFrame(() => toolsPanel.current?.querySelector<HTMLButtonElement>('[aria-label="Close tools"]')?.focus());
    if (saved && !dirty) showHistory();
  }

  function selectToolSection(section: ToolSection) {
    setToolSection(section);
    if (section === "history" && history === null && !busy) showHistory();
  }

  function createBackup() {
    if (!ready || busy || dirty) return;
    void perform(async () => {
      const path = await documents.backup();
      setNotice(simple ? `Backup saved: ${path}` : `Verified database backup: ${path}`);
    });
  }

  function exportPage() {
    if (!saved || !ready || busy || dirty) return;
    void perform(async () => {
      const path = await documents.exportMarkdown(saved.id, saved.revision);
      setNotice(`Markdown exported: ${path}`);
    });
  }

  function showHistory() {
    if (!saved || dirty || busy || !ready) return;
    void perform(async () => {
      setHistory(await documents.history(saved.id));
    });
  }

  function stageRevision(revision: number) {
    if (!saved || dirty || busy || !ready) return;
    void perform(async () => {
      const previous = await documents.revision(saved.id, revision);
      if (previous.title === saved.title && previous.body === saved.body) {
        setNotice("That revision matches your current saved page.");
        return;
      }
      // Use the CURRENT revision for optimistic locking. The historical
      // version is only a draft until the user explicitly saves it.
      await checkpoint({ id: saved.id, expectedRevision: saved.revision, title: previous.title, body: previous.body });
      setTitle(previous.title);
      setBody(previous.body);
      setMode("preview");
      setHistory(null);
      setToolsOpen(false);
      setNotice(simple ? "Earlier version opened. Save page to keep this version again." : `Revision ${revision} loaded as a draft. Save page to restore it as a new revision.`);
    });
  }

  function importFile(file: File) {
    if (dirty || busy || !ready) return;
    void perform(async () => {
      const imported = await importMarkdown(file);
      await checkpoint({ id: null, expectedRevision: null, ...imported });
      load(null);
      setTitle(imported.title);
      setBody(imported.body);
      setToolsOpen(false);
      setNotice("Markdown imported as a new draft. Save page to keep it.");
    });
  }

  function format(format: Format) {
    const field = editor.current;
    if (!field || busy || !ready) return;
    const result = formatMarkdown(body, field.selectionStart, field.selectionEnd, format);
    setBody(result.body);
    setFormatOpen(false);
    setSymbolsOpen(false);
    window.requestAnimationFrame(() => {
      if (editor.current === field) {
        field.focus();
        field.setSelectionRange(result.start, result.end);
      }
    });
  }

  function toggleFormat() {
    const field = editor.current;
    if (field) {
      fontRange.current = { start: field.selectionStart, end: field.selectionEnd };
      setCurrentFontSize(selectedFontSize(body, field.selectionStart, field.selectionEnd));
    }
    setFontFeedback("");
    setFormatOpen(value => !value);
    setSymbolsOpen(false);
    setLinksOpen(false);
  }

  function applyFontSize(size: FontSize | "default") {
    const field = editor.current;
    if (!field || busy || !ready) return;
    const { start, end } = fontRange.current;
    applyInlineFormat(formatFontSize(body, start, end, size), "Font size");
  }
  function applyColour(colour: FontColour | "default") {
    const { start, end } = fontRange.current;
    applyInlineFormat(formatFontColour(body, start, end, colour), "Text colour");
  }
  function applyInlineFormat(result: FontSizeResult, label: string) {
    const field = editor.current;
    if (!field || busy || !ready) return;
    if (!result.ok) { setFontFeedback(result.message); return; }
    setBody(result.selection.body);
    setFormatOpen(false);
    setSymbolsOpen(false);
    setNotice(`${label} updated. Open Preview or Visual to see the result.`);
    window.requestAnimationFrame(() => {
      if (editor.current === field) {
        field.focus();
        field.setSelectionRange(result.selection.start, result.selection.end);
      }
    });
  }

  function applyDecoration(kind: "underline" | "highlight") {
    const { start, end } = fontRange.current;
    applyInlineFormat(toggleDecoration(body, start, end, kind), kind);
  }
  function align(value: Alignment) {
    const { start, end } = fontRange.current;
    applyInlineFormat(formatAlignment(body, start, end, value), "Paragraph alignment");
  }
  function changeTask(offset: number, checked: boolean) {
    if (!busy && ready) setBody(toggleTask(body, offset, checked));
  }
  function toggleLinks() {
    if (linksOpen) { setLinksOpen(false); return; }
    const field = editor.current;
    if (!field) return;
    linkRange.current = { start: field.selectionStart, end: field.selectionEnd };
    setFormatOpen(false);
    setSymbolsOpen(false);
    setToolsOpen(false);
    setNotebooksOpen(false);
    setPickerOpen(false);
    setLinkQuery("");
    setLinksOpen(true);
    window.requestAnimationFrame(() => linkPanel.current?.querySelector("input")?.focus());
  }

  function insertLink(page: DocumentSummary) {
    const field = editor.current;
    if (!field || busy || !ready) return;
    const { start, end } = linkRange.current;
    const markdown = pageLink(page, body.slice(start, end));
    setBody(body.slice(0, start) + markdown + body.slice(end));
    setLinksOpen(false);
    window.requestAnimationFrame(() => {
      if (editor.current === field) {
        field.focus();
        field.setSelectionRange(start + markdown.length, start + markdown.length);
      }
    });
  }

  function toggleSymbols() {
    if (symbolsOpen) { setSymbolsOpen(false); return; }
    setToolsOpen(false);
    setNotebooksOpen(false);
    setPickerOpen(false);
    setLinksOpen(false);
    setSymbolQuery("");
    setSymbolCategory("All");
    setSymbolsOpen(true);
    window.requestAnimationFrame(() => symbolSearch.current?.focus());
  }

  function addSymbol(character: string) {
    const field = editor.current;
    if (!field || busy || !ready) return;
    const result = insertSymbol(body, field.selectionEnd, character);
    setBody(result.body);
    setSymbolsOpen(false);
    setFormatOpen(false);
    window.requestAnimationFrame(() => {
      if (editor.current === field) {
        field.focus();
        field.setSelectionRange(result.cursor, result.cursor);
      }
    });
  }

  function discard() {
    void perform(async () => {
      await checkpoint(null);
      load(saved);
      setRecoveryStatus("idle");
      setRecoveryError("");
      setNotice("Unsaved edits discarded.");
    });
  }

  useEffect(() => {
    if (ready && saved) onPreferences({ lastPageId: saved.id });
  }, [ready, saved?.id]);

  function showFind() {
    if (!ready || busy) return;
    setMode("write");
    setFindOpen(true);
    setFindMessage("");
    setConfirmReplaceAll(false);
    findNextOffset.current = 0;
    window.requestAnimationFrame(() => findInput.current?.focus());
  }
  function findNext() {
    const index = findText(body, findQuery, findNextOffset.current);
    if (index < 0) { setFindMessage("No matching text."); return; }
    findNextOffset.current = index + findQuery.length;
    editor.current?.focus();
    editor.current?.setSelectionRange(index, findNextOffset.current);
    setFindMessage("Match selected.");
  }
  function replaceMatch(all = false) {
    if (busy || !ready || !findQuery) return;
    const field = editor.current;
    if (!field) return;
    const start = field.selectionStart;
    const hasMatch = body.slice(start, field.selectionEnd) === findQuery;
    const result = replaceText(body, findQuery, replacement, hasMatch ? start : findNextOffset.current, all);
    setBody(result.body);
    setFindMessage(`${result.count} replacement${result.count === 1 ? "" : "s"}.`);
    setConfirmReplaceAll(false);
    findNextOffset.current = result.end;
    window.requestAnimationFrame(() => { field.focus(); field.setSelectionRange(result.end, result.end); });
  }

  useEffect(() => {
    if (!active) return;
    function keyboard(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        if (event.key.toLowerCase() === "s") { event.preventDefault(); save(); }
        if (event.key.toLowerCase() === "f") { event.preventDefault(); showFind(); }
        if (event.target === editor.current && (event.key.toLowerCase() === "z" || event.key.toLowerCase() === "y")) {
          event.preventDefault(); undoBody(event.shiftKey || event.key.toLowerCase() === "y");
        }
      }
      if (event.key === "Escape" && !event.defaultPrevented) {
        if (findOpen) setFindOpen(false);
        else if (focusMode && !formatOpen && !toolsOpen && !notebooksOpen && !pickerOpen && !linksOpen && !routesOpen) onToggleFocus();
      }
    }
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [active, dirty, title, body, busy, ready, findOpen, focusMode, formatOpen, toolsOpen, notebooksOpen, pickerOpen, linksOpen, routesOpen]);

  return <section className="page-editor" aria-label="Local document editor">
    <div className="page-editor-heading">
      <h1 id="page-heading" tabIndex={-1}>Page</h1>
      <button type="button" aria-pressed={focusMode} onClick={onToggleFocus}>{focusMode ? "Exit Focus" : "Focus"}</button>
      <span className={dirty ? "draft-indicator" : "saved-indicator"}>
        {dirty ? "Unsaved changes" : saved ? "Saved locally" : "New document"}
      </span>
    </div>
    <div className="document-workspace">
      <div className="document-toolbar" role="group" aria-label="Document controls">
        <button type="button" disabled={dirty || busy || !ready}
          onClick={() => void perform(async () => { await checkpoint(null); load(null); })}>New page</button>
        <div className="saved-page-picker" ref={picker}>
          <button ref={pickerButton} type="button" className="saved-page-trigger"
            aria-label={saved ? `Open saved page (current: ${saved.title})` : "Open saved page"}
            aria-expanded={pickerOpen} aria-controls={pickerOpen ? "saved-page-options" : undefined}
            disabled={dirty || busy || !ready || visiblePages.length === 0}
            onClick={() => { setNotebooksOpen(false); setToolsOpen(false); setPickerOpen(value => !value); }}>
            <span>{saved?.title ?? (ready && visiblePages.length === 0 ? "No saved pages yet" : "Open saved page…")}</span>
            <span aria-hidden="true">▾</span>
          </button>
          {pickerOpen && <div className="saved-page-options" id="saved-page-options" role="group" aria-label="Saved pages">
            {visiblePages.map(item => <button type="button" key={item.id}
              aria-current={saved?.id === item.id ? "page" : undefined}
              disabled={dirty || busy || !ready} onClick={() => open(item.id)}>
              {item.title}
            </button>)}
          </div>}
        </div>
        <button type="button" disabled={busy} onClick={() => void perform(async () => {
          if (!ready) { await initialize(); return; }
          await refresh();
          // Refresh also reloads the current clean page so a stale saved
          // revision can reopen.
          if (!dirty && saved) load(await documents.get(saved.id));
          if (notebooksLoaded) await refreshNotebooks();
        })}>Refresh</button>
        <button type="button" ref={notebookButton} aria-expanded={notebooksOpen} aria-controls={notebooksOpen ? "notebook-panel" : undefined}
          disabled={!ready || busy} onClick={toggleNotebooks}>Notebooks</button>
        <button type="button" ref={toolsButton} aria-expanded={toolsOpen} aria-controls={toolsOpen ? "page-tools" : undefined}
          disabled={!ready || busy} onClick={toggleTools}>Tools</button>
        {saved && <button type="button" className="favourite-toggle" aria-pressed={favourites.includes(saved.id)}
          aria-label={favourites.includes(saved.id) ? "Remove from favourites" : "Add to favourites"}
          title={favourites.includes(saved.id) ? "Remove from favourites" : "Add to favourites"}
          disabled={busy} onClick={() => onToggleFavourite(saved.id)}>{favourites.includes(saved.id) ? "★" : "☆"}</button>}
        <div className="editor-actions">
          <button type="button" className="primary-action"
            disabled={busy || !ready || !dirty || !title.trim()} onClick={save}>Save page</button>
          <button type="button" className="discard-action" disabled={busy || !dirty} onClick={() => setDiscardPrompt(true)}>
            {simple ? "Undo changes" : "Discard draft"}
          </button>
        </div>
        {notebooksOpen && <section ref={notebookPanel} className="notebook-panel" id="notebook-panel" aria-label="Notebook inspector">
          <div className="notebook-heading">
            <strong>Notebooks <span className="notebook-total">{notebooks.length}</span></strong>
            <div className="notebook-actions">
              <button type="button" aria-expanded={createNotebookOpen} disabled={busy || dirty || !notebooksLoaded}
                onClick={() => setCreateNotebookOpen(value => !value)}>＋ New</button>
              <button type="button" aria-label="Close notebooks" onClick={() => { setNotebooksOpen(false); notebookButton.current?.focus(); }}>Close</button>
            </div>
          </div>
          {createNotebookOpen && <form className="notebook-create" onSubmit={event => { event.preventDefault(); createNotebook(); }}>
            <label className="visually-hidden" htmlFor="notebook-name">Notebook name</label>
            <input autoFocus id="notebook-name" value={notebookName} maxLength={80} placeholder="Notebook name"
              disabled={busy || dirty || !notebooksLoaded} onChange={event => setNotebookName(event.target.value)} />
            <button type="submit" disabled={busy || dirty || !notebooksLoaded || !notebookName.trim()}>Create</button>
          </form>}
          {!notebooksLoaded && !busy && <button type="button" onClick={() => void perform(refreshNotebooks)}>Retry notebooks</button>}
          <div className="notebook-browser">
            <div className="notebook-filters" role="group" aria-label="Choose a notebook">
              {cards.map(notebook =>
                <button type="button" key={notebook.id} aria-pressed={notebookFilter === notebook.id} disabled={busy}
                  onClick={() => setNotebookFilter(notebook.id)}>
                  <span className="notebook-card-name"><span aria-hidden="true" className="notebook-mark">{notebook.id === "all" ? "▤" : notebook.id === "loose" ? "▱" : "▥"}</span>{notebook.name}</span>
                  <span className="notebook-count">{notebook.count}</span>
                </button>
              )}
            </div>
            <div className="notebook-inspect">
              <div className="notebook-inspect-heading">
                <strong>{notebookFilter === "all" ? "All pages" : notebookFilter === "loose" ? "Loose pages" : activeNotebook?.name ?? "Notebook"}</strong>
                <span className="muted">{notebookPages.length} {notebookPages.length === 1 ? "page" : "pages"}</span>
              </div>
              <div className="notebook-page-list" role="group" aria-label="Pages in selected notebook">
                {notebookPages.length === 0 && <p className="muted">No pages yet.</p>}
                {notebookPages.map(item => <button type="button" key={item.id}
                  aria-current={saved?.id === item.id ? "page" : undefined}
                  disabled={busy || dirty || !ready} onClick={() => open(item.id)}>
                  <span aria-hidden="true" className="notebook-page-mark">▤</span>
                  <span>{item.title}</span>
                  {saved?.id === item.id && <span className="notebook-current">Open</span>}
                </button>)}
              </div>
              {targetNotebookId !== undefined && saved && <div className="notebook-inspect-actions">
                {saved.notebookId === targetNotebookId
                  ? <span className="saved-indicator">Current page is here</span>
                  : <button type="button" disabled={dirty || busy} onClick={movePage}>Move current page here</button>}
              </div>}
              {dirty && <p className="muted">Save or undo changes to open or move pages.</p>}
            </div>
          </div>
        </section>}
        {toolsOpen && <PageTools panelRef={toolsPanel} simple={simple} section={toolSection}
          busy={busy} dirty={dirty} ready={ready} savedRevision={saved?.revision ?? null} history={history}
          onSection={selectToolSection} onClose={closeTools} onHistory={showHistory}
          onRevision={stageRevision} onBackup={createBackup} onImport={importFile} onExport={exportPage} />}
      </div>
      {discardPrompt && dirty && <div className="discard-confirmation" role="alert">
        <p>Undo all changes since your last save? This removes your current unsaved draft.</p>
        <div className="page-tools-actions">
          <button type="button" autoFocus onClick={() => setDiscardPrompt(false)}>Keep writing</button>
          <button type="button" className="discard-action" disabled={busy} onClick={discard}>Yes, undo changes</button>
        </div>
      </div>}
      {openTabs.length > 0 && <div className="page-tabs" role="group" aria-label="Open saved pages">
        {openTabs.map(id => {
          const item = items.find(page => page.id === id);
          if (!item) return null;
          return <div className="page-tab" key={id} data-current={saved?.id === id}>
            <button type="button" disabled={busy || dirty || saved?.id === id} onClick={() => open(id)} title={item.title}>{item.title}</button>
            <button type="button" aria-label={`Close tab ${item.title}`} disabled={busy || (saved?.id === id && dirty)} onClick={() => closeTab(id)}>×</button>
          </div>;
        })}
        {dirty && <small className="muted">Save before switching pages.</small>}
      </div>}
      <div className="document-content">
        <div className="document-title-row">
          <label htmlFor="document-title">Title</label>
          <input id="document-title" value={title} maxLength={200}
            disabled={busy || !ready} onChange={event => setTitle(event.target.value)}
            placeholder="Give your page a title" />
        </div>
        <div className="editor-mode" role="group" aria-label="Editor mode">
          <button type="button" aria-pressed={mode === "write"} onClick={() => setMode("write")}>Write</button>
          <button type="button" aria-pressed={mode === "visual"} onClick={() => { setSymbolsOpen(false); setLinksOpen(false); setFormatOpen(false); setMode("visual"); }}>Visual</button>
          <button type="button" aria-pressed={mode === "preview"} onClick={() => { setSymbolsOpen(false); setLinksOpen(false); setFormatOpen(false); setMode("preview"); }}>Preview</button>
          <div className="writing-tools" role="group" aria-label="Writing tools">
            <button type="button" disabled={!ready || busy || !body.trim()} onClick={() => window.print()}>Print / PDF</button>
            <button type="button" onClick={showFind} disabled={!ready || busy}>Find / replace</button>
            <button type="button" ref={symbolsButton} aria-expanded={formatOpen}
              aria-controls={formatOpen ? "format-picker" : undefined}
              onClick={toggleFormat}>Format ▾</button>
            {mode === "write" && <>
              <button type="button" disabled={busy || !ready} onClick={() => format("heading")}>Heading</button>
              <button type="button" ref={linkButton} aria-expanded={linksOpen}
                disabled={busy || !ready || !items.length} onClick={toggleLinks}>Jump link</button>
            </>}
          </div>
          {mode === "write" && linksOpen && <section ref={linkPanel} className="symbol-picker page-link-panel" aria-label="Insert a page link"
            onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); setLinksOpen(false); linkButton.current?.focus(); } }}>
            <div className="notebook-heading"><strong>Jump link · choose a page</strong><button type="button" onClick={() => { setLinksOpen(false); linkButton.current?.focus(); }}>Close</button></div>
            <input aria-label="Find a page to link" value={linkQuery} placeholder="Find page…" onChange={event => setLinkQuery(event.target.value)} />
            <div className="notebook-page-list">
              {items.filter(page => page.title.toLocaleLowerCase().includes(linkQuery.trim().toLocaleLowerCase())).map(page => <button type="button" key={page.id} onClick={() => insertLink(page)}>{page.title}</button>)}
              {!items.some(page => page.title.toLocaleLowerCase().includes(linkQuery.trim().toLocaleLowerCase())) && <p className="muted">No matching pages.</p>}
            </div>
          </section>}
          {formatOpen && <section ref={symbolPanel} id="format-picker" className="symbol-picker format-picker" aria-label="Format and appearance"
            onKeyDown={event => {
              if (event.key === "Escape") { event.stopPropagation(); setFormatOpen(false); setSymbolsOpen(false); symbolsButton.current?.focus(); }
            }}>
            <div className="notebook-heading"><strong>Format & appearance</strong><button type="button" onClick={() => { setFormatOpen(false); setSymbolsOpen(false); symbolsButton.current?.focus(); }}>Close</button></div>
            {mode === "write" && <div className="format-actions">
              <button type="button" disabled={busy || !ready || !editHistory.past.length} onClick={() => undoBody()}>Undo</button>
              <button type="button" disabled={busy || !ready || !editHistory.future.length} onClick={() => undoBody(true)}>Redo</button>
              <button type="button" disabled={busy || !ready} onClick={() => format("bold")}><strong>Bold</strong></button>
              <button type="button" disabled={busy || !ready} onClick={() => format("italic")}><em>Italic</em></button>
              <button type="button" disabled={busy || !ready} onClick={() => format("list")}>List</button>
              <button type="button" disabled={busy || !ready} onClick={() => format("numbered")}>Numbered list</button>
              <button type="button" disabled={busy || !ready} onClick={() => format("strike")}>Strike</button>
              <button type="button" disabled={busy || !ready} onClick={() => applyDecoration("underline")}>Underline</button>
              <button type="button" disabled={busy || !ready} onClick={() => applyDecoration("highlight")}>Highlight</button>
              <button type="button" disabled={busy || !ready} onClick={() => format("quote")}>Quote</button>
              <button type="button" disabled={busy || !ready} onClick={() => format("checklist")}>Checklist</button>
              <button type="button" disabled={busy || !ready} onClick={() => format("table")}>Table</button>
              <button type="button" disabled={busy || !ready} aria-expanded={symbolsOpen} onClick={toggleSymbols}>😊 Symbols</button>
            </div>}
            <div className="format-options">
              {mode === "write" && <label>Font size <select aria-label="Font size for selected text" value={currentFontSize ?? ""} disabled={busy || !ready}
                onChange={event => { if (event.target.value) applyFontSize(event.target.value === "default" ? "default" : Number(event.target.value) as FontSize); }}>
                <option value="" disabled>Choose size</option>
                <option value="default">Default size</option>
                {fontSizes.map(size => <option key={size} value={size}>{size} pt</option>)}
              </select></label>}
              {mode === "write" && <label>Selected colour <select aria-label="Colour for selected text" value="" disabled={busy || !ready} onChange={event => { if (event.target.value) applyColour(event.target.value as FontColour | "default"); }}>
                <option value="" disabled>Choose colour</option><option value="default">Default colour</option>
                {Object.keys(fontColours).map(colour => <option key={colour} value={colour}>{colour}</option>)}
              </select></label>}
              {mode === "write" && <label>Paragraph alignment <select value="" disabled={busy || !ready} onChange={event => align(event.target.value as Alignment)}>
                <option value="" disabled>Choose alignment</option>{["left", "center", "right", "justify"].map(value => <option key={value}>{value}</option>)}
              </select></label>}
              <label>Page text colour <select value={preferences.textTone} onChange={event => onPreferences({ textTone: event.target.value as Preferences["textTone"] })}>
                {textTones.map(tone => <option key={tone} value={tone}>{tone}</option>)}
              </select></label>
              <label><input type="checkbox" checked={preferences.preserveLines} onChange={event => onPreferences({ preserveLines: event.target.checked })} /> Keep line breaks in Preview (lyrics / poetry)</label>
            </div>
            {mode === "write" && <p className="muted">Highlight words, then choose a size or colour. See the result in Preview.</p>}
            {fontFeedback && <p role="status" className="muted">{fontFeedback}</p>}
            <p className="muted">Page colour and line breaks are view preferences. Workspace text size is in Settings.</p>
            {mode === "write" && symbolsOpen && <>
              <div className="symbol-picker-header">
                <label htmlFor="symbol-search">Find a symbol</label>
                <input id="symbol-search" ref={symbolSearch} value={symbolQuery} onChange={event => setSymbolQuery(event.target.value)} placeholder="e.g. star, heart, arrow" />
              </div>
              <div className="symbol-categories" role="group" aria-label="Symbol categories">
                {symbolCategories.map(category => <button type="button" key={category} aria-pressed={symbolCategory === category} onClick={() => setSymbolCategory(category)}>{category}</button>)}
              </div>
              <div className="symbol-grid" aria-label="Available symbols">
                {searchSymbols(symbolQuery, symbolCategory).map(entry => <button type="button" key={entry.character} disabled={busy} aria-label={entry.name} title={entry.name} onClick={() => addSymbol(entry.character)}>{entry.character}</button>)}
              </div>
              {searchSymbols(symbolQuery, symbolCategory).length === 0 && <p className="muted">No matches. Try another word or category.</p>}
            </>}
          </section>}
        </div>
        {findOpen && mode === "write" && <section className="page-find" aria-label="Find and replace in page">
          <label>Find <input ref={findInput} value={findQuery} onChange={event => { setFindQuery(event.target.value); findNextOffset.current = 0; setConfirmReplaceAll(false); }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); findNext(); } }}/></label>
          <button type="button" disabled={!findQuery} onClick={findNext}>Next</button>
          <label>Replace <input value={replacement} onChange={event => { setReplacement(event.target.value); setConfirmReplaceAll(false); }}/></label>
          <button type="button" disabled={!findQuery || busy} onClick={() => replaceMatch()}>Replace</button>
          <button type="button" disabled={!findQuery || busy} onClick={() => confirmReplaceAll ? replaceMatch(true) : setConfirmReplaceAll(true)}>{confirmReplaceAll ? "Confirm all" : "Replace all"}</button>
          <button type="button" onClick={() => setFindOpen(false)}>Close</button>
          <small role="status">{confirmReplaceAll ? "Replace every literal match in this draft?" : findMessage || "Searches Markdown source. Changes stay in your draft until saved."}</small>
        </section>}
        {mode === "write" ? <>
          <label className="visually-hidden" htmlFor="document-body">{simple ? "Write your page" : "Markdown source"}</label>
          <textarea ref={editor} id="document-body" value={body} disabled={busy || !ready}
            onChange={event => setBody(event.target.value)} spellCheck={preferences.spellcheck}
            placeholder={simple ? "Start writing here. This is your space." : "# Start writing\n\nYour page stays on this device."} />
        </> : mode === "visual" ? <VisualEditor body={body} pages={items} disabled={busy || !ready}
          preserveLines={preferences.preserveLines} spellcheck={preferences.spellcheck} onChange={setBody}
          onOpen={id => open(id, true)} onTask={busy || !ready ? undefined : changeTask} onUndo={undoBody} />
          : <div className={`markdown-preview${preferences.preserveLines ? " preserve-lines" : ""}`} aria-label="Rendered Markdown">
          {body.trim() ? <Markdown {...localPreviewOptions(items, id => open(id, true), busy || !ready ? undefined : changeTask)}>{body}</Markdown>
            : <p className="muted">Nothing to preview yet.</p>}
        </div>}
        <div className="page-metrics">
          <span>{facts.words} {facts.words === 1 ? "word" : "words"}</span>
          <span>{facts.targets.length} jump {facts.targets.length === 1 ? "link" : "links"}</span>
          <button ref={routeButton} type="button" disabled={!saved} aria-expanded={routesOpen}
            onClick={() => { setRoutesOpen(value => !value); setFormatOpen(false); }}>Backlinks{routes ? ` · ${routes.incoming.length}` : index.loading ? " · …" : ""} ▾</button>
          {routesOpen && saved && <section ref={routePanel} className="notebook-panel page-routes-panel" aria-label="Saved page connections"
            onKeyDown={event => { if (event.key === "Escape") { setRoutesOpen(false); routeButton.current?.focus(); } }}>
            <div className="notebook-heading"><strong>Saved page connections</strong><button type="button" onClick={() => { setRoutesOpen(false); routeButton.current?.focus(); }}>Close</button></div>
            {dirty && <p className="muted">Save your draft to update these connections.</p>}
            {index.loading && <p role="status">Reading saved pages…</p>}
            {index.error && <p role="alert">{index.error} <button type="button" onClick={index.refresh}>Retry</button></p>}
            {index.snapshot && <ConnectionRoutes snapshot={index.snapshot} id={saved.id} onOpen={id => open(id, true)} />}
          </section>}
        </div>
        <div className="editor-status" aria-live="polite">
        {simple && dirty && !title.trim() && <p className="muted">Give your page a title before saving.</p>}
        {simple && dirty && <p className="muted">Save or undo your changes before opening another page.</p>}
        {dirty && recoveryStatus === "pending" && <p role="status" className="muted">{simple ? "Keeping your changes safe… wait before closing." : "Checkpointing draft… wait before closing."}</p>}
        {dirty && recoveryStatus === "saved" && <p role="status" className="saved-indicator">{simple ? "Draft recovery ready. Save page to keep this version." : "Draft recovery ready. Save page to commit a revision."}</p>}
        {recoveryStatus === "failed" && <div role="alert" className="editor-error">
          <p>Recovery not confirmed: {recoveryError}</p>
          <button type="button" disabled={busy} onClick={() => setRecoveryRetry(value => value + 1)}>Retry recovery</button>
        </div>}
        {busy && <p role="status" className="muted">Working with local storage…</p>}
        {notice && <p role="status" className="saved-indicator">{notice}</p>}
        {error && <p role="alert" className="editor-error">{error}</p>}
        </div>
      </div>
    </div>
    {active && <article className={`print-sheet${preferences.preserveLines ? " preserve-lines" : ""}`}>
      <h1>{title.trim() || "Untitled page"}</h1>
      <Markdown {...localPreviewOptions(items, () => {})}>{body}</Markdown>
    </article>}
  </section>;
}
