import { isEmpty, omit } from 'lodash-es';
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
} from '../action-types';
import { request, response } from '../async-helpers';
import { reducersChain, setOnLocationChange, setOnLogOut } from './helpers';

const initialState = { query: '', posts: {}, comments: {}, articles: {} };

const HIGHLIGHT_KEYS = ['posts', 'comments', 'articles'];

function mergeHighlights(state, searchHighlights) {
  if (!searchHighlights) {
    return state;
  }
  const next = { ...state };
  for (const key of HIGHLIGHT_KEYS) {
    if (searchHighlights[key]) {
      next[key] = { ...state[key], ...searchHighlights[key] };
    }
  }
  return next;
}

function omitEntry(state, bucket, id) {
  if (!Object.hasOwn(state[bucket], id)) {
    return state;
  }
  return { ...state, [bucket]: omit(state[bucket], id) };
}

function omitPostField(state, postId, field) {
  const entry = state.posts[postId];
  if (!entry || !Object.hasOwn(entry, field)) {
    return state;
  }
  const nextEntry = omit(entry, field);
  const nextPosts =
    nextEntry.body || nextEntry.omittedMatchedComments
      ? { ...state.posts, [postId]: nextEntry }
      : omit(state.posts, postId);
  return { ...state, posts: nextPosts };
}

// Collects highlights from the search and post responses
function collectHighlights(state = initialState, action) {
  switch (action.type) {
    case request(GET_SEARCH): {
      const query = action.payload.search || '';
      if (!action.payload.offset || query !== state.query) {
        return { ...initialState, query };
      }
      return state;
    }
    case response(GET_SEARCH): {
      if ((action.request.search || '') !== state.query) {
        return state;
      }
      return mergeHighlights(state, action.payload.searchHighlights);
    }
    case response(SHOW_MORE_COMMENTS): {
      if ((action.request.qs || '') !== state.query) {
        return state;
      }
      const merged = mergeHighlights(state, action.payload.searchHighlights);
      return omitPostField(merged, action.request.postId, 'omittedMatchedComments');
    }
  }
  return state;
}

// Drops the ranges of texts that have changed or disappeared
function invalidateHighlights(state, action) {
  switch (action.type) {
    case response(SAVE_EDITING_POST): {
      return omitPostField(state, action.payload.posts.id, 'body');
    }
    case REALTIME_POST_UPDATE: {
      return action.bodyChanged ? omitPostField(state, action.post.id, 'body') : state;
    }
    case response(SAVE_EDITING_COMMENT): {
      return omitEntry(state, 'comments', action.payload.comments.id);
    }
    case response(DELETE_COMMENT): {
      return omitEntry(state, 'comments', action.request.commentId);
    }
    case REALTIME_COMMENT_UPDATE: {
      return action.event === 'comment:update'
        ? omitEntry(state, 'comments', action.comment.id)
        : state;
    }
    case REALTIME_COMMENT_DESTROY: {
      return omitEntry(state, 'comments', action.commentId);
    }
    case REALTIME_ARTICLE_UPDATE: {
      return action.textChanged ? omitEntry(state, 'articles', action.article.id) : state;
    }
    case REALTIME_ARTICLE_DESTROY: {
      return omitEntry(state, 'articles', action.articleId);
    }
    case response(REFRESH_VISIBLE_POSTS): {
      return HIGHLIGHT_KEYS.every((key) => isEmpty(state[key]))
        ? state
        : { ...initialState, query: state.query };
    }
  }
  return state;
}

export const searchHighlights = reducersChain(
  collectHighlights,
  invalidateHighlights,
  setOnLocationChange(initialState, ['/search']),
  setOnLogOut(initialState),
);
