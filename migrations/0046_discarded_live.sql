-- Discard on one line of What changed (app#1062): a discard of some of the
-- draft's changes keeps the draft as it was, like a discard of them all
-- (0045), but leaves the draft changed, so its changed time no longer
-- says which version was live. `live_version` does: the copy can be put
-- back only while that version is still the live one and nothing has
-- changed the draft since. Null in a row made before this column, which
-- was always a discard of every change.
ALTER TABLE discarded_drafts ADD COLUMN live_version INTEGER;
