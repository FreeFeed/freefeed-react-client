import { afterEach, beforeEach } from 'vitest';

/**
 * Runs the tests of the current 'describe' block in the given time zone and
 * restores the original one after each test. All test files share a single
 * process, so a time zone that is not restored would leak into other files.
 *
 * @param {string} tz
 */
export function useTimeZone(tz) {
  let originalTZ;

  beforeEach(() => {
    originalTZ = process.env.TZ;
    process.env.TZ = tz;
  });

  afterEach(() => {
    if (originalTZ === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = originalTZ;
    }
  });
}
