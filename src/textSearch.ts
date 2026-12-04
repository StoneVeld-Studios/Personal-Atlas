/** Literal, case-sensitive search with wraparound. Replacements never interpret $ or regex. */
export function findText(body: string, query: string, from: number): number {
  if (!query) return -1;
  const next = body.indexOf(query, Math.min(body.length, Math.max(0, from)));
  return next < 0 ? body.indexOf(query) : next;
}
export function replaceText(body: string, query: string, replacement: string, start: number, all = false) {
  if (!query) return { body, count: 0, end: start };
  if (all) {
    const parts = body.split(query);
    return { body: parts.join(replacement), count: parts.length - 1, end: 0 };
  }
  const index = findText(body, query, start);
  return index < 0 ? { body, count: 0, end: start } : {
    body: body.slice(0, index) + replacement + body.slice(index + query.length), count: 1, end: index + replacement.length,
  };
}

/** Extract a bounded source-text excerpt for a matching saved page. */
export function matchExcerpt(body: string, query: string) {
  const needle = query.trim();
  if (!needle) return null;
  // RegExp escaping makes user input literal; the match index is in source UTF-16.
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(escaped, "iu").exec(body);
  if (!match) return null;
  const start = Math.max(0, match.index - 40);
  const end = Math.min(body.length, match.index + match[0].length + 55);
  return { before: (start ? "…" : "") + body.slice(start, match.index), match: match[0],
    after: body.slice(match.index + match[0].length, end) + (end < body.length ? "…" : "") };
}

/** Report the literal occurrence in the same non-overlapping order as Next. */
export function matchPosition(body: string, query: string, selected: number): string {
  if (!query || selected < 0) return "No matching text.";
  let count = 0;
  let ordinal = 0;
  let cursor = 0;
  while (cursor <= body.length) {
    const index = body.indexOf(query, cursor);
    if (index < 0) break;
    count++;
    if (index === selected) ordinal = count;
    cursor = index + query.length;
  }
  return ordinal ? `Match ${ordinal} of ${count}.` : "Match selected.";
}
