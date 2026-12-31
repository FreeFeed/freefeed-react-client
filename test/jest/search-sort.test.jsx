/* global vi, beforeEach, afterEach, describe, it, expect */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from 'history';
import { applyMiddleware, createStore } from 'redux';
import { Provider } from 'react-redux';

import * as Api from '../../src/services/api';
import { Route, Router } from '../../src/services/nouter';
import SearchFeed from '../../src/components/search-feed';
import UserMedia from '../../src/components/user-media';
import { HeaderSearchForm } from '../../src/components/layout-header-search';
import { AdvancedSearchForm } from '../../src/components/advanced-search-form/advanced-search-form';
import { apiMiddleware } from '../../src/redux/middlewares/api-mw';
import { feedViewOptionsMiddleware } from '../../src/redux/middlewares/feed-view-options-mw';
import { feedViewOptions as feedViewOptionsReducer } from '../../src/redux/reducers';
import { bindRouteActions } from '../../src/redux/route-actions';
import { GET_SEARCH } from '../../src/redux/action-types';
import { request } from '../../src/redux/async-helpers';
import { ACTIVITY, CHRONOLOGIC } from '../../src/utils/feed-options';

vi.mock('../../src/components/lazy-component', () => ({
  lazyComponent: () => () => null,
}));
vi.mock('../../src/components/user-profile', () => ({ default: () => null }));
vi.mock('../../src/components/post/attachments/visual/container', () => ({
  VisualContainer: () => null,
}));

const originalFetch = globalThis.fetch;
const originalRequestAnimationFrame = globalThis.requestAnimationFrame;

const createJsonResponse = (payload = { posts: [], users: [], isLastPage: true }) => ({
  status: 200,
  headers: { has: () => false, get: () => null },
  json: () => Promise.resolve(payload),
});

beforeEach(() => {
  globalThis.fetch = vi.fn().mockImplementation(() => Promise.resolve(createJsonResponse()));
  globalThis.requestAnimationFrame = vi.fn(() => 0);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  globalThis.requestAnimationFrame = originalRequestAnimationFrame;
});

const baseState = {
  authenticated: true,
  user: { id: 'user-id', username: 'alice', frontendPreferences: {}, subscriptions: [] },
  boxHeader: 'Search',
  feedViewState: { entries: [], feedError: null, isLastPage: true },
  foundUsers: [],
  users: {},
  routeLoadingState: false,
  posts: {},
  attachments: {},
  isNSFWVisible: false,
  showHDRImages: false,
};

const chronologicalSearchOptions = {
  homeFeedSort: ACTIVITY,
  sort: CHRONOLOGIC,
  currentFeed: GET_SEARCH,
  currentFeedType: null,
};

const createRootReducer =
  (initialState) =>
  (state = initialState, action) => ({
    ...state,
    feedViewOptions: feedViewOptionsReducer(state.feedViewOptions, action),
  });

const captureActions = (actions) => () => (next) => (action) => {
  actions.push(action);
  return next(action);
};

const createTestStore = ({ actions, preloadedState = {} }) =>
  createStore(
    createRootReducer(baseState),
    { ...baseState, ...preloadedState },
    applyMiddleware(feedViewOptionsMiddleware, captureActions(actions), apiMiddleware),
  );

const searchActions = (actions) => actions.filter((action) => action.type === GET_SEARCH);

const openFeedOptions = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Feed ordering options' }));
};

const clickSortOption = async (name) => {
  if (!screen.queryByRole('button', { name })) {
    await openFeedOptions();
  }
  await userEvent.click(screen.getByRole('button', { name }));
};

const lastFetchParams = () =>
  new URL(globalThis.fetch.mock.calls.at(-1)[0], 'http://localhost').searchParams;

function NullComponent() {
  return null;
}

const createRouteProps = (store, name) => {
  const routeAction = bindRouteActions(store.dispatch)(name);
  return {
    onEnter: routeAction,
    onChange: vi.fn((_, next) => routeAction(next)),
  };
};

