-- The pack_grants backfill (#197), the same INSERT as
-- migrations/0019_pack_grants.sql: every Media pack player in a page's
-- published versions is kept on that page. Safe to run again (INSERT OR
-- IGNORE). The owner runs it once more right after the production deploy
-- that brings migration 0019, for a player published between the
-- migration and the new Worker (docs/DATABASE.md, "Pack grants"):
--   npx wrangler d1 execute levuche-app --remote --file scripts/pack-grants-backfill.sql
-- blocks.test.ts checks it matches the migration.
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
