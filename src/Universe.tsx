import { traceMark } from "./inputTrace";
import { AtlasIcon } from "./AtlasIcon";
import { memo, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { useConnections } from "./useConnections";
import { connectionRoutes } from "./connectionsModel";
import { jumpKind, jumpPath, OVERVIEW_MOONS, directedRoutes, projectRoutes, routeVisibilityModes, type DirectedRoute, type RouteVisibility, routeLocation, summarizeRouteScope, resolveJumpOrigin, type JumpOrigin, type RouteScope, type JumpKind, type UniverseRoutes } from "./universeRoutes";
import type { HorizonSnapshot, PageIntent } from "./horizonModel";
import { buildUniverse, filterWorlds, destinationRegion, type RegionFilter, locateWorld, searchUniverse, groupWorldsForMap, sectorLayout, moonPosition, seededNoise, cometPosition, cometDust, initialOrbitTime, advanceOrbitTime, moveUniverseCamera, fitUniverseWorlds,
  MAP_WIDTH, MAP_HEIGHT, WORLDS_PER_SECTOR, MOONS_PER_VIEW, type World, type WorldId, type Point, type RegionBand } from "./universeModel";

const PALETTES = [
  ["#f6ce97", "#ae5336", "#382125", "#b86a49"],
  ["#e7d7ac", "#847958", "#252d35", "#ad9977"],
  ["#c0e3e6", "#426f87", "#14212f", "#7dabbf"],
  ["#d9d1ae", "#6d7959", "#1e292b", "#a6b892"],
];
const REGION_COLOURS = ["#d7b66e", "#80b7d8", "#a9c79b", "#c7a0cf", "#e1a38d", "#9bb6e7"];
const regionColour = (id: number) => REGION_COLOURS[(Math.max(1, id) - 1) % REGION_COLOURS.length]!;
const STARS = Array.from({ length: 220 }, (_, i) => ({
  x: seededNoise(i * 3) * MAP_WIDTH, y: seededNoise(i * 3 + 1) * MAP_HEIGHT,
  radius: .35 + seededNoise(i * 3 + 2) ** 4 * 1.6,
  opacity: .15 + seededNoise(i * 3 + 3) * .64,
}));
const truncate = (name: string, length = 25) => name.length > length ? name.slice(0, length - 1) + "…" : name;

interface SceneProps {
  worlds: World[];
  positions: readonly Point[];
  bands: readonly RegionBand[];
  regions: HorizonSnapshot["regions"];
  onRegion: (id: number) => void;
  selected: WorldId | null;
  selectedPage: number | null;
  orbitPage: number;
  camera: Point & { zoom: number };
  paused: boolean;
  visit: number;
  favourites: readonly number[];
  jumpTargets: ReadonlyMap<number, JumpKind>;
  drawnRoutes: readonly DirectedRoute[];
  onWorld: (id: WorldId) => void;
  onPage: (world: WorldId, id: number) => void;
}

function activate(event: KeyboardEvent<SVGGElement>, action: () => void) {
  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); action(); }
}

/** The nucleus and its decorative coma/tail represent exactly one saved page. */
const Comet = memo(function Comet({ id, angle }: { id: number; angle: number }) {
  const { length, curve, particles } = useMemo(() => cometDust(id), [id]);
  return <g className="universe-comet-art" transform={`rotate(${angle})`} aria-hidden="true">
    <path d={`M 0 0 Q ${-length * .48} -2 ${-length} ${curve}`} fill="none" stroke="transparent" strokeWidth="18" strokeLinecap="round"/>
    <ellipse cx={-length * .37} cy={curve * .13} rx={length * .57} ry="11" fill="url(#genesis-dust)" transform="rotate(-7)"/>
    <path d={`M 0 0 Q ${-length * .48} -2 ${-length} ${curve}`} fill="none" stroke="url(#genesis-comet-tail)" strokeWidth="6" strokeLinecap="round" opacity=".27"/>
    <path d={`M 0 0 Q ${-length * .4} 1 ${-length * .85} ${curve * .7}`} fill="none" stroke="url(#genesis-comet-tail)" strokeWidth="2" strokeLinecap="round" opacity=".55"/>
    {particles.map((particle, index) => <circle key={index} cx={particle.x} cy={particle.y}
      r={particle.radius} fill={index % 3 === 0 ? "#ffe2b2" : "#b8eaff"} opacity={particle.opacity}/>)}
    <circle r="10" fill="url(#genesis-coma)"/>
    <circle r="3.6" fill="#f3f4df"/>
    <circle cx="1" cy="-1" r="1.4" fill="#fff"/>
  </g>;
});

