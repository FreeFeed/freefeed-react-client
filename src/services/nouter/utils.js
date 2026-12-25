import { useEffect, useLayoutEffect } from 'react';
import { createPath } from 'history';
import { resolveLocalPath } from '../../utils/local-path';

/**
 * Add query parameters to the location object
 */
export function withQuery({ search, ...rest }) {
  const query = {};
  for (const [key, value] of new URLSearchParams(search)) {
    if (key in query) {
      if (Array.isArray(query[key])) {
        query[key].push(value);
      } else {
        query[key] = [query[key], value];
      }
    } else {
      query[key] = value;
    }
  }
  return { ...rest, search, query };
}

/**
 * Convert query object to 'search' string
 */
export function withoutQuery(loc) {
  if (typeof loc !== 'object' || loc === null || !('query' in loc)) {
    return loc;
  }
  const { query, ...rest } = loc;
  if (Object.keys(query).length === 0) {
    return { ...rest, search: '' };
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const v of value) {
        search.append(key, v);
      }
    } else {
      search.set(key, value);
    }
  }
  return { ...rest, search: `?${search.toString()}` };
}

export function isShallowEqual(obj1, obj2) {
  return Object.keys(obj1).every((key) => obj1[key] === obj2[key]);
}

/**
 * Event source for React's `useSyncExternalStore`. Returns a subscribe function
 * and a getter of the current value. Uses memoization to avoid updates if the
 * location 'key' hasn't changed.
 */
export function createLocationSource(history) {
  let cached = history.location;

  function refresh() {
    const next = history.location;
    if (cached.key !== next.key) {
      cached = next;
    }
    return cached;
  }

  return {
    get() {
      return refresh();
    },

    subscribe(handler) {
      return history.listen(() => {
        const before = cached;
        const after = refresh();
        if (after !== before) {
          handler();
        }
      });
    },
  };
}

export const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function warnInvalidDestination(to) {
  if (process.env.NODE_ENV === 'development') {
    // eslint-disable-next-line no-console
    console.warn('Ignored invalid navigation destination:', to);
  }
}

/**
 * Validate and normalize a local destination, then navigate via `history`.
 * Rejects invalid, off-origin, and non-HTTP(S) destinations without mutating
 * history.
 *
 * @param {import('history').History} history
 * @param {string|{pathname?: string, search?: string, hash?: string, query?: Record<string, string|string[]>}} to
 * @param {boolean|'auto'} [replace=false]
 */
export function navigate(history, to, replace = false) {
  let raw;
  if (typeof to === 'string') {
    raw = to;
  } else if (typeof to === 'object' && to !== null && !Array.isArray(to)) {
    const { pathname, search, hash } = withoutQuery(to);
    raw = createPath({
      pathname: pathname || history.location.pathname,
      search,
      hash,
    });
  } else {
    warnInvalidDestination(to);
    return;
  }

  const base = new URL(window.location.origin);
  base.pathname = history.location.pathname;
  base.search = history.location.search;
  base.hash = history.location.hash;

  const target = resolveLocalPath(raw, base);
  if (target === null) {
    warnInvalidDestination(to);
    return;
  }

  const shouldReplace = replace === 'auto' ? target === createPath(history.location) : replace;
  history[shouldReplace ? 'replace' : 'push'](target);
}
