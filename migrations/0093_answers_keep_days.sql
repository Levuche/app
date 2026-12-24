-- How long a page keeps what visitors send through its forms (#663): the
-- number of days the owner or an admin chose on the Answers tab, or NULL to
-- keep answers until someone deletes them, as every page did before. The
-- sites Worker's nightly job deletes older answers (src/lib/answers-keep.ts).
ALTER TABLE sites ADD COLUMN answers_keep_days INTEGER
  CHECK (answers_keep_days IN (30, 90, 180, 365, 730));
-- The nightly job reads only the pages that chose a number.
CREATE INDEX sites_answers_keep ON sites (answers_keep_days)
  WHERE answers_keep_days IS NOT NULL;
