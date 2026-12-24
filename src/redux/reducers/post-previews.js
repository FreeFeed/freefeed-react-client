import { postParser } from '../../utils';
import {
  GET_POST_FOR_PREVIEW,
  GET_COMMENT_FOR_PREVIEW,
  GET_ARTICLE_FOR_PREVIEW,
  UNAUTHENTICATED,
  SIGN_IN,
  SIGN_UP,
  SIGN_IN_VIA_EXTERNAL_PROVIDER,
} from '../action-types';
import { asyncResultsMap, asyncStatesMap, getKeyBy, response } from '../async-helpers';

const getPostId = getKeyBy('postId');

// Async states for each post preview request
export const postPreviewStatuses = asyncStatesMap(GET_POST_FOR_PREVIEW, {
  getKey: getPostId,
});

// Post data for successful previews
export const postPreviewsData = asyncResultsMap(GET_POST_FOR_PREVIEW, {
  getKey: getPostId,
  transformer: ({ payload }) => {
    if (!payload.posts) {
      return null;
    }
    return postParser(payload.posts);
  },
});

// Key for comment previews: "postId#commentId"
const getCommentKey = getKeyBy(({ postId, commentId }) => `${postId}#${commentId}`);

// Async states for each comment preview request
export const commentPreviewStatuses = asyncStatesMap(GET_COMMENT_FOR_PREVIEW, {
  getKey: getCommentKey,
});

// Comment data for successful previews
export const commentPreviewsData = asyncResultsMap(GET_COMMENT_FOR_PREVIEW, {
  getKey: getCommentKey,
  transformer: ({ payload }) => {
    if (!payload.comments) {
      return null;
    }
    const comment = payload.comments;
    return {
      id: comment.id,
      body: comment.body,
      createdAt: comment.createdAt,
      createdBy: comment.createdBy,
    };
  },
});

const getArticleId = getKeyBy('articleId');

const AUTH_RESET_ACTIONS = new Set([
  UNAUTHENTICATED,
  response(SIGN_IN),
  response(SIGN_UP),
  response(SIGN_IN_VIA_EXTERNAL_PROVIDER),
]);

const resetOnAuthChange = (state, action) => (AUTH_RESET_ACTIONS.has(action.type) ? {} : state);

// Async states for each article preview request
export const articlePreviewStatuses = asyncStatesMap(
  GET_ARTICLE_FOR_PREVIEW,
  {
    getKey: getArticleId,
  },
  resetOnAuthChange,
);

// Article metadata for successful previews (content lives in state.articles)
export const articlePreviewsData = asyncResultsMap(
  GET_ARTICLE_FOR_PREVIEW,
  {
    getKey: getArticleId,
    transformer: ({ payload }) => {
      if (!payload.article) {
        return null;
      }
      const post = payload.article.postId
        ? payload.posts?.find(({ id }) => id === payload.article.postId)
        : null;
      return {
        id: payload.article.id,
        ...(post?.createdAt ? { publishedAt: +post.createdAt } : {}),
      };
    },
  },
  resetOnAuthChange,
);
