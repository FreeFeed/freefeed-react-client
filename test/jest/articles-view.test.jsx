/* global vi, beforeEach, describe, expect, it */
import { createMemoryHistory } from 'history';
import { render, screen, waitFor } from '@testing-library/react';
import { applyMiddleware, combineReducers, createStore } from 'redux';
import { Provider } from 'react-redux';

import { articlesRoute } from '../../src/components/articles/routes';
import { apiMiddleware } from '../../src/redux/middlewares/api-mw';
import { article, articleLoadStatus } from '../../src/redux/reducers/articles';
import { getArticle as getArticleRequest } from '../../src/services/api';
import { Route, Router } from '../../src/services/nouter';

vi.mock('../../src/services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getArticle: vi.fn(),
}));

describe('Article page', () => {
  const rootReducer = combineReducers({
    article,
    articleLoadStatus,
    authenticated: (state = false) => state,
    serverTimeAhead: (state = 0) => state,
    user: (
      state = {
        id: 'author-id',
        frontendPreferences: { timeDisplay: { amPm: false, absolute: false } },
      },
    ) => state,
  });

  const renderPage = () => {
    const store = createStore(rootReducer, applyMiddleware(apiMiddleware));
    const history = createMemoryHistory({ initialEntries: ['/articles/article-id'] });

    render(
      <Provider store={store}>
        <Router history={history}>
          <Route path="/" nest>
            {articlesRoute('articles')}
          </Route>
        </Router>
      </Provider>,
    );
  };

  beforeEach(() => vi.clearAllMocks());

  it('renders safe Markdown, captions and YouTube embeds', async () => {
    getArticleRequest.mockResolvedValue({
      status: 200,
      headers: { has: () => false },
      json: () =>
        Promise.resolve({
          article: {
            id: 'article-id',
            authorId: 'author-id',
            title: 'Article title',
            digest: 'Article digest',
            body: `# Article title

Hello **world**, @alice. [Unsafe](javascript:alert(1)).

![Image](https://example.com/image.jpg)
Image *caption*

| A | B |
| --- | --- |
| 1 | 2 |

::: embed
https://youtu.be/dQw4w9WgXcQ
Video **caption**
:::

<script>alert('unsafe')</script>`,
            tags: ['example'],
            updatedAt: '2026-09-29T10:00:00.000Z',
          },
          users: [{ id: 'author-id', username: 'david', screenName: 'David' }],
        }),
    });

    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'Article title' })).toBeVisible();
    expect(screen.getByText('Article digest')).toBeVisible();
    expect(screen.getByRole('link', { name: 'David' })).toHaveAttribute('href', '/david');
    expect(screen.getByRole('link', { name: '@alice' })).toHaveAttribute('href', '/alice');
    expect(screen.queryByRole('link', { name: 'Unsafe' })).not.toBeInTheDocument();
    expect(screen.getByText('world').tagName).toBe('STRONG');
    const imageFigure = screen.getByRole('img', { name: 'Image' }).closest('figure');
    expect(imageFigure.querySelector('figcaption')).toHaveTextContent('Image caption');
    expect(imageFigure.querySelector('em')).toHaveTextContent('caption');
    expect(screen.getByRole('table')).toBeVisible();
    expect(screen.getByTitle('YouTube video player')).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    );
    const videoFigure = screen.getByTitle('YouTube video player').closest('figure');
    expect(videoFigure.querySelector('figcaption')).toHaveTextContent('Video caption');
    expect(videoFigure.querySelector('strong')).toHaveTextContent('caption');
    expect(document.querySelector('script')).not.toBeInTheDocument();
    expect(screen.getByText("<script>alert('unsafe')</script>")).toBeVisible();
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/articles/article-id/edit',
    );
    expect(screen.getByRole('link', { name: '#example' })).toHaveAttribute(
      'href',
      '/search?q=%23example',
    );
    await waitFor(() =>
      expect(getArticleRequest).toHaveBeenCalledWith({ articleId: 'article-id' }, undefined),
    );
  });

  it('shows an article loading error', async () => {
    getArticleRequest.mockResolvedValue({
      status: 404,
      headers: { has: () => false },
      json: () => Promise.resolve({ err: 'Article not found' }),
    });

    renderPage();

    expect(await screen.findByText('Cannot load article: Article not found')).toBeVisible();
  });
});
