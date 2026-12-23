-- Custom work on the sale card (#348). A Put on sale press of a Service
-- section keeps what else its card showed: the packages with their prices
-- and deposits, the delivery time and the questions, as one JSON text
-- (src/lib/selling/services.ts serviceText). NULL for anything else. The
-- live page and /buy draw from it, so buyers see what the creator
-- confirmed. No buyer's details are in it.
ALTER TABLE sale_confirmations ADD COLUMN service TEXT
  CHECK (service IS NULL OR length(service) BETWEEN 2 AND 20000);
