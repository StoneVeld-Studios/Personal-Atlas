import { pageFacts } from "./connectionsModel.ts";
import type { DocumentSummary } from "./documents";
import { MOONS_PER_VIEW, destinationRegion, locateWorld, groupWorldsForMap, filterWorlds, type RegionFilter, type Point, type World, type WorldId } from "./universeModel.ts";

export const OVERVIEW_MOONS = 6;
export type JumpKind = "local" | "wormhole";

/** Loose pages have no orbital membership, even when in the same comet field. */
export function jumpKind(source: WorldId, destination: WorldId): JumpKind {
  return source !== "loose" && source === destination ? "local" : "wormhole";
}

/** Widen the camera only when a real cross-world endpoint is rendered. */
export function hasVisibleCrossWorldRoute(source: WorldId, visible: readonly World[], targets: ReadonlyMap<number, JumpKind>): boolean {
  return visible.some(world => world.id !== source && world.pages.slice(0, OVERVIEW_MOONS).some(page => targets.has(page.id)));
}

/** Curves share the actual moving endpoints. Local arcs bend outward from the planet. */
export function jumpPath(source: Point, target: Point, centre?: Point): string {
  const dx = target.x - source.x, dy = target.y - source.y;
  let x = (source.x + target.x) / 2 - dy * .18;
  let y = (source.y + target.y) / 2 + dx * .18;
  if (centre) {
    const ax = source.x - centre.x, ay = source.y - centre.y;
    const bx = target.x - centre.x, by = target.y - centre.y;
    const a = Math.hypot(ax, ay), b = Math.hypot(bx, by);
    if (a > 0 && b > 0) {
      let nx = ax / a + bx / b, ny = ay / a + by / b;
      // Opposite moons need a stable tangent instead of a path through the planet.
      if (Math.hypot(nx, ny) < .001) { nx = -ay / a; ny = ax / a; }
      const length = Math.hypot(nx, ny);
      const cosine = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (a * b)));
      const radius = Math.max(a, b) * (1.35 + .9 * (1 - cosine) / 2);
      x = centre.x + nx / length * radius;
      y = centre.y + ny / length * radius;
    }
  }
  return `M ${source.x} ${source.y} Q ${x} ${y} ${target.x} ${target.y}`;
}

export interface JumpDestination {
  world: World;
  page: DocumentSummary;
}
export interface UniverseRoutes {
  destinations: JumpDestination[];
  unresolved: number;
}

/** Resolve saved Markdown using the same parser as Connections and Preview.
 * The full Universe, never the current sector or region, supplies the targets. */
export function universeRoutes(body: string, pages: readonly DocumentSummary[], worlds: readonly World[]): UniverseRoutes {
  const facts = pageFacts(body, pages);
  const targets = new Set(facts.targets);
  return {
    destinations: worlds.flatMap(world => world.pages.filter(page => targets.has(page.id)).map(page => ({ world, page }))),
    unresolved: facts.unresolved,
  };
}

/** Classify actual rendered endpoints without moving the user's camera or scope. */
export type RouteLocation = "visible" | "other-region" | "other-sector" | "other-orbit";
export interface RouteScope {
  region: RegionFilter;
  visible: readonly World[];
  selected: WorldId | null;
  orbit: number;
}
export function routeLocation(destination: JumpDestination, scope: RouteScope): RouteLocation {
  const {world,page} = destination;
  if (scope.region !== "all" && world.regionId !== (scope.region === "unassigned" ? null : scope.region)) return "other-region";
  const visibleWorld=scope.visible.find(item=>item.id===world.id);
  if (!visibleWorld) return "other-sector";
  const selected=scope.selected===world.id;
  const start=selected ? scope.orbit*MOONS_PER_VIEW : 0;
  return visibleWorld.pages.slice(start,start+(selected?MOONS_PER_VIEW:OVERVIEW_MOONS)).some(item=>item.id===page.id)
    ? "visible" : "other-orbit";
}