const renderRoutes = ({
  routeNames,
  initialEntry = '/',
  initialEntries,
  initialIndex,
  preloadedState = {},
  routes,
}) => {
  const history = createMemoryHistory({
    initialEntries: initialEntries ?? [initialEntry],
    initialIndex,
  });
  const actions = [];
  const store = createTestStore({ actions, preloadedState });
  const routeProps = Object.fromEntries(
    routeNames.map((name) => [name, createRouteProps(store, name)]),
  );

  render(
    <Provider store={store}>
      <Router history={history}>{routes(routeProps)}</Router>
    </Provider>,
  );

  return { history, store, actions };
};

const renderSearchRoute = ({
  initialEntry = '/search?q=cats',
  initialEntries,
  initialIndex,
  preloadedState = {},
} = {}) =>
  renderRoutes({
    routeNames: ['search'],
    initialEntry,
    initialEntries,
    initialIndex,
    preloadedState,
    routes: ({ search }) => <Route path="/search" component={SearchFeed} {...search} />,
  });

const renderUserMediaRoute = ({ initialEntry = '/alice/media' } = {}) =>
  renderRoutes({
    routeNames: ['userMedia'],
    initialEntry,
    routes: ({ userMedia }) => (
      <Route path="/:userName/media" component={UserMedia} {...userMedia} />
    ),
  });

const renderSearchAndMediaRoutes = () =>
  renderRoutes({
    routeNames: ['search', 'userMedia'],
    initialEntry: '/search?q=cats&sort=created',
    routes: ({ search, userMedia }) => (
      <>
        <Route path="/search" component={SearchFeed} {...search} />
        <Route path="/:userName/media" component={UserMedia} {...userMedia} />
      </>
    ),
  });

const renderHeaderSearch = ({ initialEntry = '/' } = {}) =>
  renderRoutes({
    routeNames: ['search'],
    initialEntry,
    routes: ({ search }) => (
      <>
        <HeaderSearchForm closeSearchForm={vi.fn()} />
        <Route path="/search" component={SearchFeed} {...search} />
      </>
    ),
  });

const renderAdvancedSearch = ({ initialEntry = '/search?q=cats&sort=created&advanced=1' } = {}) =>
  renderRoutes({
    routeNames: ['search'],
    initialEntry,
    routes: ({ search }) => (
      <>
        <AdvancedSearchForm />
        <Route path="/search" component={NullComponent} {...search} />
      </>
    ),
  });

describe('Api.getSearch', () => {
  it('omits sort=created when sortChronologically is false or omitted', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(createJsonResponse());

    await Api.getSearch({ search: 'cats', offset: 0 });
    await Api.getSearch({ search: 'cats', offset: 30, sortChronologically: false });

    const firstParams = new URL(globalThis.fetch.mock.calls[0][0], 'http://localhost').searchParams;
    const secondParams = new URL(globalThis.fetch.mock.calls[1][0], 'http://localhost')
      .searchParams;

    expect(firstParams.get('qs')).toBe('cats');
    expect(firstParams.get('offset')).toBe('0');
    expect(firstParams.get('sort')).toBeNull();
    expect(secondParams.get('qs')).toBe('cats');
    expect(secondParams.get('offset')).toBe('30');
    expect(secondParams.get('sort')).toBeNull();
  });

  it('appends sort=created when sortChronologically is true', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(createJsonResponse());

    await Api.getSearch({ search: 'cats', offset: 0, sortChronologically: true });
    await Api.getSearch({ search: 'cats and dogs', offset: 30, sortChronologically: true });

    const firstParams = new URL(globalThis.fetch.mock.calls[0][0], 'http://localhost').searchParams;
    const secondParams = new URL(globalThis.fetch.mock.calls[1][0], 'http://localhost')
      .searchParams;

    expect(firstParams.get('qs')).toBe('cats');
    expect(firstParams.get('offset')).toBe('0');
    expect(firstParams.get('sort')).toBe('created');
    expect(secondParams.get('qs')).toBe('cats and dogs');
    expect(secondParams.get('offset')).toBe('30');
    expect(secondParams.get('sort')).toBe('created');
  });
});

