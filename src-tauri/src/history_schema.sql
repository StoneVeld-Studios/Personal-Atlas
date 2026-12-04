-- Preserve the current revision of every existing document. Earlier revisions
-- were never stored; the migration must not pretend to reconstruct them.
CREATE TABLE document_revisions (
    document_id INTEGER NOT NULL,
    revision INTEGER NOT NULL CHECK(revision > 0),
    title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
    body TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (document_id, revision)
);
INSERT INTO document_revisions (document_id, revision, title, body, updated_at)
SELECT id, revision, title, body, updated_at FROM documents;
PRAGMA user_version = 3;
