/*
 * How many published versions keep their pictures (#1201). Versions are
 * never deleted (reports, policies and sales point at them), but only the
 * newest KEPT_VERSIONS, the live one and one a discarded draft would put
 * back keep their pictures and fonts, and only those can go live again.
 * Pictures that only older versions use are freed by sweepFiles, so taking
 * pictures out and publishing frees space once they fall out of the last
 * ten.
 */

/** How many of a page's newest versions keep their pictures. */
export const KEPT_VERSIONS = 10;

/**
 * SQL that is true for a kept version, with `v` a row of `versions`:
 * one of the newest KEPT_VERSIONS (numbers count up from 1 and none is
 * ever deleted), the live one, or one a discarded draft would make live.
 */
export const KEPT_VERSION_SQL = `(
  v.number > (SELECT coalesce(max(k.number), 0) FROM versions k
              WHERE k.site_id = v.site_id) - ${KEPT_VERSIONS}
  OR v.number = (SELECT ks.live_version FROM sites ks WHERE ks.id = v.site_id)
  OR v.number IN (SELECT kd.live_version FROM discarded_drafts kd
                  WHERE kd.site_id = v.site_id
                    AND kd.live_version IS NOT NULL))`;
