-- Which reported sites the Levuche team was already emailed about today
-- (src/lib/report-alert.ts), so a site gets at most one alert a day however
-- many visitors report it. Only the site and the day: nothing about who
-- reported it. Rows older than a week are cleared as new alerts go out.
CREATE TABLE report_alerts (
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  -- The UTC day, as YYYY-MM-DD.
  day TEXT NOT NULL,
  PRIMARY KEY (site_id, day)
);
