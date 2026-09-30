/* global vi, describe, it, expect */
import { render, screen } from '@testing-library/react';
import { applyMiddleware, combineReducers, createStore } from 'redux';
import { Provider } from 'react-redux';

import { apiMiddleware } from '../../src/redux/middlewares/api-mw';
import { articleLists, articleListStatuses } from '../../src/redux/reducers/articles';
import { GET_ARTICLES } from '../../src/redux/action-types';
import { getArticles as getArticlesRequest } from '../../src/services/api';
import { Router } from '../../src/services/nouter';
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

  const renderList = () => {
    const actions = [];
    const captureActions = () => (next) => (action) => {
      actions.push(action);
      return next(action);
    };
    const store = createStore(rootReducer, applyMiddleware(captureActions, apiMiddleware));

    render(
      <Provider store={store}>
        <Router>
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
      '/articles/draft-id/edit',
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
});
