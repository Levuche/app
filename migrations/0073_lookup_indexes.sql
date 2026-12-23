-- Lookups that read a whole table for one page's rows (checked with
-- EXPLAIN QUERY PLAN, Dec 2026). Nothing about the data changes.

-- A policy's versions. The two indexes 0009 made are partial (numbered ones,
-- the one draft), so a search by policy alone couldn't use either, and every
-- screen of every page read every creator's versions, their text included,
-- to say whether something isn't live yet.
CREATE INDEX policy_versions_by_policy
  ON policy_versions (policy_id, status, number);

-- The addresses a page keeps held after changing its own (Settings), and
-- the held ones that are free again. The one index on a page's handles was
-- for its address now.
CREATE INDEX handles_held ON handles (site_id, free_at) WHERE kind = 'held';

-- The reports of one page, whose copies of it keep its pictures: read by
-- the clean-up after each upload and publish.
CREATE INDEX reports_by_site ON reports (site_id);
