/** Bounded in-memory body history for the active document. Saves retain it; document navigation resets it. */
export interface EditHistory { past: string[]; present: string; future: string[]; }
const MAX_ENTRIES = 80;
const MAX_CHARS = 4_000_000;
function bounded(values: string[]): string[] {
  let chars = 0;
  const retained: string[] = [];
  for (let index = values.length - 1; index >= 0 && retained.length < MAX_ENTRIES; index--) {
    const value = values[index]!;
    if (retained.length && chars + value.length > MAX_CHARS) break;
    retained.unshift(value);
    chars += value.length;
  }
  return retained;
}
export const newHistory = (present: string): EditHistory => ({ past: [], present, future: [] });
export function recordEdit(history: EditHistory, present: string): EditHistory {
  return present === history.present ? history : { past: bounded([...history.past, history.present]), present, future: [] };
}
export function undoEdit(history: EditHistory): EditHistory {
  if (!history.past.length) return history;
  return { past: history.past.slice(0, -1), present: history.past.at(-1)!, future: [...history.future, history.present] };
}
export function redoEdit(history: EditHistory): EditHistory {
  if (!history.future.length) return history;
  return { past: bounded([...history.past, history.present]), present: history.future.at(-1)!, future: history.future.slice(0, -1) };
}
