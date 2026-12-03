import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import { previewOptions } from "../src/markdownPreview.ts";

const render = body => renderToStaticMarkup(createElement(Markdown, { ...previewOptions, children: body }));

test("preview renders Markdown structure and Unicode", () => {
  const markup = render("# Heading 🌍\n\n**bold** and *italic*\n\n- one\n- two\n\n```js\nconsole.log(1)\n```");
  for (const fragment of ["<h1>Heading 🌍</h1>", "<strong>bold</strong>", "<em>italic</em>", "<ul>", "<pre>"]) {
    assert.ok(markup.includes(fragment), markup);
  }
});
test("preview HTML, remote images and links cannot create active elements", () => {
  const markup = render('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[Bad](javascript:alert%281%29)\n\n![Tracker](https://example.com/track.png)\n\n[Remote](https://example.com)');
  assert.doesNotMatch(markup, /<(script|img|a)(\s|>)|onerror=|href=|src=/i);
  assert.ok(markup.includes("[Image: Tracker]"));
  assert.ok(markup.includes("Remote"));
});