/** No external textures, assets or network calls. The star field is decorative. */
function Scene({ worlds, positions, bands, regions, onRegion, selected, selectedPage, orbitPage, camera, paused, visit, favourites, jumpTargets, drawnRoutes, onWorld, onPage }: SceneProps) {
  const [seconds, setSeconds] = useState(() => initialOrbitTime(visit, paused));
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden,setHidden] = useState(() => typeof document !== "undefined" && document.hidden);
  useEffect(() => {
    const change = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange",change);
    return () => document.removeEventListener("visibilitychange",change);
  }, []);
  useEffect(() => {
    if (paused || hovered || focused || hidden || !worlds.length) return;
    let previous=performance.now();
    const timer=window.setInterval(()=>{
      const now=performance.now(), elapsed=now-previous;
      previous=now;
      if (!document.hidden) setSeconds(value=>advanceOrbitTime(value,elapsed,true));
    },100);
    return ()=>window.clearInterval(timer);
  },[paused,hovered,focused,hidden,worlds.length]);
  // Shared orbital positions keep the route endpoints attached to the real moons.
  const displayed = worlds.map((world, index) => {
    const active = selected === world.id;
    const offset = active ? orbitPage * MOONS_PER_VIEW : 0;
    const pages = world.pages.slice(offset, offset + (active ? MOONS_PER_VIEW : OVERVIEW_MOONS));
    return { pos: positions[index]!, moons: pages.map((page, i) => ({
      page, ...(world.id === "loose" ? cometPosition(page.id, i, pages.length, seconds) : { ...moonPosition(i, pages.length, seconds), angle: 0 }),
    })).sort((a, b) => a.depth - b.depth) };
  });
  const points = new Map(displayed.flatMap(({ pos, moons }) => moons.map(moon =>
    [moon.page.id, { x: pos.x + moon.x, y: pos.y + moon.y }] as const)));

  return <svg className="universe-sky" viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} aria-label="Universe map"
    onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <defs>
      <marker id="genesis-local-arrow" viewBox="0 0 8 8" refX="17" refY="4" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 1 L7 4 L0 7" stroke="#efc46c" strokeWidth="1.4" fill="none"/></marker>
      <marker id="genesis-wormhole-arrow" viewBox="0 0 8 8" refX="17" refY="4" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 1 L7 4 L0 7" stroke="#9fdfb1" strokeWidth="1.4" fill="none"/></marker>
      <radialGradient id="genesis-space"><stop stopColor="#182334"/><stop offset="1" stopColor="#05080f"/></radialGradient>
      <radialGradient id="genesis-nebula"><stop stopColor="#8d5b68" stopOpacity=".18"/><stop offset="1" stopColor="#8d5b68" stopOpacity="0"/></radialGradient>
      <radialGradient id="genesis-dust"><stop stopColor="#c4d8e2" stopOpacity=".32"/><stop offset=".4" stopColor="#8cb9c7" stopOpacity=".15"/><stop offset="1" stopColor="#8cb9c7" stopOpacity="0"/></radialGradient>
      <radialGradient id="genesis-coma"><stop stopColor="#ecf7e4" stopOpacity=".95"/><stop offset=".35" stopColor="#bce6df" stopOpacity=".5"/><stop offset="1" stopColor="#8ec6cf" stopOpacity="0"/></radialGradient>
      <linearGradient id="genesis-comet-tail" x1="100%" x2="0%" y1="0%" y2="0%"><stop stopColor="#d3eae0"/><stop offset="1" stopColor="#88bdd9" stopOpacity="0"/></linearGradient>
      <clipPath id="genesis-sphere"><circle r="39.6"/></clipPath>
      <radialGradient id="genesis-moon" cx="27%" cy="24%" r="76%"><stop stopColor="#e3e5df"/><stop offset=".55" stopColor="#838e98"/><stop offset="1" stopColor="#202735"/></radialGradient>
      {PALETTES.map(([light, middle, dark], index) => <radialGradient key={index} id={`genesis-planet-${index}`} cx="30%" cy="24%" r="80%">
        <stop stopColor={light}/><stop offset=".45" stopColor={middle}/><stop offset="1" stopColor={dark}/>
      </radialGradient>)}
    </defs>
    <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="url(#genesis-space)"/>
    <ellipse cx="780" cy="130" rx="430" ry="200" fill="url(#genesis-nebula)" transform="rotate(-24 780 130)"/>
    <g aria-hidden="true" className="universe-parallax" style={{ transform: `translate(${-camera.x * .035}px,${-camera.y * .035}px)` }}>
      {STARS.map((star, index) => <circle key={index} cx={star.x} cy={star.y} r={star.radius} opacity={star.opacity} fill="#e5e9f6"/>)}
    </g>
    <g className="universe-camera" style={{ transform: `translate(${MAP_WIDTH / 2}px,${MAP_HEIGHT / 2}px) scale(${camera.zoom}) translate(${-camera.x}px,${-camera.y}px)` }}>
      {bands.map(band => {
        const name = regions.find(region => region.id === band.regionId)?.name;
        if (!name) return null;
        const colour = regionColour(band.regionId);
        return <g key={`${band.regionId}-${band.y}`}>
          <rect x={band.x} y={band.y} width={band.width} height={band.height} rx="40"
            fill={colour} fillOpacity=".047" stroke={colour} strokeOpacity=".48" strokeDasharray="4 6" pointerEvents="none"/>
          {selected === null && <g className="universe-object" role="button" tabIndex={0}
            aria-label={`Enter region: ${name}`} onClick={() => onRegion(band.regionId)}
            onKeyDown={event => activate(event, () => onRegion(band.regionId))}>
            <title>{name} · enter region</title>
            <rect className="universe-hit" x={band.x + 12} y={band.y + 5} width={band.width - 24} height="27" rx="8" fill="#101723" fillOpacity=".92" stroke={colour} strokeOpacity=".3"/>
            <text x={band.x + band.width / 2} y={band.y + 23} textAnchor="middle" fill={colour} fontSize="12" fontWeight="600">{truncate(name, 26)} ↗</text>
          </g>}
        </g>;
      })}
      {drawnRoutes.length > 0 && <g aria-hidden="true" pointerEvents="none" fill="none">
        {drawnRoutes.map(({from,to,kind}) => {
          const source = points.get(from.page.id), target = points.get(to.page.id);
          if (!source || !target) return null;
          const local = kind === "local";
          const centre=local?positions[worlds.findIndex(world=>world.id===from.world.id)]:undefined;
          const d = jumpPath(source, target, centre);
          return <g key={`${from.page.id}-${to.page.id}`}>
            {!local && <path d={d} stroke="#9fdfb1" strokeWidth="7" opacity=".08"/>}
            <path d={d} stroke={local ? "#efc46c" : "#9fdfb1"} strokeWidth="1.6"
              strokeDasharray={local ? "2 4" : "7 4"} strokeLinecap="round" opacity=".85"
              markerEnd={local ? "url(#genesis-local-arrow)" : "url(#genesis-wormhole-arrow)"}/>
          </g>;
        })}
      </g>}
      {worlds.map((world, index) => {
        const { pos, moons } = displayed[index]!;
        const isLoose = world.id === "loose";
        const active = selected === world.id;
        const palette = isLoose ? 0 : Math.abs(Number(world.id)) % PALETTES.length;
        const colours = PALETTES[palette] ?? PALETTES[0]!;
        const renderMoon = (moon: typeof moons[number]) => <g key={moon.page.id}
          className={`universe-object ${isLoose ? "universe-comet" : "universe-moon"}${selectedPage === moon.page.id ? " is-selected" : ""}`}
          transform={`translate(${moon.x} ${moon.y})`} role="button" tabIndex={selected === null || active ? 0 : -1}
          aria-label={`${isLoose ? "Comet" : "Moon"}: ${moon.page.title}`}
          onClick={() => { if (jumpTargets.has(moon.page.id)) traceMark("universe.route.map", true); onPage(world.id, moon.page.id); }}
          onKeyDown={event => activate(event, () => { if (jumpTargets.has(moon.page.id)) traceMark("universe.route.map", true); onPage(world.id, moon.page.id); })}>
          <title>{moon.page.title} · Markdown page{favourites.includes(moon.page.id) ? " · Favourite" : ""}</title>
          {isLoose ? <Comet id={moon.page.id} angle={moon.angle}/> :
            <circle r={5.7 + moon.depth * 1.6} fill="url(#genesis-moon)" stroke="#aeccda" strokeWidth=".45"/>}
          <circle r={13} fill="transparent" className="universe-hit"/>
          {favourites.includes(moon.page.id) && <circle cx="8" cy="-7" r="2" fill="#f5d275"/>}
          {jumpTargets.has(moon.page.id) && selectedPage !== moon.page.id && <circle r="10" fill="none" stroke={jumpTargets.get(moon.page.id) === "local" ? "#efc46c" : "#9fdfb1"} strokeWidth="1.2" strokeDasharray="2 2" pointerEvents="none"/>}
          {selectedPage === moon.page.id && <circle r="11" fill="none" stroke="#f5d275" strokeWidth="1.1"/>}
        </g>;
        if (isLoose) return <g key={world.id} className="universe-loose-field" transform={`translate(${pos.x} ${pos.y})`}>
          {moons.map(renderMoon)}
          <g className="universe-object universe-field-label" role="button" tabIndex={selected === null || active ? 0 : -1}
            aria-label={`Loose pages, ${world.pages.length} saved pages`} onClick={() => onWorld(world.id)} onKeyDown={event => activate(event, () => onWorld(world.id))}>
            <title>Loose pages · select to inspect</title>
            <rect x="-78" y="77" width="156" height="34" rx="4" fill="transparent" className="universe-hit"/>
            <text y="88" textAnchor="middle" fill={active ? "#f5d275" : "#e7e8ed"} fontSize="13">Loose pages</text>
            <text y="104" textAnchor="middle" fill="#9baabd" fontSize="10">{world.pages.length} {world.pages.length === 1 ? "comet" : "comets"}</text>
          </g>
        </g>;
        return <g key={world.id} transform={`translate(${pos.x} ${pos.y})`}>
          <g fill="none" stroke="#9aadc9" strokeOpacity={active ? .42 : .22} strokeWidth=".7" aria-hidden="true">
            {moons.length > 0 && <ellipse rx="77" ry="47.74"/>}
            {moons.length > 6 && <ellipse rx="107" ry="66.34"/>}
          </g>
          {moons.filter(moon => moon.depth < 0).map(renderMoon)}
          <g className="universe-object" role="button" tabIndex={selected === null || active ? 0 : -1} aria-label={`Planet: ${world.name}, ${world.pages.length} pages`}
            onClick={() => onWorld(world.id)} onKeyDown={event => activate(event, () => onWorld(world.id))}>
            <title>{world.name} · {world.pages.length} saved pages</title>
            <g><circle r="43" fill="none" stroke={colours[3]} strokeOpacity=".15" strokeWidth="6"/>
                <circle r="40" fill={`url(#genesis-planet-${palette})`} stroke={colours[3]} strokeWidth=".6"/>
                <g clipPath="url(#genesis-sphere)" aria-hidden="true">
                  {Array.from({ length: 28 }, (_, i) => {
                    const seed = Number(world.id) * 83 + i * 7;
                    const x = seededNoise(seed) * 82 - 41;
                    const y = seededNoise(seed + 1) * 82 - 41;
                    return <ellipse key={i} cx={x} cy={y} rx={3 + seededNoise(seed + 2) * 16}
                      ry={1 + seededNoise(seed + 3) * 4} fill={i % 2 ? colours[2] : colours[0]}
                      opacity={.035 + seededNoise(seed + 4) * .09} transform={`rotate(-15 ${x} ${y})`}/>;
                  })}
                </g>
                <path d="M -34 -17 Q -2 -29 36 -13 M -39 0 Q 1 -14 39 4 M -32 18 Q 0 9 30 19"
                  fill="none" stroke={colours[0]} strokeWidth="4" opacity=".09"/>
                <path d="M -27 -27 Q -37 -16 -39 -4" fill="none" stroke={colours[0]} strokeWidth="1.8" opacity=".5"/>
              </g>
            <circle r="49" className="universe-hit" fill="transparent" stroke={active ? "#f5d275" : "transparent"} strokeWidth="1"/>
          </g>
          {moons.filter(moon => moon.depth >= 0).map(renderMoon)}
          <text y="88" textAnchor="middle" className="universe-map-label" fill="#e7e8ed" fontSize="13">{truncate(world.name)}</text>
          <text y="104" textAnchor="middle" fill="#9baabd" fontSize="10">{world.pages.length} {world.pages.length === 1 ? "moon" : "moons"}{!active && world.pages.length > 6 ? " · select to inspect" : ""}</text>
        </g>;
      })}
    </g>
  </svg>;
}

