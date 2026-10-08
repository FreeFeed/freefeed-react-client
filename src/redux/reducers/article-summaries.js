import { omit } from 'lodash-es';
import { isPostsCollectionResponse } from '../action-helpers';
import {
  COMPLETE_POST_COMMENTS,
  CREATE_ARTICLE,
  CREATE_POST,
  GET_ARTICLE,
  GET_ARTICLES,
  GET_POST_FOR_PREVIEW,
  GET_SINGLE_POST,
  REALTIME_ARTICLE_DESTROY,
  REALTIME_ARTICLE_NEW,
  REALTIME_ARTICLE_RESTORE,
  REALTIME_ARTICLE_UPDATE,
  REALTIME_COMMENT_NEW,
  REALTIME_LIKE_NEW,
  REALTIME_POST_NEW,
  REALTIME_POST_UPDATE,
  UNAUTHENTICATED,
  UPDATE_ARTICLE,
} from '../action-types';
import { response } from '../async-helpers';
import { mergeByIds } from './helpers';

/**
 * Article summaries (articles without the body), by article id. Posts refer to
 * their articles by the 'articleId' field.
 */
export function articles(state = {}, action) {
  if (isPostsCollectionResponse(action)) {
    return mergeByIds(state, action.payload.articles, { update: true });
  }
  switch (action.type) {
    case response(GET_SINGLE_POST):
    case response(GET_POST_FOR_PREVIEW):
    case response(COMPLETE_POST_COMMENTS):
    case response(CREATE_POST):
    case response(GET_ARTICLES): {
      return mergeByIds(state, action.payload.articles, { update: true });
    }
    case response(GET_ARTICLE):
    case response(CREATE_ARTICLE):
    case response(UPDATE_ARTICLE): {
      // These responses carry the full article (with body) in the 'article'
      // field and the summaries of the linked post's article in 'articles'
      const { article, articles: summaries = [] } = action.payload;
      const list = article ? [...summaries, omit(article, 'body')] : summaries;
      return mergeByIds(state, list, { update: true });
    }
    case REALTIME_POST_NEW:
    case REALTIME_POST_UPDATE: {
      return mergeByIds(state, action.articles, { update: true });
    }
    case REALTIME_COMMENT_NEW:
    case REALTIME_LIKE_NEW: {
      return mergeByIds(state, action.post?.articles, { update: true });
    }
    case UNAUTHENTICATED: {
      return {};
    }
  }
  return realtimeArticles(state, action);
}

// Realtime events of the articles themselves
function realtimeArticles(state, action) {
  switch (action.type) {
    case REALTIME_ARTICLE_NEW:
    case REALTIME_ARTICLE_UPDATE:
    case REALTIME_ARTICLE_RESTORE: {
      return mergeByIds(state, [action.article], { update: true });
    }
    case REALTIME_ARTICLE_DESTROY: {
      return omit(state, action.articleId);
    }
  }
  return state;
}
