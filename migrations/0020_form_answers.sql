-- Answers visitors send through a form section on a live page (C7): the
-- creator's own questions, checked by the sites Worker with @levuche/ui's
-- checkFormAnswers before they are kept (sites/src/forms.ts). One row per
-- send. The creator reads them in the app and through list_form_answers;
-- each is emailed to the page's admins and posted to the form's webhook
-- when the form asks for that. No IP, user agent or cookie is kept: only
-- what the visitor typed into the questions. Rows go with the site.
CREATE TABLE form_answers (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- The page's address after the handle ('' for the home page) and the
  -- form section's block id, as published.
  page_path TEXT NOT NULL,
  block_id TEXT NOT NULL CHECK (length(block_id) BETWEEN 1 AND 64),
  -- The live version the visitor sent it from.
  version INTEGER NOT NULL,
  -- The checked answers, in the form's order: [{label, type, key?, value}].
  answers TEXT NOT NULL CHECK (json_valid(answers)),
  -- When the email to the page's admins was queued, and the webhook's
  -- answer ('ok', an HTTP status, 'failed'), or NULL when not asked for.
  emailed_at TEXT,
  webhook TEXT,
  -- When the creator first opened it in the app.
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- Newest first, per site; and the hourly cap counts a site's recent rows.
CREATE INDEX form_answers_by_site ON form_answers (site_id, created_at);
