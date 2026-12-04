import { parseMarkdown } from "./markdownModel.ts";
import { resolvePageLink } from "./pageLinks.ts";
import type { DocumentSummary, Notebook } from "./documents";

interface MarkdownNode {
  type: string;
  children?: readonly MarkdownNode[];
  url?: string;
  identifier?: string;
  value?: string;
}
function walk(node: MarkdownNode, visit: (node: MarkdownNode) => void): void {
  visit(node);
  for (const child of node.children ?? []) walk(child, visit);
}

/** Count visible text in blocks, joining inline formatting runs so a word is
 * still one word even when only part of it has a different font size. */
function inlineText(node: MarkdownNode): string {
  if (node.type === "text" || node.type === "inlineCode") return node.value ?? "";
  if (node.type === "break") return " ";
  return node.children?.map(inlineText).join("") ?? "";
}
function countWords(node: MarkdownNode): number {
  const count = (text: string) => text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
  if (node.type === "paragraph" || node.type === "heading" || node.type === "tableCell") return count(inlineText(node));
  if (node.type === "code") return count(node.value ?? "");
  return node.children?.reduce((total, child) => total + countWords(child), 0) ?? 0;
}

export interface PageFacts { words: number; targets: number[]; unresolved: number; }

/** Match the preview's CommonMark parser, including reference links; never scan code as links. */
export function pageFacts(body: string, pages: readonly DocumentSummary[]): PageFacts {
  const root = parseMarkdown(body);
  const definitions = new Map<string, string>();
  walk(root, node => {
    if (node.type === "definition" && node.identifier && node.url !== undefined && !definitions.has(node.identifier)) {
      definitions.set(node.identifier, node.url);
    }
  });
  const targets = new Set<number>();
  const words = countWords(root);
  let unresolved = 0;
  walk(root, node => {
    const url = node.type === "link" ? node.url : node.type === "linkReference" ? definitions.get(node.identifier ?? "") : undefined;
    if (!url) return;
    const target = resolvePageLink(url, pages);
    if (target) targets.add(target.id);
    else if (/^atlas:page\//.test(url) || /\.md$/i.test(url) && !/^[a-z][a-z0-9+.-]*:/i.test(url)) unresolved += 1;
  });
  return { words, targets: [...targets], unresolved };
}

export interface ConnectionSnapshot {
  pages: DocumentSummary[];
  notebooks: Notebook[];
  facts: Map<number, PageFacts>;
}

export function connectionRoutes(snapshot: ConnectionSnapshot, id: number) {
  const facts = snapshot.facts.get(id);
  const destinations = new Set(facts?.targets ?? []);
  return {
    incoming: snapshot.pages.filter(page => snapshot.facts.get(page.id)?.targets.includes(id)),
    outgoing: snapshot.pages.filter(page => destinations.has(page.id)),
    unresolved: facts?.unresolved ?? 0,
  };
}
