-- Read only: how many Media pack players are on pages (#197), to record
-- before the deploy that stops pasted links making free players. Nothing
-- here writes. The owner runs it against production before the release:
--   npx wrangler d1 execute levuche-app --remote --file scripts/pack-players-count.sql
-- After the deploy, what was kept:
--   npx wrangler d1 execute levuche-app --remote --command "SELECT count(*) AS sections, count(DISTINCT site_id) AS pages FROM pack_grants"
-- The types are PACK_PLAYERS in src/lib/blocks.ts.
--
-- live: players in the version each page shows (live, offline or paused).
SELECT 'live' AS players, count(*) AS sections,
  count(DISTINCT s.id) AS pages
FROM sites s
JOIN versions v ON v.site_id = s.id AND v.number = s.live_version
JOIN json_each(v.snapshot, '$.pages') p
JOIN json_each(p.value, '$.blocks') b
WHERE s.status IN ('live', 'offline', 'paused')
AND json_extract(b.value, '$.type') IN (
  'spotify-embed', 'soundcloud-embed', 'apple-music-embed', 'deezer-embed',
  'tiktok-video', 'instagram-post', 'link-embed'
)
UNION ALL
-- draft-only: players in a draft that no published version holds, which
-- need the Media pack to go live after the deploy.
SELECT 'draft-only', count(*), count(DISTINCT s.id)
FROM blocks bl
JOIN pages pg ON pg.id = bl.page_id AND pg.removed = 0
JOIN sites s ON s.id = pg.site_id AND s.status != 'deleted'
WHERE bl.type IN (
  'spotify-embed', 'soundcloud-embed', 'apple-music-embed', 'deezer-embed',
  'tiktok-video', 'instagram-post', 'link-embed'
)
AND NOT EXISTS (
  SELECT 1 FROM versions v
  JOIN json_each(v.snapshot, '$.pages') p
  JOIN json_each(p.value, '$.blocks') b
  WHERE v.site_id = s.id AND json_extract(b.value, '$.id') = bl.id
);
