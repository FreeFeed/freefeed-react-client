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
import { DISPLAYNAMES_USERNAME } from '../../src/utils/frontend-preferences-options';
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
                postId: published ? 'post-id' : null,
                title: published ? 'Published article' : 'Draft article',
                digest: published ? 'Published digest' : 'Draft digest',
                tags: published ? ['travel', 'guides'] : [],
                createdAt: '2026-09-26T10:00:00.000Z',
                publishedAt: published ? '2026-09-28T10:00:00.000Z' : null,
                updatedAt: '2026-10-05T10:00:00.000Z',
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
      '/articles/draft-id/edit',
    );
    expect(screen.getByRole('link', { name: 'Published article' })).toHaveAttribute(
      'href',
      '/alice/articles/published-id',
    );
    // Published articles come first, followed by a separate Drafts section
    expect(screen.getByRole('heading', { level: 2, name: 'Drafts' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Published' })).not.toBeInTheDocument();
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Published article');
    expect(items[0]).toHaveTextContent('Published digest');
    expect(items[1]).toHaveTextContent('Draft article');
    expect(items[1]).toHaveTextContent('Draft digest');
    // Topic links are shown on cards that have tags
    expect(within(items[0]).getByRole('link', { name: 'travel' })).toHaveAttribute(
      'href',
      '/alice/articles?tag=travel',
    );
    expect(within(items[0]).getByRole('link', { name: 'guides' })).toHaveAttribute(
      'href',
      '/alice/articles?tag=guides',
    );
    const articleLink = within(items[0]).getByRole('link', { name: 'Published article' });
    const digest = within(items[0]).getByText('Published digest');
    const topicLink = within(items[0]).getByRole('link', { name: 'travel' });
    expect(articleLink).toContainElement(digest);
    expect(articleLink).not.toContainElement(topicLink);
    // Dates: the publication or creation time, then the update time; Published links to the post
    expect(items[0]).toHaveTextContent(/Published .+, updated /);
    const publishedLink = within(items[0]).getByRole('link', { name: 'Published' });
    expect(publishedLink).toHaveAttribute('href', '/alice/post-id');
    expect(articleLink).not.toContainElement(publishedLink);
    expect(items[1]).toHaveTextContent(/Created .+, updated /);
    expect(within(items[1]).queryByRole('link', { name: 'Created' })).not.toBeInTheDocument();
    expect(
      actions.filter((action) => action.type === GET_ARTICLES).map((action) => action.payload),
    ).toEqual([
      { published: true, author: 'alice' },
      { published: false, author: 'alice' },
    ]);
  });

  it('omits section headings when the user has only published articles', async () => {
    getArticlesRequest.mockImplementation(({ published }) =>
      Promise.resolve({
        status: 200,
        headers: { has: () => false },
        json: () =>
          Promise.resolve({
            articles: published
              ? [
                  {
                    id: 'published-id',
                    postId: 'post-id',
                    title: 'Published article',
                    digest: 'Published digest',
                    createdAt: '2026-09-26T10:00:00.000Z',
                    publishedAt: '2026-09-28T10:00:00.000Z',
                    updatedAt: '2026-10-05T10:00:00.000Z',
                  },
                ]
              : [],
            isLastPage: true,
          }),
      }),
    );

    renderList();

    expect(await screen.findByText('Published article')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Drafts' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Published' })).not.toBeInTheDocument();
  });

  it('uses a leading emoji from the title as the card icon', async () => {
    getArticlesRequest.mockImplementation(({ published }) =>
      Promise.resolve({
        status: 200,
        headers: { has: () => false },
        json: () =>
          Promise.resolve({
            articles: published
              ? [
                  {
                    id: 'emoji-id',
                    postId: 'post-1',
                    title: '🏖️   Beach trip',
                    digest: '',
                    createdAt: '2026-09-26T10:00:00.000Z',
                    publishedAt: '2026-09-28T10:00:00.000Z',
                    updatedAt: '2026-09-28T10:00:00.000Z',
                  },
                  {
                    id: 'only-emoji-id',
                    postId: 'post-2',
                    title: '🏖️',
                    digest: '',
                    createdAt: '2026-09-25T10:00:00.000Z',
                    publishedAt: '2026-09-27T10:00:00.000Z',
                    updatedAt: '2026-09-27T10:00:00.000Z',
                  },
                ]
              : [],
            isLastPage: true,
          }),
      }),
    );

    renderList();

    const link = await screen.findByRole('link', { name: 'Beach trip' });
    const card = link.closest('article');
    expect(card).toHaveTextContent('🏖️');
    expect(card.querySelector('svg')).toBeNull();

    // A title consisting solely of an emoji keeps it as the link text with the fallback icon
    const onlyEmojiLink = screen.getByRole('link', { name: '🏖️' });
    expect(onlyEmojiLink.closest('article').querySelector('svg')).not.toBeNull();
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

  it('introduces articles and invites the user to create one when their list is empty', async () => {
    getArticlesRequest.mockResolvedValue({
      status: 200,
      headers: { has: () => false },
      json: () => Promise.resolve({ articles: [], isLastPage: true }),
    });

    renderList();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'You have no articles yet' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/longer stories/i)).toBeInTheDocument();
    expect(screen.getByText(/private drafts/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create your first article' })).toHaveAttribute(
      'href',
      '/articles/new',
    );
    expect(screen.queryByRole('link', { name: 'Create a new article' })).not.toBeInTheDocument();
    expect(screen.queryByText('No articles.')).not.toBeInTheDocument();
  });

  it('shows the draft indicator in the empty state when a new article draft exists', async () => {
    getArticlesRequest.mockResolvedValue({
      status: 200,
      headers: { has: () => false },
      json: () => Promise.resolve({ articles: [], isLastPage: true }),
    });
    setDraftField(newArticleURI(), 'text', '# Draft');

    renderList();

    expect(await screen.findByRole('link', { name: 'Create your first article' })).toHaveAttribute(
      'href',
      '/articles/new',
    );
    expect(screen.getByRole('link', { name: 'Continue editing' })).toHaveAttribute(
      'href',
      '/articles/new',
    );
  });

  it('shows the plain empty state when the user has no articles on a selected topic', async () => {
    getArticlesRequest.mockResolvedValue({
      status: 200,
      headers: { has: () => false },
      json: () => Promise.resolve({ articles: [], isLastPage: true }),
    });
    history.replace('/alice/articles?tag=cats');

    renderList();

    expect(await screen.findByText('No articles.')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'You have no articles yet' }),
    ).not.toBeInTheDocument();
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
                      postId: `${author}-post-id`,
                      title: `Article of ${author}`,
                      createdAt: '2026-09-26T10:00:00.000Z',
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
      expect(screen.queryByText('(Draft)', { exact: false })).not.toBeInTheDocument();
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
      createdAt: '2026-09-26T10:00:00.000Z',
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

      expect(await screen.findByText('No articles.')).toBeInTheDocument();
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

    it('shows the published articles of all authors on /articles', async () => {
      renderRoutes('/articles', { authenticated: false, user: {} });

      expect(
        await screen.findByRole('heading', { level: 2, name: 'No articles yet' }),
      ).toBeInTheDocument();
      expect(screen.getByText(/No one has published an article yet/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
        'href',
        '/signin?back=%2Farticles%2Fnew',
      );
      expect(history.location.pathname).toBe('/articles');
      expect(screen.queryByRole('link', { name: 'Create an article' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Create a new article' })).not.toBeInTheDocument();
      expect(getArticlesRequest).toHaveBeenCalledTimes(1);
      expect(getArticlesRequest.mock.calls[0][0]).toMatchObject({
        published: true,
        author: undefined,
      });
    });

    it('invites a signed-in user to write the first article on an empty /articles page', async () => {
      renderRoutes('/articles', ownState);

      expect(
        await screen.findByRole('heading', { level: 2, name: 'No articles yet' }),
      ).toBeInTheDocument();
      expect(
        screen.getByText('No one has published an article yet. You can be the first to write one.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Create an article' })).toHaveAttribute(
        'href',
        '/articles/new',
      );
    });

    it('shows the plain empty state on /articles filtered by a topic', async () => {
      renderRoutes('/articles?tag=cats', ownState);

      expect(await screen.findByText('No articles.')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'No articles yet' })).not.toBeInTheDocument();
    });

    it('shows the list of another user to an anonymous visitor', async () => {
      renderRoutes('/bob/articles', { authenticated: false, user: {} });

      expect(await screen.findByText('No articles.')).toBeInTheDocument();
      expect(history.location.pathname).toBe('/bob/articles');
      expect(getArticlesRequest).toHaveBeenCalledTimes(1);
      expect(getArticlesRequest.mock.calls[0][0]).toMatchObject({ published: true, author: 'bob' });
    });

    it('filters the list by the tag from the URL', async () => {
      renderRoutes('/bob/articles?tag=cats', { authenticated: false, user: {} });

      expect(await screen.findByText('No articles.')).toBeInTheDocument();
      expect(getArticlesRequest.mock.calls[0][0]).toMatchObject({
        published: true,
        author: 'bob',
        tag: 'cats',
      });
      expect(screen.getByRole('heading', { name: "Bob's articles" })).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: 'cats' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'All articles by bob' })).toHaveAttribute(
        'href',
        '/bob/articles',
      );
      expect(screen.getByRole('link', { name: 'All authors on this topic' })).toHaveAttribute(
        'href',
        '/articles?tag=cats',
      );
    });

    it('shows the articles of all authors on the topic to an anonymous visitor', async () => {
      getArticlesRequest.mockResolvedValue({
        status: 200,
        headers: { has: () => false },
        json: () =>
          Promise.resolve({
            articles: [
              {
                id: 'bob-article-id',
                shortId: 'bob-short',
                postId: 'bob-post-id',
                authorId: 'bob-id',
                title: 'Cats by Bob',
                createdAt: '2026-09-26T10:00:00.000Z',
                updatedAt: '2026-09-27T10:00:00.000Z',
              },
            ],
            users: [
              {
                id: 'bob-id',
                username: 'bob',
                screenName: 'Bob',
                profilePictureMediumUrl: 'https://example.com/bob.jpg',
              },
            ],
            isLastPage: true,
          }),
      });
      renderRoutes('/articles?tag=cats', {
        authenticated: false,
        user: { frontendPreferences: ownState.user.frontendPreferences },
      });

      expect(await screen.findByRole('link', { name: 'Cats by Bob' })).toHaveAttribute(
        'href',
        '/bob/articles/bob-short',
      );
      expect(history.location.pathname).toBe('/articles');
      expect(screen.getByRole('heading', { name: 'Articles' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: 'cats' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'All articles' })).toHaveAttribute(
        'href',
        '/articles',
      );
      const authorLink = screen.getByRole('link', { name: 'Bob' });
      expect(authorLink).toHaveAttribute('href', '/bob');
      expect(screen.getByRole('img', { name: 'Profile picture of bob' })).toHaveAttribute(
        'src',
        'https://example.com/bob.jpg',
      );
      expect(screen.getByRole('link', { name: 'Published' })).toHaveAttribute(
        'href',
        '/bob/bob-post-id',
      );
      expect(getArticlesRequest).toHaveBeenCalledTimes(1);
      expect(getArticlesRequest.mock.calls[0][0]).toMatchObject({
        published: true,
        author: undefined,
        tag: 'cats',
      });
    });

    it('shows the author name according to the user preferences', async () => {
      getArticlesRequest.mockResolvedValue({
        status: 200,
        headers: { has: () => false },
        json: () =>
          Promise.resolve({
            articles: [
              {
                id: 'bob-article-id',
                shortId: 'bob-short',
                postId: 'bob-post-id',
                authorId: 'bob-id',
                title: 'Cats by Bob',
                createdAt: '2026-09-26T10:00:00.000Z',
                updatedAt: '2026-09-26T10:00:00.000Z',
              },
            ],
            users: [{ id: 'bob-id', username: 'bob', screenName: 'Robert' }],
            isLastPage: true,
          }),
      });
      renderRoutes('/articles', {
        ...ownState,
        user: {
          ...ownState.user,
          frontendPreferences: {
            ...ownState.user.frontendPreferences,
            displayNames: { displayOption: DISPLAYNAMES_USERNAME },
          },
        },
      });

      expect(await screen.findByRole('link', { name: 'bob' })).toHaveAttribute('href', '/bob');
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
                  postId: published ? 'post-id' : null,
                  title: published ? 'Published article' : 'Draft article',
                  createdAt: '2026-09-26T10:00:00.000Z',
                  updatedAt: '2026-09-27T10:00:00.000Z',
                },
                {
                  id: published ? 'other-published-id' : 'other-draft-id',
                  postId: published ? 'other-post-id' : null,
                  title: published ? 'Other published' : 'Other draft',
                  createdAt: '2026-09-26T10:00:00.000Z',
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
      const indicator = within(link.parentElement).getByRole('link', { name: 'Continue editing' });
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
