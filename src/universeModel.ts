import type { DocumentSummary } from "./documents";
import type { HorizonSnapshot } from "./horizonModel";

export const WORLDS_PER_SECTOR = 6;
export const MOONS_PER_VIEW = 12;
export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = 560;
export type WorldId = number | "loose";
export interface World {
  id: WorldId;
  name: string;
  pages: DocumentSummary[];
}
export interface Point { x: number; y: number; }

/** Project saved metadata only. Stable ID ordering avoids reshuffling on edits. */
export function buildUniverse(snapshot: HorizonSnapshot): World[] {
  const worlds: World[] = [...snapshot.notebooks].sort((a, b) => a.id - b.id)
    .map(notebook => ({ id: notebook.id, name: notebook.name, pages: [] }));
  const lookup = new Map(worlds.map(world => [world.id, world]));
  const loose: World = { id: "loose", name: "Loose pages", pages: [] };
  for (const page of [...snapshot.pages].sort((a, b) => a.id - b.id)) {
    (lookup.get(page.notebookId ?? "loose") ?? loose).pages.push(page);
  }
  if (loose.pages.length) worlds.push(loose);
  return worlds;
}

export function locateWorld(worlds: readonly World[], id: WorldId): number {
  return Math.floor(worlds.findIndex(world => world.id === id) / WORLDS_PER_SECTOR);
}

export function worldPosition(index: number, count: number): Point {
  const columns = Math.min(count, 3);
  const rows = Math.ceil(count / columns);
  const row = Math.floor(index / columns);
  const rowCount = Math.min(columns, count - row * columns);
  // Small deterministic offsets keep the map organic without sacrificing separation.
  const driftX = count > 1 ? (seededNoise(index * 7 + 30) - .5) * 38 : 0;
  const driftY = count > 1 ? (seededNoise(index * 7 + 31) - .5) * 38 : 0;
  return { x: MAP_WIDTH * (index % columns + 1) / (rowCount + 1) + driftX,
    y: MAP_HEIGHT * (row + 1) / (rows + 1) + driftY };
}

/** Elliptical orbit with separated lanes; phase is deliberately slow. */
export function moonPosition(index: number, count: number, seconds: number): Point & { depth: number } {
  const inner = Math.min(count, 6);
  const outer = index >= inner;
  const laneCount = outer ? count - inner : inner;
  const angle = (index - (outer ? inner : 0)) * 2 * Math.PI / laneCount
    + (outer ? .7 : .25) + seconds * (outer ? .021 : .035);
  const radius = outer ? 107 : 77;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * .62,
    depth: Math.sin(angle) };
}

export interface UniverseMatch { world: World; page?: DocumentSummary; }

/** Every saved title and notebook is reachable regardless of sector or orbit page. */
export function searchUniverse(worlds: readonly World[], query: string): UniverseMatch[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [];
  return worlds.flatMap(world => {
    const matches: UniverseMatch[] = [];
    const matchingWorld = world.name.toLocaleLowerCase().includes(needle);
    if (matchingWorld) matches.push({ world });
    for (const page of world.pages) {
      if (matchingWorld || page.title.toLocaleLowerCase().includes(needle)) matches.push({ world, page });
    }
    return matches;
  });
}

/** Procedural visual variation is stable and never changes stored metadata. */
export function seededNoise(seed: number): number {
  const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return n - Math.floor(n);
}