export function summarizeRouteScope(destinations: readonly JumpDestination[], source: number, scope: RouteScope) {
  const counts: Record<RouteLocation,number> = {visible:0,"other-region":0,"other-sector":0,"other-orbit":0};
  for(const destination of destinations) if(destination.page.id!==source) counts[routeLocation(destination,scope)]++;
  return counts;
}

/** Restore the source by stable identity, not by stale array offsets.
 * If the original region has changed, retain the page rather than invent a location. */
export interface JumpOrigin {
  region: RegionFilter;
  world: WorldId;
  page: number;
  sector: number;
  exploring: boolean;
  pan: Point & {zoom:number};
}
export function resolveJumpOrigin(origin: JumpOrigin, worlds: readonly World[], regionIds: readonly number[]) {
  const world=worlds.find(item=>item.pages.some(page=>page.id===origin.page));
  if(!world) return null;
  const originalRegion=typeof origin.region==="number"&&!regionIds.includes(origin.region)?"all":origin.region;
  const region=destinationRegion(originalRegion,world);
  const sector=locateWorld(groupWorldsForMap(filterWorlds(worlds,region)),world.id);
  const orbit=Math.floor(world.pages.findIndex(page=>page.id===origin.page)/MOONS_PER_VIEW);
  const sameScope=region===origin.region && world.id===origin.world && sector===origin.sector;
  return {region,sector,orbit,world:world.id,page:origin.page,exploring:sameScope&&origin.exploring,pan:origin.pan};
}

export const routeVisibilityModes = ["off", "selected", "scope", "all"] as const;
export type RouteVisibility = typeof routeVisibilityModes[number];
export const MAX_DRAWN_ROUTES = 80;
export interface DirectedRoute { from: JumpDestination; to: JumpDestination; kind: JumpKind; }

/** Project the shared saved connection index into the existing Universe worlds.
 * Self links remain inspectable but do not produce degenerate map curves. */
export function directedRoutes(index: import("./connectionsModel.ts").ConnectionSnapshot, worlds: readonly World[]): DirectedRoute[] {
  const locations = new Map<number, JumpDestination>();
  for (const world of worlds) for (const page of world.pages) locations.set(page.id,{world,page});
  const result: DirectedRoute[] = [];
  for (const [id,facts] of index.facts) {
    const from=locations.get(id);
    if (!from) continue;
    for (const target of new Set(facts.targets)) {
      const to=locations.get(target);
      if (to && id!==target) result.push({from,to,kind:jumpKind(from.world.id,to.world.id)});
    }
  }
  return result;
}

export function projectRoutes(edges: readonly DirectedRoute[], mode: RouteVisibility,
  selectedPage: number | null, scope: RouteScope) {
  const incident=(edge:DirectedRoute)=>edge.from.page.id===selectedPage||edge.to.page.id===selectedPage;
  const relevant=mode==="off"?[]:mode==="selected"?edges.filter(incident):edges;
  const visibleIds=new Set(scope.visible.flatMap(world=>{
    const active=scope.selected===world.id;
    const start=active?scope.orbit*MOONS_PER_VIEW:0;
    return world.pages.slice(start,start+(active?MOONS_PER_VIEW:OVERVIEW_MOONS)).map(page=>page.id);
  }));
  const visible=relevant.filter(edge=>visibleIds.has(edge.from.page.id)&&visibleIds.has(edge.to.page.id));
  // Selected-page routes are drawn first; stable index order for remaining edges.
  const prioritized=[...visible.filter(incident),...visible.filter(edge=>!incident(edge))];
  return {drawn:prioritized.slice(0,MAX_DRAWN_ROUTES),visible:visible.length,
    omitted:Math.max(0,visible.length-MAX_DRAWN_ROUTES),
    outside:mode==="scope"?0:relevant.length-visible.length,
    total:mode==="scope"?visible.length:relevant.length};
}
