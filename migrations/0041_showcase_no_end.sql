-- Showcases and their share links no longer end (owner, 10 Dec 2026): a
-- link can't be guessed and the pages stay out of search and analytics, so
-- the 30-day showcase end and the 15-day link end are gone. Every end is
-- now FOREVER (src/lib/showcase.ts). Removing a showcase still ends it.
--
-- showcase_made_at keeps when a page was made a showcase, which the team's
-- table sorts by; it used to be read off the end date less 30 days, so it
-- is filled the same way here.
ALTER TABLE sites ADD COLUMN showcase_made_at TEXT;

UPDATE sites
SET showcase_made_at = strftime('%Y-%m-%dT%H:%M:%fZ', showcase_ends_at, '-30 days')
WHERE showcase_for IS NOT NULL
  AND showcase_removed_at IS NULL
  AND showcase_ends_at IS NOT NULL
  AND showcase_ends_at < '9999';

-- Links still working now keep working, without an end. Links that already
-- ended stay ended: the team makes a new one.
UPDATE showcase_links
SET ends_at = '9999-12-31T23:59:59.999Z'
WHERE ends_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  AND site_id IN (
    SELECT id FROM sites
    WHERE showcase_for IS NOT NULL
      AND showcase_removed_at IS NULL
      AND (showcase_permanent = 1
        OR showcase_ends_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

-- Every showcase that wasn't removed or claimed no longer ends, including
-- one whose 30 days had run out: it opens at no link until a new one is made.
UPDATE sites
SET showcase_ends_at = '9999-12-31T23:59:59.999Z'
WHERE showcase_for IS NOT NULL
  AND showcase_removed_at IS NULL;