const routeLocationLabels = {
  visible: "In current scene", "other-region": "Other region",
  "other-sector": "Other sector", "other-orbit": "Other orbit page",
} as const;
function JumpLinks({ routes, source, sourceWorld, scope, regions, onTravel, incoming = false }: {
  incoming?: boolean;
  routes: UniverseRoutes; source: number; sourceWorld: WorldId; scope: RouteScope;
  regions: HorizonSnapshot["regions"]; onTravel: (world: WorldId, page: number) => void;
}) {
  const [listPage, setListPage] = useState(0);
  const count = Math.max(1, Math.ceil(routes.destinations.length / MOONS_PER_VIEW));
  const current = Math.min(listPage, count - 1);
  return <div className="universe-jump-list">
    <p role="status">{routes.destinations.length} saved {incoming ? "backlink sources" : "destinations"}</p>
    {routes.unresolved > 0 && <p className="muted">{routes.unresolved} unresolved local {routes.unresolved === 1 ? "link" : "links"}</p>}
    {!routes.destinations.length && <p className="muted">{incoming?"No incoming Backlinks.":"No resolved outgoing Jump links."}</p>}
    {routes.destinations.slice(current * MOONS_PER_VIEW, (current + 1) * MOONS_PER_VIEW).map(({ world, page }) =>
      <button key={page.id} disabled={source === page.id} onClick={() => { traceMark("universe.route.inspector", true); onTravel(world.id, page.id); }}>
        <span><AtlasIcon name="jump"/>{page.title}</span><small>{source === page.id ? "This page" : `${jumpKind(sourceWorld, world.id) === "local" ? "Local arc" : "Wormhole"} · ${world.name}`}</small>
        {source !== page.id && <small className="route-location">{routeLocationLabels[routeLocation({world,page},scope)]} · {regions.find(region=>region.id===world.regionId)?.name ?? (world.regionId===null?"Unassigned":"Region "+world.regionId)}</small>}
      </button>)}
    {count > 1 && <div className="universe-pagination"><button aria-label="Previous jump destinations" disabled={!current} onClick={() => setListPage(current - 1)}><AtlasIcon name="left"/></button><span>{current + 1}/{count}</span><button aria-label="Next jump destinations" disabled={current + 1 >= count} onClick={() => setListPage(current + 1)}><AtlasIcon name="right"/></button></div>}
  </div>;
}

