-- Staff funnel by week of site creation (docs/FUNNEL.md). Read only.
-- Run: npx wrangler d1 execute levuche-app --remote --file docs/sql/funnel.sql
-- Publishing needs the page bought, so a first publish also means paid.
WITH firsts AS (
  SELECT
    s.id,
    s.created_at,
    s.status,
    s.deleted_at,
    (SELECT min(v.published_at) FROM versions v WHERE v.site_id = s.id)
      AS first_published_at
  FROM sites s
)
SELECT
  strftime('%Y-W%W', created_at) AS week,
  count(*) AS created,
  count(first_published_at) AS published,
  sum(first_published_at IS NOT NULL
      AND julianday(first_published_at) - julianday(created_at) <= 7)
    AS published_in_7_days,
  sum(status = 'live') AS live_now,
  sum(first_published_at IS NOT NULL AND status IN ('offline', 'deleted'))
    AS published_then_gone
FROM firsts
GROUP BY week
ORDER BY week DESC
LIMIT 12;
