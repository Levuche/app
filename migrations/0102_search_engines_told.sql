-- What search engines were last told of a site (sites/src/search-engines.ts):
-- its address and live version then, as host#version, or host#off once it
-- was gone. NULL: never told. A site whose own state says something else is
-- told again. Nothing about its creator or visitors.
ALTER TABLE sites ADD COLUMN search_told TEXT
  CHECK (search_told IS NULL OR length(search_told) BETWEEN 1 AND 300);
