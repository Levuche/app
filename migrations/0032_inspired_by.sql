-- Which live page a new page started from (#8): the "Get your own page"
-- badge links to /new?like=<handle>, and a page made from that link with
-- the page's look keeps the source site's id here. Read only as a count
-- for the source page ("N pages started from yours"); never shown as a
-- list. No foreign key: a source page that is deleted later leaves the
-- id behind, which counts nothing.
ALTER TABLE sites ADD COLUMN inspired_by TEXT;
CREATE INDEX sites_inspired_by ON sites (inspired_by) WHERE inspired_by IS NOT NULL;
