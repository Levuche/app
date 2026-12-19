-- Which @levuche/ui each version was published with (app#1177). A version
-- keeps data, not HTML, so the live page draws it with whatever ui the
-- Worker was built with: this says which ui drew it when it went out, to
-- tell a page that changed with a ui release from one that was republished.
-- Versions published before this column have none (NULL).
ALTER TABLE versions ADD COLUMN ui_version TEXT;
