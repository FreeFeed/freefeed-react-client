/* global describe, it, expect */
import { render, screen } from '@testing-library/react';
import { createMemoryHistory } from 'history';

import Discussions from '../../src/components/discussions';
import { Router } from '../../src/services/nouter';
import { StateProvider } from './state-provider';

const signedOutState = {
  authenticated: false,
  user: { frontendPreferences: {} },
  feedViewState: { entries: [] },
};

describe('Discussions', () => {
  it.each(['/filter/discussions', '/filter/direct', '/filter/saves'])(
    'should ask signed-out visitor to sign in at %s',
    (path) => {
      render(
        <Router history={createMemoryHistory({ initialEntries: [path] })}>
          <StateProvider state={signedOutState}>
            <Discussions />
          </StateProvider>
        </Router>,
      );
      expect(screen.getByRole('link', { name: 'sign in' })).toBeInTheDocument();
      expect(screen.queryByRole('form')).not.toBeInTheDocument();
    },
  );
});
