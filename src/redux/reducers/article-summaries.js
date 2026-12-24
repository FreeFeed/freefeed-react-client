import { omit } from 'lodash-es';
import { isPostsCollectionResponse } from '../action-helpers';
import {
  COMPLETE_POST_COMMENTS,
  CREATE_ARTICLE,
  CREATE_POST,
  DELETE_ARTICLE,
  DETACH_ARTICLE,
  GET_ARTICLE,
  GET_ARTICLE_FOR_PREVIEW,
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
  UNDO_ACTION,
  UPDATE_ARTICLE,
} from '../action-types';
import { response } from '../async-helpers';
import { mergeByIds } from './helpers';

// Responses with article summaries in 'articles'. The article endpoints (and the
// article undo) also carry the full article (with body) in 'article'.
const responseTypes = new Set(
  [
    GET_SINGLE_POST,
    GET_POST_FOR_PREVIEW,
    COMPLETE_POST_COMMENTS,
    CREATE_POST,
    GET_ARTICLES,
    GET_ARTICLE,
    GET_ARTICLE_FOR_PREVIEW,
    CREATE_ARTICLE,
    UPDATE_ARTICLE,
    DETACH_ARTICLE,
    UNDO_ACTION,
  ].map(response),
);

/**
 * Article summaries (articles without the body), by article id. Posts refer to
 * their articles by the 'articleId' field.
 */
export function articles(state = {}, action) {
  if (isPostsCollectionResponse(action)) {
    return mergeByIds(state, action.payload.articles, { update: true });
  }
  if (responseTypes.has(action.type)) {
    const { article, articles: summaries = [] } = action.payload;
    const list = article ? [...summaries, omit(article, 'body')] : summaries;
    return mergeByIds(state, list, { update: true });
  }
  switch (action.type) {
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

// Realtime events of the articles themselves and the article deletion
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
    case response(DELETE_ARTICLE): {
      return omit(state, action.request.articleId);
    }
  }
  return state;
}
