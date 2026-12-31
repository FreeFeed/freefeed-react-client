import { describe, it } from 'vitest';
import expect from 'unexpected';
import { applyMiddleware, combineReducers, createStore } from 'redux';

import { articleDraftsMiddleware, bindHandlers } from '../../../../src/redux/middlewares';
import { articleListStatuses, hasArticleDrafts } from '../../../../src/redux/reducers';
import { ARTICLE_DRAFTS_LIST_KEY } from '../../../../src/redux/reducers/articles';
import {
  CREATE_POST,
  GET_ARTICLES,
  REALTIME_ARTICLE_DESTROY,
  REALTIME_ARTICLE_NEW,
  REALTIME_ARTICLE_RESTORE,
  REALTIME_ARTICLE_UPDATE,
} from '../../../../src/redux/action-types';
import { request, response } from '../../../../src/redux/async-helpers';

const ownArticle = { id: 'a1', authorId: 'me' };
const ownPublished = { id: 'a3', authorId: 'me', postId: 'p1' };
const foreignArticle = { id: 'a2', authorId: 'someone', postId: null };

describe('articleDraftsMiddleware', () => {
  let actions;
  let store;

  const setup = () => {
    actions = [];
    const spy = () => (next) => (action) => {
      actions.push(action);
      return next(action);
    };
    store = createStore(
      combineReducers({
        user: (state = { id: 'me' }) => state,
        hasArticleDrafts,
        articleListStatuses,
      }),
      applyMiddleware(spy, articleDraftsMiddleware),
    );
  };

  // Requests of the flag (there is no API middleware here, so they are not performed)
  const flagRequests = () => actions.filter((a) => a.type === GET_ARTICLES);

  const loadFlag = (hasDrafts) => {
    const payload = { published: false, limit: 1, listKey: ARTICLE_DRAFTS_LIST_KEY };
    store.dispatch({ type: request(GET_ARTICLES), payload });
    store.dispatch({
      type: response(GET_ARTICLES),
      request: payload,
      payload: { articles: hasDrafts ? [ownArticle] : [] },
    });
    actions.length = 0;
  };

  const triggers = {
    'CREATE_POST with an article': {
      type: response(CREATE_POST),
      request: { more: { articleId: 'a1' } },
    },
    'REALTIME_ARTICLE_NEW of own published article': {
      type: REALTIME_ARTICLE_NEW,
      article: ownPublished,
    },
    'REALTIME_ARTICLE_UPDATE of own published article': {
      type: REALTIME_ARTICLE_UPDATE,
      article: ownPublished,
    },
    'REALTIME_ARTICLE_RESTORE of own published article': {
      type: REALTIME_ARTICLE_RESTORE,
      article: ownPublished,
    },
    REALTIME_ARTICLE_DESTROY: { type: REALTIME_ARTICLE_DESTROY, articleId: 'a1' },
  };

  for (const [name, action] of Object.entries(triggers)) {
    describe(name, () => {
      it('requests the flag again', () => {
        setup();
        loadFlag(true);
        store.dispatch(action);
        expect(flagRequests(), 'to satisfy', [
          { payload: { published: false, limit: 1, listKey: ARTICLE_DRAFTS_LIST_KEY } },
        ]);
      });

      it('does nothing if the flag is unknown', () => {
        setup();
        store.dispatch(action);
        expect(flagRequests(), 'to equal', []);
      });

      it('does not repeat the request that is in flight', () => {
        setup();
        loadFlag(true);
        store.dispatch(action);
        // The real request is dispatched by the API middleware, emulate its start
        store.dispatch({ ...flagRequests()[0], type: request(GET_ARTICLES) });
        actions.length = 0;
        store.dispatch(action);
        expect(flagRequests(), 'to equal', []);
      });
    });
  }

  it('ignores CREATE_POST without an article', () => {
    setup();
    loadFlag(true);
    store.dispatch({ type: response(CREATE_POST), request: { more: {} } });
    expect(flagRequests(), 'to equal', []);
  });

  for (const type of [REALTIME_ARTICLE_NEW, REALTIME_ARTICLE_UPDATE, REALTIME_ARTICLE_RESTORE]) {
    describe(type, () => {
      it('sets the flag without a request for own unpublished article', () => {
        setup();
        loadFlag(false);
        store.dispatch({ type, article: ownArticle });
        expect(store.getState().hasArticleDrafts, 'to be true');
        expect(flagRequests(), 'to equal', []);
      });

      it('keeps the flag unknown for own unpublished article', () => {
        setup();
        store.dispatch({ type, article: ownArticle });
        expect(store.getState().hasArticleDrafts, 'to be null');
        expect(flagRequests(), 'to equal', []);
      });

      it('does nothing for an article of another user', () => {
        setup();
        loadFlag(false);
        store.dispatch({ type, article: foreignArticle });
        store.dispatch({ type, article: { ...foreignArticle, postId: 'p2' } });
        expect(store.getState().hasArticleDrafts, 'to be false');
        expect(flagRequests(), 'to equal', []);
      });
    });
  }
});

describe('article realtime handlers', () => {
  const dispatched = [];
  const handlers = bindHandlers({ dispatch: (a) => dispatched.push(a) });

  it('maps article events to actions', () => {
    const article = { id: 'a1' };
    handlers['article:new']({ article });
    handlers['article:update']({ article });
    handlers['article:restore']({ article });
    handlers['article:destroy']({ meta: { articleId: 'a1' } });
    expect(dispatched, 'to equal', [
      { type: REALTIME_ARTICLE_NEW, article },
      { type: REALTIME_ARTICLE_UPDATE, article, textChanged: true },
      { type: REALTIME_ARTICLE_RESTORE, article },
      { type: REALTIME_ARTICLE_DESTROY, articleId: 'a1' },
    ]);
  });
});
