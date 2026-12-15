import type { AtlasIconName } from "./AtlasIcon.tsx";
import type { Format } from "./formatMarkdown.ts";

/** Stable, serializable IDs. The registry contains metadata, never executable
 * user input; execution remains in the existing guarded editor handlers. */
type EditorAction = Format | "underline" | "highlight";
interface CommandDefinition { label: string; icon: AtlasIconName; action: EditorAction; category: "Text" | "Paragraph" | "Insert"; }
export const editorCommands = {
  bold: { label: "Bold", icon: "bold", action: "bold", category: "Text" },
  italic: { label: "Italic", icon: "italic", action: "italic", category: "Text" },
  underline: { label: "Underline", icon: "underline", action: "underline", category: "Text" },
  strike: { label: "Strikethrough", icon: "strike", action: "strike", category: "Text" },
  highlight: { label: "Highlight", icon: "highlight", action: "highlight", category: "Text" },
  list: { label: "Bullet list", icon: "list", action: "list", category: "Paragraph" },
  numbered: { label: "Numbered list", icon: "numbered", action: "numbered", category: "Paragraph" },
  quote: { label: "Quote", icon: "quote", action: "quote", category: "Paragraph" },
  checklist: { label: "Checklist", icon: "checklist", action: "checklist", category: "Paragraph" },
  table: { label: "Insert table", icon: "table", action: "table", category: "Insert" },
} as const satisfies Record<string, CommandDefinition>;
export type EditorCommandId = keyof typeof editorCommands;
export const commandIds = Object.keys(editorCommands) as EditorCommandId[];
export const toolbarPresets = {
  General: ["bold", "italic", "underline", "strike", "highlight"],
  Student: ["bold", "underline", "highlight", "numbered", "table"],
  Developer: ["strike", "list", "checklist", "table"],
  Writer: ["bold", "italic", "quote", "highlight"],
  Songwriter: ["italic", "highlight", "quote"],
  Assistant: ["bold", "highlight", "checklist", "numbered", "table"],
} as const satisfies Record<string, readonly EditorCommandId[]>;
export type ToolbarPreset = keyof typeof toolbarPresets;

/** Old or invalid preferences use defaults. An explicit empty list is valid. */
export function parseToolbar(value: unknown): EditorCommandId[] {
  if (!Array.isArray(value)) return [...toolbarPresets.General];
  return [...new Set(value.filter((id): id is EditorCommandId =>
    typeof id === "string" && Object.hasOwn(editorCommands, id)))];
}

/** Reorder only existing pins, preserving immutable preference snapshots. */
export function reorderPin(pins: readonly EditorCommandId[], id: EditorCommandId, step: -1 | 1): EditorCommandId[] {
  const result = [...pins];
  const index = result.indexOf(id), target = index + step;
  if (index < 0 || target < 0 || target >= result.length) return result;
  [result[index], result[target]] = [result[target]!, result[index]!];
  return result;
}

/** Context commands are independent of toolbar pins. Text styling needs a
 * nonempty selection; block and insertion tools can also use a caret. */
export function contextCommandIds(hasSelection: boolean): EditorCommandId[] {
  return commandIds.filter(id => hasSelection || editorCommands[id].category !== "Text");
}
