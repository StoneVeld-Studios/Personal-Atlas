/** Opt-in, bounded input diagnostics. Never capture event targets, text, key
 * values, selection offsets, paths, page IDs or document data. No network. */
export const TRACE_KEY = "atlas.input-trace.v1";
export const TRACE_LIMIT = 256;
const CODES = ["start", "stop", "heartbeat", "frame", "pagehide", "pointerdown", "pointerup", "pointercancel",
  "mousedown", "mouseup", "click", "focusin", "focusout", "selectionchange", "escape", "tab", "enter",
  "format.mouse-down", "format.enter", "format.selection-read", "format.queued", "format.committed",
  "universe.route.inspector", "universe.route.map", "universe.travel.enter", "universe.travel.queued", "universe.selection.committed",
  "universe.routes.request", "universe.routes.resolved", "universe.routes.failed"] as const;
export type TraceCode = typeof CODES[number];
export interface TraceEntry { readonly ms: number; readonly event: TraceCode }
const known = new Set<string>(CODES);
type TraceStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Read only a validated fixed-schema trace, including when storage is damaged. */
export function parseTrace(raw: string | null): TraceEntry[] {
  if (!raw || raw.length > 32768) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length > TRACE_LIMIT) return [];
    let previous = -1;
    const result: TraceEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object" || Object.keys(item).length !== 2 ||
          !Number.isSafeInteger(item.ms) || item.ms < 0 || item.ms < previous ||
          typeof item.event !== "string" || !known.has(item.event)) return [];
      previous = item.ms;
      result.push({ ms: item.ms, event: item.event });
    }
    return result;
  } catch { return []; }
}

/** One review session; persisted batches survive a normal restart when
 * storage succeeds. A hang can lose the most recent unflushed events. */
export class InputTrace {
  private entries: TraceEntry[] = [];
  private origin = 0;
  private active = false;
  private error = false;
  private readonly storage: TraceStorage;
  private readonly now: () => number;
  constructor(storage: TraceStorage, now: () => number) {
    this.storage = storage; this.now = now;
  }
  get recording() { return this.active; }
  get persistenceFailed() { return this.error; }
  start(): boolean {
    if (this.active) return true;
    this.origin = this.now(); this.entries = []; this.active = true; this.error = false;
    this.mark("start");
    if (!this.flush()) { this.active = false; return false; }
    return true;
  }
  mark(event: TraceCode): void {
    if (!this.active || !known.has(event)) return;
    const ms = Math.max(this.entries.at(-1)?.ms ?? 0, Math.round(this.now() - this.origin));
    this.entries.push({ ms, event });
    if (this.entries.length > TRACE_LIMIT) this.entries.shift();
  }
  flush(): boolean {
    try { this.storage.setItem(TRACE_KEY, JSON.stringify(this.entries)); this.error = false; return true; }
    catch { this.error = true; return false; }
  }
  stop(): void {
    if (!this.active) return;
    this.mark("stop"); this.flush(); this.active = false;
  }
  read(): TraceEntry[] {
    if (this.active || this.error && this.entries.length) return this.entries.map(entry => ({ ...entry }));
    try { return parseTrace(this.storage.getItem(TRACE_KEY)); }
    catch { this.error = true; return []; }
  }
  clear(): boolean {
    if (this.active) return false;
    try { this.storage.removeItem(TRACE_KEY); this.entries = []; this.error = false; return true; }
    catch { this.error = true; return false; }
  }
}

let instance: InputTrace | undefined;
let detach: (() => void) | undefined;
function recorder(): InputTrace {
  // Accessing localStorage can itself throw; expose failure to the caller.
  return instance ??= new InputTrace(window.localStorage, () => performance.now());
}
export function traceMark(code: TraceCode, checkpoint = false): void {
  if (!instance?.recording) return;
  instance.mark(code);
  // Critical boundaries are flushed before a possible event-loop stall.
  if (checkpoint) instance.flush();
}

/** Only diagnostic controls can start a session; never auto-resume after boot. */
export function startInputTrace(): boolean {
  try {
    const trace = recorder();
    if (trace.recording) return true;
    if (!trace.start()) return false;
    const cleanups: (() => void)[] = [];
    detach = () => { for (const cleanup of cleanups) cleanup(); };
    const names = ["pointerdown", "pointerup", "pointercancel", "mousedown", "mouseup", "click",
      "focusin", "focusout", "selectionchange"] as const;
    for (const name of names) {
      const listener = () => trace.mark(name);
      document.addEventListener(name, listener, { capture: true, passive: true });
      cleanups.push(() => document.removeEventListener(name, listener, true));
    }
    const keyboard = (e: KeyboardEvent) => {
      if (e.key === "Escape") trace.mark("escape");
      else if (e.key === "Tab") trace.mark("tab");
      else if (e.key === "Enter") trace.mark("enter");
    };
    document.addEventListener("keydown", keyboard, { capture: true, passive: true });
    cleanups.push(() => document.removeEventListener("keydown", keyboard, true));
    // A frame callback is evidence of a responsive frame scheduler, not
    // proof of presentation by the GPU/compositor. Never queue more than one.
    let frame: number | null = null;
    const timer = window.setInterval(() => {
      trace.mark("heartbeat"); trace.flush();
      if (frame === null) frame = window.requestAnimationFrame(() => {
        frame = null; trace.mark("frame");
      });
    }, 1000);
    cleanups.push(() => {
      window.clearInterval(timer);
      if (frame !== null) window.cancelAnimationFrame(frame);
    });
    const hide = () => { trace.mark("pagehide"); trace.flush(); };
    window.addEventListener("pagehide", hide);
    cleanups.push(() => window.removeEventListener("pagehide", hide));
    return true;
  } catch { stopInputTrace(); return false; }
}
export function stopInputTrace(): void { detach?.(); detach = undefined; instance?.stop(); }
export function clearInputTrace(): boolean { try { return recorder().clear(); } catch { return false; } }
export function inputTraceSnapshot(): { recording: boolean; failed: boolean; entries: TraceEntry[] } {
  try { const trace = recorder(); const entries = trace.read(); return { recording: trace.recording, failed: trace.persistenceFailed, entries }; }
  catch { return { recording: false, failed: true, entries: [] }; }
}
