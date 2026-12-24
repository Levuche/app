-- The addresses a site's pages went out at (#22), so one that gets a new
-- address keeps its old ones: a visitor there is sent on to where the page
-- is now. Written at each publish for every page but Home; an address that
-- another page takes is that page's from then on. The sites Worker reads it
-- only for an address the live version has no page or policy at.
CREATE TABLE page_addresses (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  -- The page's id, as versions keep it. No foreign key: the draft's row goes
  -- when the page is removed, and an older version can still hold it.
  page_id TEXT NOT NULL,
  PRIMARY KEY (site_id, path)
) WITHOUT ROWID;
