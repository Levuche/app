-- A call's length on the sale card (#369). A Put on sale press for a call
-- keeps how long one booking lasts, in minutes, so the live page shows the
-- length the creator confirmed and a new length asks them again. Null for
-- anything that isn't booked by time, and for every press before this.
ALTER TABLE sale_confirmations ADD COLUMN minutes INTEGER
  CHECK (minutes IS NULL OR minutes > 0);
