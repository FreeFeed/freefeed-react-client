/* global vi, beforeEach, afterEach, describe, it, expect */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { applyMiddleware, combineReducers, createStore } from 'redux';
import { Provider } from 'react-redux';

import CreatePost from '../../src/components/create-post';
import { apiMiddleware } from '../../src/redux/middlewares/api-mw';
import { asyncMiddleware } from '../../src/redux/middlewares/async-mw';
import { draftsMiddleware } from '../../src/redux/middlewares/drafts-mw';
import { asyncState } from '../../src/redux/async-helpers';
import { setArticleToPublish } from '../../src/redux/action-creators';
import { CREATE_POST } from '../../src/redux/action-types';
import {
  articleLists,
  articleListStatuses,
  articleToPublish,
  hasArticleDrafts,
} from '../../src/redux/reducers/articles';
import {
  getArticle as getArticleRequest,
  getArticles as getArticlesRequest,
} from '../../src/services/api';
import {
  deleteAllDrafts,
  getDraft,
  newPostURI,
  setDraftField,
  setSavingEnabled,
} from '../../src/services/drafts';

const { history } = vi.hoisted(() => ({ history: { block: vi.fn(() => vi.fn()) } }));

vi.mock('../../src/services/nouter', async (importOriginal) => ({
  ...(await importOriginal()),
  Link: ({ to, ...props }) => <a href={to} {...props} />,
  useNouter: () => ({ location: { pathname: '/', search: '' }, history }),
}));

vi.mock('../../src/services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getArticles: vi.fn(),
  getArticle: vi.fn(),
}));

// The feeds selector has its own tests and needs a lot of state
vi.mock('../../src/components/feeds-selector/selector', () => ({ Selector: () => null }));

const draftKey = newPostURI('/');

const ARTICLES = [
  {
    id: 'article-1',
    shortId: 'short1',
    title: 'First draft article',
    digest: 'The first digest',
    updatedAt: '2026-09-27T10:00:00.000Z',
  },
  {
    id: 'article-2',
    title: 'Second draft article',
    updatedAt: '2026-09-26T10:00:00.000Z',
  },
];

const jsonResponse = (status, body) => ({
  status,
  headers: { has: () => false },
  json: () => Promise.resolve(body),
});

