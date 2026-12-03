import { createElement } from "react";
import type { Options } from "react-markdown";
import type { DocumentSummary } from "./documents";
import { resolvePageLink } from "./pageLinks.ts";
import { remarkFontSize } from "./fontSize.ts";

/** Never expose native navigation: only known local pages may become buttons. */
export function localPreviewOptions(pages: readonly DocumentSummary[], onOpen: (id: number) => void): Options {
  return {
    skipHtml: true,
    remarkPlugins: [remarkFontSize],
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
    },
  };
}
export const previewOptions = localPreviewOptions([], () => {});
