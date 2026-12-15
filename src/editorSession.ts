/** Session metadata is separate from the native document/recovery store.
 * Never persist document text, titles, or executable data here. */
export const SESSION_KEY = "atlas.editor.session.v1";
export const MAX_SESSION_TABS = 50;
const MAX_OFFSET = 10_000_000;
const MAX_SCROLL = 100_000_000;
export type SessionMode = "write" | "visual" | "preview";
export interface SessionViewport {
  start: number; end: number; direction: "forward" | "backward" | "none";
  top: number; left: number;
}
export interface EditorSession {
  version: 1;
  tabs: number[];
  activeId: number | null;
  revision: number | null;
  mode: SessionMode;
  viewport: SessionViewport | null;
}
const positiveId = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const bounded = (value: unknown, limit: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= limit;
export function parseEditorSession(raw: string | null): EditorSession | null {
  try {
    const data: unknown = JSON.parse(raw ?? "null");
    if (!data || typeof data !== "object") return null;
    const value = data as Partial<EditorSession>;
    if (value.version !== 1) return null;
    const tabs = Array.isArray(value.tabs) ? [...new Set(value.tabs.filter(positiveId))].slice(0,MAX_SESSION_TABS) : [];
    const activeId = positiveId(value.activeId) ? value.activeId : null;
    const revision = activeId !== null && positiveId(value.revision) ? value.revision : null;
    const mode = value.mode === "visual" || value.mode === "preview" ? value.mode : "write";
    const v = value.viewport;
    const viewport = revision !== null && mode === "write" && v &&
      bounded(v.start,MAX_OFFSET) && bounded(v.end,MAX_OFFSET) &&
      Number.isSafeInteger(v.start) && Number.isSafeInteger(v.end) && v.start <= v.end &&
      bounded(v.top,MAX_SCROLL) && bounded(v.left,MAX_SCROLL) &&
      (v.direction === "forward" || v.direction === "backward" || v.direction === "none")
      ? {start:v.start,end:v.end,direction:v.direction,top:v.top,left:v.left} : null;
    return {version:1,tabs,activeId,revision,mode,viewport};
  } catch { return null; }
}

/** Resolve IDs against the native list. An explicitly blank session must not
 * resurrect an older last-page preference. Recovery is handled before opening. */
export function resolveEditorSession(session: EditorSession | null, legacyId: number | null,
  availableIds: readonly number[]): {tabs:number[]; activeId:number|null} {
  const available = new Set(availableIds);
  const candidate = session ? session.activeId : legacyId;
  const activeId = candidate !== null && available.has(candidate) ? candidate : null;
  const tabs = (session?.tabs ?? []).filter(id => available.has(id));
  if (activeId !== null && !tabs.includes(activeId)) {
    if (tabs.length >= MAX_SESSION_TABS) tabs.pop();
    tabs.push(activeId);
  }
  return {tabs,activeId};
}

/** Only restore source offsets from the identical saved revision. */
export function restoreViewport(session: EditorSession | null, id: number, revision: number,
  bodyLength: number): SessionViewport | null {
  const v = session?.viewport;
  if (!v || session.activeId !== id || session.revision !== revision || v.end > bodyLength) return null;
  return {...v};
}
