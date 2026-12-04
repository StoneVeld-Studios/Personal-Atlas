/** Small, offline first-party catalogue of plain Unicode text. */
export interface SymbolEntry { character: string; name: string; category: string; alsoUniverse?: true; }
export const symbols: readonly SymbolEntry[] = [
  { character: "😀", name: "Happy face smile", category: "Feelings" },
  { character: "😂", name: "Laughing tears", category: "Feelings" },
  { character: "😊", name: "Smiling face", category: "Feelings" },
  { character: "🤔", name: "Thinking", category: "Feelings" },
  { character: "😢", name: "Sad crying", category: "Feelings" },
  { character: "❤️", name: "Red heart love", category: "Feelings" },
  { character: "💛", name: "Yellow heart", category: "Feelings" },
  { character: "💚", name: "Green heart", category: "Feelings" },
  { character: "👍", name: "Thumbs up", category: "Feelings" },
  { character: "🦾", name: "Mechanical arm strength", category: "Feelings" },
  { character: "🌞", name: "Sun sunshine light", category: "Nature", alsoUniverse: true },
  { character: "🌙", name: "Moon night", category: "Nature", alsoUniverse: true },
  { character: "⭐", name: "Star", category: "Nature", alsoUniverse: true },
  { character: "✨", name: "Sparkles magic light", category: "Nature", alsoUniverse: true },
  { character: "🌍", name: "Earth world globe", category: "Nature", alsoUniverse: true },
  { character: "🌈", name: "Rainbow", category: "Nature" },
  { character: "🌳", name: "Tree", category: "Nature" },
  { character: "🌱", name: "Seedling plant growth", category: "Nature" },
  { character: "🌻", name: "Sunflower flower", category: "Nature" },
  { character: "🔥", name: "Fire flame", category: "Nature" },
  { character: "💧", name: "Water droplet", category: "Nature" },
  { character: "💨", name: "Wind air", category: "Nature" },
  { character: "🦊", name: "Fox", category: "Nature" },
  { character: "🦉", name: "Owl", category: "Nature" },
  { character: "🐕", name: "Dog", category: "Nature" },
  { character: "🐈", name: "Cat", category: "Nature" },
  { character: "📖", name: "Book reading", category: "Activities" },
  { character: "📝", name: "Note writing", category: "Activities" },
  { character: "✏️", name: "Pencil edit write", category: "Activities" },
  { character: "🎨", name: "Paint art palette", category: "Activities" },
  { character: "💡", name: "Idea light bulb", category: "Activities" },
  { character: "🚀", name: "Rocket space spaceship launch", category: "Activities", alsoUniverse: true },
  { character: "🎵", name: "Music note", category: "Activities" },
  { character: "🏆", name: "Trophy achievement", category: "Activities" },
  { character: "💾", name: "Save disk floppy backup", category: "Activities" },
  { character: "📄", name: "File page document", category: "Activities" },
  { character: "📁", name: "Folder directory", category: "Activities" },
  { character: "📂", name: "Open folder directory", category: "Activities" },
  { character: "📌", name: "Pin bookmark reminder", category: "Activities" },
  { character: "🔖", name: "Bookmark label", category: "Activities" },
  { character: "🔗", name: "Link connection chain", category: "Activities" },
  { character: "🔍", name: "Find search magnifying glass", category: "Activities" },
  { character: "🛠️", name: "Tools build repair", category: "Activities" },
  { character: "✅", name: "Done complete success check", category: "Symbols" },
  { character: "☄️", name: "Comet loose page", category: "Universe" },
  { character: "🪐", name: "Saturn ringed planet notebook", category: "Universe" },
  { character: "🌕", name: "Full moon lunar page", category: "Universe" },
  { character: "🌑", name: "New moon lunar", category: "Universe" },
  { character: "🌌", name: "Galaxy universe milky way", category: "Universe" },
  { character: "🌠", name: "Shooting star meteor", category: "Universe" },
  { character: "🛸", name: "Spaceship flying saucer UFO spacecraft", category: "Universe" },
  { character: "🛰️", name: "Satellite orbit spacecraft", category: "Universe" },
  { character: "🔭", name: "Telescope astronomy explore", category: "Universe" },
  { character: "✓", name: "Check tick", category: "Symbols" },
  { character: "✗", name: "Cross incorrect", category: "Symbols" },
  { character: "☐", name: "Empty checkbox", category: "Symbols" },
  { character: "☑", name: "Checked checkbox", category: "Symbols" },
  { character: "→", name: "Right arrow", category: "Symbols" },
  { character: "←", name: "Left arrow", category: "Symbols" },
  { character: "↑", name: "Up arrow", category: "Symbols" },
  { character: "↓", name: "Down arrow", category: "Symbols" },
  { character: "•", name: "Bullet point", category: "Symbols" },
  { character: "—", name: "Em dash", category: "Symbols" },
  { character: "…", name: "Ellipsis", category: "Symbols" },
  { character: "©", name: "Copyright", category: "Symbols" },
  { character: "°", name: "Degree", category: "Math" },
  { character: "±", name: "Plus minus", category: "Math" },
  { character: "×", name: "Multiply times", category: "Math" },
  { character: "÷", name: "Divide", category: "Math" },
  { character: "≈", name: "Approximately equal", category: "Math" },
  { character: "≠", name: "Not equal", category: "Math" },
  { character: "π", name: "Pi", category: "Math" },
  { character: "∞", name: "Infinity", category: "Math" },
  { character: "√", name: "Square root", category: "Math" },
  { character: "²", name: "Squared superscript two", category: "Math" },
];
export const symbolCategories = ["All", "Feelings", "Nature", "Activities", "Universe", "Symbols", "Math"] as const;
export type SymbolCategory = typeof symbolCategories[number];

export function searchSymbols(query: string, category: SymbolCategory): SymbolEntry[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return symbols.filter(entry => (category === "All" || entry.category === category || (category === "Universe" && entry.alsoUniverse)) &&
    terms.every(term => `${entry.name} ${entry.character}`.toLowerCase().includes(term)));
}

/** Insert after the selected text, retaining the original selection contents. */
export function insertSymbol(body: string, offset: number, character: string): { body: string; cursor: number } {
  let cursor = Math.max(0, Math.min(body.length, Number.isFinite(offset) ? Math.trunc(offset) : body.length));
  // Textarea positions use UTF-16 offsets. Do not split a surrogate pair.
  if (cursor > 0 && cursor < body.length && /[\uD800-\uDBFF]/.test(body.charAt(cursor - 1)) &&
      /[\uDC00-\uDFFF]/.test(body.charAt(cursor))) cursor += 1;
  return { body: body.slice(0, cursor) + character + body.slice(cursor), cursor: cursor + character.length };
}
