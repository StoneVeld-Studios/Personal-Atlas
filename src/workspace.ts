import { parseToolbar, type EditorCommandId } from "./editorCommands.ts";

/** Workspace levels control presentation only, never authorization. */
export const sections = ["Horizon", "Page", "Connections", "Workshop", "Command Centre"] as const;
export type Section = typeof sections[number];
export const levels = ["Essential", "Explorer", "Advanced"] as const;
export type WorkspaceLevel = typeof levels[number];
export const textSizes = ["80", "90", "95", "100", "125", "150", "200"] as const;
export type TextSize = typeof textSizes[number];
export const textTones = ["Classic", "Warm", "Mint", "Rose"] as const;
export type TextTone = typeof textTones[number];
export const themes = ["Atlas", "Midnight", "Parchment", "High contrast"] as const;
export const writingFonts = ["Original", "Sans", "Serif", "Mono", "Arial", "Georgia", "Verdana", "Courier New"] as const;
export const lineSpacings = ["Compact", "Comfortable", "Spacious"] as const;
export const pageWidths = ["Full", "Reading"] as const;
export const startupViews = ["Horizon", "Page", "Resume"] as const;
export const editorViews = ["Write", "Visual", "Preview"] as const;
export const keyboardProfiles = ["Standard", "Movement"] as const;
export type Theme = typeof themes[number];
export interface Preferences { level: WorkspaceLevel; textSize: TextSize; nickname: string; favourites: number[]; textTone: TextTone; preserveLines: boolean;
  theme: Theme; writingFont: typeof writingFonts[number]; lineSpacing: typeof lineSpacings[number];
  pageWidth: typeof pageWidths[number]; startupView: typeof startupViews[number]; editorView: typeof editorViews[number];
  keyboardProfile: typeof keyboardProfiles[number];
  toolbarPins: EditorCommandId[];
  showLineNumbers: boolean; showLineChanges: boolean; highlightCurrentLine: boolean;
  spellcheck: boolean; wordWrap: boolean; reducedMotion: boolean; largeControls: boolean; lastPageId: number | null;
}
export const defaultPreferences: Preferences = { level: "Essential", textSize: "100", nickname: "", favourites: [], textTone: "Classic", preserveLines: false,
  theme: "Atlas", writingFont: "Original", lineSpacing: "Comfortable", pageWidth: "Full",
  startupView: "Horizon", editorView: "Write", keyboardProfile: "Standard", toolbarPins: parseToolbar(undefined), showLineNumbers: false, showLineChanges: false, highlightCurrentLine: false, spellcheck: true, wordWrap: true, reducedMotion: false, largeControls: false, lastPageId: null,
};

export const levelInfo: Record<WorkspaceLevel, string> = {
  Essential: "Write and organise your pages. A calm place to start.",
  Explorer: "Explore how your ideas connect. Writing and connections.",
  Advanced: "All workspace sections, including technical tools.",
};

const navigation: Record<WorkspaceLevel, readonly Section[]> = {
  Essential: ["Horizon", "Page"],
  Explorer: ["Horizon", "Page", "Connections"],
  Advanced: sections,
};

export function availableSections(level: WorkspaceLevel): readonly Section[] {
  return navigation[level];
}

export function allowedSection(level: WorkspaceLevel, current: Section): Section {
  return navigation[level].includes(current) ? current : "Horizon";
}

/** Preferences are non-sensitive local choices; invalid data fails safely. */
export function parsePreferences(raw: string | null): Preferences {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    if (typeof value !== "object" || value === null) return { ...defaultPreferences };
    const settings = value as Partial<Preferences>;
    const choice = <T extends string>(options: readonly T[], value: unknown, fallback: T): T =>
      options.includes(value as T) ? value as T : fallback;
    return {
      theme: choice(themes, settings.theme, defaultPreferences.theme),
      writingFont: choice(writingFonts, settings.writingFont, defaultPreferences.writingFont),
      lineSpacing: choice(lineSpacings, settings.lineSpacing, defaultPreferences.lineSpacing),
      pageWidth: choice(pageWidths, settings.pageWidth, defaultPreferences.pageWidth),
      startupView: choice(startupViews, settings.startupView, defaultPreferences.startupView),
      editorView: choice(editorViews, settings.editorView, defaultPreferences.editorView),
      keyboardProfile: choice(keyboardProfiles, settings.keyboardProfile, defaultPreferences.keyboardProfile),
      toolbarPins: parseToolbar(settings.toolbarPins),
      showLineNumbers: settings.showLineNumbers === true,
      showLineChanges: settings.showLineChanges === true,
      highlightCurrentLine: settings.highlightCurrentLine === true,
      spellcheck: settings.spellcheck !== false,
      wordWrap: settings.wordWrap !== false,
      reducedMotion: settings.reducedMotion === true,
      largeControls: settings.largeControls === true,
      lastPageId: typeof settings.lastPageId === "number" && Number.isSafeInteger(settings.lastPageId) && settings.lastPageId > 0 ? settings.lastPageId : null,
      level: levels.includes(settings.level as WorkspaceLevel) ? settings.level! : defaultPreferences.level,
      nickname: typeof settings.nickname === "string" ? settings.nickname.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 48) : "",
      favourites: Array.isArray(settings.favourites) ? [...new Set(settings.favourites.filter(id => Number.isSafeInteger(id) && id > 0))] : [],
      textTone: textTones.includes(settings.textTone as TextTone) ? settings.textTone! : "Classic",
      preserveLines: settings.preserveLines === true,
      textSize: textSizes.includes(settings.textSize as TextSize) ? settings.textSize! : defaultPreferences.textSize,
    };
  } catch {
    return { ...defaultPreferences };
  }
}

/** Reset display and workflow settings, not identity, favourites or last-page metadata. */
export function resetPreferences(previous: Preferences): Preferences {
  return { ...defaultPreferences, nickname: previous.nickname, favourites: previous.favourites, lastPageId: previous.lastPageId };
}
