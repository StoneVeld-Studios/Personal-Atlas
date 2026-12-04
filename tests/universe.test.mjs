import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null, ws: false }, appType: "custom" });
after(() => vite.close());
const { buildUniverse, locateWorld, searchUniverse, worldPosition, moonPosition, seededNoise,
  WORLDS_PER_SECTOR, MOONS_PER_VIEW, MAP_WIDTH, MAP_HEIGHT } = await vite.ssrLoadModule("/src/universeModel.ts");

const notebook = (id, name = `Notebook ${id}`) => ({ id, name, pageCount: 999 });
const page = (id, notebookId, title = `Page ${id}`) => ({ id, notebookId, title, updatedAt: "" });

test("Universe contains every saved page exactly once, including empty notebooks and loose pages", () => {
  const snapshot = { notebooks: [notebook(2), notebook(1)], pages: [page(4, null), page(3, 2), page(1, 2), page(5, 99)] };
  const frozen = JSON.stringify(snapshot);
  const worlds = buildUniverse(snapshot);
  assert.deepEqual(worlds.map(w => w.id), [1, 2, "loose"]);
  assert.deepEqual(worlds.map(w => w.pages.map(p => p.id)), [[], [1, 3], [4, 5]]);
  assert.equal(JSON.stringify(snapshot), frozen);
  assert.deepEqual(buildUniverse({ notebooks: [], pages: [] }), []);
});

test("search finds an off-screen page in a distant sector and orbit, and distinguishes equal titles by notebook", () => {
  const notebooks = Array.from({ length: WORLDS_PER_SECTOR * 4 }, (_, i) => notebook(i + 1));
  const pages = Array.from({ length: MOONS_PER_VIEW * 3 }, (_, i) => page(i + 1, 24));
  pages.push(page(500, 24, "Mars Project"), page(501, 1, "Mars Project"), page(502, null, "Mars Project"));
  const worlds = buildUniverse({ notebooks, pages });
  const matches = searchUniverse(worlds, "  mArS PROject ");
  assert.deepEqual(matches.map(m => m.page.id), [501, 500, 502]);
  const target = matches[1];
  assert.equal(locateWorld(worlds, target.world.id), 3);
  assert.equal(Math.floor(target.world.pages.indexOf(target.page) / MOONS_PER_VIEW), 3);
  assert.equal(searchUniverse(worlds, "Notebook 24").length, 38);
  assert.deepEqual(searchUniverse(worlds, ""), []);
  assert.deepEqual(searchUniverse(worlds, "no match"), []);
});

test("sector and orbit geometry stays finite and within bounds; orbital movement is deterministic", () => {
  for (let count = 1; count <= WORLDS_PER_SECTOR; count++) for (let i = 0; i < count; i++) {
    const p = worldPosition(i, count);
    assert.ok(p.x >= 107 && p.x <= MAP_WIDTH - 107);
    assert.ok(p.y >= 100 && p.y <= MAP_HEIGHT - 100);
  }
  for (let count = 1; count <= MOONS_PER_VIEW; count++) for (let i = 0; i < count; i++) {
    const p = moonPosition(i, count, 11);
    assert.ok(Math.abs(p.x) <= 107 && Math.abs(p.y) <= 67 && Math.abs(p.depth) <= 1);
    assert.deepEqual(p, moonPosition(i, count, 11));
    assert.notDeepEqual(p, moonPosition(i, count, 12));
  }
  assert.equal(seededNoise(27), seededNoise(27));
});

test("loose pages have deterministic distinct trajectories and a bounded dusty tail", async () => {
  const { cometPosition, cometDust } = await vite.ssrLoadModule("/src/universeModel.ts");
  for (let count = 1; count <= MOONS_PER_VIEW; count++) {
    const points = Array.from({ length: count }, (_, i) => cometPosition(i + 1, i, count, 0));
    assert.equal(new Set(points.map(p => `${p.x},${p.y}`)).size, count);
    assert.ok(points.every(p => Math.abs(p.x) <= 73 && Math.abs(p.y) <= 65 && Math.abs(p.angle) <= 34));
  }
  assert.notDeepEqual(cometPosition(4, 0, 1, 0), cometPosition(4, 0, 1, 10));
  const dust = cometDust(4);
  assert.deepEqual(dust, cometDust(4));
  assert.notDeepEqual(dust, cometDust(5));
  assert.equal(dust.particles.length, 36);
  assert.ok(dust.particles.every(p => p.x <= 0 && p.x >= -dust.length && p.radius > 0 && p.opacity > 0 && p.opacity <= 1));
});

test("comets change position on each Universe visit even with time paused", async () => {
  const { cometPosition } = await vite.ssrLoadModule("/src/universeModel.ts");
  for (let id = 1; id <= 50; id++) {
    for (let visit = 0; visit < 30; visit++) {
      const a = cometPosition(id, 0, 1, 0, visit);
      const b = cometPosition(id, 0, 1, 0, visit + 1);
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      assert.ok(distance > 6 && distance < 9);
      assert.equal(a.angle, b.angle);
      assert.deepEqual(a, cometPosition(id, 0, 1, 0, visit));
    }
  }
});

test("region membership filters planets without losing loose pages or global search results", async () => {
  const { filterWorlds, destinationRegion } = await vite.ssrLoadModule("/src/universeModel.ts");
  const worlds = buildUniverse({
    notebooks: [{...notebook(1), regionId: 10}, {...notebook(2), regionId: 20}, notebook(3)],
    pages: [page(1,1), page(2,2,"Far away"), page(3,null,"Loose comet"), page(4,3)],
    regions: [{id:10,name:"Home"}, {id:20,name:"Work"}],
  });
  assert.deepEqual(filterWorlds(worlds, "all").map(w => w.id), [1,2,3,"loose"]);
  assert.deepEqual(filterWorlds(worlds, "unassigned").map(w => w.id), [3,"loose"]);
  assert.deepEqual(filterWorlds(worlds, 10).map(w => w.id), [1]);
  assert.deepEqual(filterWorlds(worlds, 99), []);
  const match = searchUniverse(worlds, "Far away")[0];
  assert.equal(match.page.id, 2);
  assert.equal(destinationRegion(10, match.world), 20);
  assert.equal(destinationRegion("all", match.world), "all");
  assert.equal(destinationRegion(20, worlds[3]), "unassigned");
});
