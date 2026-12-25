/* global CONFIG, describe, it, expect */
import { render, screen } from '@testing-library/react';
import { createMemoryHistory } from 'history';
import { range } from 'lodash-es';

import AllGroups from '../../src/components/all-groups';
import { successAsyncState } from '../../src/redux/async-helpers';
import { Router } from '../../src/services/nouter';
import { StateProvider } from './state-provider';

const renderPage = (groupsCount) => {
  const groups = range(groupsCount).map((n) => ({
    id: `id-${n}`,
    username: `group${n}`,
    screenName: `group${n}`,
    type: 'group',
    createdAt: '0',
    subscribers: 1,
    postsByMonth: 1,
    authorsVariety: 1,
  }));
  const state = {
    allGroupsStatus: successAsyncState,
    allGroups: { withProtected: false, groups },
    user: {
      subscriptions: [],
      frontendPreferences: CONFIG.frontendPreferences.defaultValues,
    },
    users: Object.fromEntries(groups.map((g) => [g.id, g])),
    serverTimeAhead: 0,
  };
  render(
    <Router history={createMemoryHistory()}>
      <StateProvider state={state}>
        <AllGroups />
      </StateProvider>
    </Router>,
  );
};

describe('AllGroups', () => {
  it.each([
    [50, []],
    [51, ['1', '2']],
    [100, ['1', '2']],
    [101, ['1', '2', '3']],
  ])('should link to all pages of %d groups', (count, pages) => {
    renderPage(count);
    const links = screen.queryAllByRole('link', { name: /^\d+$/ });
    expect(links.map((link) => link.textContent)).toEqual(pages);
  });
});
