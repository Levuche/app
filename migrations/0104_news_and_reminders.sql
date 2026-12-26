-- News for people who signed up on a page, and one reminder of a checkout
-- left unpaid (#279). Both are off until BUYER_EMAILS is on.

-- A newsletter sign-up asked to confirm by email. Only a confirmed one is
-- ever sent a creator's news. The address stays in the answer itself
-- (form_answers), so a deleted answer is off the list; here is only its
-- one-way hash with the page's id. One of the page tables.
CREATE TABLE news_signups (
  -- 32 random hex characters: also the code in the confirm link.
  id TEXT PRIMARY KEY CHECK (length(id) = 32),
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  answer_id TEXT NOT NULL UNIQUE REFERENCES form_answers (id) ON DELETE CASCADE,
  email_key TEXT NOT NULL CHECK (length(email_key) = 64),
  -- The page's name as the email gave it.
  seller_name TEXT NOT NULL CHECK (length(seller_name) BETWEEN 1 AND 200),
  -- The version of the confirm words they were asked with.
  wording_version TEXT NOT NULL CHECK (length(wording_version) BETWEEN 1 AND 40),
  asked_at TEXT NOT NULL,
  confirmed_at TEXT
);
CREATE INDEX news_signups_by_site ON news_signups (site_id, email_key);
CREATE INDEX news_signups_asked ON news_signups (asked_at);

-- Who an email was written for: everyone who said yes, those who signed up,
-- or one product's buyers (item_id).
ALTER TABLE buyer_emails ADD COLUMN audience TEXT NOT NULL DEFAULT 'buyers'
  CHECK (audience IN ('buyers', 'everyone', 'signups', 'product'));
-- What a copy's order_id is: Buildbase's order, or a news_signups id.
ALTER TABLE buyer_email_recipients ADD COLUMN person TEXT NOT NULL
  DEFAULT 'order' CHECK (person IN ('order', 'signup'));

-- The reminder of one unpaid checkout whose buyer ticked the box: a
-- `checkout-reminder` row in buyer_consents, which names the seller. Written
-- by the job that sends it, a day later. No address, as above. One of the
-- selling tables, so no foreign key to `sites`.
CREATE TABLE checkout_reminders (
  order_id TEXT PRIMARY KEY CHECK (length(order_id) BETWEEN 1 AND 64),
  -- 32 random hex characters: also the code in its stop link.
  id TEXT NOT NULL UNIQUE CHECK (length(id) = 32),
  site_id TEXT NOT NULL CHECK (length(site_id) BETWEEN 1 AND 100),
  seller_name TEXT CHECK (length(seller_name) BETWEEN 1 AND 200),
  email_key TEXT CHECK (email_key IS NULL OR length(email_key) = 64),
  -- When the box was ticked.
  asked_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'sent', 'skipped', 'failed')),
  tries INTEGER NOT NULL DEFAULT 0,
  -- The last try.
  at TEXT
);
CREATE INDEX checkout_reminders_by_site
  ON checkout_reminders (site_id, email_key);
CREATE INDEX checkout_reminders_sent ON checkout_reminders (status, at);
-- The job looks only for these, by when they were ticked.
CREATE INDEX buyer_consents_reminders ON buyer_consents (consented_at)
  WHERE kind = 'checkout-reminder';