interface UniverseProps {
  snapshot: HorizonSnapshot;
  favourites: readonly number[];
  reducedMotion: boolean;
  visit: number;
  onNavigate: (intent: PageIntent) => void;
}

export default function Universe({ snapshot, favourites, reducedMotion, visit, onNavigate }: UniverseProps) {
  const worlds = useMemo(() => buildUniverse(snapshot), [snapshot]);
  const [regionFilter, setRegionFilter] = useState<RegionFilter>("all");
  const regions = snapshot.regions ?? [];
  const region = typeof regionFilter === "number" && !regions.some(item => item.id === regionFilter) ? "all" : regionFilter;
  const regionWorlds = useMemo(() => groupWorldsForMap(filterWorlds(worlds, region)), [worlds, region]);
  const regionName = region === "all" ? "GENESIS" : region === "unassigned" ? "UNASSIGNED & LOOSE" : regions.find(item => item.id === region)?.name ?? "GENESIS";
  const [sector, setSector] = useState(0);
  const [selected, setSelected] = useState<WorldId | null>(null);
  const [selectedPage, setSelectedPage] = useState<number | null>(null);
  const [orbitPage, setOrbitPage] = useState(0);
  const [jumpSource, setJumpSource] = useState<number | null>(null);
  const [routeVisibility,setRouteVisibility]=useState<RouteVisibility>("selected");
  const [jumpOrigin, setJumpOrigin] = useState<JumpOrigin | null>(null);
  const [query, setQuery] = useState("");
  const [resultPage, setResultPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const [systemReduced,setSystemReduced]=useState(()=>typeof window!=="undefined" && typeof window.matchMedia==="function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(()=>{
    if(typeof window.matchMedia!=="function") return;
    const media=window.matchMedia("(prefers-reduced-motion: reduce)");
    const change=()=>setSystemReduced(media.matches);
    change();
    media.addEventListener("change",change);
    return ()=>media.removeEventListener("change",change);
  },[]);
  const motionStopped=paused||reducedMotion||systemReduced;
  const [exploring, setExploring] = useState(false);
  const [pan, setPan] = useState({ x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2, zoom: 1 });
  const sectorCount = Math.max(1, Math.ceil(regionWorlds.length / WORLDS_PER_SECTOR));
  const currentSector = Math.min(sector, sectorCount - 1);
  const visible = useMemo(()=>regionWorlds.slice(currentSector * WORLDS_PER_SECTOR, (currentSector + 1) * WORLDS_PER_SECTOR),[regionWorlds,currentSector]);
  const layout = sectorLayout(visible, region === "all");
  const world = visible.find(item => item.id === selected);
  const index = world ? visible.indexOf(world) : -1;
  const page = world?.pages.find(item => item.id === selectedPage);
  const inspectingJumps = routeVisibility !== "off" && page !== undefined && (routeVisibility !== "selected" || jumpSource === page.id);
  const indexEnabled = routeVisibility === "scope" || routeVisibility === "all" || inspectingJumps;
  const connections = useConnections(indexEnabled,snapshot);
  const edges = useMemo(()=>connections.snapshot?directedRoutes(connections.snapshot,worlds):[],[connections.snapshot,worlds]);
  const incident = useMemo(()=>inspectingJumps?edges.filter(edge=>edge.from.page.id===selectedPage||edge.to.page.id===selectedPage):[],[edges,inspectingJumps,selectedPage]);
  const jumpTargets = useMemo(()=>new Map(incident.map(edge=>[edge.from.page.id===selectedPage?edge.to.page.id:edge.from.page.id,edge.kind])),[incident,selectedPage]);
  const selectedRoutes = useMemo(()=>{
    if(!inspectingJumps || !connections.snapshot || selectedPage===null) return null;
    const relations=connectionRoutes(connections.snapshot,selectedPage);
    const locate=(ids:Set<number>)=>worlds.flatMap(world=>world.pages.filter(page=>ids.has(page.id)).map(page=>({world,page})));
    return {outgoing:{destinations:locate(new Set(relations.outgoing.map(page=>page.id))),unresolved:relations.unresolved},
      incoming:{destinations:locate(new Set(relations.incoming.map(page=>page.id))),unresolved:0}};
  },[connections.snapshot,worlds,inspectingJumps,selectedPage]);
  const matches = useMemo(() => searchUniverse(worlds, query), [worlds, query]);
  const orbitCount = Math.max(1, Math.ceil((world?.pages.length ?? 0) / MOONS_PER_VIEW));
  const currentOrbit = Math.min(orbitPage, orbitCount - 1);
  const routeScope: RouteScope = useMemo(()=>({region,visible,selected,orbit:currentOrbit}),[region,visible,selected,currentOrbit]);
  const projection=useMemo(()=>projectRoutes(edges,indexEnabled?routeVisibility:"off",selectedPage,routeScope),[edges,indexEnabled,routeVisibility,selectedPage,routeScope]);
  const routeCounts = selectedRoutes && page ? summarizeRouteScope(selectedRoutes.outgoing.destinations,page.id,routeScope) : null;
  const outsideCount = projection.outside;
  const returnOrigin = jumpOrigin ? resolveJumpOrigin(jumpOrigin,worlds,regions.map(item=>item.id)) : null;
  const showCrossWorld = routeVisibility==="scope" || routeVisibility==="all" || projection.drawn.some(edge=>edge.from.world.id!==edge.to.world.id);
  const camera = exploring ? pan : world && !showCrossWorld ? { ...layout.positions[index]!, zoom: 2.05 } : { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2, zoom: 1 };
  useEffect(() => {
    traceMark("universe.selection.committed", true);
  }, [selected, selectedPage, region, currentSector]);
  function travel(id: WorldId, pageId?: number, preserveOrigin = false) {
    traceMark("universe.travel.enter", true);
    const destination = worlds.find(item => item.id === id);
    if (!destination || (pageId !== undefined && !destination.pages.some(item=>item.id===pageId))) return;
    if (!preserveOrigin) setJumpOrigin(null);
    const nextRegion = destinationRegion(region, destination);
    setRegionFilter(nextRegion);
    setSector(locateWorld(groupWorldsForMap(filterWorlds(worlds, nextRegion)), id));
    setSelected(id);
    setSelectedPage(pageId ?? null);
    setJumpSource(routeVisibility==="selected"&&preserveOrigin?pageId??null:null);
    setOrbitPage(pageId === undefined ? 0 : Math.max(0, Math.floor(destination.pages.findIndex(item => item.id === pageId) / MOONS_PER_VIEW)));
    setExploring(false);
    traceMark("universe.travel.queued", true);
  }
  function travelRoute(id: WorldId, pageId: number) {
    if (!page || !world || page.id===pageId || !jumpTargets.has(pageId)) return;
    setJumpOrigin({region,sector:currentSector,world:world.id,page:page.id,exploring,pan});
    travel(id,pageId,true);
  }
  function returnToSource() {
    if (!returnOrigin) { setJumpOrigin(null); return; }
    setRegionFilter(returnOrigin.region); setSector(returnOrigin.sector);
    setSelected(returnOrigin.world); setSelectedPage(returnOrigin.page); setOrbitPage(returnOrigin.orbit);
    setJumpSource(returnOrigin.page); setPan(returnOrigin.pan); setExploring(returnOrigin.exploring);
    setJumpOrigin(null);
  }
  function reset(nextSector = currentSector) {
    setJumpOrigin(null);
    setSector(nextSector); setSelected(null); setSelectedPage(null); setJumpSource(null); setOrbitPage(0); setExploring(false);
  }
  function enterRegion(next: RegionFilter) {
    setRegionFilter(next); setQuery(""); setResultPage(0); reset(0);
  }
  function move(dx: number, dy: number, zoomDelta = 0) {
    setPan(previous => moveUniverseCamera(previous,dx,dy,zoomDelta));
  }
  function fitRoutes() {
    const ids=new Set(projection.drawn.flatMap(edge=>[edge.from.world.id,edge.to.world.id]));
    const fitted=fitUniverseWorlds(visible.flatMap((world,i)=>ids.has(world.id)?[layout.positions[i]!]:[]));
    if(fitted){setPan(fitted);setExploring(true);}
  }
  return <section className="universe-view" aria-label="Genesis Universe">
    <div className="universe-toolbar">
      <label className="universe-region-filter"><AtlasIcon name="universe"/><span>Region</span>
        <select aria-label="Universe region" value={region} onChange={event => {
          const value = event.target.value;
          enterRegion(value === "all" || value === "unassigned" ? value : Number(value));
        }}>
          <option value="all">All regions</option><option value="unassigned">Unassigned &amp; loose</option>
          {regions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <div className="universe-search">
        <input aria-label="Search Universe" placeholder="⌕ Find a planet or page…" value={query}
          onChange={event => { setQuery(event.target.value); setResultPage(0); }}
          onKeyDown={event => { if (event.key === "Escape") setQuery(""); else if (event.key === "Enter" && matches[0]) {
            travel(matches[0].world.id, matches[0].page?.id); setQuery("");
          } }}/>
        {query.trim() && <div className="universe-search-results">
          <div className="universe-result-heading"><span role="status">{matches.length} matches</span><button onClick={() => setQuery("")}><AtlasIcon name="close"/>Close</button></div>
          {matches.slice(resultPage * 30, (resultPage + 1) * 30).map(match => <button key={match.page ? `page-${match.page.id}` : `world-${match.world.id}`} type="button"
            onClick={() => { travel(match.world.id, match.page?.id); setQuery(""); }}>
            <strong><AtlasIcon name={match.world.id === "loose" ? "comet" : match.page ? "moon" : "planet"}/>{match.page?.title ?? match.world.name}</strong><small>{match.page ? `Markdown · ${match.world.name}` : "Destination"}</small>
          </button>)}
          {matches.length > 30 && <div className="universe-pagination"><button disabled={!resultPage} onClick={() => setResultPage(value => value - 1)}><AtlasIcon name="left"/>Previous</button><button disabled={(resultPage + 1) * 30 >= matches.length} onClick={() => setResultPage(value => value + 1)}><AtlasIcon name="right"/>Next</button></div>}
        </div>}
      </div>
      <label className="universe-region-filter"><AtlasIcon name="connections"/><span>Routes</span><select aria-label="Connection visibility" value={routeVisibility} onChange={event=>{const value=event.target.value as RouteVisibility; if(routeVisibilityModes.includes(value)){setRouteVisibility(value);setJumpSource(value==="selected"?selectedPage:null);}}}><option value="off">Off</option><option value="selected">Selected page</option><option value="scope">Current scope</option><option value="all">All Universe</option></select></label>
      <button onClick={() => reset()}><AtlasIcon name="overview"/>Overview</button>
      <button aria-pressed={exploring} onClick={() => {
        // Free camera movement is independent of the selected document and route.
        if (exploring) setExploring(false);
        else { setPan(camera); setExploring(true); }
      }}><AtlasIcon name="explore"/>Explore</button>
      {projection.drawn.length>0 && <button onClick={fitRoutes} title="Frame the worlds with drawn routes in this scene"><AtlasIcon name="overview"/>Fit routes</button>}
      <button aria-pressed={motionStopped} disabled={reducedMotion||systemReduced} onClick={() => setPaused(value => !value)}><AtlasIcon name="pause"/>{reducedMotion||systemReduced?"Reduced motion":paused?"Resume motion":"Pause motion"}</button>
      <button className="primary-action" onClick={() => onNavigate({ kind: "new" })}><AtlasIcon name="newPage"/>New page</button>
    </div>
    <div className="universe-layout">
      <div className={`universe-scene${motionStopped ? " universe-paused" : ""}`}>
        <Scene worlds={visible} positions={layout.positions} bands={layout.bands} regions={regions} onRegion={enterRegion} selected={selected} selectedPage={selectedPage} orbitPage={currentOrbit} camera={camera}
          paused={motionStopped} visit={visit} favourites={favourites} jumpTargets={jumpTargets} drawnRoutes={projection.drawn} onWorld={travel} onPage={(id,pageId)=>jumpTargets.has(pageId)?travelRoute(id,pageId):travel(id,pageId)}/>
        <div className="universe-coordinate">{regionName} / SECTOR {currentSector + 1} OF {sectorCount}</div>
        {outsideCount > 0 && <div className="universe-route-indicator" aria-label={`${outsideCount} saved connections beyond the current scene`}><AtlasIcon name="jump"/>{outsideCount} connections beyond this scene</div>}
        {!visible.length && <div className="universe-empty"><strong>{region === "all" ? "Every universe starts somewhere." : "No destinations in this region yet."}</strong><p>{region === "all" ? "Create a notebook or save your first page." : "Assign a notebook in the notebook manager, or select All regions."}</p><button onClick={() => onNavigate({kind: "notebook", filter: "all"})}><AtlasIcon name="notebook"/>Open notebooks</button></div>}
        {exploring && <div className="universe-flight-controls" aria-label="Free camera controls">
          <button aria-label="Move left" onClick={() => move(-65, 0)}><AtlasIcon name="left"/></button><button aria-label="Move up" onClick={() => move(0, -65)}><AtlasIcon name="up"/></button><button aria-label="Move down" onClick={() => move(0, 65)}><AtlasIcon name="down"/></button><button aria-label="Move right" onClick={() => move(65, 0)}><AtlasIcon name="right"/></button>
          <button aria-label="Zoom out" onClick={() => move(0, 0, -.25)}><AtlasIcon name="minus"/></button><button aria-label="Zoom in" onClick={() => move(0, 0, .25)}><AtlasIcon name="plus"/></button>
        </div>}
        <div className="universe-legend"><span><AtlasIcon name="planet"/>Planet · notebook</span><span><AtlasIcon name="moon"/>Moon · Markdown / orbit bond</span><span><AtlasIcon name="comet"/>Comet · loose page</span>{layout.bands.length > 0 && <span><AtlasIcon name="universe"/>Region · notebook group</span>}{indexEnabled && <><span className="universe-route-key local">Local arc</span><span className="universe-route-key wormhole">Wormhole</span></>}</div>
      </div>
      <aside className="universe-inspector" aria-label="Universe navigator">
        <p className="eyebrow">{world ? "DESTINATION" : "NAVIGATOR"}</p>
        <h2>{world?.name ?? "Your universe"}</h2>
        {indexEnabled && <div className="universe-connection-summary" aria-live="polite">
          {connections.loading ? <small>Reading saved connections…</small> : connections.error ? <><p role="alert">{connections.error}</p><button onClick={connections.refresh}><AtlasIcon name="refresh"/>Retry</button></> : <small>{projection.drawn.length} of {projection.visible} visible connections drawn{routeVisibility==="all"?` · ${projection.total} total saved connections`:""}{projection.omitted>0?` · ${projection.omitted} omitted to limit clutter`:""}</small>}
        </div>}
        {jumpOrigin && <button disabled={!returnOrigin} onClick={returnToSource}><AtlasIcon name="left"/>{returnOrigin?"Return to Jump source":"Jump source unavailable"}</button>}
        {sectorCount > 1 && <div className="universe-pagination"><button aria-label="Previous sector" disabled={!currentSector} onClick={() => reset(currentSector - 1)}><AtlasIcon name="left"/>Sector</button><span>{currentSector + 1}/{sectorCount}</span><button aria-label="Next sector" disabled={currentSector + 1 >= sectorCount} onClick={() => reset(currentSector + 1)}><AtlasIcon name="right"/>Sector</button></div>}
        {world ? <>
          <p className="muted">{world.pages.length} saved {world.pages.length === 1 ? "page" : "pages"}</p>
          {page && <div className="universe-selection"><small className="muted">Selected {world.id === "loose" ? "comet" : "moon"}</small><strong>{page.title}</strong>
            <button className="primary-action" onClick={() => onNavigate({kind: "page", id: page.id})}><AtlasIcon name="page"/>Open in Page →</button>
            <button onClick={() => onNavigate({kind: "rename", id: page.id})}><AtlasIcon name="write"/>Rename page</button>
            <button onClick={() => onNavigate({kind: "organize", id: page.id})}><AtlasIcon name="move"/>{world.id === "loose" ? "Assign to notebook" : "Move page"}</button>
            <button aria-expanded={inspectingJumps} onClick={() => {setRouteVisibility(inspectingJumps?"off":"selected");setJumpSource(inspectingJumps?null:page.id);}}><AtlasIcon name="jump"/>{inspectingJumps ? "Hide Jump routes" : "Inspect Jump routes"}</button>
            {inspectingJumps && <div className="universe-jumps">
              <p className="eyebrow">JUMP ROUTES · SAVED LINKS</p>
              {routeCounts && <div className="universe-scope-counts" aria-label="Jump destinations by scope">
                {(Object.keys(routeLocationLabels) as (keyof typeof routeLocationLabels)[]).filter(key=>key==="visible"||routeCounts[key]>0).map(key=><small key={key}>{routeLocationLabels[key]}: <strong>{routeCounts[key]}</strong></small>)}
              </div>}
              {selectedRoutes && <><strong>Outgoing Jump links</strong><JumpLinks key={`out-${page.id}`} routes={selectedRoutes.outgoing} source={page.id} sourceWorld={world.id} scope={routeScope} regions={regions} onTravel={travelRoute}/><strong>Incoming Backlinks</strong><JumpLinks key={`in-${page.id}`} incoming routes={selectedRoutes.incoming} source={page.id} sourceWorld={world.id} scope={routeScope} regions={regions} onTravel={travelRoute}/></>}
            </div>}
          </div>}
          <button onClick={() => onNavigate({kind: "notebook", filter: world.id})}><AtlasIcon name={world.id === "loose" ? "comet" : "notebook"}/>Inspect {world.id === "loose" ? "loose pages" : "notebook"} →</button>
          {orbitCount > 1 && <div className="universe-pagination"><button aria-label="Previous orbit page" disabled={!currentOrbit} onClick={() => {setOrbitPage(currentOrbit - 1); setSelectedPage(null); setJumpSource(null); setJumpOrigin(null);}}><AtlasIcon name="left"/></button><span>{currentOrbit + 1} / {orbitCount}</span><button aria-label="Next orbit page" disabled={currentOrbit + 1 >= orbitCount} onClick={() => {setOrbitPage(currentOrbit + 1); setSelectedPage(null); setJumpSource(null); setJumpOrigin(null);}}><AtlasIcon name="right"/></button></div>}
          <div className="universe-list">{world.pages.slice(currentOrbit * MOONS_PER_VIEW, (currentOrbit + 1) * MOONS_PER_VIEW).map(item =>
            <button key={item.id} aria-pressed={selectedPage === item.id} onClick={() => travel(world.id, item.id)}><AtlasIcon name={favourites.includes(item.id) ? "favourite" : world.id === "loose" ? "comet" : "moon"}/>{item.title}</button>)}</div>
          {!world.pages.length && <p className="muted">No moons yet.</p>}
        </> : <>
          <p className="muted">Travel to a destination, or search across every region above.</p>{region === "all" && regions.length > 0 && <div className="universe-region-links" aria-label="Regions">{regions.map(item => <button key={item.id} onClick={() => enterRegion(item.id)}><span className="universe-region-dot" style={{background: regionColour(item.id)}} aria-hidden="true"/><AtlasIcon name="universe"/>{item.name} →</button>)}</div>}
          <div className="universe-list">{visible.map(item => <button key={item.id} onClick={() => travel(item.id)}><span><AtlasIcon name={item.id === "loose" ? "comet" : "planet"}/>{item.name}</span><small>{item.pages.length} {item.pages.length === 1 ? "page" : "pages"}</small></button>)}</div>
          <button onClick={() => onNavigate({kind: "notebook", filter: "all"})}><AtlasIcon name="notebook"/>Manage notebooks →</button>
        </>}
      </aside>
    </div>
    <p className="universe-note muted">Live local metadata · Camera movement never moves files · Inspect Jump routes to travel through saved links.</p>
  </section>;
}
