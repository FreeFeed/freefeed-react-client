/* global vi, describe, it, expect */
import { render, screen } from '@testing-library/react';
import { createMemoryHistory } from 'history';

import SideBar from '../../src/components/sidebar';
import { Router } from '../../src/services/nouter';
import { StateProvider } from './state-provider';

// Only the main navigation is tested here
vi.mock('../../src/components/recent-groups', () => ({ default: () => null }));
vi.mock('../../src/components/sidebar-homefeeds', () => ({ SidebarHomeFeeds: () => null }));
vi.mock('../../src/components/sidebar-memories', () => ({ SideBarMemories: () => null }));
vi.mock('../../src/components/donation-widget', () => ({ DonationWidget: () => null }));
vi.mock('../../src/components/user-picture', () => ({ UserPicture: () => null }));
vi.mock('../../src/components/user-name', () => ({ default: () => null }));
vi.mock('../../src/components/post/draft-with-count', () => ({
  WithDraftsCount: ({ children }) => children(0),
}));

const user = {
  id: 'user-id',
  username: 'alice',
  screenName: 'Alice',
  frontendPreferences: {},
  privateMeta: {},
};

describe('Sidebar', () => {
  it('links "Articles" to the list of own articles', () => {
    render(
      <StateProvider
        state={{
          user,
          sidebarOpened: false,
          signOutStatus: {},
          homeFeeds: [],
          homeFeedsStatus: { initial: false },
          userColorScheme: 'light',
        }}
      >
        <Router history={createMemoryHistory()}>
          <SideBar user={user} signOut={() => {}} />
        </Router>
      </StateProvider>,
    );

    expect(screen.getByRole('link', { name: 'Articles' })).toHaveAttribute(
      'href',
      '/alice/articles',
    );
  });
});
