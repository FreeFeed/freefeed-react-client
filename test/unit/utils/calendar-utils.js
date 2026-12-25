import { describe, expect, it } from 'vitest';
import { parseDateString } from '../../../src/utils/calendar-utils';
import { useTimeZone } from '../../helpers/time-zone';

describe('parseDateString', () => {
  // West of UTC (with DST), UTC itself, and the easternmost zone (UTC+14)
  const timeZones = ['America/Los_Angeles', 'UTC', 'Pacific/Kiritimati'];

  const testData = [
    { title: 'the first day of a year', dateString: '2026-01-01', parts: [2026, 0, 1] },
    { title: 'a leap day', dateString: '2024-02-29', parts: [2024, 1, 29] },
    { title: 'a day when the clocks change', dateString: '2024-03-10', parts: [2024, 2, 10] },
    { title: 'a date without leading zeros', dateString: '2024-8-7', parts: [2024, 7, 7] },
  ];

  for (const tz of timeZones) {
    describe(`in ${tz}`, () => {
      useTimeZone(tz);

      for (const { title, dateString, parts } of testData) {
        it(`should parse ${title} as a local midnight`, () => {
          const date = parseDateString(dateString);
          expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual(parts);
          expect([date.getHours(), date.getMinutes()]).toEqual([0, 0]);
        });
      }
    });
  }
});
