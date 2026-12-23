-- Someone agreeing to the terms for sharing a creator's page, before they
-- join that page owner's own affiliate program (app#1018). One row per
-- press, for one program: a fan has no page, so it isn't a row in consents.
-- text_hash is the sha256 of the exact text shown, as consents keeps it.
-- Never an email, a name or the address it came from. Insert-only.
CREATE TABLE fan_agreements (
  id TEXT PRIMARY KEY,
  -- The Buildbase user who pressed the box.
  user_id TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 100),
  -- Buildbase's program id, as in owner_programs; kept after that row goes.
  program_id TEXT NOT NULL CHECK (
    length(program_id) = 24 AND program_id NOT GLOB '*[^a-f0-9]*'
  ),
  doc_slug TEXT NOT NULL CHECK (
    length(doc_slug) BETWEEN 1 AND 80 AND doc_slug NOT GLOB '*[^a-z0-9/-]*'
  ),
  version TEXT NOT NULL CHECK (length(version) BETWEEN 1 AND 40),
  text_hash TEXT NOT NULL CHECK (
    length(text_hash) = 64 AND text_hash NOT GLOB '*[^0-9a-f]*'
  ),
  -- Two capital letters, or NULL when unknown.
  country TEXT CHECK (
    country IS NULL OR (length(country) = 2 AND country NOT GLOB '*[^A-Z]*')
  ),
  accepted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX fan_agreements_by_person ON fan_agreements (user_id, program_id);
CREATE TRIGGER fan_agreements_no_update BEFORE UPDATE ON fan_agreements BEGIN
  SELECT RAISE(ABORT, 'fan_agreements are insert-only');
END;
CREATE TRIGGER fan_agreements_no_delete BEFORE DELETE ON fan_agreements BEGIN
  SELECT RAISE(ABORT, 'fan_agreements are insert-only');
END;
