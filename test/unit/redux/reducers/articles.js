import { describe, it } from 'vitest';
import expect from 'unexpected';

import {
  article,
  articleLists,
  articleSaveConflict,
  articles,
  articleToPublish,
  hasArticleDrafts,
  posts,
  users,
} from '../../../../src/redux/reducers';
import {
  COMPLETE_POST_COMMENTS,
  CREATE_ARTICLE,
  CREATE_POST,
  DELETE_ARTICLE,
  DETACH_ARTICLE,
  GET_ARTICLE,
  GET_ARTICLES,
  GET_POST_FOR_PREVIEW,
  GET_POSTS_BY_IDS,
  GET_SINGLE_POST,
  HOME,
  REALTIME_ARTICLE_DESTROY,
  REALTIME_ARTICLE_NEW,
  REALTIME_ARTICLE_RESTORE,
  REALTIME_ARTICLE_UPDATE,
  REALTIME_COMMENT_NEW,
  REALTIME_LIKE_NEW,
  REALTIME_POST_NEW,
  REALTIME_POST_UPDATE,
  SAVE_EDITING_POST,
  UNAUTHENTICATED,
  UNDO_ACTION,
  UPDATE_ARTICLE,
} from '../../../../src/redux/action-types';
import { fail, request, reset, response } from '../../../../src/redux/async-helpers';
import { setArticleToPublish, unauthenticated } from '../../../../src/redux/action-creators';
import { ARTICLE_DRAFTS_LIST_KEY } from '../../../../src/redux/reducers/articles';

const a1 = { id: 'a1', shortId: 's1', title: 'Article 1', digest: 'Digest 1', postId: 'p1' };
const a2 = { id: 'a2', shortId: 's2', title: 'Article 2', digest: '', postId: 'p2' };

describe('articles() sidecar', () => {
  it('has an empty initial state', () => {
    expect(articles(undefined, { type: 'UNKNOWN' }), 'to equal', {});
  });

  for (const type of [HOME, GET_POSTS_BY_IDS]) {
    it(`merges articles from the ${type} collection response`, () => {
      const action = { type: response(type), payload: { posts: [], articles: [a1] } };
      expect(articles({ a2 }, action), 'to equal', { a1, a2 });
    });
  }

  it('does not change the state if the collection response has no articles', () => {
    const before = { a1 };
    expect(articles(before, { type: response(HOME), payload: { posts: [] } }), 'to be', before);
  });

  it('updates existing articles', () => {
    const action = {
      type: response(HOME),
      payload: { posts: [], articles: [{ ...a1, title: 'Updated' }] },
    };
    expect(articles({ a1 }, action).a1.title, 'to be', 'Updated');
  });

  for (const type of [GET_SINGLE_POST, GET_POST_FOR_PREVIEW, COMPLETE_POST_COMMENTS, CREATE_POST]) {
    it(`merges articles from the ${type} response`, () => {
      const action = { type: response(type), payload: { posts: {}, articles: [a1] } };
      expect(articles({}, action), 'to equal', { a1 });
    });
  }

  for (const type of [REALTIME_POST_NEW, REALTIME_POST_UPDATE]) {
    it(`merges articles from the ${type} action`, () => {
      expect(articles({ a2 }, { type, post: {}, articles: [a1] }), 'to equal', { a1, a2 });
    });

    it(`ignores the ${type} action without articles`, () => {
      const before = { a2 };
      expect(articles(before, { type, post: {} }), 'to be', before);
    });
  }

  for (const type of [REALTIME_COMMENT_NEW, REALTIME_LIKE_NEW]) {
    it(`merges articles from the post of the ${type} action`, () => {
      const action = { type, post: { posts: {}, articles: [a1] } };
      expect(articles({ a2 }, action), 'to equal', { a1, a2 });
    });

    it(`ignores the ${type} action without the loaded post`, () => {
      const before = { a2 };
      expect(articles(before, { type }), 'to be', before);
    });
  }

  it('merges the article list (GET_ARTICLES) response', () => {
    const action = { type: response(GET_ARTICLES), payload: { articles: [a1, a2] } };
    expect(articles({}, action), 'to equal', { a1, a2 });
  });

  for (const type of [GET_ARTICLE, CREATE_ARTICLE, UPDATE_ARTICLE]) {
    it(`stores the article from the ${type} response without the body`, () => {
      const action = {
        type: response(type),
        payload: { article: { ...a1, title: 'Fresh', body: 'Long text' }, posts: [] },
      };
      expect(articles({ a1 }, action), 'to equal', { a1: { ...a1, title: 'Fresh' } });
    });
  }

  it('merges both the article and the sidecar of the article response', () => {
    const action = {
      type: response(GET_ARTICLE),
      payload: { article: { ...a2, body: 'x' }, articles: [a1] },
    };
    expect(articles({}, action), 'to equal', { a1, a2 });
  });

  for (const type of [REALTIME_ARTICLE_NEW, REALTIME_ARTICLE_UPDATE, REALTIME_ARTICLE_RESTORE]) {
    it(`merges the article of the ${type} action`, () => {
      const action = { type, article: { ...a1, title: 'Fresh' } };
      expect(articles({ a2 }, action), 'to equal', { a1: { ...a1, title: 'Fresh' }, a2 });
    });
  }

  it('removes the article on REALTIME_ARTICLE_DESTROY', () => {
    const action = { type: REALTIME_ARTICLE_DESTROY, articleId: 'a1' };
    expect(articles({ a1, a2 }, action), 'to equal', { a2 });
  });

  it('is cleared on unauthenticated', () => {
    expect(articles({ a1, a2 }, unauthenticated()), 'to equal', {});
  });
});

