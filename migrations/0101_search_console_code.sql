-- The code Google Search Console gives a page's owner to prove the page is
-- theirs (src/lib/search-console.ts). It is on the live page's Home for
-- anyone to read, so it is no secret. Not part of the draft: it applies at
-- once, like hide_from_search. NULL: none.
ALTER TABLE sites ADD COLUMN search_console_code TEXT CHECK (
  search_console_code IS NULL OR (
    length(search_console_code) BETWEEN 20 AND 100
    AND search_console_code NOT GLOB '*[^A-Za-z0-9_-]*'
  )
);
