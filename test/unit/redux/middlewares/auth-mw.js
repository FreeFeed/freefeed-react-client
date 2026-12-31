import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authMiddleware } from '../../../../src/redux/middlewares/auth-mw';
import {
  getBacklinks,
  subscribers,
  subscriptions,
  unauthenticated,
} from '../../../../src/redux/action-creators';
import { locationPush } from '../../../../src/services/nouter/redux';

describe('authMiddleware', () => {
  // The middleware dispatches the initial action by timer
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState(null, '', '/');
  });

  const visit = (path) => {
    window.history.replaceState(null, '', path);
    const dispatch = vi.fn();
    authMiddleware({ dispatch })(vi.fn())(unauthenticated({ initial: true }));
    return dispatch;
  };

  it.each([
    '/friends',
    '/settings/privacy',
    '/memories/20200101',
    '/filter/discussions',
    '/filter/direct?to=alice',
    '/filter/saves',
    '/filter/everything',
    '/filter/best_of',
    '/groups/create',
    '/invite',
    '/list/1/friends',
    '/search?q=cat',
    '/alice/settings',
    '/alice/manage-subscribers',
    '/alice/media',
    '/alice/calendar/2016/1',
  ])('should redirect signed-out visitor from %s to the sign in page', (path) => {
    expect(visit(path)).toHaveBeenCalledWith(
      locationPush(`/signin?back=${encodeURIComponent(path)}`),
    );
  });

  it.each([
    '/',
    '/alice',
    '/alice/abcdef',
    '/alice/subscribers',
    '/all-groups',
    '/articles',
    '/invited/123',
    '/friendsofcats',
    '/list',
    '/media',
    '/memories',
  ])('should not redirect signed-out visitor from %s', (path) => {
    expect(visit(path)).not.toHaveBeenCalled();
  });

  it.each([getBacklinks, subscribers, subscriptions])(
    'should allow signed-out visitor to load %o',
    (actionCreator) => {
      const next = vi.fn();
      const action = actionCreator('alice');
      const store = { dispatch: vi.fn(), getState: () => ({ authenticated: false }) };
      authMiddleware(store)(next)(action);
      expect(next).toHaveBeenCalledWith(action);
    },
  );
});
