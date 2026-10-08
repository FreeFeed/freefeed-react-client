/* global vi, beforeEach, describe, it, expect */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from 'history';
import { applyMiddleware, combineReducers, createStore } from 'redux';
import { Provider } from 'react-redux';

import { apiMiddleware } from '../../src/redux/middlewares/api-mw';
import { articleLists, articleListStatuses } from '../../src/redux/reducers/articles';
import { GET_ARTICLES } from '../../src/redux/action-types';
import { getArticles as getArticlesRequest } from '../../src/services/api';
import { Route, Router } from '../../src/services/nouter';
import { articlesRoute } from '../../src/components/articles/routes';
import {
  deleteAllDrafts,
  existingArticleURI,
  newArticleURI,
  setDraftField,
  setSavingEnabled,
} from '../../src/services/drafts';
import ListPage from '../../src/components/articles/list';

vi.mock('../../src/services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getArticles: vi.fn(),
}));

describe('Articles list', () => {
  const rootReducer = combineReducers({
    articleLists,
    articleListStatuses,
    authenticated: (state = false) => state,
    serverTimeAhead: (state = 0) => state,
    user: (state = {}) => state,
  });

  const ownState = {
    authenticated: true,
    user: {
      id: 'user-id',
      username: 'alice',
      frontendPreferences: { timeDisplay: { amPm: false, absolute: false } },
    },
  };

  const history = createMemoryHistory();

  beforeEach(() => {
    setSavingEnabled('user-id', true);
    deleteAllDrafts();
    history.replace('/alice/articles');
  });

  const renderList = (preloadedState = ownState) => {
    const actions = [];
    const captureActions = () => (next) => (action) => {
      actions.push(action);
      return next(action);
    };
    const store = createStore(
      rootReducer,
      preloadedState,
      applyMiddleware(captureActions, apiMiddleware),
    );

    render(
      <Provider store={store}>
        <Router history={history}>
          <Route path="/:userName/articles">
            <ListPage />
          </Route>
        </Router>
      </Provider>,
    );

    return actions;
  };

  it('loads and displays published articles and drafts', async () => {
    getArticlesRequest.mockImplementation(({ published }) =>
      Promise.resolve({
        status: 200,
        headers: { has: () => false },
        json: () =>
          Promise.resolve({
            articles: [
              {
                id: published ? 'published-id' : 'draft-id',
                title: published ? 'Published article' : 'Draft article',
                digest: published ? 'Published digest' : 'Draft digest',
                updatedAt: '2026-09-27T10:00:00.000Z',
              },
            ],
            isLastPage: true,
          }),
      }),
    );

    const actions = renderList();

    expect(screen.getByText('Loading articles...')).toBeInTheDocument();
    expect(await screen.findByText('Published article')).toBeInTheDocument();
    expect(screen.getByText('Draft article')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Draft article' })).toHaveAttribute(
      'href',
      '/alice/articles/draft-id',
    );
    expect(screen.getByRole('link', { name: 'Published article' })).toHaveAttribute(
      'href',
      '/alice/articles/published-id',
    );
    expect(
      actions.filter((action) => action.type === GET_ARTICLES).map((action) => action.payload),
    ).toEqual([
      { published: true, author: 'alice' },
      { published: false, author: 'alice' },
    ]);
  });

  it('shows an error when loading fails', async () => {
    getArticlesRequest.mockResolvedValue({
      status: 500,
      headers: { has: () => false },
      json: () => Promise.resolve({ err: 'Request failed' }),
    });

    renderList();

    expect(
      await screen.findByText('Cannot load articles: Request failed; Request failed'),
    ).toBeInTheDocument();
  });

  it('shows empty states when both lists are empty', async () => {
    getArticlesRequest.mockResolvedValue({
      status: 200,
      headers: { has: () => false },
      json: () => Promise.resolve({ articles: [], isLastPage: true }),
    });

    renderList();

    expect(await screen.findByText('No published articles.')).toBeInTheDocument();
    expect(screen.getByText('No drafts.')).toBeInTheDocument();
  });

  describe("other user's articles", () => {
    const mockByAuthor = () =>
      getArticlesRequest.mockImplementation(({ published, author }) =>
        Promise.resolve({
          status: 200,
          headers: { has: () => false },
          json: () =>
            Promise.resolve({
              articles: published
                ? [
                    {
                      id: `${author}-id`,
                      shortId: `${author}-short`,
                      title: `Article of ${author}`,
                      updatedAt: '2026-09-27T10:00:00.000Z',
                    },
                  ]
                : [],
              isLastPage: true,
            }),
        }),
      );

    it.each([
      ['a signed-in user', ownState],
      [
        'an anonymous visitor',
        { authenticated: false, user: { frontendPreferences: ownState.user.frontendPreferences } },
      ],
    ])('shows the published articles only for %s', async (_, state) => {
      mockByAuthor();
      history.replace('/bob/articles');
      const actions = renderList(state);

      const link = await screen.findByRole('link', { name: 'Article of bob' });
      expect(link).toHaveAttribute('href', '/bob/articles/bob-short');
      expect(screen.getByText('Published articles')).toBeInTheDocument();
      expect(screen.queryByText('Drafts')).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Create a new article' })).not.toBeInTheDocument();
      expect(
        actions.filter((action) => action.type === GET_ARTICLES).map((action) => action.payload),
      ).toEqual([{ published: true, author: 'bob' }]);
    });

    it('does not mix the lists of different authors', async () => {
      mockByAuthor();
      history.replace('/bob/articles');
      renderList();
      await screen.findByText('Article of bob');

      act(() => history.push('/carol/articles'));

      expect(await screen.findByText('Article of carol')).toBeInTheDocument();
      expect(screen.queryByText('Article of bob')).not.toBeInTheDocument();
    });
  });

  describe('canonical username', () => {
    const mockList = (articles) =>
      getArticlesRequest.mockResolvedValue({
        status: 200,
        headers: { has: () => false },
        json: () =>
          Promise.resolve({
            articles,
            users: [{ id: 'bob-id', username: 'bob' }],
            isLastPage: true,
          }),
      });
    const bobArticle = {
      id: 'article-id',
      authorId: 'bob-id',
      title: 'Article of bob',
      updatedAt: '2026-09-27T10:00:00.000Z',
    };

    it.each([
      ['wrong case', '/Bob/articles?a=1#b'],
      ['an old username', '/old-bob/articles?a=1#b'],
    ])('replaces %s with the canonical username', async (_, path) => {
      mockList([bobArticle]);
      history.replace(path);
      renderList();

      await waitFor(() => expect(history.location.pathname).toBe('/bob/articles'));
      expect(history.location.search).toBe('?a=1');
      expect(history.location.hash).toBe('#b');
      expect(await screen.findByText('Article of bob')).toBeInTheDocument();
    });

    it('keeps the URL of an empty list', async () => {
      mockList([]);
      history.replace('/Bob/articles');
      renderList();

      expect(await screen.findByText('No published articles.')).toBeInTheDocument();
      expect(history.location.pathname).toBe('/Bob/articles');
    });

    it('keeps the canonical URL', async () => {
      mockList([bobArticle]);
      history.replace('/bob/articles');
      const replace = vi.spyOn(history, 'replace');
      renderList();

      expect(await screen.findByText('Article of bob')).toBeInTheDocument();
      expect(replace).not.toHaveBeenCalled();
      expect(getArticlesRequest).toHaveBeenCalledTimes(1);
    });
  });

  describe('routes', () => {
    const renderRoutes = (path, preloadedState = ownState) => {
      history.replace(path);
      render(
        <Provider store={createStore(rootReducer, preloadedState, applyMiddleware(apiMiddleware))}>
          <Router history={history}>
            <Route path="/" nest>
              {articlesRoute('articles')}
            </Route>
          </Router>
        </Provider>,
      );
    };

    beforeEach(() => {
      getArticlesRequest.mockResolvedValue({
        status: 200,
        headers: { has: () => false },
        json: () => Promise.resolve({ articles: [], isLastPage: true }),
      });
    });

    it('redirects /articles to the own list of a signed-in user', async () => {
      renderRoutes('/articles');

      expect(await screen.findByText('No published articles.')).toBeInTheDocument();
      expect(history.location.pathname).toBe('/alice/articles');
      expect(screen.getByRole('link', { name: 'Create a new article' })).toBeInTheDocument();
    });

    it('redirects an anonymous visitor of /articles to the sign-in page', async () => {
      renderRoutes('/articles', { authenticated: false, user: {} });

      await waitFor(() => expect(history.location.pathname).toBe('/signin'));
      expect(history.location.search).toBe('?back=%2Farticles');
    });

    it('shows the list of another user to an anonymous visitor', async () => {
      renderRoutes('/bob/articles', { authenticated: false, user: {} });

      expect(await screen.findByText('No published articles.')).toBeInTheDocument();
      expect(history.location.pathname).toBe('/bob/articles');
      expect(getArticlesRequest).toHaveBeenCalledTimes(1);
      expect(getArticlesRequest.mock.calls[0][0]).toMatchObject({ published: true, author: 'bob' });
    });
  });

  describe('local drafts', () => {
    const mockLists = () =>
      getArticlesRequest.mockImplementation(({ published }) =>
        Promise.resolve({
          status: 200,
          headers: { has: () => false },
          json: () =>
            Promise.resolve({
              articles: [
                {
                  id: published ? 'published-id' : 'draft-id',
                  title: published ? 'Published article' : 'Draft article',
                  updatedAt: '2026-09-27T10:00:00.000Z',
                },
                {
                  id: published ? 'other-published-id' : 'other-draft-id',
                  title: published ? 'Other published' : 'Other draft',
                  updatedAt: '2026-09-27T10:00:00.000Z',
                },
              ],
              isLastPage: true,
            }),
        }),
      );

    const itemOf = (title) => screen.getByText(title).closest('li');

    it('shows the indicator only for articles that have a local draft', async () => {
      mockLists();
      setDraftField(existingArticleURI('draft-id'), 'digest', 'Edited');
      setDraftField(existingArticleURI('published-id'), 'digest', 'Edited');
      renderList();
      await screen.findByText('Published article');

      for (const title of ['Draft article', 'Published article']) {
        expect(
          within(itemOf(title)).getByRole('link', { name: 'Continue editing' }),
        ).toBeInTheDocument();
      }
      for (const title of ['Other draft', 'Other published']) {
        expect(within(itemOf(title)).queryByText('Continue editing')).not.toBeInTheDocument();
      }
      expect(screen.getAllByText('Continue editing')).toHaveLength(2);
    });

    it('opens the edit page when the indicator is clicked', async () => {
      mockLists();
      setDraftField(existingArticleURI('published-id'), 'digest', 'Edited');
      renderList();
      await screen.findByText('Published article');

      const indicator = within(itemOf('Published article')).getByRole('link', {
        name: 'Continue editing',
      });
      expect(indicator).toHaveAttribute('href', '/articles/published-id/edit');

      await userEvent.click(indicator);

      expect(history.location.pathname).toBe('/articles/published-id/edit');
    });

    it('shows the indicator next to the link to create a new article', async () => {
      mockLists();
      setDraftField(newArticleURI(), 'text', '# New');
      renderList();
      await screen.findByText('Published article');

      const link = screen.getByRole('link', { name: 'Create a new article' });
      expect(link).toHaveAttribute('href', '/articles/new');
      const indicator = within(link.closest('p')).getByRole('link', { name: 'Continue editing' });
      expect(indicator).toHaveAttribute('href', '/articles/new');

      await userEvent.click(indicator);

      expect(history.location.pathname).toBe('/articles/new');
    });

    it('shows no indicators without drafts', async () => {
      mockLists();
      renderList();
      await screen.findByText('Published article');

      expect(screen.queryByText('Continue editing')).not.toBeInTheDocument();
    });
  });
});