describe('CreatePost article attaching', () => {
  const rootReducer = combineReducers({
    createPostStatus: asyncState(CREATE_POST),
    articleLists,
    articleListStatuses,
    hasArticleDrafts,
    articleToPublish,
    attachments: (state = {}) => state,
    attachmentUploads: (state = {}) => state,
    attachmentUploadStatuses: (state = {}) => state,
    users: (state = {}) => state,
    submitMode: (state = 'ctrl') => state,
    serverInfo: (state = { attachments: { maxCountPerPost: 20 }, maxTextLength: { post: 3000 } }) =>
      state,
    serverInfoStatus: (state = { initial: false, success: true }) => state,
    serverTimeAhead: (state = 0) => state,
    user: (
      state = {
        id: 'user-id',
        username: 'luna',
        frontendPreferences: { saveDrafts: true, timeDisplay: { amPm: false, absolute: false } },
      },
    ) => state,
  });

  const sendTo = { defaultFeed: 'luna' };
  let fetchMock;

  // By default, the flag of unpublished articles is already loaded (and is true)
  const renderForm = ({ hasDrafts = true, store: existingStore } = {}) => {
    const actions = [];
    const captureActions = () => (next) => (action) => {
      actions.push(action);
      return next(action);
    };
    const store =
      existingStore ||
      createStore(
        rootReducer,
        { hasArticleDrafts: hasDrafts },
        applyMiddleware(captureActions, draftsMiddleware, apiMiddleware, asyncMiddleware),
      );
    const view = render(
      <Provider store={store}>
        <CreatePost sendTo={sendTo} />
      </Provider>,
    );
    return { actions, store, ...view };
  };

  const mockArticles = (articles = ARTICLES) =>
    getArticlesRequest.mockResolvedValue(jsonResponse(200, { articles, isLastPage: true }));

  const mockArticle = (status, body) =>
    getArticleRequest.mockResolvedValue(jsonResponse(status, body));

  const moreButton = () => screen.getByRole('button', { name: 'More' });

  const openMore = async (user) => {
    if (!screen.queryByRole('checkbox', { name: 'Comments disabled' })) {
      await user.click(moreButton());
    }
  };

  const openPicker = async (user) => {
    await openMore(user);
    await user.click(screen.getByRole('button', { name: 'Attach article' }));
  };

  const choose = async (user, title) => {
    await openPicker(user);
    await user.click(await screen.findByRole('button', { name: new RegExp(title) }));
  };

  const postRequestBody = () => {
    const call = fetchMock.mock.calls.find(([url]) => url.endsWith('/posts'));
    return call && JSON.parse(call[1].body);
  };

  beforeEach(() => {
    setSavingEnabled('user-id', true);
    deleteAllDrafts();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { posts: { id: 'new-post' } }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('"Attach article" button', () => {
    const attachButton = () => screen.queryByRole('button', { name: 'Attach article' });

    it('is shown when the user has unpublished articles', async () => {
      mockArticles([ARTICLES[0]]);
      const user = userEvent.setup();
      const { store } = renderForm({ hasDrafts: null });

      await waitFor(() => expect(store.getState().hasArticleDrafts).toBe(true));
      expect(attachButton()).not.toBeInTheDocument();

      await openMore(user);
      expect(screen.getByRole('button', { name: 'Attach article' })).toBeInTheDocument();
      expect(getArticlesRequest).toHaveBeenCalledTimes(1);
      expect(getArticlesRequest.mock.calls[0][0]).toMatchObject({ published: false, limit: 1 });

      await user.click(moreButton());
      expect(attachButton()).not.toBeInTheDocument();
    });

    it('is hidden while the flag is unknown', async () => {
      getArticlesRequest.mockReturnValue(new Promise(() => {}));
      const user = userEvent.setup();
      renderForm({ hasDrafts: null });

      await openMore(user);

      expect(getArticlesRequest).toHaveBeenCalledTimes(1);
      expect(attachButton()).not.toBeInTheDocument();
    });

    it('is hidden when the user has no unpublished articles', async () => {
      mockArticles([]);
      const user = userEvent.setup();
      const { store } = renderForm({ hasDrafts: null });

      await waitFor(() => expect(store.getState().hasArticleDrafts).toBe(false));
      await openMore(user);
      expect(attachButton()).not.toBeInTheDocument();
    });

    it('does not request the flag if it is already known', async () => {
      const user = userEvent.setup();
      renderForm({ hasDrafts: false });

      await openMore(user);

      expect(getArticlesRequest).not.toHaveBeenCalled();
      expect(attachButton()).not.toBeInTheDocument();
    });

    it('loads the flag on the first mount only', async () => {
      mockArticles([ARTICLES[0]]);
      const user = userEvent.setup();
      const { store, unmount } = renderForm({ hasDrafts: null });
      await waitFor(() => expect(store.getState().hasArticleDrafts).toBe(true));
      unmount();

      renderForm({ store });
      expect(attachButton()).not.toBeInTheDocument();
      await openMore(user);

      expect(screen.getByRole('button', { name: 'Attach article' })).toBeInTheDocument();
      expect(getArticlesRequest).toHaveBeenCalledTimes(1);
    });

    it('does not repeat the flag request while it is in flight', () => {
      getArticlesRequest.mockReturnValue(new Promise(() => {}));
      const { store, unmount } = renderForm({ hasDrafts: null });
      unmount();

      renderForm({ store });

      expect(getArticlesRequest).toHaveBeenCalledTimes(1);
    });

    it('does not hide the already attached article', async () => {
      mockArticle(200, { article: { id: 'article-9', title: 'Saved article' } });
      setDraftField(draftKey, 'articleId', 'article-9');
      renderForm({ hasDrafts: false });

      expect(await screen.findByRole('link', { name: 'Saved article' })).toBeInTheDocument();
      expect(screen.getByRole('group', { name: 'Attached article' })).toBeInTheDocument();
    });
  });

  describe('article to publish', () => {
    const intentArticle = { id: 'article-1', title: 'First draft article' };

    it('is attached on mount, then cleared, and focuses the textarea', async () => {
      const store = createStore(
        rootReducer,
        { hasArticleDrafts: true },
        applyMiddleware(draftsMiddleware),
      );
      store.dispatch(setArticleToPublish(intentArticle));
      renderForm({ store });

      expect(await screen.findByRole('link', { name: 'First draft article' })).toBeInTheDocument();
      expect(store.getState().articleToPublish).toBeNull();
      expect(screen.getByRole('textbox')).toHaveFocus();
      expect(getArticleRequest).not.toHaveBeenCalled();
      expect(getDraft(draftKey).articleId).toBe('article-1');
    });

    it('is attached when it appears while the form is mounted', async () => {
      const { store } = renderForm();
      expect(screen.queryByRole('group', { name: 'Attached article' })).not.toBeInTheDocument();

      act(() => {
        store.dispatch(setArticleToPublish(intentArticle));
      });

      expect(await screen.findByRole('link', { name: 'First draft article' })).toBeInTheDocument();
      expect(store.getState().articleToPublish).toBeNull();
      expect(getArticleRequest).not.toHaveBeenCalled();
    });

    it('replaces the previously attached article', async () => {
      setDraftField(draftKey, 'articleId', 'article-9');
      mockArticle(200, { article: { id: 'article-9', title: 'Saved article' } });
      const { store } = renderForm();
      expect(await screen.findByRole('link', { name: 'Saved article' })).toBeInTheDocument();

      act(() => {
        store.dispatch(setArticleToPublish(intentArticle));
      });

      expect(await screen.findByRole('link', { name: 'First draft article' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Saved article' })).not.toBeInTheDocument();
      expect(getDraft(draftKey).articleId).toBe('article-1');
    });
  });

  describe('picker', () => {
    it('loads the 10 latest unpublished articles and lists them', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();

      expect(getArticlesRequest).not.toHaveBeenCalled();
      await openPicker(user);

      expect(await screen.findByText('First draft article')).toBeInTheDocument();
      expect(screen.getByText('Second draft article')).toBeInTheDocument();
      expect(getArticlesRequest).toHaveBeenCalledTimes(1);
      expect(getArticlesRequest.mock.calls[0][0]).toMatchObject({ published: false, limit: 10 });
      // Relative dates of the articles
      expect(document.querySelectorAll('time')).toHaveLength(2);
    });

    it('shows the loading state', async () => {
      getArticlesRequest.mockReturnValue(new Promise(() => {}));
      const user = userEvent.setup();
      renderForm();

      await openPicker(user);

      expect(screen.getByText('Loading articles...')).toBeInTheDocument();
    });

    it('shows the empty state', async () => {
      mockArticles([]);
      const user = userEvent.setup();
      renderForm();

      await openPicker(user);

      expect(await screen.findByText('You have no unpublished articles.')).toBeInTheDocument();
    });

    it('shows the error state', async () => {
      getArticlesRequest.mockResolvedValue(jsonResponse(500, { err: 'Server is down' }));
      const user = userEvent.setup();
      renderForm();

      await openPicker(user);

      expect(await screen.findByText(/Cannot load articles: Server is down/)).toBeInTheDocument();
    });

    it('fetches fresh data on every opening', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();

      await openPicker(user);
      expect(await screen.findByText('First draft article')).toBeInTheDocument();

      await user.keyboard('{Escape}');
      expect(screen.queryByText('First draft article')).not.toBeInTheDocument();

      getArticlesRequest.mockReturnValue(new Promise(() => {}));
      await openPicker(user);

      expect(getArticlesRequest).toHaveBeenCalledTimes(2);
      // No stale list from the previous opening
      expect(screen.getByText('Loading articles...')).toBeInTheDocument();
      expect(screen.queryByText('First draft article')).not.toBeInTheDocument();
    });

    it('closes by Escape and by click outside', async () => {
      mockArticles([]);
      const user = userEvent.setup();
      renderForm();

      await openPicker(user);
      expect(await screen.findByText('You have no unpublished articles.')).toBeInTheDocument();
      await user.keyboard('{Escape}');
      expect(screen.queryByText('You have no unpublished articles.')).not.toBeInTheDocument();

      await openPicker(user);
      expect(await screen.findByText('You have no unpublished articles.')).toBeInTheDocument();
      await user.click(screen.getByRole('textbox'));
      await waitFor(() =>
        expect(screen.queryByText('You have no unpublished articles.')).not.toBeInTheDocument(),
      );
    });

    it('does not touch the article list page state', async () => {
      mockArticles();
      const user = userEvent.setup();
      const { store } = renderForm();

      await openPicker(user);
      await screen.findByText('First draft article');

      const { articleLists: lists, articleListStatuses: statuses } = store.getState();
      expect(Object.keys(lists)).toEqual(['picker']);
      expect(Object.keys(statuses)).toEqual(['picker']);
    });
  });

  describe('attached article', () => {
    it('is attached by choosing it in the picker', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();

      await choose(user, 'First draft article');

      const card = screen.getByRole('group', { name: 'Attached article' });
      const link = within(card).getByRole('link', { name: 'First draft article' });
      expect(link).toHaveAttribute('href', '/luna/articles/short1');
      expect(link).toHaveAttribute('target', '_blank');
      expect(within(card).getByText('The first digest')).toBeInTheDocument();
      // The picker is closed and the button is hidden
      expect(screen.queryByText('Second draft article')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Attach article' })).not.toBeInTheDocument();
    });

    it('links by id when the article has no short id and has no digest', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();

      await choose(user, 'Second draft article');

      const card = screen.getByRole('group', { name: 'Attached article' });
      expect(within(card).getByRole('link')).toHaveAttribute('href', '/luna/articles/article-2');
    });

    it('is detached by the remove button', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();
      await choose(user, 'First draft article');

      await user.click(screen.getByRole('button', { name: 'Remove article' }));

      expect(screen.queryByRole('group', { name: 'Attached article' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Attach article' })).toBeInTheDocument();
    });
  });

  describe('submit', () => {
    it('sends the article id along with the post', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();
      await choose(user, 'First draft article');

      await user.type(screen.getByRole('textbox'), 'Post body');
      await user.click(screen.getByRole('button', { name: 'Post' }));

      await waitFor(() => expect(postRequestBody()).toBeTruthy());
      expect(postRequestBody()).toEqual({
        post: { body: 'Post body', attachments: [], articleId: 'article-1' },
        meta: { feeds: ['luna'], commentsDisabled: false },
      });
    });

    it('does not send the article id when nothing is attached', async () => {
      const user = userEvent.setup();
      renderForm();

      await user.type(screen.getByRole('textbox'), 'Post body');
      await user.click(screen.getByRole('button', { name: 'Post' }));

      await waitFor(() => expect(postRequestBody()).toBeTruthy());
      expect(postRequestBody().post).toEqual({ body: 'Post body', attachments: [] });
    });

    it('does not send the article id after the article was removed', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();
      await choose(user, 'First draft article');
      await user.click(screen.getByRole('button', { name: 'Remove article' }));

      await user.type(screen.getByRole('textbox'), 'Post body');
      await user.click(screen.getByRole('button', { name: 'Post' }));

      await waitFor(() => expect(postRequestBody()).toBeTruthy());
      expect(postRequestBody().post).not.toHaveProperty('articleId');
    });

    it('does not allow to post an article without a text', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();
      await choose(user, 'First draft article');

      const postButton = screen.getByRole('button', { name: 'Post' });
      expect(postButton).toHaveAttribute('aria-disabled', 'true');
      await user.click(postButton);

      expect(postRequestBody()).toBeUndefined();
    });

    it('detaches the article after the successful post', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();
      await choose(user, 'First draft article');

      await user.type(screen.getByRole('textbox'), 'Post body');
      await user.click(screen.getByRole('button', { name: 'Post' }));

      await waitFor(() =>
        expect(screen.queryByRole('group', { name: 'Attached article' })).not.toBeInTheDocument(),
      );
      await openMore(user);
      expect(screen.getByRole('button', { name: 'Attach article' })).toBeInTheDocument();
      expect(getDraft(draftKey)).toBeUndefined();
    });

    it('shows the server error and keeps the article attached', async () => {
      mockArticles();
      fetchMock.mockResolvedValue(jsonResponse(403, { err: 'Article is already used' }));
      const user = userEvent.setup();
      renderForm();
      await choose(user, 'First draft article');

      await user.type(screen.getByRole('textbox'), 'Post body');
      await user.click(screen.getByRole('button', { name: 'Post' }));

      expect(await screen.findByText(/Article is already used/)).toBeInTheDocument();
      expect(screen.getByRole('group', { name: 'Attached article' })).toBeInTheDocument();
    });
  });

  describe('Clear', () => {
    it('is available for the form with the article only and detaches it', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();
      expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();
      await choose(user, 'First draft article');

      await user.click(screen.getByRole('button', { name: 'Clear' }));

      expect(window.confirm).toHaveBeenCalled();
      expect(screen.queryByRole('group', { name: 'Attached article' })).not.toBeInTheDocument();
      await openMore(user);
      expect(screen.getByRole('button', { name: 'Attach article' })).toBeInTheDocument();
      expect(getDraft(draftKey)).toBeUndefined();
    });
  });

  describe('drafts', () => {
    const SAVED = {
      id: 'article-9',
      shortId: 'saved9',
      title: 'Saved article',
      digest: 'Saved digest',
    };

    it('stores the article id in the draft', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();

      await choose(user, 'First draft article');

      expect(getDraft(draftKey).articleId).toBe('article-1');
      expect(getDraft(draftKey)).not.toHaveProperty('article');
    });

    it('does not fetch the article chosen in the picker', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();

      await choose(user, 'First draft article');

      expect(screen.getByRole('link', { name: 'First draft article' })).toBeInTheDocument();
      expect(getArticleRequest).not.toHaveBeenCalled();
    });

    it('removes the article id from the draft when it is detached', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();
      await choose(user, 'First draft article');
      await user.type(screen.getByRole('textbox'), 'Post body');

      await user.click(screen.getByRole('button', { name: 'Remove article' }));

      expect(getDraft(draftKey)).not.toHaveProperty('articleId');
      expect(getDraft(draftKey).text).toBe('Post body');
    });

    it('drops the draft with the detached article only', async () => {
      mockArticles();
      const user = userEvent.setup();
      renderForm();
      await choose(user, 'First draft article');

      await user.click(screen.getByRole('button', { name: 'Remove article' }));

      expect(getDraft(draftKey)).toBeUndefined();
    });

    it('keeps the draft that has only an article id', async () => {
      mockArticle(200, { article: SAVED });
      setDraftField(draftKey, 'articleId', SAVED.id);

      renderForm();

      expect(getDraft(draftKey)).toBeDefined();
      expect(screen.getByRole('group', { name: 'Attached article' })).toBeInTheDocument();
      expect(await screen.findByRole('link', { name: SAVED.title })).toBeInTheDocument();
    });

    it('restores the attached article by id on mount', async () => {
      mockArticle(200, { article: SAVED });
      setDraftField(draftKey, 'articleId', SAVED.id);

      const user = userEvent.setup();
      renderForm();

      // Placeholder while loading
      expect(screen.getByText('Loading article…')).toBeInTheDocument();
      await openMore(user);
      expect(screen.queryByRole('button', { name: 'Attach article' })).not.toBeInTheDocument();

      const link = await screen.findByRole('link', { name: 'Saved article' });
      expect(link).toHaveAttribute('href', '/luna/articles/saved9');
      expect(link).toHaveAttribute('target', '_blank');
      expect(screen.getByText('Saved digest')).toBeInTheDocument();
      expect(screen.queryByText('Loading article…')).not.toBeInTheDocument();
      expect(getArticleRequest).toHaveBeenCalledTimes(1);
      expect(getArticleRequest.mock.calls[0][0]).toEqual({ articleId: SAVED.id });
      // The form with the restored article can be cleared
      expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();
    });

    it('restores the article that was attached before the remount', async () => {
      mockArticles();
      mockArticle(200, { article: ARTICLES[0] });
      const user = userEvent.setup();
      const { unmount } = renderForm();
      await choose(user, 'First draft article');
      unmount();

      renderForm();

      expect(await screen.findByRole('link', { name: 'First draft article' })).toHaveAttribute(
        'href',
        '/luna/articles/short1',
      );
      expect(getArticleRequest).toHaveBeenCalledTimes(1);
    });

    it('allows to remove the article while it is loading', async () => {
      getArticleRequest.mockReturnValue(new Promise(() => {}));
      setDraftField(draftKey, 'articleId', SAVED.id);
      const user = userEvent.setup();
      renderForm();

      await user.click(screen.getByRole('button', { name: 'Remove article' }));

      expect(screen.queryByRole('group', { name: 'Attached article' })).not.toBeInTheDocument();
      await openMore(user);
      expect(screen.getByRole('button', { name: 'Attach article' })).toBeInTheDocument();
      expect(getDraft(draftKey)).toBeUndefined();
    });

    it('ignores the response that arrives after the article was removed', async () => {
      let resolve;
      getArticleRequest.mockReturnValue(new Promise((_resolve) => (resolve = _resolve)));
      setDraftField(draftKey, 'articleId', SAVED.id);
      const user = userEvent.setup();
      renderForm();
      await user.click(screen.getByRole('button', { name: 'Remove article' }));

      await act(async () => resolve(jsonResponse(200, { article: SAVED })));

      expect(screen.queryByRole('group', { name: 'Attached article' })).not.toBeInTheDocument();
      await openMore(user);
      expect(screen.getByRole('button', { name: 'Attach article' })).toBeInTheDocument();
    });

    it('ignores the response that arrives after unmount', async () => {
      let resolve;
      getArticleRequest.mockReturnValue(new Promise((_resolve) => (resolve = _resolve)));
      setDraftField(draftKey, 'articleId', SAVED.id);
      const { unmount } = renderForm();
      unmount();

      await act(async () => resolve(jsonResponse(404, { err: 'Not found' })));

      // The draft is not touched by the stale response
      expect(getDraft(draftKey).articleId).toBe(SAVED.id);
    });

    describe.each([404, 403])('when the article request fails with %i', (status) => {
      it('detaches the article and shows a warning', async () => {
        mockArticle(status, { err: 'Not found' });
        setDraftField(draftKey, 'articleId', SAVED.id);
        const user = userEvent.setup();
        renderForm();

        expect(
          await screen.findByText('The attached article is no longer available.'),
        ).toBeInTheDocument();
        expect(screen.queryByRole('group', { name: 'Attached article' })).not.toBeInTheDocument();
        await openMore(user);
        expect(screen.getByRole('button', { name: 'Attach article' })).toBeInTheDocument();
        expect(getDraft(draftKey)).toBeUndefined();
      });
    });

    it('detaches the article that is already published and shows a warning', async () => {
      mockArticle(200, { article: { ...SAVED, postId: 'some-post' } });
      setDraftField(draftKey, 'text', 'Saved text');
      setDraftField(draftKey, 'articleId', SAVED.id);
      const user = userEvent.setup();
      renderForm();

      expect(
        await screen.findByText('The attached article has already been published.'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Attached article' })).not.toBeInTheDocument();
      expect(getDraft(draftKey)).not.toHaveProperty('articleId');
      expect(getDraft(draftKey).text).toBe('Saved text');

      // The post is sent without the article
      await user.click(screen.getByRole('button', { name: 'Post' }));
      await waitFor(() => expect(postRequestBody()).toBeTruthy());
      expect(postRequestBody().post).not.toHaveProperty('articleId');
    });

    it('keeps the article attached and shows an error on a network failure', async () => {
      getArticleRequest.mockRejectedValue(new TypeError('Failed to fetch'));
      setDraftField(draftKey, 'text', 'Saved text');
      setDraftField(draftKey, 'articleId', SAVED.id);
      const user = userEvent.setup();
      renderForm();

      expect(await screen.findByText('Cannot load the attached article.')).toBeInTheDocument();
      expect(screen.queryByText('Loading article…')).not.toBeInTheDocument();
      expect(getDraft(draftKey).articleId).toBe(SAVED.id);

      // The article id is still sent with the post
      await user.click(screen.getByRole('button', { name: 'Post' }));
      await waitFor(() => expect(postRequestBody()).toBeTruthy());
      expect(postRequestBody().post).toMatchObject({ articleId: SAVED.id });
    });

    it('keeps the article attached on a server error and allows to remove it', async () => {
      mockArticle(500, { err: 'Server is down' });
      setDraftField(draftKey, 'articleId', SAVED.id);
      const user = userEvent.setup();
      renderForm();

      expect(await screen.findByText('Cannot load the attached article.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Remove article' }));

      expect(screen.queryByRole('group', { name: 'Attached article' })).not.toBeInTheDocument();
      expect(getDraft(draftKey)).toBeUndefined();
    });

    it('sends the restored article id along with the post', async () => {
      mockArticle(200, { article: SAVED });
      setDraftField(draftKey, 'articleId', SAVED.id);
      setDraftField(draftKey, 'text', 'Saved text');
      const user = userEvent.setup();
      renderForm();
      await screen.findByRole('link', { name: 'Saved article' });

      await user.click(screen.getByRole('button', { name: 'Post' }));

      await waitFor(() => expect(postRequestBody()).toBeTruthy());
      expect(postRequestBody().post).toMatchObject({ body: 'Saved text', articleId: SAVED.id });
    });

    it('sends the article id even if the article is still loading', async () => {
      getArticleRequest.mockReturnValue(new Promise(() => {}));
      setDraftField(draftKey, 'articleId', SAVED.id);
      setDraftField(draftKey, 'text', 'Saved text');
      const user = userEvent.setup();
      renderForm();

      await user.click(screen.getByRole('button', { name: 'Post' }));

      await waitFor(() => expect(postRequestBody()).toBeTruthy());
      expect(postRequestBody().post).toMatchObject({ articleId: SAVED.id });
    });

    describe('unavailable article warning', () => {
      const WARNING = 'The attached article is no longer available.';

      const renderWithWarning = async () => {
        mockArticle(404, { err: 'Not found' });
        mockArticles();
        setDraftField(draftKey, 'articleId', SAVED.id);
        setDraftField(draftKey, 'text', 'Saved text');
        const user = userEvent.setup();
        renderForm();
        await screen.findByText(WARNING);
        return user;
      };

      it('is dismissed when another article is attached', async () => {
        const user = await renderWithWarning();

        await choose(user, 'First draft article');

        expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
      });

      it('is dismissed by Clear', async () => {
        const user = await renderWithWarning();

        await user.click(screen.getByRole('button', { name: 'Clear' }));

        expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
      });

      it('is dismissed after the successful post', async () => {
        const user = await renderWithWarning();

        await user.click(screen.getByRole('button', { name: 'Post' }));

        await waitFor(() => expect(screen.queryByText(WARNING)).not.toBeInTheDocument());
      });
    });
  });
});
