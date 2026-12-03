import { createElement } from "react";
import type { Options } from "react-markdown";

/** Preview untrusted Markdown without executable HTML or network/navigation surfaces. */
export const previewOptions: Options = {
  skipHtml: true,
  components: {
    a: ({ children }) => createElement("span", { className: "preview-link" }, children),
    img: ({ alt }) => createElement("span", { className: "preview-image" }, "[Image: " + (alt || "untitled") + "]"),
  },
};
