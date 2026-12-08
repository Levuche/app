-- Own-domain renewal reminders (#590): the sites Worker's nightly job emails
-- the page's owner and admins 30 and 7 days before a domain's paid year
-- ends, and on the day it ends (src/lib/domain-reminders.ts). These two
-- columns keep each email to once: the last reminder sent ('30', '7' or
-- 'ended') and the paid_until it was about. A new year (another paid_until)
-- starts the reminders again.
ALTER TABLE site_domains ADD COLUMN reminded TEXT
  CHECK (reminded IS NULL OR reminded IN ('30', '7', 'ended'));
ALTER TABLE site_domains ADD COLUMN reminded_for TEXT;
