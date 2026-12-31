/**
 * Day n of a made-up story, as both databases write times. Day 0 is
 * 2027-01-04, a Monday.
 */
export const day = (n: number, hour = 9, minute = 0, second = 0): string =>
  new Date(Date.UTC(2027, 0, 4 + n, hour, minute, second)).toISOString();
