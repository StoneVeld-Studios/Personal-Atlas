import type { CloseCheckpoint } from "./safeClose";
import { SESSION_KEY, parseEditorSession, resolveEditorSession, restoreViewport, type EditorSession, type SessionViewport } from "./editorSession";
import { useCurrentLine } from "./useCurrentLine";
import EditorMargin from "./LineMargin";
import { cursorPosition, revisionLineStates } from "./editorMargin";
import SelectionTools from "./SelectionTools";
import ToolbarCustomize from "./ToolbarCustomize";
import { editorCommands, type EditorCommandId } from "./editorCommands";
import { traceMark } from "./inputTrace";
import { AtlasIcon, formatIcons, symbolIcons } from "./AtlasIcon";
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import Markdown from "react-markdown";
import VisualEditor, { type VisualEditorHandle } from "./VisualEditor";
import { revealSelection, formattingRange, contextRange, type ContextTarget, type FormatTarget } from "./editorSelection";
import { moveSelection, type MoveDirection, type SelectionDirection } from "./selectionMovement";
import { toggleTask, documentHeadings, visualBlocks, type SourceRange } from "./markdownModel";
import { RegionAssignment, RegionCreator } from "./RegionControls";
import PageTools, { type ToolSection } from "./PageTools";
import type { PageIntent } from "./horizonModel";
import { evaluateNavigation, type GuardianSaveOutcome } from "./guardianModel";
import { GuardianRequestController, type GuardianRequest } from "./guardianRequest";
import { runGuardianSave } from "./guardianSave";
import { mayContinue, type NavigationReceipt } from "./guardianAuthorization";
import GuardianPanel from "./GuardianPanel";
import { formatMarkdown, type Format, type FormattedSelection } from "./formatMarkdown";
import { newHistory, recordEdit, undoEdit, redoEdit } from "./editHistory";
import { findText, replaceText, matchPosition } from "./textSearch";
import { fontSizes, fontColours, documentFonts, highlightColours, formatFontFamily, formatHighlight, type DocumentFont, type HighlightColour, formatFontSize, formatFontColour, selectedFontSize, toggleDecoration, formatAlignment, type Alignment, type FontSize, type FontColour, type FontSizeResult } from "./fontSize";
import { filterPages, notebookCards, type NotebookFilter } from "./notebooks";
import { insertSymbol, searchSymbols, symbolCategories, type SymbolCategory } from "./symbols";
import { defaultPreferences, textTones, writingFonts, type Preferences, type WorkspaceLevel } from "./workspace";
import { pageFacts, connectionRoutes } from "./connectionsModel";
import { useConnections } from "./useConnections";
import { ConnectionRoutes } from "./Connections";
import { importMarkdown } from "./markdownImport";
import { localPreviewOptions } from "./markdownPreview";
import { pageLink, duplicateTitles, duplicateTitleKey, jumpCandidates } from "./pageLinks";
import { documents, errorMessage, type AtlasDocument, type DocumentSummary, type Notebook, type Region, type RevisionSummary, type SaveRequest } from "./documents";

function sameDraft(a: SaveRequest | null, b: SaveRequest | null): boolean {
  return a === b || (a !== null && b !== null && a.id === b.id &&
    a.expectedRevision === b.expectedRevision && a.title === b.title && a.body === b.body);
}

