import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory } from 'history';
import { navigate } from '../../../src/services/nouter/utils';

const { origin } = window.location;

function createHistory(initialEntry = '/start/page?a=1#h') {
  const history = createMemoryHistory({ initialEntries: [initialEntry] });
  const listener = vi.fn();
  history.listen(listener);
  return { history, listener };
}

describe('Nouter: navigate', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns undefined when navigating', () => {
    const { history } = createHistory();
    expect(navigate(history, '/next')).toBeUndefined();
  });

  it.each([
    [`${origin}/posts/1?foo=bar#sec`, '/posts/1', '?foo=bar', '#sec'],
    ['/abs/path', '/abs/path', '', ''],
    ['next?b=2#top', '/start/next', '?b=2', '#top'],
    ['../other', '/other', '', ''],
    ['?c=3', '/start/page', '?c=3', ''],
    ['#new', '/start/page', '?a=1', '#new'],
    ['/.//evil.example/path', '/evil.example/path', '', ''],
    [`${origin}//evil.example/path`, '/evil.example/path', '', ''],
  ])('pushes valid string destination %j', (to, pathname, search, hash) => {
    const { history } = createHistory();

    navigate(history, to);

    expect(history.action).toBe('PUSH');
    expect(history.index).toBe(1);
    expect(history.location).toMatchObject({ pathname, search, hash });
  });

  it.each([
    [
      { pathname: '/search', query: { q: 'hi', tag: ['a', 'b'] }, hash: '#res' },
      '/search',
      '?q=hi&tag=a&tag=b',
      '#res',
    ],
    [{ pathname: '/items', search: '?x=1', hash: '#top' }, '/items', '?x=1', '#top'],
    [{ pathname: '/items', search: '?x=1', query: { y: '2' } }, '/items', '?y=2', ''],
    [{ pathname: '/items', search: '?x=1', query: {} }, '/items', '', ''],
    [{ query: { only: '1' }, hash: '#h2' }, '/start/page', '?only=1', '#h2'],
    [{ pathname: '', query: {} }, '/start/page', '', ''],
  ])('pushes valid object destination %j', (to, pathname, search, hash) => {
    const { history } = createHistory();

    navigate(history, to);

    expect(history.action).toBe('PUSH');
    expect(history.index).toBe(1);
    expect(history.location).toMatchObject({ pathname, search, hash });
  });

  it.each([
    ['/replaced?r=1#end', '/replaced', '?r=1', '#end'],
    [{ pathname: '/replaced', query: { r: '1' }, hash: '#end' }, '/replaced', '?r=1', '#end'],
  ])('replaces history entry when replace is true for %j', (to, pathname, search, hash) => {
    const { history } = createHistory();

    navigate(history, to, true);

    expect(history.action).toBe('REPLACE');
    expect(history.index).toBe(0);
    expect(history.location).toMatchObject({ pathname, search, hash });
  });

  it.each([
    'https://evil.example/path',
    '//evil.example/path',
    '/\\evil.example/path',
    '/\t/evil.example/path',
    'javascript:alert(1)',
    ' javascript:alert(1)',
    'data:text/html,test',
    `blob:${origin}/abc`,
    'mailto:user@example.com',
    'https://',
    { pathname: 'https://evil.example/path' },
    { pathname: '//evil.example/path' },
    { pathname: 'javascript:alert(1)' },
    null,
    undefined,
    123,
  ])('rejects invalid or unsupported destination %j without mutating history', (to) => {
    const { history, listener } = createHistory();
    const initialLocation = history.location;

    expect(navigate(history, to)).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
    expect(history.index).toBe(0);
    expect(history.location).toBe(initialLocation);
  });

  it('rejects invalid destination with replace without mutating history', () => {
    const { history, listener } = createHistory();
    const initialLocation = history.location;

    navigate(history, 'https://evil.example/path', true);

    expect(listener).not.toHaveBeenCalled();
    expect(history.index).toBe(0);
    expect(history.location).toBe(initialLocation);
  });

  it('rejects array destination without mutating history', () => {
    const { history, listener } = createHistory();
    const initialLocation = history.location;

    expect(navigate(history, ['//evil.example', '/a'])).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
    expect(history.index).toBe(0);
    expect(history.location).toBe(initialLocation);
  });

  it('navigates when initial history pathname starts with //', () => {
    const { history } = createHistory('//foo');

    navigate(history, '/bar');

    expect(history.action).toBe('PUSH');
    expect(history.index).toBe(1);
    expect(history.location).toMatchObject({ pathname: '/bar', search: '', hash: '' });
  });

  it('warns only in development when rejecting a destination', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { history } = createHistory();

    vi.stubEnv('NODE_ENV', 'test');
    navigate(history, 'https://evil.example/path');
    expect(warn).not.toHaveBeenCalled();

    vi.stubEnv('NODE_ENV', 'production');
    navigate(history, 'https://evil.example/path');
    expect(warn).not.toHaveBeenCalled();

    vi.stubEnv('NODE_ENV', 'development');
    navigate(history, 'https://evil.example/path');
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
