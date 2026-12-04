import { test } from "node:test";
import assert from "node:assert/strict";
import { universeRoutes } from "../src/universeRoutes.ts";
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
