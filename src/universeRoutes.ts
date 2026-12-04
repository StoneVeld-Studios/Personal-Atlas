import { pageFacts } from "./connectionsModel.ts";
import type { DocumentSummary } from "./documents";
import type { World } from "./universeModel";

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