describe('posts() articleId', () => {
  const post = { id: 'p1', body: 'body', articleId: 'a1', attachments: [], postedTo: [] };
  const state = { p1: post };

  it('is cleared by REALTIME_POST_UPDATE when the article is detached', () => {
    const action = { type: REALTIME_POST_UPDATE, post: { ...post, articleId: null } };
    expect(posts(state, action).p1.articleId, 'to be null');
  });

  it('is cleared by REALTIME_POST_UPDATE when the event has no articleId', () => {
    const { articleId: _, ...postWithoutArticle } = post;
    const action = { type: REALTIME_POST_UPDATE, post: postWithoutArticle };
    expect(posts(state, action).p1.articleId, 'to be null');
  });

  it('is set by REALTIME_POST_UPDATE', () => {
    const action = { type: REALTIME_POST_UPDATE, post: { ...post, articleId: 'a2' } };
    expect(posts({ p1: { ...post, articleId: null } }, action).p1.articleId, 'to be', 'a2');
  });

  it('is kept by REALTIME_POST_UPDATE if it is not changed', () => {
    const action = { type: REALTIME_POST_UPDATE, post };
    expect(posts(state, action).p1.articleId, 'to be', 'a1');
  });

  it('is taken from the server post by SAVE_EDITING_POST', () => {
    const action = {
      type: response(SAVE_EDITING_POST),
      payload: { posts: { ...post, articleId: null } },
    };
    expect(posts(state, action).p1.articleId, 'to be null');
    const action2 = { type: response(SAVE_EDITING_POST), payload: { posts: post } };
    expect(posts(state, action2).p1.articleId, 'to be', 'a1');
  });
});

describe('hasArticleDrafts()', () => {
  const flagResponse = (list, listKey = ARTICLE_DRAFTS_LIST_KEY) => ({
    type: response(GET_ARTICLES),
    request: { published: false, limit: 1, listKey },
    payload: { articles: list },
  });

  it('is unknown initially', () => {
    expect(hasArticleDrafts(undefined, { type: 'UNKNOWN' }), 'to be null');
  });

  it('is set by the flag request response', () => {
    expect(hasArticleDrafts(null, flagResponse([a1])), 'to be true');
    expect(hasArticleDrafts(true, flagResponse([])), 'to be false');
  });

  it('ignores the other article lists', () => {
    expect(hasArticleDrafts(null, flagResponse([a1], 'picker')), 'to be null');
    expect(hasArticleDrafts(false, flagResponse([a1], 'picker')), 'to be false');
  });

  it('becomes true when an article is created, if it was loaded', () => {
    const action = { type: response(CREATE_ARTICLE), payload: { article: a1 } };
    expect(hasArticleDrafts(false, action), 'to be true');
    expect(hasArticleDrafts(null, action), 'to be null');
  });

  it('is reset on unauthenticated', () => {
    expect(hasArticleDrafts(true, unauthenticated()), 'to be null');
    expect(hasArticleDrafts(false, { type: UNAUTHENTICATED }), 'to be null');
  });
});

describe('articleToPublish()', () => {
  it('is null initially', () => {
    expect(articleToPublish(undefined, { type: 'UNKNOWN' }), 'to be null');
  });

  it('is set and cleared', () => {
    const state = articleToPublish(null, setArticleToPublish(a1));
    expect(state, 'to equal', a1);
    expect(articleToPublish(state, setArticleToPublish(null)), 'to be null');
  });

  it('is reset on unauthenticated', () => {
    expect(articleToPublish(a1, unauthenticated()), 'to be null');
  });
});

