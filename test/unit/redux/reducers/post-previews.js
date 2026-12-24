import { describe, it } from 'vitest';
import expect from 'unexpected';

import {
  articlePreviewStatuses,
  articlePreviewsData,
  articles,
  users,
} from '../../../../src/redux/reducers';
import {
  DELETE_ARTICLE,
  GET_ARTICLE_FOR_PREVIEW,
  REALTIME_ARTICLE_DESTROY,
  SIGN_IN,
  SIGN_IN_VIA_EXTERNAL_PROVIDER,
  SIGN_UP,
  UNAUTHENTICATED,
} from '../../../../src/redux/action-types';
import {
  errorAsyncState,
  fail,
  response,
  successAsyncState,
} from '../../../../src/redux/async-helpers';

const article = {
  id: 'uuid-1',
  shortId: 'short-1',
  title: 'Article title',
  digest: 'Article digest',
  body: 'Article body',
  postId: 'post-1',
};

const publishedAt = 1615692239035;

const previewResponse = (overrides = {}) => ({
  type: response(GET_ARTICLE_FOR_PREVIEW),
  request: { articleId: article.shortId },
  payload: {
    article,
    posts: [{ id: article.postId, createdAt: String(publishedAt) }],
  },
  ...overrides,
});

describe('article previews reducers', () => {
  describe('articlePreviewsData()', () => {
    it('stores only id and publishedAt on response(GET_ARTICLE_FOR_PREVIEW)', () => {
      expect(articlePreviewsData({}, previewResponse()), 'to equal', {
        [article.shortId]: { id: article.id, publishedAt },
      });
    });

    it('stores null when payload.article is missing', () => {
      const action = previewResponse({ payload: {} });
      expect(articlePreviewsData({}, action), 'to equal', {
        [article.shortId]: null,
      });
    });

    for (const destroyAction of [
      { type: response(DELETE_ARTICLE), request: { articleId: article.id } },
      { type: REALTIME_ARTICLE_DESTROY, articleId: article.id },
    ]) {
      it(`keeps preview pointer when ${destroyAction.type} removes the article from articles`, () => {
        const action = previewResponse();
        let articlesState = articles({}, action);
        let previewsState = articlePreviewsData({}, action);

        expect(articlesState, 'to have key', article.id);
        expect(previewsState[article.shortId], 'to equal', {
          id: article.id,
          publishedAt,
        });

        articlesState = articles(articlesState, destroyAction);
        previewsState = articlePreviewsData(previewsState, destroyAction);

        expect(articlesState, 'to equal', {});
        expect(previewsState[article.shortId].id, 'to be', article.id);
      });
    }
  });

  describe('articlePreviewStatuses() and auth resets', () => {
    it('records error status on fail(GET_ARTICLE_FOR_PREVIEW)', () => {
      const action = {
        type: fail(GET_ARTICLE_FOR_PREVIEW),
        request: { articleId: article.shortId },
        payload: { err: 'Not found' },
      };

      expect(articlePreviewStatuses({}, action), 'to equal', {
        [article.shortId]: errorAsyncState('Not found'),
      });
    });

    for (const action of [
      { type: UNAUTHENTICATED },
      { type: response(SIGN_IN) },
      { type: response(SIGN_UP) },
      { type: response(SIGN_IN_VIA_EXTERNAL_PROVIDER) },
    ]) {
      it(`resets statuses and data on ${action.type}`, () => {
        const initialStatuses = { [article.shortId]: successAsyncState };
        const initialData = { [article.shortId]: { id: article.id, publishedAt } };

        expect(articlePreviewStatuses(initialStatuses, action), 'to equal', {});
        expect(articlePreviewsData(initialData, action), 'to equal', {});
      });
    }
  });

  describe('users()', () => {
    it('handles response(GET_ARTICLE_FOR_PREVIEW) with empty payload without throwing', () => {
      const initialUsers = { u1: { id: 'u1', username: 'alice' } };
      const action = previewResponse({ payload: {} });

      expect(users(initialUsers, action), 'to equal', initialUsers);
    });
  });
});