/** Explicit document saves and independent, serialized local draft checkpoints. */
export default function PageEditor({ level, intent, onIntentConsumed, onReturnToDiscovery, favourites, onToggleFavourite, preferences = defaultPreferences, onPreferences = () => {}, active = true, focusMode = false, onToggleFocus = () => {}, tabHost = null, onShowPage = () => {}, resumeOnMount = false, closeCheckpoint }: {
  level: WorkspaceLevel;
  active?: boolean;
  resumeOnMount?: boolean;
  closeCheckpoint?: RefObject<CloseCheckpoint | null>;
  focusMode?: boolean;
  onToggleFocus?: () => void;
  tabHost?: HTMLElement | null;
  onShowPage?: () => void;
  preferences?: Preferences;
  onPreferences?: (patch: Partial<Preferences>) => void;
  favourites: readonly number[];
  onToggleFavourite: (id: number) => void;
  intent?: PageIntent | null;
  onIntentConsumed?: (consumed: PageIntent) => void;
  onReturnToDiscovery?: () => void;
}) {
  const simple = level !== "Advanced";
  const [linksOpen, setLinksOpen] = useState(false);
  const [linkQuery, setLinkQuery] = useState("");
  const linkPanel = useRef<HTMLElement>(null);
  const linkButton = useRef<HTMLButtonElement>(null);
  const linkRange = useRef<(FormatTarget & {pageId:number|null}) | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const movementTarget = useRef<{ body: string; start: number; end: number; direction: SelectionDirection } | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [contextTarget, setContextTarget] = useState<ContextTarget | null>(null);
  const visual = useRef<VisualEditorHandle>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [activeBlock, setActiveBlock] = useState<number | null>(null);
  const [paragraphOpen, setParagraphOpen] = useState(false);
  const paragraphPanel = useRef<HTMLDivElement>(null);
  const [formatSection, setFormatSection] = useState<"Text" | "Paragraph" | "Insert" | "Symbols" | "History" | "Appearance">("Text");
  const [selectionPreview, setSelectionPreview] = useState("");
  const formatTarget = useRef<FormatTarget | null>(null);
  const quickSizeTarget = useRef<FormatTarget | null>(null);
  const [renderedAlignment, setRenderedAlignment] = useState(false);

  const [guardian] = useState(() => new GuardianRequestController());
  const [pendingNavigation, setPendingNavigation] = useState<GuardianRequest | null>(null);
  const pendingDestinationId = pendingNavigation && pendingNavigation.intent.kind !== "new" ? pendingNavigation.intent.id : null;
  const handledIntent = useRef<PageIntent | null>(null);
  const navigationReceipt = useRef<NavigationReceipt | null>(null);
  const discoveryRequestToken = useRef<symbol | null>(null);
  function cancelPendingNavigation() {
    const pending = guardian.current;
    if (pending && guardian.cancel(pending.token)) {
      navigationReceipt.current = null;
      discoveryRequestToken.current = null;
      setPendingNavigation(null);
      setDuplicatePrompt(null);
    }
  }

  function returnToDiscovery() {
    const pending = guardian.current;
    if (!pending || !onReturnToDiscovery || busy || locked.current ||
        pending.phase === "saving" || pending.phase === "authorized" ||
        discoveryRequestToken.current !== pending.token) return;
    if (!guardian.cancel(pending.token)) return;
    navigationReceipt.current = null;
    discoveryRequestToken.current = null;
    setPendingNavigation(null);
    setDuplicatePrompt(null);
    setNotice("Navigation cancelled. Your current page remains open.");
    onReturnToDiscovery();
  }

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
  const [routesOpen, setRoutesOpen] = useState(false);
  const routePanel = useRef<HTMLElement>(null);
  const routeButton = useRef<HTMLButtonElement>(null);
  const [symbolQuery, setSymbolQuery] = useState("");
  const [symbolCategory, setSymbolCategory] = useState<SymbolCategory>("All");
  const symbolsButton = useRef<HTMLButtonElement>(null);
  const symbolSearch = useRef<HTMLInputElement>(null);
  const symbolPanel = useRef<HTMLElement>(null);
  const [items, setItems] = useState<DocumentSummary[]>([]);
  const [saved, setSaved] = useState<AtlasDocument | null>(null);
  const [previousSave, setPreviousSave] = useState<string | null>(null);
  const [cursor, setCursor] = useState({line:1,column:1});
  const [title, setTitle] = useState("");
  const [duplicatePrompt,setDuplicatePrompt]=useState<{key:string;count:number}|null>(null);
  const [editHistory, setEditHistory] = useState(() => newHistory(""));
  const body = editHistory.present;
  function setBody(value: string) { setEditHistory(previous => recordEdit(previous, value)); }
  function resetBody(value: string) { setEditHistory(newHistory(value)); }
  function undoBody(redo = false) {
    if (busy || !ready || locked.current || composing.current) return;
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
  const [regions, setRegions] = useState<Region[]>([]);
  const [notebooksLoaded, setNotebooksLoaded] = useState(false);
  const [notebookFilter, setNotebookFilter] = useState<NotebookFilter>("all");
  const [notebookName, setNotebookName] = useState("");
  const [history, setHistory] = useState<RevisionSummary[] | null>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const preferredMode = preferences.editorView === "Preview" ? "preview" : preferences.editorView === "Visual" ? "visual" : "write";
  const [mode, setMode] = useState<"write" | "preview" | "visual">(preferredMode);
  // Split view is presentation only: keep the Write textarea and draft session mounted.
  const [splitPreview, setSplitPreview] = useState(false);
  const [openTabs, setOpenTabs] = useState<number[]>([]);
  const [sessionWarning, setSessionWarning] = useState("");
  const pendingViewport = useRef<{id:number;revision:number;viewport:SessionViewport} | null>(null);
  const [focusToolsVisible, setFocusToolsVisible] = useState(false);
  const [recoveryStatus, setRecoveryStatus] = useState<"idle" | "pending" | "saved" | "failed">("idle");
  const [recoveryError, setRecoveryError] = useState("");
  const [recoveryRetry, setRecoveryRetry] = useState(0);
  const locked = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const generation = useRef(0);
  const persisted = useRef<SaveRequest | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const currentLineEnabled = active && mode === "write" && preferences.highlightCurrentLine && !preferences.wordWrap;
  useCurrentLine(editor, currentLineEnabled, [preferences.writingFont, preferences.textSize, preferences.lineSpacing, preferences.pageWidth, focusMode].join(":"), body);
  const marginVisible = mode === "write" && !preferences.wordWrap && (preferences.showLineNumbers || preferences.showLineChanges);
  const lineComparison = useMemo(() => marginVisible && preferences.showLineChanges ? revisionLineStates(body, saved?.body ?? "", previousSave) : null, [marginVisible, preferences.showLineChanges, body, saved?.body, previousSave]);
  function updateCursor(field: HTMLTextAreaElement) {
    const next = cursorPosition(field.value, field.selectionDirection === "backward" ? field.selectionStart : field.selectionEnd);
    setCursor(old => old.line === next.line && old.column === next.column ? old : next);
  }
  useEffect(() => { if (mode === "write" && editor.current) updateCursor(editor.current); }, [body, mode, saved?.id]);
  const dirty = title !== (saved?.title ?? "") || body !== (saved?.body ?? "");
  const headings = useMemo(() => documentHeadings(body), [body]);
  const blocks = useMemo(() => mode === "visual" ? visualBlocks(body) : [], [body, mode]);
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
          !symbolsButton.current?.contains(event.target)) { setFormatOpen(false); }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [formatOpen]);

  useEffect(() => {
    if (!paragraphOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !paragraphPanel.current?.contains(event.target)) setParagraphOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setParagraphOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("keydown", escape); };
  }, [paragraphOpen]);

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

  // Read the latest committed editor state, including when its page is hidden.
  useLayoutEffect(() => {
    if (!closeCheckpoint) return;
    closeCheckpoint.current = async () => {
      if (!ready || busy || locked.current || composing.current) throw new Error("Finish the current edit or storage operation, then try closing again.");
      if (mode === "write" && editor.current && editor.current.value !== body.replace(/\r\n?/g,"\n")) throw new Error("Editor input is still settling. Try closing again.");
      locked.current=true;
      cancelTimer();
      setBusy(true);
      const release = () => { locked.current=false; setBusy(false); };
      try {
        const next = dirty ? request() : null;
        await checkpoint(next);
        setRecoveryStatus(next ? "saved" : "idle");
        setRecoveryError("");
        return {generation:generation.current,release};
      } catch (error) {
        setRecoveryStatus("failed"); setRecoveryError(errorMessage(error));
        release(); throw error;
      }
    };
    return () => { closeCheckpoint.current=null; };
  });

  useEffect(() => {
    if (!ready || busy || locked.current) return;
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

  // Session metadata is best-effort only; native recovery remains authoritative.
  useEffect(() => {
    if (!active || !ready || busy) return;
    const field = mode === "write" ? editor.current : null;
    const pending = pendingViewport.current;
    if (pending && field && !dirty && saved?.id === pending.id && saved.revision === pending.revision) {
      const v = pending.viewport;
      field.setSelectionRange(v.start,v.end,v.direction);
      field.scrollTop = v.top; field.scrollLeft = v.left;
      updateCursor(field);
    }
    pendingViewport.current = null;
    let timer: number | undefined;
    const persist = () => {
      const snapshot: EditorSession = {version:1,tabs:openTabs,activeId:saved?.id ?? null,
        revision:saved?.revision ?? null,mode,
        viewport:field && !dirty && saved && field.value === body ? {
          start:field.selectionStart,end:field.selectionEnd,direction:field.selectionDirection,
          top:field.scrollTop,left:field.scrollLeft} : null};
      try {
        const encoded = JSON.stringify(parseEditorSession(JSON.stringify(snapshot)));
        if (window.localStorage.getItem(SESSION_KEY) !== encoded) window.localStorage.setItem(SESSION_KEY,encoded);
      } catch { setSessionWarning("Editing session could not be saved. Document recovery is separate."); }
    };
    const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(persist,150); };
    persist();
    const events = ["select","scroll","keyup","pointerup"] as const;
    for (const event of events) field?.addEventListener(event,schedule,{passive:true});
    field?.addEventListener("blur",persist);
    window.addEventListener("pagehide",persist);
    return () => {
      window.clearTimeout(timer);
      for (const event of events) field?.removeEventListener(event,schedule);
      field?.removeEventListener("blur",persist);
      window.removeEventListener("pagehide",persist);
    };
  },[active,ready,busy,openTabs,saved?.id,saved?.revision,body,dirty,mode]);

  useEffect(() => {
    if (!dirty || recoveryStatus === "saved") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, recoveryStatus]);

  /**
   * Serialize editor operations and expose their actual outcome.
   * Existing callers may continue to ignore the returned result.
   */
  async function perform<T>(
    action: () => Promise<T>,
  ): Promise<
    | { status: "completed"; value: T }
    | { status: "blocked" }
    | { status: "failed" }
  > {
    if (locked.current) return { status: "blocked" };
    locked.current = true;
    setPickerOpen(false);
    setLinksOpen(false);
    setFormatOpen(false);
    setParagraphOpen(false);
    setRoutesOpen(false);
    setDiscardPrompt(false);
    cancelTimer();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await queue.current;
      const value = await action();
      return { status: "completed", value };
    } catch (error) {
      setError(errorMessage(error));
      return { status: "failed" };
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function refresh() {
    const listed = await documents.list();
    setItems(listed);
    return listed;
  }

  async function initialize() {
    const listed = await refresh();
    const state = await documents.recovery();
    generation.current = state.generation;
    persisted.current = state.draft;
    let session: EditorSession | null = null;
    if (resumeOnMount) {
      try { session = parseEditorSession(window.localStorage.getItem(SESSION_KEY)); }
      catch { setSessionWarning("Previous editing session could not be read."); }
    }
    const resolved = resolveEditorSession(session, resumeOnMount ? preferences.lastPageId : null, listed.map(page => page.id));
    if (resumeOnMount) setOpenTabs(resolved.tabs);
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
          setOpenTabs(previous => previous.includes(original.id) ? previous : [...previous, original.id]);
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
    } else if (resumeOnMount && resolved.activeId !== null) {
      try {
        const restored = await documents.get(resolved.activeId);
        load(restored);
        if (session?.activeId === restored.id) {
          setMode(session.mode);
          const viewport = restoreViewport(session, restored.id, restored.revision, restored.body.length);
          if (viewport) pendingViewport.current = {id:restored.id,revision:restored.revision,viewport};
        }
        setNotice("Previous editing session restored.");
      } catch {
        setSessionWarning("The previous page could not be opened. Other saved pages remain available.");
      }
    }
    setReady(true);
  }

  useEffect(() => {
    void perform(initialize);
  }, []);

  function load(document: AtlasDocument | null) {
    cancelPendingNavigation();
    setDuplicatePrompt(null);
    pendingViewport.current = null;
    setContextTarget(null);
    setPreviousSave(null);
    visual.current?.finish();
    setActiveBlock(null);
    setHistory(null);
    setNotebooksOpen(false);
    setToolsOpen(false);
    setSaved(document);
    setTitle(document?.title ?? "");
    resetBody(document?.body ?? "");
    setMode(preferredMode);
    if (document) setOpenTabs(previous => previous.includes(document.id) ? previous : [...previous, document.id]);
    setFindOpen(false);
    setParagraphOpen(false);
  }

  function open(id: number, preview = false, closeId?: number, action?: "rename" | "organize") {
    if (dirty || busy || !ready || locked.current || composing.current ||
      (titleField.current && titleField.current.value !== title) ||
      (mode === "write" && editor.current && editor.current.value !== body.replace(/\r\n?/g, "\n")) ||
      (mode === "visual" && activeBlock !== null)) {
      if (dirty) setNotice("Save or undo your draft before following a page link.");
      return;
    }
    setPickerOpen(false);
    void perform(async () => {
      // Read first so failed opens cannot alter the current editor or draft.
      const document = await documents.get(id);
      // Fetch destinations before replacing the editor; a failed read is harmless.
      if (action === "organize") await refreshNotebooks();
      await checkpoint(null);
      load(document);
      if (closeId !== undefined) setOpenTabs(previous => previous.filter(value => value !== closeId));
      if (preview) setMode("preview");
      if (action === "rename") {
        setNotice("Change the title, then choose Save page.");
        window.requestAnimationFrame(() => {
          const titleInput = window.document.getElementById("document-title") as HTMLInputElement | null;
          titleInput?.focus();
          titleInput?.select();
        });
      } else if (action === "organize") {
        setNotebookFilter(document.notebookId ?? "loose");
        setCreateNotebookOpen(false);
        setNotebooksOpen(true);
        setNotice("Choose a destination notebook or Loose pages, then move the current page.");
        window.requestAnimationFrame(() => notebookPanel.current?.querySelector<HTMLButtonElement>('[aria-label="Close notebooks"]')?.focus());
      } else setNotice("Document opened.");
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
    if (guardian.current?.phase === "saving") return;
    cancelPendingNavigation();
    void savePage();
  }

  /**
   * Return a confirmed save outcome without initiating navigation.
   * Recovery protection alone must never count as a saved document.
   */
  async function savePage(
    confirmedKey?: string,
    onSaved?: (document: AtlasDocument) => void,
  ): Promise<GuardianSaveOutcome> {
    if (
      !dirty || !title.trim() || busy || !ready ||
      locked.current || composing.current
    ) {
      return "blocked";
    }

    if (
      mode === "write" &&
      editor.current &&
      editor.current.value !== body.replace(/\r\n?/g, "\n")
    ) {
      setNotice("Editor input is still settling. Try saving again.");
      return "blocked";
    }

    setDuplicatePrompt(null);

    const operation = await perform(
      async (): Promise<GuardianSaveOutcome> => {
        const next = request();
        return runGuardianSave({
          confirm: async () => {
            if (!saved || next.title.trim() !== saved.title) {
              const listed=await refresh();
              const conflicts=duplicateTitles(listed,next.title,saved?.notebookId??null,saved?.id??null);
              const key=duplicateTitleKey(next.title,saved?.notebookId??null,saved?.id??null,conflicts);
              if(conflicts.length && confirmedKey!==key) {
                setDuplicatePrompt({key,count:conflicts.length});
                return false;
              }
            }
            return true;
          },
          // Recover the latest text before saving; the native transaction saves the
          // document and clears exactly this generation of the recovery slot.
          checkpoint: () => checkpoint(next),
          commit: () => documents.save(next, generation.current),
          acknowledge: result => {
            generation.current += 1;
            persisted.current = null;
            // A save advances the durable baseline, not the active edit session.
            // Keep body history (including redo) even when the first save assigns an ID.
            setPreviousSave(saved?.body ?? "");
            setSaved(result);
            setTitle(result.title);
            onSaved?.(result);
            visual.current?.finish();
            setActiveBlock(null);
            setHistory(null);
            setNotebooksOpen(false);
            setToolsOpen(false);
            setOpenTabs(previous => previous.includes(result.id) ? previous : [...previous, result.id]);
            setFindOpen(false);
            setParagraphOpen(false);
            setRecoveryStatus("idle");
            setRecoveryError("");
            setNotice("Saved locally.");
            setItems(previous => [
              { id: result.id, notebookId: result.notebookId, title: result.title, updatedAt: result.updatedAt },
              ...previous.filter(item => item.id !== result.id),
            ]);
          },
          refresh: async () => { await refresh(); },
          onRefreshFailure: () => setNotice("Saved locally. Refresh the list to see other changes."),
          onAcknowledgementFailure: error => {
            setError("Document saved locally, but the editor update failed. Reopen the page before continuing: " + errorMessage(error));
          },
        });
    });

    if (operation.status === "blocked") return "blocked";
    if (operation.status === "failed") return "failed";

    return operation.value;
  }

  async function saveAndContinue(confirmedKey?: string) {
    const pending = guardian.current;
    if (!pending || !active || busy || locked.current || composing.current) return;
    if (!titleField.current || titleField.current.value !== title) {
      setNotice("Title input is still settling. Try saving again.");
      return;
    }
    // Visual block editing must be finished before authorizing navigation.
    if (mode === "visual" && activeBlock !== null) {
      setNotice("Finish the Visual editing block before saving and continuing.");
      return;
    }
    const attempt = guardian.beginSave(pending.token, confirmedKey !== undefined);
    if (!attempt) return;
    navigationReceipt.current = null;
    setPendingNavigation(guardian.current);
    let outcome: GuardianSaveOutcome = "failed";
    try {
      outcome = await savePage(confirmedKey, document => {
        navigationReceipt.current = Object.freeze({
          token: pending.token, id: document.id, revision: document.revision,
          title: document.title, body: document.body,
        });
      });
    } catch (error) {
      setError(errorMessage(error));
    }
    if (guardian.resolveSave(pending.token, attempt, outcome)) {
      if (outcome !== "saved") navigationReceipt.current = null;
      setPendingNavigation(guardian.current);
      if (outcome === "saved-editor-blocked") {
        cancelPendingNavigation();
        setNotice("Saved locally. Navigation cancelled; reopen the page before continuing.");
      } else if (outcome === "blocked") {
        setNotice("Save and continue blocked. Check the current title and editing state.");
      }
    }
  }

  // Consume only after React has committed the exact acknowledged revision.
  useEffect(() => {
    const pending = guardian.current;
    if (!pending || pending.phase !== "authorized" || busy || locked.current) return;
    const receipt = navigationReceipt.current;
    if (!receipt || !mayContinue(receipt, {
      token: pending.token, active, ready, busy, locked: locked.current,
      composing: composing.current, dirty,
      inputSettled: !!titleField.current && titleField.current.value === title &&
        (mode === "write"
          ? !!editor.current && editor.current.value === body.replace(/\r\n?/g, "\n")
          : mode !== "visual" || activeBlock === null),
      saved, title, body,
    })) {
      cancelPendingNavigation();
      setNotice("Guardian cancelled continuation because the editor state changed. Choose the destination again.");
      return;
    }
    const destination = guardian.consume(pending.token);
    discoveryRequestToken.current = null;
    navigationReceipt.current = null;
    setPendingNavigation(null);
    if (!destination) return;
    if (destination.kind === "new") {
      void perform(async () => {
        await checkpoint(null);
        load(null);
        window.requestAnimationFrame(() => document.getElementById("document-title")?.focus());
      });
    } else {
      open(destination.id, false, undefined, destination.kind === "page" ? undefined : destination.kind);
    }
  }, [pendingNavigation, active, ready, busy, dirty, saved, title, body, mode, activeBlock]);

  async function refreshNotebooks() {
    const [listed, listedRegions] = await Promise.all([documents.notebooks(), documents.regions()]);
    setNotebooks(listed);
    setRegions(listedRegions);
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

  // Retain the protected destination before acknowledging the external handoff.
  // The handoff itself never grants save or navigation authority.
  useEffect(() => {
    if (!intent) { handledIntent.current = null; return; }
    if (!active || handledIntent.current === intent || locked.current) return;
    const decision = evaluateNavigation(intent, { ready, busy, dirty });
    if (decision === "allow" && (
      composing.current ||
      (titleField.current && titleField.current.value !== title) ||
      (mode === "write" && editor.current && editor.current.value !== body.replace(/\r\n?/g, "\n")) ||
      (mode === "visual" && activeBlock !== null)
    )) {
      handledIntent.current = intent;
      onIntentConsumed?.(intent);
      setNotice("Finish the current input before choosing another destination.");
      return;
    }
    if (decision === "wait") return;
    handledIntent.current = intent;

    if (guardian.current && intent.kind !== "notebook") {
      setNotice("Guardian already holds a navigation request. Cancel it before choosing another destination.");
      onIntentConsumed?.(intent);
      return;
    }

    if (decision === "prompt" && intent.kind !== "notebook") {
      const pending = guardian.request(intent);
      if (pending) {
        discoveryRequestToken.current = intent.origin === "discovery" ? pending.token : null;
        setPendingNavigation(pending);
        setNotice("Guardian retained your destination. Your draft remains open.");
      } else {
        setNotice("Guardian rejected an invalid destination.");
      }
      onIntentConsumed?.(intent);
      return;
    }

    onIntentConsumed?.(intent);
    if (intent.kind === "notebook") {
      inspectNotebook(intent.filter);
    } else if (intent.kind === "page" || intent.kind === "rename" || intent.kind === "organize") {
      open(intent.id, false, undefined, intent.kind === "page" ? undefined : intent.kind);
    } else if (intent.kind === "new") {
      void perform(async () => {
        await checkpoint(null);
        load(null);
        window.requestAnimationFrame(() => document.getElementById("document-title")?.focus());
      });
    }
  }, [intent, active, ready, busy, dirty]);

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

  async function createRegion(name: string): Promise<boolean> {
    if (!ready || busy || dirty || !notebooksLoaded || !name.trim()) return false;
    let created = false;
    await perform(async () => {
      const region = await documents.createRegion(name);
      setRegions(previous => [...previous, region].sort((a, b) => a.name.localeCompare(b.name)));
      setNotice("Region created.");
      created = true;
    });
    return created;
  }

  async function renameRegion(region: Region,name:string): Promise<boolean> {
    if(!ready||busy||dirty||locked.current||!notebooksLoaded||!name.trim())return false;
    let renamed=false;
    await perform(async()=>{
      const updated=await documents.renameRegion(region.id,region.name,name);
      setRegions(previous=>previous.map(item=>item.id===updated.id?updated:item).sort((a,b)=>a.name.localeCompare(b.name)));
      setNotice("Region renamed. Membership and page history are unchanged.");
      renamed=true;
    });
    return renamed;
  }

  function moveNotebook(notebook: Notebook, regionId: number | null) {
    if (!ready || busy || dirty || !notebooksLoaded || notebook.regionId === regionId) return;
    void perform(async () => {
      await documents.moveNotebook(notebook.id, notebook.regionId, regionId);
      setNotebooks(previous => previous.map(item => item.id === notebook.id ? { ...item, regionId } : item));
      setRegions(previous => previous.map(item => ({
        ...item, notebookCount: item.notebookCount + Number(item.id === regionId) - Number(item.id === notebook.regionId),
      })));
      setNotice("Notebook moved. Its pages and history are unchanged.");
      try { await refreshNotebooks(); } catch { setNotice("Notebook moved. Refresh notebooks to update the list."); }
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

  /** Both menu and keyboard use the same validated, single-history edit. */
  function moveText(direction: MoveDirection, useMenu = false) {
    const field = editor.current;
    if (!active || mode !== "write" || !ready || busy || locked.current || composing.current || !field || field.disabled || field.readOnly) return;
    const target = useMenu ? movementTarget.current : { body, start: field.selectionStart, end: field.selectionEnd, direction: field.selectionDirection };
    if (!target || target.body !== body || field.value !== body) { setMoveOpen(false); return; }
    const result = moveSelection(body, target.start, target.end, direction, target.direction);
    setMoveOpen(false);
    movementTarget.current = null;
    if (!result.ok) { setNotice(result.message); field.focus(); return; }
    setFormatOpen(false);
    setBody(result.body);
    setNotice("Selection moved.");
    window.requestAnimationFrame(() => {
      if (editor.current !== field || field.value !== result.body) return;
      revealSelection(field, result.start, result.end);
      field.setSelectionRange(result.start, result.end, result.direction);
    });
  }

  function toggleMoveMenu() {
    if (moveOpen) { setMoveOpen(false); return; }
    const field = editor.current;
    if (mode !== "write" || !ready || busy || !field || composing.current) return;
    movementTarget.current = { body, start: field.selectionStart, end: field.selectionEnd, direction: field.selectionDirection };
    setFormatOpen(false); setLinksOpen(false); setMoveOpen(true);
  }

  function sourceSelection(useRemembered = true): SourceRange | null {
    // GTK/WebKit native dropdowns may move focus or collapse the textarea
    // selection. The range captured when opening Format is authoritative.
    if (useRemembered && formatOpen) return formattingRange(formatTarget.current, body, mode);
    if (mode === "visual") return visual.current?.selection() ?? null;
    const field = editor.current;
    return field ? { start: field.selectionStart, end: field.selectionEnd } : null;
  }

  function rememberFormattingSelection(range: SourceRange) {
    formatTarget.current = { body, mode, range };
    setSelectionPreview(body.slice(range.start, range.end));
    setCurrentFontSize(selectedFontSize(body, range.start, range.end));
  }

  function applyFormatting(result: FormattedSelection, label?: string, alignmentBlock?: SourceRange) {
    if (busy || !ready) return;
    if (result.message) { setFontFeedback(result.message); if (!formatOpen) setNotice(result.message); return; }
    if (mode === "visual") {
      if (!(alignmentBlock ? visual.current?.applyAlignment(result, alignmentBlock) : visual.current?.apply(result))) {
        setFontFeedback("Select a complete editable block first, or use Write."); return;
      }
    } else {
      const field = editor.current;
      if (!field) return;
      setBody(result.body);
      window.requestAnimationFrame(() => {
        if (editor.current === field) revealSelection(field, result.start, result.end);
      });
    }
    // A direct Visual alignment keeps the entire block targeted so repeated
    // choices work even after the DOM selection disappears on re-render.
    const nextRange = alignmentBlock
      ? { start: alignmentBlock.start, end: alignmentBlock.end + result.body.length - body.length }
      : { start: result.start, end: result.end };
    formatTarget.current = { body: result.body, mode, range: nextRange };
    setSelectionPreview(result.body.slice(nextRange.start, nextRange.end));
    setCurrentFontSize(selectedFontSize(result.body, result.start, result.end));
    setFontFeedback(label ? `${label} updated. See the result in Visual or Preview.` : "Formatting updated.");
    if (!formatOpen) setNotice(label ? `${label} updated.` : "Formatting updated.");
  }

  function format(command: Format) {
    const range = sourceSelection();
    if (!range || busy || !ready) return;
    applyFormatting(formatMarkdown(body, range.start, range.end, command));
  }

  /** Direct toolbar actions use the current selection, not a stale Format menu range. */
  function quickFormat(command: (typeof editorCommands)[EditorCommandId]["action"], captured?: SourceRange) {
    if (!ready || busy || locked.current || composing.current || mode !== "write") return;
    const range = captured ?? sourceSelection(false);
    if (!range) return;
    if (command === "underline" || command === "highlight") {
      applyInlineFormat(toggleDecoration(body, range.start, range.end, command), command);
    } else applyFormatting(formatMarkdown(body, range.start, range.end, command));
  }
  function openSelectionTools(): boolean {
    const field = editor.current;
    if (!active || mode !== "write" || !ready || busy || locked.current || composing.current ||
        !field || field.disabled || field.readOnly || field.value !== body) return false;
    setFormatOpen(false); setMoveOpen(false); setLinksOpen(false); setParagraphOpen(false);
    setContextTarget({ body, mode, pageId:saved?.id ?? null, direction:field.selectionDirection,
      range:{start:field.selectionStart,end:field.selectionEnd} });
    return true;
  }
  function closeSelectionTools(restoreFocus: boolean) {
    setContextTarget(null);
    if (restoreFocus) editor.current?.focus({preventScroll:true});
  }
  /** Validate the captured range before executing any app-owned context action. */
  function withContext(action: (range: SourceRange, target: ContextTarget) => void) {
    const field = editor.current, target = contextTarget;
    const range = contextRange(target, body, mode, saved?.id ?? null);
    setContextTarget(null);
    if (!active || !ready || busy || locked.current || composing.current || !field ||
        field.disabled || field.readOnly || field.value !== body || !target || !range) {
      setNotice("Selection changed. Open selection tools again."); return;
    }
    action(range,target);
  }

  function captureQuickSize() {
    const range = sourceSelection(false);
    quickSizeTarget.current = range ? { body, mode, range } : null;
  }
  function quickAppearance(kind: "family" | "highlight", value: DocumentFont | HighlightColour | "default") {
    if (mode !== "write" || busy || !ready || locked.current || composing.current) return;
    const range = formattingRange(quickSizeTarget.current, body, mode);
    quickSizeTarget.current = null;
    if (!range) { setNotice("Select text before changing its appearance."); return; }
    applyInlineFormat(kind === "family"
      ? formatFontFamily(body, range.start, range.end, value as DocumentFont | "default")
      : formatHighlight(body, range.start, range.end, value as HighlightColour | "default"),
      kind === "family" ? "Document font" : "Highlight");
  }
  function quickSize(value: FontSize | "default") {
    if (mode !== "write" || busy || !ready || locked.current || composing.current) return;
    const range = formattingRange(quickSizeTarget.current, body, mode);
    quickSizeTarget.current = null;
    if (!range) { setNotice("Select text before changing its size."); return; }
    applyInlineFormat(formatFontSize(body, range.start, range.end, value), "Font size");
  }

  function toggleFormat() {
    traceMark("format.enter", true);
    if (formatOpen) { setFormatOpen(false); return; }
    const rendered = mode === "visual" ? visual.current?.renderedSelection() : null;
    setRenderedAlignment(Boolean(rendered));
    const range = rendered ?? sourceSelection(false);
    traceMark("format.selection-read", true);
    if (range) rememberFormattingSelection(range);
    else { formatTarget.current = null; setSelectionPreview(""); setCurrentFontSize(undefined); }
    setFormatSection(rendered ? "Paragraph" : mode === "preview" || !range ? "Appearance" : "Text");
    setFontFeedback("");
    setFormatOpen(true);
    setParagraphOpen(false);
    setLinksOpen(false);
    traceMark("format.queued", true);
  }

  useEffect(() => {
    if (active && formatOpen) traceMark("format.committed", true);
  }, [active, formatOpen]);

  function applyInlineFormat(result: FontSizeResult, label: string) {
    if (!result.ok) { setFontFeedback(result.message); if (!formatOpen) setNotice(result.message); return; }
    applyFormatting(result.selection, label);
  }
  function applyFontSize(size: FontSize | "default") {
    const range = sourceSelection();
    if (!range) { setFontFeedback("Select text in the editor first."); return; }
    const result = formatFontSize(body, range.start, range.end, size);
    applyInlineFormat(result, "Font size");
    if (result.ok) setCurrentFontSize(size === "default" ? undefined : size);
  }
  function applyDocumentAppearance(kind: "family" | "highlight", value: DocumentFont | HighlightColour | "default") {
    const range = sourceSelection();
    if (!range || busy || !ready) return;
    applyInlineFormat(kind === "family"
      ? formatFontFamily(body, range.start, range.end, value as DocumentFont | "default")
      : formatHighlight(body, range.start, range.end, value as HighlightColour | "default"),
      kind === "family" ? "Document font" : "Highlight");
  }
  function applyColour(colour: FontColour | "default") {
    const range = sourceSelection();
    if (!range) { setFontFeedback("Select text in the editor first."); return; }
    applyInlineFormat(formatFontColour(body, range.start, range.end, colour), "Text colour");
  }
  function applyDecoration(kind: "underline" | "highlight") {
    const range = sourceSelection();
    if (range) applyInlineFormat(toggleDecoration(body, range.start, range.end, kind), kind);
  }
  function align(value: Alignment) {
    const range = sourceSelection();
    if (!range) { setFontFeedback("Choose one paragraph or heading to align."); return; }
    const result = formatAlignment(body, range.start, range.end, value);
    if (!result.ok) { setFontFeedback(result.message); return; }
    applyFormatting(result.selection, "Alignment", renderedAlignment ? range : undefined);
  }
  function changeTask(offset: number, checked: boolean) {
    if (!busy && ready && !locked.current && !composing.current) setBody(toggleTask(body, offset, checked));
  }
  function toggleLinks() {
    if (linksOpen) { setLinksOpen(false); return; }
    const range = sourceSelection();
    if (!range) return;
    linkRange.current = {body,mode,range,pageId:saved?.id??null};
    setFormatOpen(false);
    setParagraphOpen(false);
    setToolsOpen(false);
    setNotebooksOpen(false);
    setPickerOpen(false);
    setLinkQuery("");
    setLinksOpen(true);
    if(!notebooksLoaded) void refreshNotebooks().catch(()=>{});
    window.requestAnimationFrame(() => linkPanel.current?.querySelector("input")?.focus());
  }

  function insertLink(page: DocumentSummary) {
    if (busy || !ready) return;
    const target=linkRange.current;
    const range=formattingRange(target,body,mode);
    if(!range || target?.pageId!==(saved?.id??null) || page.id===saved?.id || !items.some(item=>item.id===page.id)) {
      setLinksOpen(false);setNotice("Selection or destination changed. Open Jump links again.");return;
    }
    const { start, end } = range;
    const markdown = pageLink(page, body.slice(start, end));
    applyFormatting({ body: body.slice(0, start) + markdown + body.slice(end), start: start + markdown.length, end: start + markdown.length });
    setLinksOpen(false);
  }

  function addSymbol(character: string) {
    const range = sourceSelection();
    if (!range || busy || !ready) return;
    const result = insertSymbol(body, range.end, character);
    applyFormatting({ body: result.body, start: result.cursor, end: result.cursor });
  }

  function jumpHeading(offset: number) {
    const heading = headings.find(item => item.start === offset);
    if (!heading) return;
    setParagraphOpen(false);
    setFormatOpen(false);
    if (mode === "write" && editor.current) revealSelection(editor.current, heading.start, heading.end);
    else if (mode === "visual") visual.current?.jumpHeading(heading.start);
    else preview.current?.querySelector(`[data-atlas-heading="${heading.start}"]`)?.scrollIntoView({ block: "start" });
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
    setFormatOpen(false); setLinksOpen(false); setParagraphOpen(false); setActiveBlock(null);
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
    if (editor.current) revealSelection(editor.current, index, findNextOffset.current);
    setFindMessage(matchPosition(body, findQuery, index));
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
    window.requestAnimationFrame(() => { if (editor.current === field) revealSelection(field, result.end, result.end); });
  }

  useEffect(() => {
    if (!active) return;
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || composing.current) return;
      if (event.target === editor.current && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.key === "F10") {
        if (openSelectionTools()) event.preventDefault(); return;
      }
      if (preferences.keyboardProfile === "Movement" && mode === "write" && event.target === editor.current &&
          event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey && !busy && ready && !locked.current &&
          editor.current && !editor.current.disabled && !editor.current.readOnly &&
          editor.current.selectionStart !== editor.current.selectionEnd) {
        const direction = ({ ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" } as const)[event.key as "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown"];
        if (direction) { event.preventDefault(); if (!event.repeat) moveText(direction); return; }
      }
      if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        if (event.key.toLowerCase() === "s") { event.preventDefault(); save(); }
        if (event.key.toLowerCase() === "f") { event.preventDefault(); showFind(); }
        if (event.target === editor.current && (event.key.toLowerCase() === "z" || event.key.toLowerCase() === "y")) {
          event.preventDefault(); undoBody(event.shiftKey || event.key.toLowerCase() === "y");
        }
      }
      if (event.key === "Escape" && !event.defaultPrevented) {
        if (contextTarget) { closeSelectionTools(true); event.preventDefault(); }
        else if (moveOpen) { setMoveOpen(false); event.preventDefault(); editor.current?.focus(); }
        else if (formatOpen) { setFormatOpen(false); event.preventDefault(); }
        else if (paragraphOpen) { setParagraphOpen(false); event.preventDefault(); }
        else if (linksOpen) { setLinksOpen(false); event.preventDefault(); }
        else if (findOpen) setFindOpen(false);
        else if (focusMode && !formatOpen && !toolsOpen && !notebooksOpen && !pickerOpen && !linksOpen && !routesOpen) onToggleFocus();
      }
    }
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [active, dirty, title, body, busy, ready, findOpen, focusMode, formatOpen, paragraphOpen, toolsOpen, notebooksOpen, pickerOpen, linksOpen, routesOpen, moveOpen, mode, preferences.keyboardProfile, contextTarget, saved?.id]);

  useEffect(() => { setMoveOpen(false); movementTarget.current = null; setContextTarget(null); }, [body, mode, active, busy, saved?.id, focusMode]);

  const canFormat = !busy && ready && mode !== "preview" && (mode === "write" || activeBlock !== null);
  const canFormatText = canFormat && !renderedAlignment;
  const canAlign = canFormat || (!busy && ready && mode === "visual" && renderedAlignment);
  const selectionChanged = (range: SourceRange) => {
    // Do not let native focus/selection notifications replace a captured range.
    if (formatOpen && formatTarget.current?.body !== body && document.activeElement instanceof HTMLTextAreaElement) rememberFormattingSelection(range);
  };
  useEffect(() => {
    setFocusToolsVisible(false);
    if (focusMode) {
      setPickerOpen(false); setNotebooksOpen(false); setToolsOpen(false);
      setFormatOpen(false); setParagraphOpen(false); setLinksOpen(false); setFindOpen(false); setRoutesOpen(false);
    }
  }, [focusMode]);

  function toggleFocusTools() {
    if (focusToolsVisible) {
      setPickerOpen(false); setNotebooksOpen(false); setToolsOpen(false);
      setFormatOpen(false); setParagraphOpen(false); setLinksOpen(false); setRoutesOpen(false);
    }
    setFocusToolsVisible(value => !value);
  }

  const compactFocus = focusMode && !focusToolsVisible;
  const changeMode = (next: typeof mode) => {
    setFormatOpen(false); setLinksOpen(false); setParagraphOpen(false); setMode(next);
    if (next !== "visual") setActiveBlock(null);
    if (next !== "write") setFindOpen(false);
  };

  return <section className="page-editor" aria-label="Local document editor">
    {tabHost && openTabs.length > 0 && createPortal(
      <div className="page-tabs" role="group" aria-label="Open saved pages">
        <div className="page-tabs-heading">Open pages <span>{openTabs.filter(id => items.some(page => page.id === id)).length}</span></div>
        {openTabs.map(id => {
          const item = items.find(page => page.id === id);
          if (!item) return null;
          const current = saved?.id === id;
          return <div className="page-tab" key={id} data-current={current}>
            <button type="button" aria-current={current ? "true" : undefined}
              disabled={busy || !ready || (!current && dirty) || (current && active)}
              onClick={() => { onShowPage(); if (!current) open(id); }}
              title={current ? title : item.title}><AtlasIcon name="page"/>{current ? title : item.title}</button>
            <button type="button" aria-label={`Close tab ${item.title}`} title="Close tab (keeps saved document)" disabled={busy || (current && dirty)} onClick={() => closeTab(id)}><AtlasIcon name="close"/></button>
          </div>;
        })}
        {dirty && <small className="page-tab-notice">Save or undo to switch pages.</small>}
      </div>, tabHost)}
    <h1 id="page-heading" className="visually-hidden" tabIndex={-1}>Page</h1>
    <div className="document-workspace">
      <div className="document-toolbar" hidden={compactFocus} role="group" aria-label="Document controls">
        <button type="button" disabled={dirty || busy || !ready}
          onClick={() => void perform(async () => { await checkpoint(null); load(null); })}><AtlasIcon name="newPage"/>New page</button>
        <div className="saved-page-picker" ref={picker}>
          <button ref={pickerButton} type="button" className="saved-page-trigger"
            aria-label={saved ? `Open saved page (current: ${saved.title})` : "Open saved page"}
            aria-expanded={pickerOpen} aria-controls={pickerOpen ? "saved-page-options" : undefined}
            disabled={dirty || busy || !ready || visiblePages.length === 0}
            onClick={() => { setNotebooksOpen(false); setToolsOpen(false); setPickerOpen(value => !value); }}>
            <span><AtlasIcon name="pages"/>{saved?.title ?? (ready && visiblePages.length === 0 ? "No saved pages yet" : "Open saved page…")}</span>
            <span aria-hidden="true">▾</span>
          </button>
          {pickerOpen && <div className="saved-page-options" id="saved-page-options" role="group" aria-label="Saved pages">
            {visiblePages.map(item => <button type="button" key={item.id}
              aria-current={saved?.id === item.id ? "page" : undefined}
              disabled={dirty || busy || !ready} onClick={() => open(item.id)}><AtlasIcon name="page"/>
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
        })}><AtlasIcon name="refresh"/>Refresh</button>
        <button type="button" ref={notebookButton} aria-expanded={notebooksOpen} aria-controls={notebooksOpen ? "notebook-panel" : undefined}
          disabled={!ready || busy} onClick={toggleNotebooks}><AtlasIcon name="notebook"/>Notebooks</button>
        <button type="button" ref={toolsButton} aria-expanded={toolsOpen} aria-controls={toolsOpen ? "page-tools" : undefined}
          disabled={!ready || busy} onClick={toggleTools}><AtlasIcon name="tools"/>Tools</button>
        {saved && <button type="button" className="favourite-toggle" aria-pressed={favourites.includes(saved.id)}
          aria-label={favourites.includes(saved.id) ? "Remove from favourites" : "Add to favourites"}
          title={favourites.includes(saved.id) ? "Remove from favourites" : "Add to favourites"}
          disabled={busy} onClick={() => onToggleFavourite(saved.id)}><AtlasIcon name={favourites.includes(saved.id) ? "favourite" : "star"}/></button>}
        <div className="editor-actions">
          <button type="button" className="primary-action"
            disabled={busy || !ready || !dirty || !title.trim()} onClick={save}><AtlasIcon name="save"/>Save page</button>
          <button type="button" className="discard-action" disabled={busy || !dirty} onClick={() => setDiscardPrompt(true)}><AtlasIcon name="undo"/>
            {simple ? "Undo changes" : "Discard draft"}
          </button>
        </div>
        {notebooksOpen && <section ref={notebookPanel} className="notebook-panel" id="notebook-panel" aria-label="Notebook inspector">
          <div className="notebook-heading">
            <strong>Notebooks <span className="notebook-total">{notebooks.length}</span></strong>
            <div className="notebook-actions">
              <button type="button" aria-expanded={createNotebookOpen} disabled={busy || dirty || !notebooksLoaded}
                onClick={() => setCreateNotebookOpen(value => !value)}><AtlasIcon name="plus"/>New</button>
              <button type="button" aria-label="Close notebooks" onClick={() => { setNotebooksOpen(false); notebookButton.current?.focus(); }}><AtlasIcon name="close"/>Close</button>
            </div>
          </div>
          {createNotebookOpen && <form className="notebook-create" onSubmit={event => { event.preventDefault(); createNotebook(); }}>
            <label className="visually-hidden" htmlFor="notebook-name">Notebook name</label>
            <input autoFocus id="notebook-name" value={notebookName} maxLength={80} placeholder="Notebook name"
              disabled={busy || dirty || !notebooksLoaded} onChange={event => setNotebookName(event.target.value)} />
            <button type="submit" disabled={busy || dirty || !notebooksLoaded || !notebookName.trim()}><AtlasIcon name="check"/>Create</button>
          </form>}
          <RegionCreator regions={regions} disabled={dirty || busy || !ready || !notebooksLoaded} onCreate={createRegion} onRename={renameRegion}/>
          {!notebooksLoaded && !busy && <button type="button" onClick={() => void perform(refreshNotebooks)}><AtlasIcon name="refresh"/>Retry notebooks</button>}
          <div className="notebook-browser">
            <div className="notebook-filters" role="group" aria-label="Choose a notebook">
              {cards.map(notebook =>
                <button type="button" key={notebook.id} aria-pressed={notebookFilter === notebook.id} disabled={busy}
                  onClick={() => setNotebookFilter(notebook.id)}>
                  <span className="notebook-card-name"><AtlasIcon name={notebook.id === "all" ? "pages" : notebook.id === "loose" ? "comet" : "notebook"}/>{notebook.name}</span>
                  <span className="notebook-count">{notebook.count}</span>
                </button>
              )}
            </div>
            <div className="notebook-inspect">
              <div className="notebook-inspect-heading">
                <strong>{notebookFilter === "all" ? "All pages" : notebookFilter === "loose" ? "Loose pages" : activeNotebook?.name ?? "Notebook"}</strong>
                <span className="muted">{notebookPages.length} {notebookPages.length === 1 ? "page" : "pages"}</span>
              </div>
              {activeNotebook && <RegionAssignment key={`${activeNotebook.id}-${activeNotebook.regionId}`} notebook={activeNotebook}
                regions={regions} disabled={dirty || busy || !ready || !notebooksLoaded} onMove={moveNotebook}/>}
              <div className="notebook-page-list" role="group" aria-label="Pages in selected notebook">
                {notebookPages.length === 0 && <p className="muted">No pages yet.</p>}
                {notebookPages.map(item => <button type="button" key={item.id}
                  aria-current={saved?.id === item.id ? "page" : undefined}
                  disabled={busy || dirty || !ready} onClick={() => open(item.id)}>
                  <AtlasIcon name={item.notebookId === null ? "comet" : "page"}/>
                  <span>{item.title}</span>
                  {saved?.id === item.id && <span className="notebook-current">Open</span>}
                </button>)}
              </div>
              {targetNotebookId !== undefined && saved && <div className="notebook-inspect-actions">
                {saved.notebookId === targetNotebookId
                  ? <span className="saved-indicator">Current page is here</span>
                  : <button type="button" disabled={dirty || busy} onClick={movePage}><AtlasIcon name="move"/>Move current page here</button>}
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
          <button type="button" autoFocus onClick={() => setDiscardPrompt(false)}><AtlasIcon name="write"/>Keep writing</button>
          <button type="button" className="discard-action" disabled={busy} onClick={discard}><AtlasIcon name="undo"/>Yes, undo changes</button>
        </div>
      </div>}
      <div className="document-content">
        <div className="document-identity">
        <div className="document-title-row">
          <label htmlFor="document-title">Title</label>
          <input ref={titleField} id="document-title" value={title} maxLength={200}
            disabled={busy || !ready}
            onCompositionStart={() => { composing.current = true; }}
            onCompositionEnd={() => { composing.current = false; }}
            onChange={event => {
              if (locked.current) return;
              if (guardian.current?.phase === "confirmation-required") cancelPendingNavigation();
              setTitle(event.target.value);setDuplicatePrompt(null);
            }}
            placeholder="Give your page a title" />
        </div>
          {mode !== "preview" && <div className="quick-history" role="group" aria-label="Editing history">
            <button type="button" className="quick-icon" aria-label="Undo last text edit" title="Undo (Ctrl+Z)" disabled={busy || !ready || !editHistory.past.length} onMouseDown={event => event.preventDefault()} onClick={() => undoBody()}><AtlasIcon name="undo"/></button>
            <button type="button" className="quick-icon" aria-label="Redo text edit" title="Redo (Ctrl+Shift+Z)" disabled={busy || !ready || !editHistory.future.length} onMouseDown={event => event.preventDefault()} onClick={() => undoBody(true)}><AtlasIcon name="redo"/></button>
          </div>}
          {compactFocus && <button type="button" className="primary-action focus-toggle" disabled={busy || !ready || !dirty || !title.trim()} onClick={save}><AtlasIcon name="save"/>Save page</button>}
          {focusMode && <button type="button" className="focus-toggle" aria-expanded={focusToolsVisible} onMouseDown={event => event.preventDefault()} onClick={toggleFocusTools}><AtlasIcon name="tools"/>{focusToolsVisible ? "Hide tools" : "Show tools"}</button>}
          <button className="focus-toggle" type="button" aria-pressed={focusMode} onClick={onToggleFocus}><AtlasIcon name={focusMode ? "unfocus" : "focus"}/>{focusMode ? "Exit Focus" : "Focus"}</button>
        </div>
        <div className="editor-mode" role="group" aria-label="Editor mode">
          <button type="button" aria-pressed={mode === "write"} onClick={() => changeMode("write")}><AtlasIcon name="write"/>Write</button>
          <button type="button" aria-pressed={mode === "visual"} onClick={() => changeMode("visual")}><AtlasIcon name="visual"/>Visual</button>
          <button type="button" aria-pressed={mode === "preview"} onClick={() => changeMode("preview")}><AtlasIcon name="preview"/>Preview</button>
          {mode === "write" && <button type="button" aria-pressed={splitPreview} title="Show or hide live Markdown preview"
            onMouseDown={event => event.preventDefault()} onClick={() => setSplitPreview(value => !value)}><AtlasIcon name="split"/>Split view</button>}
          <div className="writing-tools" hidden={compactFocus} role="group" aria-label="Writing tools">
            {mode === "write" && <div className="quick-format" role="group" aria-label="Quick formatting">
              <select aria-label="Writing font (workspace)" title="Writing font — workspace display only" value={preferences.writingFont} onChange={event => onPreferences({writingFont: event.target.value as Preferences["writingFont"]})}>
                {writingFonts.map(font => <option key={font} value={font}>{font}</option>)}
              </select>
              <select aria-label="Document font for selected text" title="Document font — selected text, saved with page" value="" disabled={!ready || busy} onPointerDown={captureQuickSize} onFocus={() => { if (!quickSizeTarget.current) captureQuickSize(); }} onBlur={() => { quickSizeTarget.current = null; }} onChange={event => { if (event.target.value) quickAppearance("family", event.target.value as DocumentFont | "default"); }}>
                <option value="" disabled>Text font</option><option value="default">Default font</option>{Object.keys(documentFonts).map(font => <option key={font}>{font}</option>)}
              </select>
              <select aria-label="Quick font size for selected text" title="Font size — selected text" value="" disabled={!ready || busy} onPointerDown={captureQuickSize} onFocus={() => { if (!quickSizeTarget.current) captureQuickSize(); }} onBlur={() => { quickSizeTarget.current = null; }} onChange={event => { const value = event.target.value; if (value) quickSize(value === "default" ? "default" : Number(value) as FontSize); }}>
                <option value="" disabled>Size</option><option value="default">Default size</option>{fontSizes.map(size => <option key={size} value={size}>{size} pt</option>)}
              </select>
              <select aria-label="Highlight colour for selected text" title="Persistent highlight colour" value="" disabled={!ready || busy} onPointerDown={captureQuickSize} onFocus={() => { if (!quickSizeTarget.current) captureQuickSize(); }} onBlur={() => { quickSizeTarget.current = null; }} onChange={event => { if (event.target.value) quickAppearance("highlight", event.target.value as HighlightColour | "default"); }}>
                <option value="" disabled>Highlight colour</option><option value="default">Remove highlight</option>{Object.keys(highlightColours).map(colour => <option key={colour}>{colour}</option>)}
              </select>
              {preferences.toolbarPins.map(id => {
                const command = editorCommands[id];
                return <button key={id} type="button" className="quick-icon" aria-label={command.label} title={command.label} disabled={!ready || busy} onMouseDown={event => event.preventDefault()} onClick={() => quickFormat(command.action)}><AtlasIcon name={command.icon}/></button>;
              })}
              <details className="toolbar-customize-disclosure">
                <summary title="Customize toolbar"><AtlasIcon name="settings"/>Customize</summary>
                <section className="symbol-picker toolbar-customize-panel" aria-label="Customize toolbar">
                  <ToolbarCustomize pins={preferences.toolbarPins} onChange={toolbarPins => onPreferences({toolbarPins})}/>
                </section>
              </details>
            </div>}
            <select className="outline-select" aria-label="Heading outline" title="Jump to a heading" value="" disabled={!headings.length}
              onChange={event => { if (event.target.value) jumpHeading(Number(event.target.value)); }}>
              <option value="">Outline · {headings.length}</option>
              {headings.map(heading => <option key={heading.start} value={heading.start}>{("#".repeat(heading.depth)) + " " + heading.title}</option>)}
            </select>
            {mode === "visual" && <div className="paragraph-menu" ref={paragraphPanel}>
              <button type="button" aria-expanded={paragraphOpen} onClick={() => { setParagraphOpen(value => !value); setFormatOpen(false); setLinksOpen(false); }}><AtlasIcon name="paragraph"/>Paragraph ▾</button>
              {paragraphOpen && <section className="symbol-picker paragraph-picker" aria-label="Choose a visual block">
                <div className="notebook-heading"><strong>Paragraphs & blocks</strong><button type="button" onClick={() => setParagraphOpen(false)}><AtlasIcon name="close"/>Close</button></div>
                <button type="button" disabled={busy || !ready} onClick={() => { visual.current?.appendParagraph(); setParagraphOpen(false); }}><AtlasIcon name="plus"/>New paragraph</button>
                {activeBlock !== null && <button type="button" onClick={() => { visual.current?.finish(); setParagraphOpen(false); }}><AtlasIcon name="check"/>Done editing block</button>}
                <div className="notebook-page-list">
                  {blocks.map((block, index) => <button type="button" key={block.start} disabled={busy || !ready}
                    aria-current={activeBlock === index ? "true" : undefined}
                    onClick={() => { visual.current?.selectBlock(index); setParagraphOpen(false); }}><AtlasIcon name="paragraph"/><span>{index + 1}. {block.label} — {body.slice(block.start, block.end).slice(0, 65).split("\n")[0]}</span></button>)}
                </div>
              </section>}
            </div>}

            <button type="button" className="quick-icon" aria-label="Print / PDF" title="Print / PDF" disabled={!ready || busy || !body.trim()} onClick={() => window.print()}><AtlasIcon name="print"/></button>
            <button type="button" className="quick-icon" aria-label="Find / replace" title="Find / replace (Ctrl+F)" onClick={showFind} disabled={!ready || busy}><AtlasIcon name="search"/></button>
            <button type="button" ref={symbolsButton} aria-expanded={formatOpen}
              aria-controls={formatOpen ? "format-picker" : undefined}
              onMouseDown={event => { traceMark("format.mouse-down", true); event.preventDefault(); }} onClick={toggleFormat}><AtlasIcon name="format"/>Format ▾</button>
            {mode === "write" && <button type="button" className="quick-icon" aria-label="Open selection tools" title="Selection tools (Alt+Shift+F10 or Alt+right-click)" aria-expanded={contextTarget!==null} disabled={!ready || busy} onMouseDown={event => event.preventDefault()} onClick={openSelectionTools}><AtlasIcon name="format"/></button>}
            {mode === "write" && <div className="paragraph-menu" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setMoveOpen(false); }}>
              <button type="button" aria-expanded={moveOpen} disabled={!ready || busy}
                onMouseDown={event => event.preventDefault()} onClick={toggleMoveMenu}><AtlasIcon name="tools"/>Move selection ▾</button>
              {moveOpen && <section className="symbol-picker paragraph-picker" aria-label="Move selection">
                <div className="notebook-heading"><strong>Move selection</strong><button type="button" onClick={() => { setMoveOpen(false); editor.current?.focus(); }}><AtlasIcon name="close"/>Close</button></div>
                {([["up", "↑", "Move up"], ["down", "↓", "Move down"], ["left", "←", "Move left"], ["right", "→", "Move right"]] as const).map(([direction, arrow, label]) =>
                  <button key={direction} type="button" onMouseDown={event => event.preventDefault()} onClick={() => moveText(direction, true)}>
                    <AtlasIcon name={direction}/>{label}{preferences.keyboardProfile === "Movement" ? ` · Ctrl+Shift+${arrow}` : ""}</button>)}
                <label><input type="checkbox" checked={preferences.keyboardProfile === "Movement"} onChange={event => onPreferences({keyboardProfile: event.target.checked ? "Movement" : "Standard"})}/> Enable movement shortcuts</label>
                <p className="muted">Left/right moves whole words or phrases. Up/down moves complete lines.</p>
              </section>}
            </div>}
            {mode !== "preview" && <>
              <button type="button" className="quick-icon" aria-label="Heading" title="Heading" disabled={!canFormat} onMouseDown={event => event.preventDefault()} onClick={() => format("heading")}><AtlasIcon name="heading"/></button>
              <button type="button" className="quick-icon" aria-label="Jump link" title="Jump link" ref={linkButton} aria-expanded={linksOpen}
                disabled={!canFormat || !items.length} onMouseDown={event => event.preventDefault()} onClick={toggleLinks}><AtlasIcon name="jump"/></button>
            </>}
          </div>
          {mode !== "preview" && linksOpen && <section ref={linkPanel} className="symbol-picker page-link-panel" aria-label="Insert a page link"
            onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); setLinksOpen(false); linkButton.current?.focus(); } }}>
            <div className="notebook-heading"><strong>Jump link · choose a page</strong><button type="button" onClick={() => { setLinksOpen(false); linkButton.current?.focus(); }}><AtlasIcon name="close"/>Close</button></div>
            <input aria-label="Find a page to link" value={linkQuery} placeholder="Find page…" onChange={event => setLinkQuery(event.target.value)} />
            <div className="notebook-page-list">
              {jumpCandidates(items,linkQuery,saved?.id??null).map(page => <button type="button" key={page.id} onClick={() => insertLink(page)}><AtlasIcon name="jump"/><span>{page.title}<small className="jump-identity">{page.notebookId===null?"Loose pages":notebooks.find(item=>item.id===page.notebookId)?.name??`Notebook #${page.notebookId}`} · Page #{page.id}</small></span></button>)}
              {!jumpCandidates(items,linkQuery,saved?.id??null).length && <p className="muted">No matching destinations.</p>}
            </div>
          </section>}
          {formatOpen && <section ref={symbolPanel} id="format-picker" className="symbol-picker format-picker" aria-label="Format and appearance"
            onKeyDown={event => {
              if (event.key === "Escape") { event.stopPropagation(); setFormatOpen(false); symbolsButton.current?.focus(); }
            }}>
            <div className="notebook-heading"><strong>Format & appearance</strong><button type="button" onMouseDown={event => event.preventDefault()} onClick={() => setFormatOpen(false)}><AtlasIcon name="close"/>Close</button></div>
            {mode !== "preview" && <div className="format-selection" aria-live="polite">
              {selectionPreview ? <><small>{renderedAlignment ? "Selected block · alignment only (double-click to edit text)" : `Selected text · ${selectionPreview.length} characters`}</small><mark>{selectionPreview.slice(0, 240)}{selectionPreview.length > 240 ? "…" : ""}</mark></>
                : <small>{mode === "visual" && activeBlock === null ? "Choose a paragraph or double-click a block to edit." : "Select text for character formatting, or place the cursor for paragraph formatting."}</small>}
            </div>}
            {fontFeedback && <p role="status" className="format-feedback">{fontFeedback}</p>}
            <div className="format-layout">
              <div className="format-categories" role="group" aria-label="Formatting categories">
                {(["Text", "Paragraph", "Insert", "Symbols", "History", "Appearance"] as const).map(category =>
                  <button key={category} type="button" disabled={mode === "preview" && category !== "Appearance"} aria-pressed={formatSection === category}
                    onMouseDown={event => event.preventDefault()} onClick={() => { setFormatSection(category); setFontFeedback(""); }}><AtlasIcon name={formatIcons[category]}/>{category}</button>)}
              </div>
              <div className="format-content">
                {formatSection === "Text" && <>
                  <div className="format-actions">
                    <button type="button" disabled={!canFormatText} onMouseDown={event => event.preventDefault()} onClick={() => format("bold")}><AtlasIcon name="bold"/><strong>Bold</strong></button>
                    <button type="button" disabled={!canFormatText} onMouseDown={event => event.preventDefault()} onClick={() => format("italic")}><AtlasIcon name="italic"/><em>Italic</em></button>
                    <button type="button" disabled={!canFormatText} onMouseDown={event => event.preventDefault()} onClick={() => format("strike")}><AtlasIcon name="strike"/>Strike</button>
                    <button type="button" disabled={!canFormatText} onMouseDown={event => event.preventDefault()} onClick={() => applyDecoration("underline")}><AtlasIcon name="underline"/>Underline</button>
                    <button type="button" disabled={!canFormatText} onMouseDown={event => event.preventDefault()} onClick={() => applyDecoration("highlight")}><AtlasIcon name="highlight"/>Highlight</button>
                  </div>
                  <div className="format-options compact">
                    <label>Font size <select aria-label="Font size for selected text" value={currentFontSize ?? ""} disabled={!canFormatText}
                      onChange={event => { if (event.target.value) applyFontSize(event.target.value === "default" ? "default" : Number(event.target.value) as FontSize); }}>
                      <option value="" disabled>Choose size</option><option value="default">Default size</option>
                      {fontSizes.map(size => <option key={size} value={size}>{size} pt</option>)}
                    </select></label>
                    <label>Document font <select aria-label="Document font" value="" disabled={!canFormatText}
                      onChange={event => { if (event.target.value) applyDocumentAppearance("family", event.target.value as DocumentFont | "default"); }}>
                      <option value="" disabled>Choose font</option><option value="default">Default font</option>
                      {Object.keys(documentFonts).map(font => <option key={font}>{font}</option>)}
                    </select></label>
                    <label>Highlight colour <select aria-label="Document highlight colour" value="" disabled={!canFormatText}
                      onChange={event => { if (event.target.value) applyDocumentAppearance("highlight", event.target.value as HighlightColour | "default"); }}>
                      <option value="" disabled>Choose highlight</option><option value="default">Remove highlight</option>
                      {Object.keys(highlightColours).map(colour => <option key={colour}>{colour}</option>)}
                    </select></label>
                    <label>Selected colour <select aria-label="Colour for selected text" value="" disabled={!canFormatText}
                      onChange={event => { if (event.target.value) applyColour(event.target.value as FontColour | "default"); }}>
                      <option value="" disabled>Choose colour</option><option value="default">Default colour</option>
                      {Object.keys(fontColours).map(colour => <option key={colour} value={colour}>{colour}</option>)}
                    </select></label>
                  </div>
                </>}
                {formatSection === "Paragraph" && <>
                  <div className="format-options compact"><label>Alignment <select aria-label="Paragraph or heading alignment" value="" disabled={!canAlign} onChange={event => align(event.target.value as Alignment)}>
                    <option value="" disabled>Choose alignment</option>{["left", "center", "right", "justify"].map(value => <option key={value}>{value}</option>)}
                  </select></label></div>
                  <div className="format-actions">
                    {([["heading", "Heading"], ["list", "List"], ["numbered", "Numbered list"], ["quote", "Quote"], ["checklist", "Checklist"]] as const).map(([command, label]) =>
                      <button key={command} type="button" disabled={!canFormatText} onMouseDown={event => event.preventDefault()} onClick={() => format(command)}><AtlasIcon name={command}/>{label}</button>)}
                  </div>
                </>}
                {formatSection === "Insert" && <div className="format-actions">
                  <button type="button" disabled={!canFormatText} onMouseDown={event => event.preventDefault()} onClick={() => format("table")}><AtlasIcon name="table"/>Table</button>
                  <button type="button" disabled={!canFormatText || !items.length} onMouseDown={event => event.preventDefault()} onClick={toggleLinks}><AtlasIcon name="jump"/>Jump link</button>
                  <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => setFormatSection("Symbols")}><AtlasIcon name="symbols"/>Symbols</button>
                </div>}
                {formatSection === "Symbols" && <>
                  <div className="symbol-picker-header">
                    <label htmlFor="symbol-search">Find a symbol</label>
                    <input id="symbol-search" ref={symbolSearch} value={symbolQuery} onChange={event => setSymbolQuery(event.target.value)} placeholder="e.g. star, heart, arrow" />
                  </div>
                  <div className="symbol-categories" role="group" aria-label="Symbol categories">
                    {symbolCategories.map(category => <button type="button" key={category} aria-pressed={symbolCategory === category} onMouseDown={event => event.preventDefault()} onClick={() => setSymbolCategory(category)}><AtlasIcon name={symbolIcons[category]}/>{category}</button>)}
                  </div>
                  <div className="symbol-grid" aria-label="Available symbols">
                    {searchSymbols(symbolQuery, symbolCategory).map(entry => <button type="button" key={entry.character} disabled={!canFormatText} aria-label={entry.name} title={entry.name} onMouseDown={event => event.preventDefault()} onClick={() => addSymbol(entry.character)}>{entry.character}</button>)}
                  </div>
                  {searchSymbols(symbolQuery, symbolCategory).length === 0 && <p className="muted">No matches. Try another word or category.</p>}
                </>}
                {formatSection === "History" && <div className="format-actions">
                  <button type="button" disabled={busy || !ready || !editHistory.past.length} onMouseDown={event => event.preventDefault()} onClick={() => undoBody()}><AtlasIcon name="undo"/>Undo</button>
                  <button type="button" disabled={busy || !ready || !editHistory.future.length} onMouseDown={event => event.preventDefault()} onClick={() => undoBody(true)}><AtlasIcon name="redo"/>Redo</button>
                </div>}
                {formatSection === "Appearance" && <div className="format-options compact">
                  <label>Page text colour <select value={preferences.textTone} onChange={event => onPreferences({ textTone: event.target.value as Preferences["textTone"] })}>
                    {textTones.map(tone => <option key={tone} value={tone}>{tone}</option>)}
                  </select></label>
                  <label><input type="checkbox" checked={preferences.highlightCurrentLine} onChange={event => onPreferences({ highlightCurrentLine: event.target.checked })}/> Highlight current line (no wrap)</label>
                  <label><input type="checkbox" checked={preferences.showLineNumbers} onChange={event => onPreferences({ showLineNumbers: event.target.checked })}/> Show line numbers (no wrap)</label>
                  <label><input type="checkbox" checked={preferences.showLineChanges} onChange={event => onPreferences({ showLineChanges: event.target.checked })}/> Show line changes (no wrap)</label>
                  <label><input type="checkbox" checked={preferences.wordWrap} onChange={event => onPreferences({ wordWrap: event.target.checked })} /> Word wrap while writing</label>
                  <label><input type="checkbox" checked={preferences.preserveLines} onChange={event => onPreferences({ preserveLines: event.target.checked })} /> Keep line breaks in Preview (lyrics / poetry)</label>
                  <p className="muted">Word wrap changes the editor only, not Markdown or printed layout. Workspace text size is in Settings.</p>
                </div>}
              </div>
            </div>
          </section>}
        </div>
        {findOpen && mode === "write" && <section className="page-find" aria-label="Find and replace in page">
          <label>Find <input ref={findInput} value={findQuery} onChange={event => { setFindQuery(event.target.value); findNextOffset.current = 0; setConfirmReplaceAll(false); }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); findNext(); } }}/></label>
          <button type="button" disabled={!findQuery} onClick={findNext}><AtlasIcon name="right"/>Next</button>
          <label>Replace <input value={replacement} onChange={event => { setReplacement(event.target.value); setConfirmReplaceAll(false); }}/></label>
          <button type="button" disabled={!findQuery || busy} onClick={() => replaceMatch()}><AtlasIcon name="replace"/>Replace</button>
          <button type="button" disabled={!findQuery || busy} onClick={() => confirmReplaceAll ? replaceMatch(true) : setConfirmReplaceAll(true)}><AtlasIcon name="replace"/>{confirmReplaceAll ? "Confirm all" : "Replace all"}</button>
          <button type="button" onClick={() => setFindOpen(false)}><AtlasIcon name="close"/>Close</button>
          <small role="status">{confirmReplaceAll ? "Replace every literal match in this draft?" : findMessage || "Searches Markdown source. Changes stay in your draft until saved."}</small>
        </section>}
        {mode === "write" ? <>
          <label className="visually-hidden" htmlFor="document-body">{simple ? "Write your page" : "Markdown source"}</label>
          <div className={`write-layout${splitPreview ? " write-layout-split" : ""}`}>
          <div className="write-surface">
          {marginVisible && <EditorMargin field={editor} body={body} comparison={lineComparison} numbers={preferences.showLineNumbers} layoutKey={[preferences.writingFont, preferences.textSize, preferences.lineSpacing, preferences.pageWidth, focusMode].join(":")}/>}
          <textarea ref={editor} id="document-body" data-current-line={currentLineEnabled || undefined} value={body} wrap={preferences.wordWrap ? "soft" : "off"} disabled={busy || !ready}
            onContextMenu={event => { if (event.altKey && !event.ctrlKey && !event.metaKey && openSelectionTools()) event.preventDefault(); }}
            onCompositionStart={() => { composing.current = true; setContextTarget(null); }} onCompositionEnd={() => { composing.current = false; }}
            onChange={event => { if (locked.current) return; setBody(event.target.value); updateCursor(event.currentTarget); }} onSelect={event => { updateCursor(event.currentTarget); selectionChanged({ start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }); }} onKeyUp={event => updateCursor(event.currentTarget)} onPointerUp={event => updateCursor(event.currentTarget)} spellCheck={preferences.spellcheck}
            placeholder={simple ? "Start writing here. This is your space." : "# Start writing\n\nYour page stays on this device."} />
          {contextTarget && contextRange(contextTarget,body,mode,saved?.id ?? null) && <SelectionTools
            selectedText={body.slice(contextTarget.range.start,contextTarget.range.end)}
            onClose={closeSelectionTools}
            onCommand={id => withContext(range => quickFormat(editorCommands[id].action,range))}
            onMove={direction => withContext((range,target) => {
              movementTarget.current={body,start:range.start,end:range.end,direction:target.direction};
              moveText(direction,true);
            })}
            onFamily={value => withContext(range => applyInlineFormat(formatFontFamily(body,range.start,range.end,value),"Document font"))}
            onSize={value => withContext(range => applyInlineFormat(formatFontSize(body,range.start,range.end,value),"Font size"))}
            onHighlight={value => withContext(range => applyInlineFormat(formatHighlight(body,range.start,range.end,value),"Highlight"))}
            onFind={() => withContext(range => {
              const selected=body.slice(range.start,range.end);
              if (!selected.trim() || /[\r\n]/.test(selected) || selected.length>1000) return;
              setFindQuery(selected); showFind();
            })}
          />}
          </div>
          {splitPreview && <section className="live-preview" aria-label="Live Markdown preview">
            <div className="live-preview-heading"><AtlasIcon name="preview"/>Live preview</div>
            <div className={`markdown-preview${preferences.preserveLines ? " preserve-lines" : ""}`} tabIndex={0} aria-label="Rendered Markdown">
              {deferredBody.trim() ? <Markdown {...localPreviewOptions(items, id => open(id, true))}>{deferredBody}</Markdown>
                : <p className="muted">Nothing to preview yet.</p>}
            </div>
          </section>}
          </div>
        </> : mode === "visual" ? <VisualEditor ref={visual} body={body} onBlockChange={setActiveBlock} onSelectionChange={selectionChanged} pages={items} disabled={busy || !ready}
          preserveLines={preferences.preserveLines} spellcheck={preferences.spellcheck} wordWrap={preferences.wordWrap} onChange={value => { if (!locked.current) setBody(value); }}
          onCompositionChange={value => { composing.current=value; }}
          onOpen={id => open(id, true)} onTask={busy || !ready ? undefined : changeTask} onUndo={undoBody} />
          : <div ref={preview} className={`markdown-preview${preferences.preserveLines ? " preserve-lines" : ""}`} aria-label="Rendered Markdown">
          {body.trim() ? <Markdown {...localPreviewOptions(items, id => open(id, true), busy || !ready ? undefined : changeTask, true)}>{body}</Markdown>
            : <p className="muted">Nothing to preview yet.</p>}
        </div>}
        <div className="page-metrics">
          <span>{facts.words} {facts.words === 1 ? "word" : "words"}</span>
          {mode === "write" && <span title="Logical line and Unicode code-point column">Ln {cursor.line} · Col {cursor.column}</span>}
          {mode === "write" && preferences.wordWrap && (preferences.showLineNumbers || preferences.showLineChanges || preferences.highlightCurrentLine) && <span title="Disable word wrap in Format → Appearance to use line display tools">Line display paused (wrap)</span>}
          {lineComparison && (!lineComparison.states || !lineComparison.savedComparisonAvailable) && <span title="Comparison exceeds the safe processing limit">Line comparison limited</span>}
          {lineComparison?.removed ? <span title="Unmatched lines in saved revision, including replacements">Previous lines replaced/removed: {lineComparison.removed}</span> : null}
          <span>{facts.targets.length} jump {facts.targets.length === 1 ? "link" : "links"}</span>
          <button ref={routeButton} type="button" disabled={!saved} aria-expanded={routesOpen}
            onClick={() => { setRoutesOpen(value => !value); setFormatOpen(false); }}><AtlasIcon name="connections"/>Backlinks{routes ? ` · ${routes.incoming.length}` : index.loading ? " · …" : ""} ▾</button>
          {routesOpen && saved && <section ref={routePanel} className="notebook-panel page-routes-panel" aria-label="Saved page connections"
            onKeyDown={event => { if (event.key === "Escape") { setRoutesOpen(false); routeButton.current?.focus(); } }}>
            <div className="notebook-heading"><strong>Saved page connections</strong><button type="button" onClick={() => { setRoutesOpen(false); routeButton.current?.focus(); }}><AtlasIcon name="close"/>Close</button></div>
            {dirty && <p className="muted">Save your draft to update these connections.</p>}
            {index.loading && <p role="status">Reading saved pages…</p>}
            {index.error && <p role="alert">{index.error} <button type="button" onClick={index.refresh}><AtlasIcon name="refresh"/>Retry</button></p>}
            {index.snapshot && <ConnectionRoutes snapshot={index.snapshot} id={saved.id} onOpen={id => open(id, true)} />}
          </section>}
          <span className={`page-save-status ${dirty ? "draft-indicator" : "saved-indicator"}`} role="status" title={dirty ? "Save or undo your changes before opening another page." : undefined}>
            {dirty && <span className="draft-light" aria-hidden="true" />}
            {dirty ? <strong>Unsaved changes</strong> : saved ? "Saved locally" : "New document"}
            {dirty && recoveryStatus === "pending" && " · securing draft (wait before closing)…"}
            {dirty && recoveryStatus === "saved" && " · draft protected"}
          </span>
          {notice && <span className="page-notice saved-indicator" role="status" title={notice}>{notice}</span>}
        </div>
        <div className="editor-status" aria-live="polite">
        {pendingNavigation && <GuardianPanel
          currentTitle={title}
          destinationTitle={pendingNavigation.intent.kind === "new" ? "New page" : items.find(item => item.id === pendingDestinationId)?.title ?? `Page #${pendingDestinationId}`}
          destinationAction={pendingNavigation.intent.kind === "rename" ? "Rename requested" : pendingNavigation.intent.kind === "organize" ? "Organize requested" : "Requested destination"}
          phase={pendingNavigation.phase} dirty={dirty} recovery={recoveryStatus} busy={busy}
          canSave={ready && dirty && !!title.trim()}
          onSave={() => void saveAndContinue()}
          onCancel={cancelPendingNavigation}
          onReturnToDiscovery={onReturnToDiscovery && discoveryRequestToken.current === pendingNavigation.token ? returnToDiscovery : undefined}/> }
        {duplicatePrompt && dirty && <div className="editor-error" role="alert"><p>{duplicatePrompt.count} other page(s) in this notebook or Loose pages already use this title. Keep a distinct page with the same name, or change the title. No existing page will be replaced.</p><button type="button" disabled={busy} onClick={()=>{ if (guardian.current?.phase === "confirmation-required") void saveAndContinue(duplicatePrompt.key); else { cancelPendingNavigation(); void savePage(duplicatePrompt.key); } }}><AtlasIcon name="check"/>Save with same title</button> <button type="button" onClick={()=>{cancelPendingNavigation();setDuplicatePrompt(null);document.getElementById("document-title")?.focus();}}><AtlasIcon name="write"/>Change title</button></div>}
        {sessionWarning && <p role="alert" className="muted">{sessionWarning}</p>}
        {simple && dirty && !title.trim() && <p className="muted">Give your page a title before saving.</p>}
        {recoveryStatus === "failed" && <div role="alert" className="editor-error">
          <p>Recovery not confirmed: {recoveryError}</p>
          <button type="button" disabled={busy} onClick={() => setRecoveryRetry(value => value + 1)}><AtlasIcon name="refresh"/>Retry recovery</button>
        </div>}
        {busy && <p role="status" className="muted">Working with local storage…</p>}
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
