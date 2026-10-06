/* global vi, beforeEach, describe, it, expect */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from 'history';
import { applyMiddleware, combineReducers, createStore } from 'redux';
import { Provider } from 'react-redux';

import { apiMiddleware } from '../../src/redux/middlewares/api-mw';
import { articleLists, articleListStatuses } from '../../src/redux/reducers/articles';
import { GET_ARTICLES } from '../../src/redux/action-types';
import { getArticles as getArticlesRequest } from '../../src/services/api';
import { Router } from '../../src/services/nouter';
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
    serverTimeAhead: (state = 0) => state,
    user: (state = { frontendPreferences: { timeDisplay: { amPm: false, absolute: false } } }) =>
      state,
  });

  const history = createMemoryHistory();

  beforeEach(() => {
    setSavingEnabled('user-id', true);
    deleteAllDrafts();
    history.replace('/articles');
  });

  const renderList = () => {
    const actions = [];
    const captureActions = () => (next) => (action) => {
      actions.push(action);
      return next(action);
    };
    const store = createStore(rootReducer, applyMiddleware(captureActions, apiMiddleware));

    render(
      <Provider store={store}>
        <Router history={history}>
          <ListPage />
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
      '/articles/draft-id',
    );
    expect(screen.getByRole('link', { name: 'Published article' })).toHaveAttribute(
      'href',
      '/articles/published-id',
    );
    expect(
      actions.filter((action) => action.type === GET_ARTICLES).map((action) => action.payload),
    ).toEqual([{ published: true }, { published: false }]);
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
