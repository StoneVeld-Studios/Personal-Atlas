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
  regionId: number | null;
  pages: DocumentSummary[];
}
export interface Point { x: number; y: number; }

/** Project saved metadata only. Stable ID ordering avoids reshuffling on edits. */
export function buildUniverse(snapshot: HorizonSnapshot): World[] {
  const worlds: World[] = [...snapshot.notebooks].sort((a, b) => a.id - b.id)
    .map(notebook => ({ id: notebook.id, name: notebook.name, regionId: notebook.regionId ?? null, pages: [] }));
  const lookup = new Map(worlds.map(world => [world.id, world]));
  const loose: World = { id: "loose", name: "Loose pages", regionId: null, pages: [] };
  for (const page of [...snapshot.pages].sort((a, b) => a.id - b.id)) {
    (lookup.get(page.notebookId ?? "loose") ?? loose).pages.push(page);
  }
  if (loose.pages.length) worlds.push(loose);
  return worlds;
}

export type RegionFilter = "all" | "unassigned" | number;

/** Regions are a view filter only; loose pages remain reachable independently. */
export function filterWorlds(worlds: readonly World[], region: RegionFilter): World[] {
  if (region === "all") return [...worlds];
  return worlds.filter(world => world.regionId === (region === "unassigned" ? null : region));
}

/** Global search can travel to a destination outside the current region. */
export function destinationRegion(current: RegionFilter, destination: World): RegionFilter {
  if (current === "all" || filterWorlds([destination], current).length) return current;
  return destination.regionId ?? "unassigned";
}

/** Place assigned planets together, with unassigned planets and comets last.
 * The input and its stored metadata remain untouched. */
export function groupWorldsForMap(worlds: readonly World[]): World[] {
  return [...worlds].sort((a, b) => {
    if (a.regionId === b.regionId) return 0;
    if (a.regionId === null) return 1;
    if (b.regionId === null) return -1;
    return a.regionId - b.regionId;
  });
}

export interface RegionBand {
  regionId: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Shared scene/camera coordinates. Region outlines are kept on individual rows
 * so interleaved destinations or a sector break can never enclose other regions.
 * A region-free workspace retains its original organic geometry. */
export function sectorLayout(worlds: readonly World[], showRegions: boolean) {
  const grouped = showRegions && worlds.some(world => world.regionId !== null);
  const columns = Math.min(worlds.length, 3);
  const rows = Math.ceil(worlds.length / Math.max(1, columns));
  const positions = worlds.map((_, index) => {
    if (!grouped) return worldPosition(index, worlds.length);
    const row = Math.floor(index / columns);
    const rowCount = Math.min(columns, worlds.length - row * columns);
    return {
      x: MAP_WIDTH * (index % columns + 1) / (rowCount + 1),
      y: rows === 1 ? MAP_HEIGHT / 2 : 155 + row * 235,
    };
  });
  const bands: RegionBand[] = [];
  if (grouped) worlds.forEach((world, index) => {
    if (world.regionId === null) return;
    const pos = positions[index]!;
    const previous = bands.at(-1);
    const sameRow = index % columns !== 0;
    if (sameRow && previous && worlds[index - 1]?.regionId === world.regionId) {
      previous.width = pos.x + 114 - previous.x;
    } else {
      bands.push({ regionId: world.regionId, x: pos.x - 114, y: pos.y - 100, width: 228, height: 215 });
    }
  });
  return { positions, bands };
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

/** Loose pages drift across an unoccupied patch of space, never around a fake planet.
 * A stable ID controls variation; time and visit phase only change presentation. */
export function cometPosition(id: number, index: number, count: number, seconds: number, visit = 0): Point & { depth: number; angle: number } {
  const columns = Math.max(1, Math.min(count, 3));
  const rows = Math.ceil(count / columns);
  const row = Math.floor(index / columns);
  const rowCount = Math.min(columns, count - row * columns);
  const x = (index % columns - (rowCount - 1) / 2) * 65;
  const y = (row - (rows - 1) / 2) * 39;
  const phase = seconds * .032 + seededNoise(id * 13) * Math.PI * 2 + visit * 1.15;
  const direction = -34 + seededNoise(id * 17 + 2) * 68;
  return {
    x: x + Math.sin(phase) * 8,
    y: y + Math.cos(phase) * 6,
    depth: Math.sin(phase),
    angle: direction,
  };
}

/** Fixed seed: the same dust plume is retained across animation and reload. */
export function cometDust(id: number) {
  const length = 48 + seededNoise(id * 19) * 24;
  const curve = (seededNoise(id * 19 + 1) - .5) * 27;
  const particles = Array.from({ length: 36 }, (_, index) => {
    const seed = id * 211 + index * 7;
    const t = seededNoise(seed);
    return {
      x: -length * t,
      y: curve * t * t + (seededNoise(seed + 1) - .5) * (3 + 20 * t),
      radius: .3 + seededNoise(seed + 2) * .85,
      opacity: (.2 + seededNoise(seed + 3) * .64) * (1 - t * .85),
    };
  });
  return { length, curve, particles };
}

export interface UniverseCamera extends Point { zoom: number; }

/** A modest deterministic phase on entry. Reduced motion starts at rest.
 * The scene retains its phase during pauses rather than catching up on resume. */
export function initialOrbitTime(visit: number, still: boolean): number {
  return still || !Number.isSafeInteger(visit) || visit < 0 ? 0 : visit * 2.5;
}

export function advanceOrbitTime(seconds: number, elapsedMs: number, running: boolean): number {
  if (!running || !Number.isFinite(elapsedMs) || elapsedMs <= 0) return seconds;
  // Background tabs, suspended laptops and delayed frames must not jump.
  return seconds + Math.min(elapsedMs, 200) / 1000;
}

export function moveUniverseCamera(camera: UniverseCamera, dx: number, dy: number, zoomDelta = 0): UniverseCamera {
  const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
  return { x: clamp(camera.x + dx, 0, MAP_WIDTH), y: clamp(camera.y + dy, 0, MAP_HEIGHT),
    zoom: clamp(camera.zoom + zoomDelta, .8, 3) };
}

/** Frame the participating worlds, including their orbital lanes and labels.
 * This changes presentation only; it never widens the region or sector. */
export function fitUniverseWorlds(points: readonly Point[]): UniverseCamera | null {
  if (!points.length || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const point of points) {
    left = Math.min(left, point.x - 155); right = Math.max(right, point.x + 155);
    top = Math.min(top, point.y - 110); bottom = Math.max(bottom, point.y + 125);
  }
  const zoom = Math.max(.8, Math.min(2.05, (MAP_WIDTH - 40)/(right-left), (MAP_HEIGHT - 55)/(bottom-top)));
  return { x: (left+right)/2, y: (top+bottom)/2, zoom };
}
