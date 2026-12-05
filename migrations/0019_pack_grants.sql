-- Players kept from before section packs (#197, levuche-selling rule 15).
-- Until this deploy a pasted link added the Media pack's players (Spotify,
-- SoundCloud, Apple Music, Deezer, TikTok, Instagram and other players) to
-- any page for free. From this deploy a pasted link makes a link card, and
-- a pack section goes live only once the page owns its pack (the Publish
-- checks' pack-missing). A player that was already published stays: its
-- section is granted here, so publishing again never takes it off a live
-- page. The grant is for that one section: a copy of it, or a new player,
-- needs the pack.
--
-- This migration and the code that stops pasted links making free players
-- must go out in the same deploy (deploy.yml applies migrations just before
-- it deploys). scripts/pack-grants-backfill.sql is the same INSERT, safe to
-- run again: run it once more right after that production deploy, for a
-- player published between the migration and the new Worker.
CREATE TABLE pack_grants (
  site_id TEXT NOT NULL REFERENCES sites (id),
  -- The section kept, by its id in the draft and the versions (ids are
  -- never reused: a copy or a re-added player gets a new one).
  block_id TEXT NOT NULL CHECK (length(block_id) BETWEEN 1 AND 100),
  -- Its type when granted, for counting.
  block_type TEXT NOT NULL CHECK (length(block_type) BETWEEN 1 AND 60),
  -- The pack it would otherwise need.
  pack TEXT NOT NULL CHECK (pack IN ('growth', 'media', 'feeds', 'developer')),
  -- Why it's kept: before-packs, published before packs went on sale.
  reason TEXT NOT NULL CHECK (reason IN ('before-packs')),
  granted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (site_id, block_id)
);

-- The backfill: every Media pack player in a page's published versions,
-- the last one included (its live one too, after a rollback). The types are
-- PACK_PLAYERS in src/lib/blocks.ts; blocks.test.ts checks this list.
-- Purged pages have no versions left, so they get nothing.
INSERT OR IGNORE INTO pack_grants (site_id, block_id, block_type, pack, reason)
SELECT v.site_id, json_extract(b.value, '$.id'),
  json_extract(b.value, '$.type'), 'media', 'before-packs'
FROM versions v
JOIN sites s ON s.id = v.site_id
JOIN json_each(v.snapshot, '$.pages') p
JOIN json_each(p.value, '$.blocks') b
WHERE s.purged_at IS NULL
AND json_type(b.value, '$.id') = 'text'
AND json_extract(b.value, '$.type') IN (
  'spotify-embed', 'soundcloud-embed', 'apple-music-embed', 'deezer-embed',
  'tiktok-video', 'instagram-post', 'link-embed'
);
