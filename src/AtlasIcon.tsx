import type { ReactNode } from "react";

/** Atlas navigation and action glyphs: one 24-unit grid, one optical weight,
 * no font dependencies, external images, animation or accessible-name changes. */
const glyphs = {
  sidebarOpen: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m4-12 4 4-4 4"/></>,
  sidebarClose: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m8-12-4 4 4 4"/></>,
  split: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M6 8h3m-3 4h3m-3 4h3m6-8h3m-3 4h3"/></>,
  horizon: <><path d="M3 17h18M6 17a6 6 0 0 1 12 0M12 3v3M4 8l2 2m14-2-2 2M3 21h18"/></>,
  universe: <><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-35 12 12)"/><circle cx="12" cy="12" r="5"/><circle cx="20" cy="5" r="1.4" fill="currentColor" stroke="none"/></>,
  planet: <><circle cx="12" cy="12" r="8"/><path d="M5 9c4 3 9 3 14 0M5 15c5 2 10 1 14-2"/></>,
  moon: <><circle cx="12" cy="12" r="8"/><circle cx="9" cy="9" r="1.5"/><path d="M14 15l2-1m-5 4 1-1M15 6l1 1"/></>,
  comet: <><circle cx="18" cy="6" r="3" fill="currentColor" stroke="none"/><path d="M15 9 5 19m8-13L3 16m15-5-8 9" strokeDasharray="2 2"/><circle cx="3" cy="21" r=".8" fill="currentColor" stroke="none"/></>,
  page: <><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/></>,
  pages: <><path d="M8 3h8l4 4v12H8zM16 3v5h4M4 7v14h12M11 12h6m-6 3h6"/></>,
  notebook: <><rect x="5" y="3" width="15" height="18" rx="2"/><path d="M9 3v18M3 7h4M3 12h4M3 17h4m6-9h4m-4 4h4"/></>,
  newPage: <><path d="M5 3h8l4 4v5M13 3v5h4M5 3v18h7M17 14v8m-4-4h8"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  check: <path d="m4 12 5 5L20 6"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></>,
  settings: <><circle cx="12" cy="12" r="3.5"/><path d="m9 3 1 3 4 0 1-3 3 2-1 3 2 3 3 1-1 4-3 0-3 3v3h-4l-1-3-3-2-3 1-2-4 3-2V8L3 6l3-3 3 1Z" transform="translate(1 0) scale(.92 1)"/></>,
  refresh: <><path d="M20 10a8 8 0 0 0-14-5L3 8m0-5v5h5M4 14a8 8 0 0 0 14 5l3-3m0 5v-5h-5"/></>,
  save: <><path d="M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-8h8v8"/></>,
  undo: <path d="M8 5 3 10l5 5M3 10h10a7 7 0 0 1 7 7v2"/>,
  redo: <path d="m16 5 5 5-5 5m5-5H11a7 7 0 0 0-7 7v2"/>,
  star: <path d="m12 3 2.7 5.8 6.3.8-4.6 4.5 1.1 6.4-5.5-3-5.5 3 1.1-6.4L3 9.6l6.3-.8z"/>,
  favourite: <path fill="currentColor" d="m12 3 2.7 5.8 6.3.8-4.6 4.5 1.1 6.4-5.5-3-5.5 3 1.1-6.4L3 9.6l6.3-.8z"/>,
  tools: <><path d="m6 3 2 3-3 3-3-2a6 6 0 0 0 7 7l7 7 4-4-7-7a6 6 0 0 0-7-7z"/></>,
  focus: <><path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/><circle cx="12" cy="12" r="3"/></>,
  unfocus: <path d="M3 9h6V3m12 6h-6V3M9 21v-6H3m12 6v-6h6"/>,
  write: <><path d="m4 20 1-5L16 4l4 4L9 19zM14 6l4 4M4 22h16"/></>,
  visual: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15l5-5 4 4 3-3 6 5"/><circle cx="15" cy="8" r="1" fill="currentColor"/></>,
  preview: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></>,
  paragraph: <path d="M10 20V5h9M16 5v15M10 5H8a4 4 0 0 0 0 8h2"/>,
  heading: <path d="M5 5v14M19 5v14M5 12h14"/>,
  print: <><path d="M7 8V3h10v5M7 17H3V8h18v9h-4M7 14h10v7H7zM17 11h1"/></>,
  format: <><path d="M4 19 10 4h2l6 15M7 13h8m-11 6h3m8 0h6"/><path d="M18 4h3m-1.5-1.5v3"/></>,
  jump: <><path d="M9 8 6 5 2 9l5 5 5-5m3 7 3 3 4-4-5-5-5 5M8 16l8-8"/></>,
  move: <><path d="M3 12h17m-5-5 5 5-5 5M6 5H3v3m3 11H3v-3"/></>,
  history: <><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2M3 4v5h5"/></>,
  backup: <><path d="M4 6h16v15H4zM3 3h18v3H3zM9 11h6M12 10v7m-3-3 3 3 3-3"/></>,
  import: <><path d="M4 13v8h16v-8M12 3v12m-5-5 5 5 5-5"/></>,
  export: <><path d="M4 13v8h16v-8M12 15V3m-5 5 5-5 5 5"/></>,
  folder: <path d="M3 6h7l2 2h9v12H3z"/>,
  bold: <path d="M7 4h6a4 4 0 0 1 0 8H7m0-8v16h7a4 4 0 0 0 0-8H7" strokeWidth="2.6"/>,
  italic: <path d="M10 4h9M5 20h9m1-16L9 20"/>,
  strike: <path d="M18 6a6 6 0 0 0-11 3m0 6a6 6 0 0 0 11 1M3 12h18"/>,
  underline: <path d="M6 4v8a6 6 0 0 0 12 0V4M4 21h16"/>,
  highlight: <path d="m4 16 11-12 5 5L9 20H4zm3-3 5 5M3 22h18"/>,
  list: <><path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/></>,
  numbered: <path d="M9 6h12M9 12h12M9 18h12M3 4l1-1v5m-2 4c0-3 5-3 4 0l-4 4h4m-4 3h4l-2 2 2 1H2"/>,
  quote: <path d="M3 7h7v7l-4 4m8-11h7v7l-4 4"/>,
  checklist: <path d="m3 6 2 2 3-4m3 2h10M3 12h5v5H3zM11 14h10M3 21h5m3 0h10"/>,
  table: <path d="M3 4h18v16H3zM3 9h18M9 4v16M15 4v16M3 15h18"/>,
  symbols: <path d="M12 3 14 10l7 2-7 2-2 7-2-7-7-2 7-2zM19 3v4m-2-2h4"/>,
  appearance: <><circle cx="12" cy="12" r="5"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></>,
  personal: <><circle cx="12" cy="8" r="4"/><path d="M4 21v-3a8 8 0 0 1 16 0v3"/></>,
  accessibility: <><circle cx="12" cy="4" r="2"/><path d="M4 9h16M12 9v6m-4 6 4-6 4 6"/></>,
  keyboard: <><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h2m3 0h2m3 0h2m2 0h1M5 12h2m3 0h2m3 0h2m-10 4h10"/></>,
  shield: <><path d="m12 3 8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6z"/><path d="m8 12 3 3 5-6"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/></>,
  overview: <><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 3v18M3 12h18"/><circle cx="7.5" cy="7.5" r="1" fill="currentColor"/><circle cx="16.5" cy="16.5" r="1" fill="currentColor"/></>,
  explore: <><circle cx="12" cy="12" r="9"/><path d="m16 8-2 6-6 2 2-6z"/></>,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="3"/>,
  left: <path d="m14 5-7 7 7 7M7 12h14"/>,
  right: <path d="m10 5 7 7-7 7M17 12H3"/>,
  up: <path d="m5 10 7-7 7 7M12 3v18"/>,
  down: <path d="m5 14 7 7 7-7M12 21V3"/>,
  minus: <path d="M5 12h14"/>,
  replace: <path d="M3 7h17l-4-4m4 4-4 4M21 17H4l4-4m-4 4 4 4"/>,
  connections: <><circle cx="5" cy="6" r="3"/><circle cx="19" cy="12" r="3"/><circle cx="5" cy="18" r="3"/><path d="m8 7 8 4m-8 6 8-4"/></>,
  command: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m6 8 4 4-4 4m7 0h5"/></>,
  heart: <path d="M12 20 4 12C-1 4 8 1 12 7c4-6 13-3 8 5z"/>,
  nature: <path d="M5 20C4 8 10 3 21 3c0 10-5 16-15 16M5 20 16 9"/>,
  activities: <path d="M2 12h5l3-7 4 14 3-7h5"/>,
  math: <path d="M4 7h8m-4-4v8m6 3h7m-7 4h7M4 16l7 7m0-7-7 7"/>,
} satisfies Record<string, ReactNode>;

export type AtlasIconName = keyof typeof glyphs;

/** Decorative only: the button label or existing aria-label stays authoritative. */
export function AtlasIcon({ name }: { name: AtlasIconName }) {
  return <span className="atlas-icon" data-icon={name} aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" focusable="false">{glyphs[name]}</svg>
  </span>;
}

export const sectionIcons = {
  Horizon: "horizon", Page: "page", Connections: "connections", Workshop: "tools", "Command Centre": "command",
} as const;
export const settingsIcons = {
  personal: "personal", appearance: "appearance", writing: "write", accessibility: "accessibility", shortcuts: "keyboard", storage: "backup", privacy: "shield", about: "info",
} as const;
export const formatIcons = { Text: "format", Paragraph: "paragraph", Insert: "plus", Symbols: "symbols", History: "history", Appearance: "appearance" } as const;
export const symbolIcons = { All: "symbols", Feelings: "heart", Nature: "nature", Activities: "activities", Universe: "universe", Symbols: "symbols", Math: "math" } as const;