describe('SearchFeed sorting', () => {
  it('clears stale currentFeedType on request while search is still loading', async () => {
    globalThis.fetch = vi.fn(() => new Promise(() => {}));
    const { store, actions } = renderSearchRoute({
      preloadedState: {
        feedViewOptions: {
          homeFeedSort: ACTIVITY,
          sort: ACTIVITY,
          currentFeed: 'HOME',
          currentFeedType: 'RiverOfNews',
        },
      },
    });

    expect(actions.some((action) => action.type === request(GET_SEARCH))).toBe(true);
    expect(store.getState().feedViewOptions.currentFeed).toBe(GET_SEARCH);
    expect(store.getState().feedViewOptions.currentFeedType).toBeNull();

    await screen.findByRole('button', { name: 'Feed ordering options' });
    await openFeedOptions();

    expect(
      screen.getByRole('button', { name: 'Order by recent comments/likes' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Order by post date' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Show new posts in real-time' }),
    ).not.toBeInTheDocument();
  });

  it('shows sort options and hides realtime toggle when currentFeedType is null', async () => {
    const { store } = renderSearchRoute();

    await waitFor(() => expect(store.getState().feedViewOptions.currentFeedType).toBeNull());

    await openFeedOptions();

    expect(
      screen.getByRole('button', { name: 'Order by recent comments/likes' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Order by post date' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Show new posts in real-time' }),
    ).not.toBeInTheDocument();
  });

  it('opens a shared chronological search URL with chronological sort', async () => {
    const { store, actions } = renderSearchRoute({
      initialEntry: '/search?q=cats&sort=created',
      preloadedState: {
        feedViewOptions: {
          homeFeedSort: ACTIVITY,
          sort: ACTIVITY,
          currentFeed: 'HOME',
          currentFeedType: 'RiverOfNews',
        },
      },
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));

    expect(searchActions(actions)[0].payload).toEqual({
      search: 'cats',
      offset: 0,
      sortChronologically: true,
    });
    expect(store.getState().feedViewOptions.sort).toBe(CHRONOLOGIC);
    expect(lastFetchParams().get('sort')).toBe('created');
  });

  it('switches to chronological sort and back to activity, syncing the URL and requests', async () => {
    const { history, actions } = renderSearchRoute();

    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));

    await openFeedOptions();
    await userEvent.click(screen.getByRole('button', { name: 'Order by post date' }));

    await waitFor(() => expect(searchActions(actions)).toHaveLength(2));

    expect(history.location.pathname).toBe('/search');
    expect(new URLSearchParams(history.location.search).get('sort')).toBe('created');
    expect(searchActions(actions)[1].payload).toEqual({
      search: 'cats',
      offset: 0,
      sortChronologically: true,
    });
    expect(lastFetchParams().get('sort')).toBe('created');

    await clickSortOption('Order by recent comments/likes');

    await waitFor(() => expect(searchActions(actions)).toHaveLength(3));

    const params = new URLSearchParams(history.location.search);
    expect(params.get('q')).toBe('cats');
    expect(params.get('sort')).toBeNull();
    expect(searchActions(actions)[2].payload).toEqual({
      search: 'cats',
      offset: 0,
      sortChronologically: false,
    });
    expect(lastFetchParams().get('sort')).toBeNull();
  });

  it('switches to activity sort and removes sort from the URL', async () => {
    const { history, actions } = renderSearchRoute({
      initialEntry: '/search?q=cats&sort=created',
      preloadedState: { feedViewOptions: chronologicalSearchOptions },
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));

    await openFeedOptions();
    await userEvent.click(screen.getByRole('button', { name: 'Order by recent comments/likes' }));

    await waitFor(() => expect(searchActions(actions)).toHaveLength(2));

    expect(new URLSearchParams(history.location.search).get('sort')).toBeNull();
    expect(searchActions(actions)[1].payload).toEqual({
      search: 'cats',
      offset: 0,
      sortChronologically: false,
    });
  });

  it('keeps sort in sync across browser history navigation', async () => {
    const { history, store, actions } = renderSearchRoute({
      initialEntries: ['/search?q=cats', '/search?q=cats&sort=created'],
      initialIndex: 0,
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));

    expect(store.getState().feedViewOptions.sort).toBe(ACTIVITY);
    expect(lastFetchParams().get('sort')).toBeNull();

    act(() => {
      history.forward();
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(2));

    expect(store.getState().feedViewOptions.sort).toBe(CHRONOLOGIC);
    expect(searchActions(actions)[1].payload).toEqual({
      search: 'cats',
      offset: 0,
      sortChronologically: true,
    });
    expect(lastFetchParams().get('sort')).toBe('created');

    act(() => {
      history.back();
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(3));

    expect(store.getState().feedViewOptions.sort).toBe(ACTIVITY);
    expect(searchActions(actions)[2].payload).toEqual({
      search: 'cats',
      offset: 0,
      sortChronologically: false,
    });
    expect(lastFetchParams().get('sort')).toBeNull();
  });

  it('preserves URL sort and offset on paginated chronological search', async () => {
    const { actions } = renderSearchRoute({
      initialEntry: '/search?q=cats&sort=created&offset=30',
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));

    expect(searchActions(actions)[0].payload).toEqual({
      search: 'cats',
      offset: 30,
      sortChronologically: true,
    });
    const params = lastFetchParams();
    expect(params.get('offset')).toBe('30');
    expect(params.get('sort')).toBe('created');
  });

  it('switches to chronological sort from a paginated URL, dropping offset and keeping other params', async () => {
    const { history, actions } = renderSearchRoute({
      initialEntry: '/search?q=cats&offset=30&advanced=1',
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));

    await openFeedOptions();
    await userEvent.click(screen.getByRole('button', { name: 'Order by post date' }));

    await waitFor(() => expect(searchActions(actions)).toHaveLength(2));

    const params = new URLSearchParams(history.location.search);
    expect(params.get('q')).toBe('cats');
    expect(params.get('advanced')).toBe('1');
    expect(params.get('sort')).toBe('created');
    expect(params.get('offset')).toBeNull();
    expect(searchActions(actions)[1].payload).toEqual({
      search: 'cats',
      offset: 0,
      sortChronologically: true,
    });
  });

  it('switches to activity sort from a paginated chronological URL, dropping offset and sort', async () => {
    const { history, actions } = renderSearchRoute({
      initialEntry: '/search?q=cats&sort=created&offset=30&advanced=1',
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));

    await openFeedOptions();
    await userEvent.click(screen.getByRole('button', { name: 'Order by recent comments/likes' }));

    await waitFor(() => expect(searchActions(actions)).toHaveLength(2));

    const params = new URLSearchParams(history.location.search);
    expect(params.get('q')).toBe('cats');
    expect(params.get('advanced')).toBe('1');
    expect(params.get('sort')).toBeNull();
    expect(params.get('offset')).toBeNull();
    expect(searchActions(actions)[1].payload).toEqual({
      search: 'cats',
      offset: 0,
      sortChronologically: false,
    });
  });

  it('resets sort to activity when navigating directly to a search URL without sort', async () => {
    const { history, store, actions } = renderSearchRoute({
      initialEntry: '/search?q=cats&sort=created',
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));
    expect(store.getState().feedViewOptions.sort).toBe(CHRONOLOGIC);

    act(() => {
      history.push('/search?q=dogs');
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(2));

    expect(store.getState().feedViewOptions.sort).toBe(ACTIVITY);
    expect(searchActions(actions)[1].payload).toEqual({
      search: 'dogs',
      offset: 0,
      sortChronologically: false,
    });
    expect(lastFetchParams().get('sort')).toBeNull();
  });

  it('renders empty search without a sort menu', async () => {
    renderSearchRoute({ initialEntry: '/search' });

    await waitFor(() => expect(screen.getByText('Search')).toBeInTheDocument());

    expect(screen.queryByRole('button', { name: 'Feed ordering options' })).not.toBeInTheDocument();
  });
});

describe('UserMedia sorting', () => {
  it('requests media search results sorted by creation date', async () => {
    const { history, store, actions } = renderUserMediaRoute();

    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));

    await openFeedOptions();
    await userEvent.click(screen.getByRole('button', { name: 'Order by post date' }));

    await waitFor(() => expect(searchActions(actions)).toHaveLength(2));

    expect(store.getState().feedViewOptions.sort).toBe(CHRONOLOGIC);
    expect(searchActions(actions)[1].payload).toEqual({
      search: 'in:alice has:image,video',
      offset: 0,
      sortChronologically: true,
      feedName: 'userMedia_alice',
    });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/search?qs=in%3Aalice%20has%3Aimage%2Cvideo&offset=0&sort=created'),
      expect.any(Object),
    );
    expect(history.location.pathname).toBe('/alice/media');
    expect(new URLSearchParams(history.location.search).get('sort')).toBeNull();
  });

  it('does not leak search sort into UserMedia and retains UserMedia sort on pagination', async () => {
    const { history, store, actions } = renderSearchAndMediaRoutes();

    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));
    expect(store.getState().feedViewOptions.sort).toBe(CHRONOLOGIC);

    act(() => {
      history.push('/alice/media');
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(2));

    expect(store.getState().feedViewOptions.sort).toBe(ACTIVITY);
    expect(searchActions(actions)[1].payload).toEqual({
      search: 'in:alice has:image,video',
      offset: 0,
      sortChronologically: false,
      feedName: 'userMedia_alice',
    });

    await clickSortOption('Order by post date');

    await waitFor(() => expect(searchActions(actions)).toHaveLength(3));

    expect(store.getState().feedViewOptions.sort).toBe(CHRONOLOGIC);
    expect(searchActions(actions)[2].payload).toEqual({
      search: 'in:alice has:image,video',
      offset: 0,
      sortChronologically: true,
      feedName: 'userMedia_alice',
    });
    expect(new URLSearchParams(history.location.search).get('sort')).toBeNull();

    act(() => {
      history.push('/alice/media?offset=30');
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(4));

    expect(store.getState().feedViewOptions.sort).toBe(CHRONOLOGIC);
    expect(searchActions(actions)[3].payload).toEqual({
      search: 'in:alice has:image,video',
      offset: 30,
      sortChronologically: true,
      feedName: 'userMedia_alice',
    });
    expect(new URLSearchParams(history.location.search).get('sort')).toBeNull();
  });
});

