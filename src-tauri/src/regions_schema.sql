-- Regions are optional notebook memberships. Existing rows remain untouched.
CREATE TABLE regions (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(name) BETWEEN 1 AND 80)
);
CREATE TABLE notebook_regions (
    notebook_id INTEGER PRIMARY KEY REFERENCES notebooks(id) ON DELETE RESTRICT,
    region_id INTEGER NOT NULL REFERENCES regions(id) ON DELETE RESTRICT
);
CREATE INDEX region_members ON notebook_regions(region_id);
PRAGMA user_version = 5;
