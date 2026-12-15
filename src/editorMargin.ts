/** Logical source lines, independent of visual word wrapping. */
export function sourceLines(body: string): string[] {
  return body.split(/\r\n|\r|\n/);
}

export function cursorPosition(body: string, offset: number): { line: number; column: number } {
  const safe = Number.isFinite(offset) ? Math.max(0, Math.min(body.length, Math.trunc(offset))) : 0;
  const lines = sourceLines(body.slice(0, safe));
  // Columns use Unicode code points, not pixels or UTF-16 surrogate halves.
  return { line: lines.length, column: Array.from(lines.at(-1) ?? "").length + 1 };
}

export interface LineComparison {
  /** Current line -> matching baseline line; null is new or changed. */
  matches: (number | null)[];
  deleted: number;
}

/** Exact, bounded line comparison. Common ends are trimmed before LCS.
 * For large unmatched regions report unavailable instead of guessing. */
export function compareLines(baseline: readonly string[], current: readonly string[]): LineComparison | null {
  const matches: (number | null)[] = Array(current.length).fill(null);
  let prefix = 0;
  while (prefix < baseline.length && prefix < current.length && baseline[prefix] === current[prefix]) {
    matches[prefix] = prefix; prefix++;
  }
  let aEnd = baseline.length, bEnd = current.length;
  while (aEnd > prefix && bEnd > prefix && baseline[aEnd-1] === current[bEnd-1]) {
    matches[--bEnd] = --aEnd;
  }
  const n = aEnd-prefix, m = bEnd-prefix;
  if (n === 0 || m === 0) return { matches, deleted: n };
  if ((n+1)*(m+1) > 250000) return null;
  const stride = m+1;
  const dp = new Uint32Array((n+1)*stride);
  for (let i=n-1;i>=0;i--) for (let j=m-1;j>=0;j--) {
    dp[i*stride+j] = baseline[prefix+i] === current[prefix+j]
      ? 1+dp[(i+1)*stride+j+1]!
      : Math.max(dp[(i+1)*stride+j]!,dp[i*stride+j+1]!);
  }
  let i=0,j=0,matched=0;
  while(i<n && j<m) {
    if (baseline[prefix+i] === current[prefix+j]) { matches[prefix+j]=prefix+i; i++;j++;matched++; }
    else if (dp[(i+1)*stride+j]! >= dp[i*stride+j+1]!) i++;
    else j++;
  }
  return { matches, deleted:n-matched };
}

export type LineState = "unchanged" | "unsaved" | "saved";
export function revisionLineStates(body: string, saved: string, previousSave: string | null) {
  const lines=sourceLines(body), baseline=sourceLines(saved);
  const draft=compareLines(saved === "" && body !== "" ? [] : baseline,lines);
  const committed=previousSave===null ? null : compareLines(previousSave === "" && saved !== "" ? [] : sourceLines(previousSave),baseline);
  const states: LineState[] | null = draft ? draft.matches.map(index =>
    index===null ? "unsaved" : committed?.matches[index]===null ? "saved" : "unchanged") : null;
  return { states, removed: draft?.deleted ?? null, savedComparisonAvailable: previousSave===null || committed!==null };
}

/** Visible portion of a logical row in the textarea's padding box.
 * A wrapped row needs a different layout measurement and is not guessed. */
export function currentLineBand(line: number, lineHeight: number, paddingTop: number,
  scrollTop: number, viewportHeight: number): { top: number; height: number } {
  if (![line,lineHeight,paddingTop,scrollTop,viewportHeight].every(Number.isFinite) ||
      line < 1 || lineHeight <= 0 || viewportHeight <= 0) return {top:0,height:0};
  const start = paddingTop + (line-1)*lineHeight - scrollTop;
  const top = Math.max(0, Math.min(viewportHeight,start));
  const end = Math.max(top, Math.min(viewportHeight,start+lineHeight));
  return {top,height:end-top};
}
