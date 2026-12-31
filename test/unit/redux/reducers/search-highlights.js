import { describe, it } from 'vitest';
import expect from 'unexpected';

import { searchHighlights } from '../../../../src/redux/reducers';
import {
  DELETE_COMMENT,
  GET_SEARCH,
  REALTIME_ARTICLE_DESTROY,
  REALTIME_ARTICLE_UPDATE,
  REALTIME_COMMENT_DESTROY,
  REALTIME_COMMENT_UPDATE,
  REALTIME_POST_UPDATE,
  REFRESH_VISIBLE_POSTS,
  SAVE_EDITING_COMMENT,
  SAVE_EDITING_POST,
  SHOW_MORE_COMMENTS,
} from '../../../../src/redux/action-types';
import { request, response } from '../../../../src/redux/async-helpers';
import { unauthenticated } from '../../../../src/redux/action-creators';
import { LOCATION_CHANGE } from '../../../../src/services/nouter/redux';

const empty = { query: '', posts: {}, comments: {}, articles: {} };

describe('searchHighlights reducer', () => {
  it('returns the initial state', () => {
    expect(searchHighlights(undefined, { type: 'UNKNOWN' }), 'to equal', empty);
  });

  it('resets on fresh search and merges paginated results', () => {
    let state = searchHighlights(
      {
        query: 'old',
        posts: { p0: { body: [[0, 3]] } },
        comments: {},
        articles: {},
      },
      { type: request(GET_SEARCH), payload: { search: 'new', offset: 0 } },
    );
    expect(state, 'to equal', { ...empty, query: 'new' });

    state = searchHighlights(state, {
      type: response(GET_SEARCH),
      request: { search: 'new', offset: 0 },
      payload: {
        searchHighlights: {
          posts: { p1: { body: [[0, 3]], omittedMatchedComments: 2 } },
          comments: { c1: { body: [[1, 4]] } },
          articles: { a1: { title: [[0, 3]] } },
        },
      },
    });
    expect(state, 'to equal', {
      query: 'new',
      posts: { p1: { body: [[0, 3]], omittedMatchedComments: 2 } },
      comments: { c1: { body: [[1, 4]] } },
      articles: { a1: { title: [[0, 3]] } },
    });

    // Pagination request for the same query keeps existing highlights
    const afterPageReq = searchHighlights(state, {
      type: request(GET_SEARCH),
      payload: { search: 'new', offset: 30 },
    });
    expect(afterPageReq, 'to be', state);

    // Pagination response merges into existing highlights
    state = searchHighlights(afterPageReq, {
      type: response(GET_SEARCH),
      request: { search: 'new', offset: 30 },
      payload: {
        searchHighlights: {
          posts: { p2: { body: [[2, 5]] } },
          comments: { c2: { body: [[0, 3]] } },
        },
      },
    });
    expect(state, 'to equal', {
      query: 'new',
      posts: {
        p1: { body: [[0, 3]], omittedMatchedComments: 2 },
        p2: { body: [[2, 5]] },
      },
      comments: {
        c1: { body: [[1, 4]] },
        c2: { body: [[0, 3]] },
      },
      articles: { a1: { title: [[0, 3]] } },
    });
  });

  it('resets when paginated request is for a different query and ignores stale responses', () => {
    const prev = {
      query: 'first',
      posts: { p1: { body: [[0, 5]] } },
      comments: {},
      articles: {},
    };
    const next = searchHighlights(prev, {
      type: request(GET_SEARCH),
      payload: { search: 'second', offset: 30 },
    });
    expect(next, 'to equal', { ...empty, query: 'second' });

    const afterStale = searchHighlights(next, {
      type: response(GET_SEARCH),
      request: { search: 'first', offset: 0 },
      payload: { searchHighlights: { posts: { p9: { body: [[0, 5]] } } } },
    });
    expect(afterStale, 'to be', next);
  });

  it('merges highlights and clears omittedMatchedComments on SHOW_MORE_COMMENTS', () => {
    const state = {
      query: 'q',
      posts: {
        p1: { body: [[0, 1]], omittedMatchedComments: 2 },
        p2: { omittedMatchedComments: 1 },
      },
      comments: { c1: { body: [[0, 1]] } },
      articles: {},
    };

    const next1 = searchHighlights(state, {
      type: response(SHOW_MORE_COMMENTS),
      request: { postId: 'p1', qs: 'q' },
      payload: {
        searchHighlights: {
          comments: { c2: { body: [[2, 3]] } },
        },
      },
    });
    expect(next1, 'to equal', {
      query: 'q',
      posts: {
        p1: { body: [[0, 1]] },
        p2: { omittedMatchedComments: 1 },
      },
      comments: { c1: { body: [[0, 1]] }, c2: { body: [[2, 3]] } },
      articles: {},
    });

    const next2 = searchHighlights(next1, {
      type: response(SHOW_MORE_COMMENTS),
      request: { postId: 'p2', qs: 'q' },
      payload: {},
    });
    expect(next2.posts, 'to equal', { p1: { body: [[0, 1]] } });

    expect(
      searchHighlights(next2, {
        type: response(SHOW_MORE_COMMENTS),
        request: { postId: 'unknown', qs: 'q' },
        payload: {},
      }),
      'to be',
      next2,
    );

    // Ignores stale response for a different query
    expect(
      searchHighlights(next2, {
        type: response(SHOW_MORE_COMMENTS),
        request: { postId: 'p1', qs: 'old' },
        payload: { searchHighlights: { comments: { c9: { body: [[0, 1]] } } } },
      }),
      'to be',
      next2,
    );
  });

  it('clears highlight ranges on REFRESH_VISIBLE_POSTS while keeping query', () => {
    const state = {
      query: 'q',
      posts: { p1: { body: [[0, 1]] } },
      comments: { c1: { body: [[0, 1]] } },
      articles: { a1: { title: [[0, 1]] } },
    };

    const cleared = searchHighlights(state, { type: response(REFRESH_VISIBLE_POSTS) });
    expect(cleared, 'to equal', { ...empty, query: 'q' });

    expect(searchHighlights(cleared, { type: response(REFRESH_VISIBLE_POSTS) }), 'to be', cleared);
  });

  it('keeps state on /search navigation and resets on other routes or logout', () => {
    const state = {
      query: 'q',
      posts: { p1: { body: [[0, 1]] } },
      comments: {},
      articles: {},
    };

    expect(
      searchHighlights(state, { type: LOCATION_CHANGE, payload: { pathname: '/search' } }),
      'to be',
      state,
    );
    expect(
      searchHighlights(state, { type: LOCATION_CHANGE, payload: { pathname: '/home' } }),
      'to equal',
      empty,
    );
    expect(searchHighlights(state, unauthenticated()), 'to equal', empty);
  });

  it('invalidates post body highlights on SAVE_EDITING_POST and REALTIME_POST_UPDATE', () => {
    const state = {
      query: 'q',
      posts: {
        p1: { body: [[0, 1]], omittedMatchedComments: 2 },
        p2: { body: [[0, 1]] },
      },
      comments: {},
      articles: {},
    };

    const afterSave = searchHighlights(state, {
      type: response(SAVE_EDITING_POST),
      payload: { posts: { id: 'p1' } },
    });
    expect(afterSave.posts, 'to equal', {
      p1: { omittedMatchedComments: 2 },
      p2: { body: [[0, 1]] },
    });

    const afterUnchanged = searchHighlights(afterSave, {
      type: REALTIME_POST_UPDATE,
      post: { id: 'p2' },
      bodyChanged: false,
    });
    expect(afterUnchanged, 'to be', afterSave);

    const afterChanged = searchHighlights(afterSave, {
      type: REALTIME_POST_UPDATE,
      post: { id: 'p2' },
      bodyChanged: true,
    });
    expect(afterChanged.posts, 'to equal', { p1: { omittedMatchedComments: 2 } });

    expect(
      searchHighlights(afterChanged, {
        type: response(SAVE_EDITING_POST),
        payload: { posts: { id: 'missing' } },
      }),
      'to be',
      afterChanged,
    );
  });

  it('invalidates comment highlights on edit, delete, and realtime updates/destroys', () => {
    const state = {
      query: 'q',
      posts: {},
      comments: {
        c1: { body: [[0, 1]] },
        c2: { body: [[0, 1]] },
        c3: { body: [[0, 1]] },
        c4: { body: [[0, 1]] },
      },
      articles: {},
    };

    const afterEdit = searchHighlights(state, {
      type: response(SAVE_EDITING_COMMENT),
      payload: { comments: { id: 'c1' } },
    });
    expect(Object.keys(afterEdit.comments), 'to equal', ['c2', 'c3', 'c4']);

    const afterDelete = searchHighlights(afterEdit, {
      type: response(DELETE_COMMENT),
      request: { commentId: 'c2' },
    });
    expect(Object.keys(afterDelete.comments), 'to equal', ['c3', 'c4']);

    const afterLike = searchHighlights(afterDelete, {
      type: REALTIME_COMMENT_UPDATE,
      event: 'comment_like:new',
      comment: { id: 'c3' },
    });
    expect(afterLike, 'to be', afterDelete);

    const afterRealtimeUpdate = searchHighlights(afterDelete, {
      type: REALTIME_COMMENT_UPDATE,
      event: 'comment:update',
      comment: { id: 'c3' },
    });
    expect(Object.keys(afterRealtimeUpdate.comments), 'to equal', ['c4']);

    const afterRealtimeDestroy = searchHighlights(afterRealtimeUpdate, {
      type: REALTIME_COMMENT_DESTROY,
      commentId: 'c4',
    });
    expect(afterRealtimeDestroy.comments, 'to equal', {});

    expect(
      searchHighlights(afterRealtimeDestroy, {
        type: REALTIME_COMMENT_DESTROY,
        commentId: 'missing',
      }),
      'to be',
      afterRealtimeDestroy,
    );
  });

  it('invalidates article highlights on REALTIME_ARTICLE_UPDATE and REALTIME_ARTICLE_DESTROY', () => {
    const state = {
      query: 'q',
      posts: {},
      comments: {},
      articles: {
        a1: { title: [[0, 1]] },
        a2: { digest: [[0, 1]] },
      },
    };

    const afterUnchanged = searchHighlights(state, {
      type: REALTIME_ARTICLE_UPDATE,
      article: { id: 'a1' },
      textChanged: false,
    });
    expect(afterUnchanged, 'to be', state);

    const afterChanged = searchHighlights(state, {
      type: REALTIME_ARTICLE_UPDATE,
      article: { id: 'a1' },
      textChanged: true,
    });
    expect(afterChanged.articles, 'to equal', { a2: { digest: [[0, 1]] } });

    const afterDestroy = searchHighlights(afterChanged, {
      type: REALTIME_ARTICLE_DESTROY,
      articleId: 'a2',
    });
    expect(afterDestroy.articles, 'to equal', {});

    expect(
      searchHighlights(afterDestroy, {
        type: REALTIME_ARTICLE_DESTROY,
        articleId: 'missing',
      }),
      'to be',
      afterDestroy,
    );
  });
});