describe('article()', () => {
  it('keeps the linked posts', () => {
    const linked = [{ id: 'p1', shortId: 's1' }];
    const subscriptions = [{ id: 'sub1', name: 'Posts', user: 'g1' }];
    const subscribers = [{ id: 'g1', username: 'group1', type: 'group' }];
    const state = article(null, {
      type: response(GET_ARTICLE),
      request: { articleId: 'a1' },
      payload: { article: a1, users: [], posts: linked, subscriptions, subscribers },
    });
    expect(state.posts, 'to equal', linked);
    expect(state.subscriptions, 'to equal', subscriptions);
    expect(state.subscribers, 'to equal', subscribers);
  });

  const loaded = article(null, {
    type: response(GET_ARTICLE),
    request: { articleId: 's1' },
    payload: { article: a1, users: [], posts: [{ id: 'p1' }] },
  });
  const unpublished = { ...a1, postId: null };

  it('updates the article after detaching, keeping the request id', () => {
    const state = article(loaded, {
      type: response(DETACH_ARTICLE),
      payload: { article: unpublished, users: [], posts: [] },
    });
    expect(state, 'to equal', {
      data: unpublished,
      users: [],
      posts: [],
      subscriptions: [],
      subscribers: [],
      requestId: 's1',
    });
  });

  it('updates the article after undoing', () => {
    const state = article(loaded, {
      type: response(UNDO_ACTION),
      request: { subject: 'articleDetach', token: 't' },
      payload: { article: a1, users: [], posts: [{ id: 'p1' }] },
    });
    expect(state.data, 'to be', a1);
  });

  it('ignores responses about other articles', () => {
    for (const type of [response(DETACH_ARTICLE), response(UNDO_ACTION)]) {
      expect(article(loaded, { type, payload: { article: a2 } }), 'to be', loaded);
      expect(article(loaded, { type, payload: {} }), 'to be', loaded);
    }
    expect(
      article(null, { type: response(DETACH_ARTICLE), payload: { article: a1 } }),
      'to be null',
    );
  });
});

describe('articles() on detach and undo', () => {
  it('merges the article summary without the body', () => {
    for (const type of [response(DETACH_ARTICLE), response(UNDO_ACTION)]) {
      const state = articles({ a1 }, { type, payload: { article: { ...a1, body: 'Text' } } });
      expect(state.a1, 'to equal', a1);
    }
  });
});

describe('articleLists() on deletion and restoration', () => {
  const d1 = { id: 'd1', authorId: 'u1', postId: null, createdAt: '2026-10-03T00:00:00.000Z' };
  const d2 = { id: 'd2', authorId: 'u1', postId: null, createdAt: '2026-10-01T00:00:00.000Z' };
  const restored = { ...d1, body: 'Text' };
  const loaded = {
    'luna/drafts': { articles: [d1, d2] },
    'luna/published': { articles: [a1] },
  };
  const undo = (article) => ({
    type: response(UNDO_ACTION),
    request: { subject: 'articleDelete', token: 't' },
    payload: { article, users: [{ id: 'u1', username: 'luna' }] },
  });

  it('removes the deleted article from all lists', () => {
    const state = articleLists(loaded, {
      type: response(DELETE_ARTICLE),
      request: { articleId: 'd1' },
      payload: { undo: [] },
    });
    expect(state['luna/drafts'].articles, 'to equal', [d2]);
    expect(state['luna/published'], 'to be', loaded['luna/published']);
  });

  it('removes the article destroyed in realtime', () => {
    const state = articleLists(loaded, { type: REALTIME_ARTICLE_DESTROY, articleId: 'a1' });
    expect(state['luna/published'].articles, 'to equal', []);
  });

  it('returns the restored article to its place in the author list', () => {
    const deleted = { ...loaded, 'luna/drafts': { articles: [d2] } };
    const state = articleLists(deleted, undo(restored));
    expect(state['luna/drafts'].articles, 'to equal', [d1, d2]);
  });

  it('ignores the restored article if its list is not loaded or already has it', () => {
    expect(articleLists({}, undo(restored)), 'to equal', {});
    expect(articleLists(loaded, undo(restored)), 'to be', loaded);
  });
});

describe('articleSaveConflict()', () => {
  const failed = (type, status) => ({ type: fail(type), response: { status }, payload: {} });

  it('is set when an update fails with 409', () => {
    expect(articleSaveConflict(false, failed(UPDATE_ARTICLE, 409)), 'to be true');
  });

  it('is not set by other failures', () => {
    expect(articleSaveConflict(false, failed(UPDATE_ARTICLE, 500)), 'to be false');
    expect(articleSaveConflict(false, failed(CREATE_ARTICLE, 409)), 'to be false');
    expect(
      articleSaveConflict(false, { type: fail(UPDATE_ARTICLE), response: null }),
      'to be false',
    );
  });

  it('is cleared by the next save and by reset', () => {
    for (const type of [request(UPDATE_ARTICLE), response(UPDATE_ARTICLE), reset(CREATE_ARTICLE)]) {
      expect(articleSaveConflict(true, { type, payload: {} }), 'to be false');
    }
  });

  it('ignores unrelated actions', () => {
    expect(articleSaveConflict(true, { type: response(GET_ARTICLE) }), 'to be true');
  });
});

describe('posts() and users() on GET_ARTICLE', () => {
  const action = {
    type: response(GET_ARTICLE),
    request: { articleId: 'a1' },
    payload: {
      article: a1,
      posts: [{ id: 'p1', body: 'Post', likes: ['u1'], commentsDisabled: '0' }],
      users: [{ id: 'u1', username: 'alice' }],
    },
  };

  it('stores the announcement post, so it can be liked', () => {
    expect(posts({}, action).p1, 'to satisfy', { id: 'p1', likes: ['u1'] });
  });

  it('stores the users of the response', () => {
    expect(users({}, action).u1, 'to satisfy', { username: 'alice' });
  });

  it('works without the linked post', () => {
    expect(posts({}, { ...action, payload: { article: a1, users: [] } }), 'to equal', {});
  });
});
