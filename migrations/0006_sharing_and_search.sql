-- Sharing and search (#7): a page's own title and description for search
-- results and shared links, tagging links to other sites, and hiding a site
-- from search engines. How they're used: docs/SITES.md, "Sharing and search".

-- The title and description search engines and apps show for a page. NULL:
-- the profile block's name (or the handle) and tagline are used instead.
-- Part of the draft, so they go live when the site is published.
ALTER TABLE pages ADD COLUMN share_title TEXT;
ALTER TABLE pages ADD COLUMN share_description TEXT;

-- 1: links to other sites carry utm_source=levuche, so those sites can see
-- the visit came from this page. Off unless the creator turns it on. Part of
-- the draft, so it goes live when the site is published.
ALTER TABLE sites ADD COLUMN tag_links INTEGER NOT NULL DEFAULT 0
  CHECK (tag_links IN (0, 1));

-- 1: the live site asks search engines not to list it (noindex, in the page
-- and its headers) and offers no sitemap. Not part of the draft: it applies
-- at once, like taking a site offline.
ALTER TABLE sites ADD COLUMN hide_from_search INTEGER NOT NULL DEFAULT 0
  CHECK (hide_from_search IN (0, 1));
