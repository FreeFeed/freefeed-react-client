/* global describe, it, expect */
import { render, screen } from '@testing-library/react';
import { createMemoryHistory } from 'history';

import PlainFeed from '../../src/components/plain-feed';
import { Route, Router } from '../../src/services/nouter';
import { StateProvider } from './state-provider';

const signedOutState = {
  authenticated: false,
  user: { frontendPreferences: {} },
  feedViewState: { entries: [], feedError: null },
};

const renderRoute = (name) =>
  render(
    <Router history={createMemoryHistory({ initialEntries: ['/page'] })}>
      <StateProvider state={signedOutState}>
        <Route name={name} path="/page" component={PlainFeed} />
      </StateProvider>
    </Router>,
  );

describe('PlainFeed', () => {
  it.each(['everything', 'best_of', 'memories'])(
    'should ask signed-out visitor to sign in at the "%s" page',
    (name) => {
      renderRoute(name);
      expect(screen.getByRole('link', { name: 'sign in' })).toBeInTheDocument();
    },
  );

  it('should show the public "userMemories" page to signed-out visitor', () => {
    renderRoute('userMemories');
    expect(screen.queryByRole('link', { name: 'sign in' })).not.toBeInTheDocument();
    expect(screen.getByText('There are no posts in this feed.')).toBeInTheDocument();
  });
});
