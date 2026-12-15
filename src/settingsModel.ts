import { levels, themes, textSizes, textTones, writingFonts, lineSpacings, pageWidths, startupViews, editorViews } from "./workspace.ts";

interface SettingItem {
  id: string;
  label: string;
  keywords?: readonly string[];
}
interface SettingGroup {
  id: string;
  name: string;
  items: readonly SettingItem[];
}

/** A single catalogue powers navigation and literal, local settings search. */
export const settingGroups = [
  { id: "personal", name: "Personalization", items: [
    { id: "nickname", label: "Workspace name", keywords: ["nickname", "universe", "identity", "personal space"] },
    { id: "level", label: "Workspace level", keywords: levels },
    { id: "startupView", label: "Open after Gateway", keywords: [...startupViews, "startup", "last page", "resume"] },
  ] },
  { id: "appearance", name: "Appearance", items: [
    { id: "theme", label: "Theme", keywords: [...themes, "dark", "light", "contrast", "colour", "color"] },
    { id: "textTone", label: "Page text colour", keywords: [...textTones, "color", "ink"] },
  ] },
  { id: "writing", name: "Writing & editing", items: [
    { id: "showLineNumbers", label: "Show line numbers", keywords: ["margin", "gutter", "logical lines"] },
    { id: "highlightCurrentLine", label: "Highlight current line", keywords: ["caret", "cursor", "active line", "background"] },
    { id: "showLineChanges", label: "Show line changes", keywords: ["margin", "revision", "saved", "unsaved", "gutter"] },
    { id: "toolbarPins", label: "Customize toolbar", keywords: ["pin", "command", "workflow", "preset", "icons", "reorder"] },
    { id: "writingFont", label: "Writing font", keywords: [...writingFonts, "font family", "typeface"] },
    { id: "lineSpacing", label: "Line spacing", keywords: lineSpacings },
    { id: "pageWidth", label: "Page width", keywords: [...pageWidths, "readable line length"] },
    { id: "editorView", label: "Default page view", keywords: [...editorViews, "editor mode", "markdown"] },
    { id: "spellcheck", label: "Spellcheck", keywords: ["spelling", "dictionary", "system"] },
    { id: "preserveLines", label: "Keep line breaks in Preview", keywords: ["lyrics", "poetry", "verse"] },
  ] },
  { id: "accessibility", name: "Accessibility", items: [
    { id: "textSize", label: "Workspace text size", keywords: [...textSizes.map(size => size + "%"), "zoom", "scale", "font size", "appearance"] },
    { id: "reducedMotion", label: "Reduce motion", keywords: ["animation", "transition"] },
    { id: "largeControls", label: "Larger controls", keywords: ["buttons", "touch targets", "size"] },
    { id: "contrastHelp", label: "High contrast", keywords: ["theme", "visibility"] },
  ] },
  { id: "shortcuts", name: "Keyboard shortcuts", items: [
    { id: "keyboardProfile", label: "Keyboard profile", keywords: ["standard", "movement", "move selection", "ctrl+shift+arrow"] },
    { id: "shortcuts", label: "Keyboard controls", keywords: ["save", "find", "replace", "undo", "redo", "focus", "ctrl+s", "ctrl+p", "ctrl+f", "escape"] },
  ] },
  { id: "storage", name: "Storage & recovery", items: [
    { id: "storage", label: "Backups and recovery", keywords: ["save", "draft", "revision", "history", "export", "markdown", "local", "restore"] },
  ] },
  { id: "privacy", name: "Privacy & security", items: [
    { id: "privacy", label: "Local storage and privacy", keywords: ["account", "offline", "html", "permissions", "security", "diagnostics", "input trace", "stability"] },
  ] },
  { id: "about", name: "About Atlas", items: [
    { id: "version", label: "Application version", keywords: ["version", "mission", "about"] },
    { id: "reset", label: "Reset preferences", keywords: ["restore defaults", "reset settings"] },
  ] },
] as const satisfies readonly SettingGroup[];

export type SettingGroupId = typeof settingGroups[number]["id"];
export type SettingItemId = typeof settingGroups[number]["items"][number]["id"];

function normalized(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

/** Match every keyword against group name, option label or aliases, without regex. */
export function searchSettings(query: string): { id: SettingGroupId; name: string; items: SettingItem[] }[] {
  const words = normalized(query).split(/\s+/).filter(Boolean);
  return settingGroups.flatMap(group => {
    const items = (group.items as readonly SettingItem[]).filter(item => {
      const haystack = normalized([group.name, item.label, ...(item.keywords ?? [])].join(" "));
      return words.every(word => haystack.includes(word));
    });
    return items.length ? [{ id: group.id, name: group.name, items }] : [];
  });
}
