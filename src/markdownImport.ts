/** Import only a file explicitly selected by the user. Never resolve paths. */
export async function importMarkdown(file: File): Promise<{ title: string; body: string }> {
  if (!/\.(md|markdown)$/i.test(file.name)) {
    throw new Error("Choose a .md or .markdown file.");
  }
  if (file.size > 4 * 1024 * 1024) {
    throw new Error("The Markdown file exceeds the 4 MiB local editor safety limit.");
  }
  const bytes = await file.arrayBuffer();
  let body: string;
  try {
    body = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("Choose a valid UTF-8 Markdown file.");
  }
  const title = Array.from(file.name.replace(/\.(md|markdown)$/i, "").trim()).slice(0, 200).join("") || "Imported page";
  return { title, body };
}
