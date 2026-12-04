import { createElement } from "react";
import type { Root, RootContent } from "hast";
import type { Options } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { DocumentSummary } from "./documents";
import { resolvePageLink } from "./pageLinks.ts";
import { remarkFontSize } from "./fontSize.ts";

/** Associate generated GFM checkboxes with their parsed list item's source offset. */
function sourcePositions({ visual }: { visual: boolean }) {
  return (tree: Root) => {
    function visit(node: Root | RootContent, offset?: number) {
      if (node.type === "element" && node.tagName === "li") offset = node.position?.start.offset;
      if (node.type === "element" && node.tagName === "input" && node.properties?.type === "checkbox" && offset !== undefined) {
        node.properties.dataAtlasTask = offset;
      }
      if (visual && node.type === "element" && /^h[1-6]$/.test(node.tagName) && node.position?.start.offset !== undefined) {
        node.properties.dataAtlasHeading = node.position.start.offset;
      }
      if ("children" in node) for (const child of node.children) visit(child, offset);
    }
    if (visual) for (const child of tree.children) {
      if (child.type === "element" && child.position?.start.offset !== undefined) child.properties.dataAtlasBlock = child.position.start.offset;
    }
    visit(tree);
  };
}

/** Never expose native navigation: only known local pages may become buttons. */
export function localPreviewOptions(pages: readonly DocumentSummary[], onOpen: (id: number) => void, onTask?: (offset: number, checked: boolean) => void, visual = false): Options {
  return {
    skipHtml: true,
    remarkPlugins: [[remarkGfm, { singleTilde: false }], remarkFontSize],
    rehypePlugins: [[sourcePositions, { visual }]],
    // Resolve only against the local catalogue; all other destinations are inert.
    urlTransform: url => resolvePageLink(url, pages) ? url : "",
    components: {
      a: ({ children, href }) => {
        const page = href ? resolvePageLink(href, pages) : undefined;
        return page
          ? createElement("button", { type: "button", className: "preview-page-link", onClick: () => onOpen(page.id), title: `Open ${page.title}` }, children)
          : createElement("span", { className: "preview-link", title: "External, missing or ambiguous link" }, children);
      },
      img: ({ alt }) => createElement("span", { className: "preview-image" }, "[Image: " + (alt || "untitled") + "]"),
      input: ({ node, checked }) => {
        const offset = node?.properties.dataAtlasTask;
        const editable = onTask !== undefined && typeof offset === "number";
        return createElement("input", { type: "checkbox", checked: Boolean(checked), disabled: !editable,
          "aria-label": checked ? "Mark task incomplete" : "Mark task complete",
          onChange: editable ? event => onTask(offset, event.currentTarget.checked) : undefined });
      },
    },
  };
}
export const previewOptions = localPreviewOptions([], () => {});
