-- Style presets (#730, owner 9 Dec 2026): a section's look saved under a
-- name and picked on other sections of the same kind on the same page. A
-- preset belongs to one page (site); "use on another page" copies it there
-- as that page's own. Presets are only the editor's: what a page draws is
-- each section's own settings, which applying or changing a preset writes,
-- so a live page never reads this table.
CREATE TABLE style_presets (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  -- The @levuche/ui block id it was saved from, as 'action-card'.
  block_type TEXT NOT NULL,
  -- The look: the section's Style-tab settings as they were saved.
  props TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(props)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (site_id, name)
);

-- Which sections follow a preset: one preset per section at most. Taking
-- the section off the page or deleting the preset ends the link; the
-- section keeps its look either way.
CREATE TABLE style_preset_sections (
  block_id TEXT PRIMARY KEY REFERENCES blocks (id) ON DELETE CASCADE,
  preset_id TEXT NOT NULL REFERENCES style_presets (id) ON DELETE CASCADE
);
CREATE INDEX style_preset_sections_by_preset
  ON style_preset_sections (preset_id);