describe('HeaderSearchForm re-search', () => {
  it('keeps sort=created when re-searching from a chronological search page', async () => {
    const { history, actions } = renderHeaderSearch({
      initialEntry: '/search?q=cats&sort=created',
    });

    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));

    expect(
      screen.getByRole('link', { name: /Advanced search options/ }).getAttribute('href'),
    ).toContain('sort=created');

    const input = screen.getByRole('textbox');
    await userEvent.clear(input);
    await userEvent.type(input, 'dogs');
    fireEvent.submit(input.closest('form'));

    await waitFor(() => expect(history.location.search).toContain('q=dogs'));
    await waitFor(() => expect(searchActions(actions)).toHaveLength(2));

    const params = new URLSearchParams(history.location.search);
    expect(history.location.pathname).toBe('/search');
    expect(params.get('q')).toBe('dogs');
    expect(params.get('sort')).toBe('created');
    expect(searchActions(actions)[1].payload).toEqual({
      search: 'dogs',
      offset: 0,
      sortChronologically: true,
    });
    expect(lastFetchParams().get('sort')).toBe('created');
  });

  it('does not add sort=created when searching from a non-search page', async () => {
    const { history, actions } = renderHeaderSearch({ initialEntry: '/?sort=created' });

    expect(
      screen.getByRole('link', { name: /Advanced search options/ }).getAttribute('href'),
    ).not.toContain('sort=created');

    const input = screen.getByRole('textbox');
    await userEvent.type(input, 'dogs');
    fireEvent.submit(input.closest('form'));

    await waitFor(() => expect(history.location.pathname).toBe('/search'));
    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));

    const params = new URLSearchParams(history.location.search);
    expect(params.get('q')).toBe('dogs');
    expect(params.get('sort')).toBeNull();
    expect(searchActions(actions)[0].payload).toEqual({
      search: 'dogs',
      offset: 0,
      sortChronologically: false,
    });
  });
});

describe('AdvancedSearchForm re-search', () => {
  it('keeps sort=created when searching from the advanced search form', async () => {
    const { history, actions } = renderAdvancedSearch();

    await waitFor(() => expect(searchActions(actions)).toHaveLength(1));

    const input = screen.getByRole('searchbox');
    await userEvent.clear(input);
    await userEvent.type(input, 'dogs');
    await userEvent.click(screen.getAllByRole('button', { name: 'Search' })[0]);

    await waitFor(() => expect(history.location.search).toContain('q=dogs'));
    await waitFor(() => expect(searchActions(actions)).toHaveLength(2));

    const params = new URLSearchParams(history.location.search);
    expect(history.location.pathname).toBe('/search');
    expect(params.get('q')).toBe('dogs');
    expect(params.get('sort')).toBe('created');
    expect(searchActions(actions)[1].payload).toEqual({
      search: 'dogs',
      offset: 0,
      sortChronologically: true,
    });
  });
});
