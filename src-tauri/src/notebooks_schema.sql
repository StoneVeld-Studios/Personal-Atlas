-- Add organisation without rewriting pages, revisions or recovery drafts.
CREATE TABLE notebooks (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(name) BETWEEN 1 AND 80)
);
CREATE TABLE document_notebooks (
    document_id INTEGER PRIMARY KEY REFERENCES documents(id) ON DELETE RESTRICT,
    notebook_id INTEGER NOT NULL REFERENCES notebooks(id) ON DELETE RESTRICT
);
CREATE INDEX notebook_members ON document_notebooks(notebook_id);
PRAGMA user_version = 4;
