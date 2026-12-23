-- The page owner's affiliate program on their own page (app#1018): whether
-- anyone could join each program when Buildbase last listed it. The sites Worker
-- links /affiliates from a page's footer while one is, and asks Buildbase
-- again when a visitor opens it. Rows from before stay off until the owner
-- next opens Selling > Affiliates.
ALTER TABLE owner_programs
  ADD COLUMN is_open INTEGER NOT NULL DEFAULT 0 CHECK (is_open IN (0, 1));
