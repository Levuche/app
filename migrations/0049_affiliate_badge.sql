-- The page owner's affiliate code on their live page's badge (Levuche
-- affiliate program). When the person who owns a page has joined the
-- program, the "Get your own page" badge and "Made with Levuche" carry
-- `ref=<their code>`, so a visitor who makes a page through them is
-- credited to the owner. Buildbase pays affiliates and refuses a code that
-- earns nothing (a self-referral, a paused or banned affiliate); this only
-- puts the code in the link.
--
-- One row per person who opened Levuche while signed in since this shipped:
-- their own code in the app's program as Buildbase answered it on the
-- server, with their session (GET /me/affiliates, src/lib/my-affiliate.ts),
-- never as a browser sent it. NULL: they haven't joined, or aren't active.
-- `read_at` says when it was last asked, so Home asks again at most every
-- few hours. Buildbase user ids only; an affiliate code is public already,
-- in every link the affiliate shares.
CREATE TABLE affiliate_codes (
  user_id TEXT PRIMARY KEY CHECK (length(user_id) BETWEEN 1 AND 100),
  code TEXT CHECK (
    code IS NULL OR (
      length(code) BETWEEN 3 AND 32
      AND code NOT GLOB '*[^A-Z0-9_-]*'
    )
  ),
  read_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- The code a live page's badge carries: its workspace owner's, copied from
-- affiliate_codes onto every page whose workspace they own (never an
-- admin's, editor's or viewer's, and never a showcase's), so the sites
-- Worker reads it with the page's own row. NULL: no code, the badge as
-- before. Like show_badge it applies at once, not through the draft.
ALTER TABLE sites ADD COLUMN badge_ref TEXT CHECK (
  badge_ref IS NULL OR (
    length(badge_ref) BETWEEN 3 AND 32
    AND badge_ref NOT GLOB '*[^A-Z0-9_-]*'
  )
);
