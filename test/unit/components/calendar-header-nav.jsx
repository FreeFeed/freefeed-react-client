import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import CalendarHeaderNav from '../../../src/components/calendar/calendar-header-nav';
import { useTimeZone } from '../../helpers/time-zone';

// The real limits are computed once, on module load, in the time zone the
// tests were started in, so they are off by the zone offset once a test
// switches the zone. Compute them on every access instead, and pin the last
// available year to 2026.
vi.mock('../../../src/utils/calendar-utils', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    get MIN_DATE() {
      return new Date(actual.CALENDAR_START_YEAR, 0, 1);
    },
    get MAX_DATE() {
      return new Date(2026, 11, 31);
    },
  };
});

const renderNav = (props) => {
  const { container } = render(<CalendarHeaderNav username="alice" {...props} />);
  const link = (name) => {
    const el = screen.queryByRole('link', { name });
    return el ? { text: el.textContent, href: el.getAttribute('href') } : null;
  };
  return {
    current: container.querySelector('strong').textContent,
    prev: link(/←/),
    next: link(/→/),
  };
};

describe('<CalendarHeaderNav>', () => {
  // The dates must not shift west of UTC, where a UTC midnight is still the
  // previous local day. Time zones as such are covered by the parseDateString
  // tests.
  describe('west of UTC', () => {
    useTimeZone('America/Los_Angeles');

    it('should render the year page', () => {
      const nav = renderNav({
        mode: 'year',
        currentDate: '2025-01-01',
        previousDate: '2024-01-01',
        nextDate: '2026-01-01',
      });
      expect(nav.current).toBe('2025');
      expect(nav.prev).toEqual({ text: '← 2024', href: '/alice/calendar/2024' });
      expect(nav.next).toEqual({ text: '2026 →', href: '/alice/calendar/2026' });
    });

    it('should render the month page', () => {
      const nav = renderNav({
        mode: 'month',
        currentDate: '2024-01-01',
        previousDate: '2023-12-31',
        nextDate: '2024-02-01',
      });
      expect(nav.current).toBe('January 2024');
      expect(nav.prev).toEqual({ text: '← December 2023', href: '/alice/calendar/2023/12' });
      expect(nav.next).toEqual({ text: 'February 2024 →', href: '/alice/calendar/2024/02' });
    });

    it('should render the day page', () => {
      const nav = renderNav({
        mode: 'day',
        currentDate: '2024-08-27',
        previousDate: '2024-08-26',
        nextDate: '2024-09-01',
      });
      expect(nav.current).toBe('27 August 2024');
      expect(nav.prev).toEqual({ text: '← 26 August 2024', href: '/alice/calendar/2024/08/26' });
      expect(nav.next).toEqual({ text: '1 September 2024 →', href: '/alice/calendar/2024/09/01' });
      expect(document.title).toContain('alice\u2019s calendar for 27 August 2024 - ');
    });
  });

  // The first available day used to be out of range west of UTC, and the last
  // one east of UTC
  for (const tz of ['America/Los_Angeles', 'Pacific/Kiritimati']) {
    describe(`in ${tz}`, () => {
      useTimeZone(tz);

      it('should link to the first and the last available days', () => {
        const nav = renderNav({
          mode: 'day',
          currentDate: '2010-06-15',
          previousDate: '2000-01-01',
          nextDate: '2026-12-31',
        });
        expect(nav.prev?.href).toBe('/alice/calendar/2000/01/01');
        expect(nav.next?.href).toBe('/alice/calendar/2026/12/31');
      });
    });
  }

  it('should not link to the dates out of the available range', () => {
    const nav = renderNav({
      mode: 'day',
      currentDate: '2010-06-15',
      previousDate: '1999-12-31',
      nextDate: '2027-01-01',
    });
    expect(nav.prev).toBeNull();
    expect(nav.next).toBeNull();
  });

  it('should not render links without the neighbour dates', () => {
    const nav = renderNav({ mode: 'day', currentDate: '2024-08-27' });
    expect(nav.current).toBe('27 August 2024');
    expect(nav.prev).toBeNull();
    expect(nav.next).toBeNull();
  });
});
