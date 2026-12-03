-- Additive migration: the existing documents table is never rewritten.
CREATE TABLE draft_recovery (
    slot INTEGER PRIMARY KEY CHECK(slot = 1),
    generation INTEGER NOT NULL DEFAULT 0 CHECK(generation >= 0),
    document_id INTEGER,
    expected_revision INTEGER,
    title TEXT,
    body TEXT,
    CHECK((title IS NULL AND body IS NULL AND document_id IS NULL AND expected_revision IS NULL)
       OR (title IS NOT NULL AND body IS NOT NULL
           AND ((document_id IS NULL AND expected_revision IS NULL)
             OR (document_id IS NOT NULL AND document_id > 0
                 AND expected_revision IS NOT NULL AND expected_revision > 0))))
);
INSERT INTO draft_recovery(slot) VALUES (1);
PRAGMA user_version = 2;
