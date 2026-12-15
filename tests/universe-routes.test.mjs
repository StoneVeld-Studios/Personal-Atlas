import { test } from "node:test";
import assert from "node:assert/strict";
import { universeRoutes, jumpKind, jumpPath, hasVisibleCrossWorldRoute, OVERVIEW_MOONS } from "../src/universeRoutes.ts";
import { buildUniverse, destinationRegion, filterWorlds, groupWorldsForMap, locateWorld, MOONS_PER_VIEW } from "../src/universeModel.ts";

const page = (id, notebookId, title = `Page ${id}`) => ({ id, notebookId, title, updatedAt: "" });
const notebooks = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, name: `Planet ${i + 1}`, regionId: i < 7 ? 1 : 2, pageCount: 0 }));
const pages = [page(1, 1), ...Array.from({ length: 25 }, (_, i) => page(i + 2, 15)), page(27, null, "Loose"), page(28, 15, "Same"), page(29, 1, "Same")];
const snapshot = { pages, notebooks, regions: [] };
const worlds = buildUniverse(snapshot);

test("saved outgoing links resolve globally across regions, distant orbits and loose pages", () => {
  const frozen = JSON.stringify(snapshot);
  const routes = universeRoutes("[distant](atlas:page/26) [loose](Loose.md) [repeat](atlas:page/26) [self](atlas:page/1)", pages, worlds);
  assert.deepEqual(routes.destinations.map(({ world, page }) => [world.id, page.id]), [[1, 1], [15, 26], ["loose", 27]]);
  assert.equal(routes.unresolved, 0);
  const target = routes.destinations[1];
  const region = destinationRegion(1, target.world);
  assert.equal(region, 2);
  assert.equal(locateWorld(groupWorldsForMap(filterWorlds(worlds, region)), target.world.id), 1);
  assert.equal(Math.floor(target.world.pages.indexOf(target.page) / MOONS_PER_VIEW), 2);
  assert.equal(JSON.stringify(snapshot), frozen);
});

test("broken and ambiguous links are reported, never converted into fictional routes", () => {
  const routes = universeRoutes("[missing](atlas:page/999) [ambiguous](Same.md) `[example](atlas:page/2)` ![image](Loose.md) [external](https://example.com/Loose.md)", pages, worlds);
  assert.deepEqual(routes.destinations, []);
  assert.equal(routes.unresolved, 2);
});

test("stable IDs retain the current page title and world after moving or renaming", () => {
  const updated = pages.map(p => p.id === 26 ? { ...p, title: "Renamed", notebookId: null } : p);
  const routes = universeRoutes("[old title](atlas:page/26)", updated, buildUniverse({ ...snapshot, pages: updated }));
  assert.equal(routes.destinations[0].page.title, "Renamed");
  assert.equal(routes.destinations[0].world.id, "loose");
});

test("reference links, empty pages and self links use the same Markdown semantics as Preview", () => {
  assert.deepEqual(universeRoutes("", pages, worlds), { destinations: [], unresolved: 0 });
  const routes = universeRoutes("[jump][target]\n\n[target]: atlas:page/1", pages, worlds);
  assert.equal(routes.destinations[0].page.id, 1);
});

test("orbital membership is distinct from local and cross-world explicit jumps", () => {
  assert.equal(jumpKind(1, 1), "local");
  assert.equal(jumpKind(1, 15), "wormhole");
  assert.equal(jumpKind(1, "loose"), "wormhole");
  assert.equal(jumpKind("loose", 1), "wormhole");
  assert.equal(jumpKind("loose", "loose"), "wormhole");
});

test("camera widens only for visible cross-world endpoints", () => {
  const first = worlds.find(w => w.id === 1);
  const distant = worlds.find(w => w.id === 15);
  const targets = new Map([[2, "wormhole"], [29, "local"]]);
  assert.equal(hasVisibleCrossWorldRoute(1, [first, distant], targets), true);
  assert.equal(hasVisibleCrossWorldRoute(1, [first], targets), false);
  assert.equal(hasVisibleCrossWorldRoute(1, [first, distant], new Map([[29, "local"]])), false);
  assert.equal(hasVisibleCrossWorldRoute(1, [first, distant], new Map([[1, "local"]])), false);
  assert.equal(hasVisibleCrossWorldRoute(1, [first, distant], new Map([[distant.pages[OVERVIEW_MOONS].id, "wormhole"]])), false);
});

test("local route bends outside the planet and preserves exact moving endpoints", () => {
  const start = { x: -77, y: 0 }, end = { x: 77, y: 0 };
  const parts = jumpPath(start, end, { x: 0, y: 0 }).split(" ");
  assert.deepEqual(parts.slice(0, 4), ["M", "-77", "0", "Q"]);
  assert.deepEqual(parts.slice(-2), ["77", "0"]);
  const cx = Number(parts[4]), cy = Number(parts[5]);
  assert.ok(Number.isFinite(cx) && Number.isFinite(cy));
  assert.ok(Math.hypot(cx / 2, cy / 2) > 40);
  assert.equal(jumpPath({ x: 10, y: 0 }, { x: 110, y: 0 }), "M 10 0 Q 60 18 110 0");
  assert.ok(!jumpPath({ x: 0, y: 0 }, { x: 77, y: 0 }, { x: 0, y: 0 }).includes("NaN"));
});

test("route scope distinguishes region, sector and orbit without changing selection", async () => {
  const {routeLocation,summarizeRouteScope}=await import("../src/universeRoutes.ts");
  const first=worlds.find(w=>w.id===1);
  const distant=worlds.find(w=>w.id===15);
  const local={world:first,page:first.pages.find(p=>p.id===29)};
  const target={world:distant,page:distant.pages.find(p=>p.id===26)};
  const scope={region:1,visible:[first],selected:1,orbit:0};
  assert.equal(routeLocation(local,scope),"visible");
  assert.equal(routeLocation(target,scope),"other-region");
  assert.equal(routeLocation(target,{...scope,region:"all"}),"other-sector");
  assert.equal(routeLocation(target,{...scope,region:"all",visible:[first,distant]}),"other-orbit");
  assert.equal(routeLocation(target,{...scope,region:2,visible:[distant],selected:15,orbit:2}),"visible");
  assert.deepEqual(summarizeRouteScope([local,target,{world:first,page:first.pages[0]}],1,scope),
    {visible:1,"other-region":1,"other-sector":0,"other-orbit":0});
});
test("return to Jump source resolves stable IDs and respects changed region membership", async () => {
  const {resolveJumpOrigin}=await import("../src/universeRoutes.ts");
  const origin={region:1,sector:0,world:1,page:1,exploring:true,pan:{x:120,y:150,zoom:1.5}};
  assert.deepEqual(resolveJumpOrigin(origin,worlds,[1,2]),{...origin,orbit:0});
  const moved=buildUniverse({...snapshot,pages:pages.map(p=>p.id===1?{...p,notebookId:15}:p)});
  const result=resolveJumpOrigin(origin,moved,[1,2]);
  assert.equal(result.region,2);
  assert.equal(result.world,15);
  assert.equal(result.page,1);
  assert.equal(result.exploring,false);
  assert.equal(resolveJumpOrigin(origin,worlds.filter(w=>w.id!==1),[1,2]),null);
});
