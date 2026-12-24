import { describe, expect, it, vi } from 'vitest';
import { authMiddleware } from '../../../../src/redux/middlewares/auth-mw';
import { getBacklinks, subscribers, subscriptions } from '../../../../src/redux/action-creators';

describe('Public requests of signed-out visitor', () => {
  it.each([getBacklinks, subscribers, subscriptions])(
    'should allow to load %o',
    (actionCreator) => {
      const next = vi.fn();
      const action = actionCreator('alice');
      const store = { dispatch: vi.fn(), getState: () => ({ authenticated: false }) };
      authMiddleware(store)(next)(action);
      expect(next).toHaveBeenCalledWith(action);
    },
  );
});
