import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authMiddleware } from '../../../../src/redux/middlewares/auth-mw';
import { response } from '../../../../src/redux/action-helpers';
import { SIGN_IN, SIGN_UP } from '../../../../src/redux/action-types';
import { setToken } from '../../../../src/services/auth';
import { locationPush } from '../../../../src/services/nouter/redux';

describe('Redirect after sign in', () => {
  // The middleware dispatches the initial action by timer
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    setToken();
  });

  const signInWithBack = (type, back) => {
    const dispatch = vi.fn();
    const getState = () => ({
      routing: { locationBeforeTransitions: { pathname: '/signin', query: { back } } },
    });
    authMiddleware({ dispatch, getState })(vi.fn())({
      type: response(type),
      payload: { authToken: 'token' },
    });
    return dispatch;
  };

  it.each([SIGN_IN, SIGN_UP])('should return to the local page after %s', (type) => {
    expect(signInWithBack(type, '/filter/direct?to=alice')).toHaveBeenCalledWith(
      locationPush('/filter/direct?to=alice'),
    );
  });

  it.each([SIGN_IN, SIGN_UP])('should not leave the site after %s', (type) => {
    expect(signInWithBack(type, 'javascript:alert(1)')).toHaveBeenCalledWith(locationPush('/'));
  });
});
