/* global describe, it, expect */
import { render, screen } from '@testing-library/react';
import { createMemoryHistory } from 'history';

import Summary from '../../src/components/summary';
import Groups from '../../src/components/groups';
import GroupCreate from '../../src/components/group-create';
import GroupSettings from '../../src/components/group-settings';
import CalendarYear from '../../src/components/calendar/calendar-year';
import CalendarMonth from '../../src/components/calendar/calendar-month';
import CalendarDate from '../../src/components/calendar/calendar-date';
import { Route, Router } from '../../src/services/nouter';
import { StateProvider } from './state-provider';

const signedOutState = {
  authenticated: false,
  routeLoadingState: false,
  boxHeader: 'Best of week',
  user: { frontendPreferences: {} },
  users: { u1: { id: 'u1', username: 'alice', type: 'user' } },
  feedViewState: { entries: [] },
  groupCreateForm: {},
  getUserInfoStatuses: {},
  updateGroupPictureStatuses: {},
  calendarYearDays: null,
  calendarMonthDays: null,
};

function renderRoute(url, path, component) {
  return render(
    <Router history={createMemoryHistory({ initialEntries: [url] })}>
      <StateProvider state={signedOutState}>
        <Route path={path} component={component} />
      </StateProvider>
    </Router>,
  );
}

describe('Sign-in required pages', () => {
  it.each([
    ['Summary', '/summary/7', '/summary/:days', Summary, /you might want to subscribe/i],
    ['Groups', '/groups', '/groups', Groups, /your groups/i],
    ['GroupCreate', '/groups/create', '/groups/create', GroupCreate, /create a group/i],
    [
      'GroupSettings',
      '/alice/settings',
      '/:userName/settings',
      GroupSettings,
      /administrator of this group|group settings/i,
    ],
    [
      'CalendarYear',
      '/alice/calendar/2026',
      '/:userName/calendar/:year',
      CalendarYear,
      /you cannot access this page/i,
    ],
    [
      'CalendarMonth',
      '/alice/calendar/2026/12',
      '/:userName/calendar/:year/:month',
      CalendarMonth,
      /you cannot access this page/i,
    ],
    [
      'CalendarDate',
      '/alice/calendar/2026/12/25',
      '/:userName/calendar/:year/:month/:day',
      CalendarDate,
      /you cannot access this page/i,
    ],
  ])('%s asks signed-out visitor to sign in', (_name, url, path, component, forbiddenText) => {
    renderRoute(url, path, component);
    expect(screen.getByRole('link', { name: 'sign in' })).toBeInTheDocument();
    expect(screen.queryByText(forbiddenText)).not.toBeInTheDocument();
  });
});
