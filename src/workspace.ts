/** Workspace levels control presentation only, never authorization. */
export const sections = ["Horizon", "Page", "Connections", "Workshop", "Command Centre"] as const;
export type Section = typeof sections[number];
export const levels = ["Essential", "Explorer", "Advanced"] as const;
export type WorkspaceLevel = typeof levels[number];
export const textSizes = ["100", "125", "150", "200"] as const;
export type TextSize = typeof textSizes[number];
export const textTones = ["Classic", "Warm", "Mint", "Rose"] as const;
export type TextTone = typeof textTones[number];
export interface Preferences { level: WorkspaceLevel; textSize: TextSize; nickname: string; favourites: number[]; textTone: TextTone; preserveLines: boolean; }
export const defaultPreferences: Preferences = { level: "Essential", textSize: "100", nickname: "", favourites: [], textTone: "Classic", preserveLines: false };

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
    return {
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
