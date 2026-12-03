/** Workspace levels control presentation only, never authorization. */
export const sections = ["Horizon", "Page", "Connections", "Workshop", "Command Centre"] as const;
export type Section = typeof sections[number];
export const levels = ["Essential", "Explorer", "Advanced"] as const;
export type WorkspaceLevel = typeof levels[number];
export const textSizes = ["100", "125", "150", "200"] as const;
export type TextSize = typeof textSizes[number];
export interface Preferences { level: WorkspaceLevel; textSize: TextSize; }
export const defaultPreferences: Preferences = { level: "Essential", textSize: "100" };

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
      textSize: textSizes.includes(settings.textSize as TextSize) ? settings.textSize! : defaultPreferences.textSize,
    };
  } catch {
    return { ...defaultPreferences };
  }
}
