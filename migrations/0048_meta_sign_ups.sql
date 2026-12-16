-- Levuche's own sign-ups already sent to Meta's Conversions API
-- (src/app/api/conversions/sign-up, docs/DEPLOY.md "Meta ads"): one row per
-- person, so a reload or a second tab never sends a second
-- CompleteRegistration. Only the Buildbase user id and when; the email
-- goes to Meta hashed and is never kept here.
CREATE TABLE meta_sign_ups (
  user_id TEXT PRIMARY KEY CHECK (length(user_id) BETWEEN 1 AND 200),
  sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
