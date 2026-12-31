import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory } from 'history';
import { historyMiddlewareFactory } from '../../../../src/redux/middlewares/history-mw';
import { locationPush } from '../../../../src/services/nouter/redux';

const { origin } = window.location;

function setup(initialEntry = '/start/page?a=1#h') {
  const history = createMemoryHistory({ initialEntries: [initialEntry] });
  const dispatch = vi.fn();
  const next = vi.fn((action) => action);
  const listener = vi.fn();
  history.listen(listener);
  const middleware = historyMiddlewareFactory({ history })({ dispatch })(next);
  return { history, dispatch, next, listener, middleware };
}

describe('historyMiddleware', () => {
  // The middleware dispatches the initial location change by timer
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it.each([
    [`${origin}/posts/1?foo=bar#sec`, '/posts/1', '?foo=bar', '#sec'],
    ['next?b=2#top', '/start/next', '?b=2', '#top'],
    [
      { pathname: '/search', query: { q: 'hi', tag: ['a', 'b'] }, hash: '#res' },
      '/search',
      '?q=hi&tag=a&tag=b',
      '#res',
    ],
  ])('pushes valid LOCATION_PUSH destination %j', (to, pathname, search, hash) => {
    const { history, next, middleware } = setup();
    const action = locationPush(to);

    middleware(action);

    expect(next).toHaveBeenCalledWith(action);
    expect(history.action).toBe('PUSH');
    expect(history.index).toBe(1);
    expect(history.location).toMatchObject({ pathname, search, hash });
  });

  it('replaces history for LOCATION_PUSH with replace flag', () => {
    const { history, next, middleware } = setup();
    const action = locationPush({ pathname: '/replaced', query: { r: '1' }, hash: '#end' }, true);

    middleware(action);

    expect(next).toHaveBeenCalledWith(action);
    expect(history.action).toBe('REPLACE');
    expect(history.index).toBe(0);
    expect(history.location).toMatchObject({ pathname: '/replaced', search: '?r=1', hash: '#end' });
  });

  it.each([
    'https://evil.example/path',
    '//evil.example/path',
    '/\\evil.example/path',
    'javascript:alert(1)',
    'data:text/html,test',
    `blob:${origin}/abc`,
    { pathname: 'https://evil.example/path' },
    { pathname: '//evil.example/path' },
    null,
  ])('leaves history unchanged for rejected LOCATION_PUSH destination %j', (to) => {
    const { history, next, listener, middleware } = setup();
    const initialLocation = history.location;
    const action = locationPush(to);

    middleware(action);

    expect(next).toHaveBeenCalledWith(action);
    expect(listener).not.toHaveBeenCalled();
    expect(history.index).toBe(0);
    expect(history.location).toBe(initialLocation);
  });

  it('leaves history unchanged for rejected LOCATION_PUSH with replace flag', () => {
    const { history, next, listener, middleware } = setup();
    const initialLocation = history.location;
    const action = locationPush('https://evil.example/path', true);

    middleware(action);

    expect(next).toHaveBeenCalledWith(action);
    expect(listener).not.toHaveBeenCalled();
    expect(history.index).toBe(0);
    expect(history.location).toBe(initialLocation);
  });
});
