/* global describe, it, expect */
import { render, screen } from '@testing-library/react';
import { createMemoryHistory } from 'history';

import UserMedia from '../../src/components/user-media';
import { Route, Router } from '../../src/services/nouter';
import { StateProvider } from './state-provider';

describe('UserMedia', () => {
  it('should ask signed-out visitor to sign in', () => {
    render(
      <Router history={createMemoryHistory({ initialEntries: ['/alice/media'] })}>
        <StateProvider state={{ authenticated: false, user: {}, users: {} }}>
          <Route path="/:userName/media" component={UserMedia} />
        </StateProvider>
      </Router>,
    );
    expect(screen.getByRole('link', { name: 'sign in' })).toBeInTheDocument();
  });
});
