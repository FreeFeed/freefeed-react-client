import { mapValues, omit, orderBy } from 'lodash-es';
import {
  ARTICLE_DRAFTS_FOUND,
  CREATE_ARTICLE,
  DELETE_ARTICLE,
  DETACH_ARTICLE,
  GET_ARTICLE,
  GET_ARTICLES,
  REALTIME_ARTICLE_DESTROY,
  SET_ARTICLE_TO_PUBLISH,
  UNAUTHENTICATED,
  UNDO_ACTION,
  UPDATE_ARTICLE,
} from '../action-types';
import {
  asyncResultsMap,
  asyncState,
  asyncStatesMap,
  baseType,
  fail,
  fromResponse,
  getKeyBy,
  response,
} from '../async-helpers';

// Key of the author's article list on the article list page (optionally filtered by tag)
export const articleListKey = ({ published, author, tag }) =>
  `${author}/${published ? 'published' : 'drafts'}${tag ? `/${tag}` : ''}`;

// Lists requested with an explicit 'listKey' (like the article picker in the post
// form) are stored in separate slots, so they don't disturb the article list page.
const getArticleListKey = getKeyBy(
  ({ published, author, tag, listKey }) => listKey || articleListKey({ published, author, tag }),
);

export const articleLists = asyncResultsMap(
  GET_ARTICLES,
  { getKey: getArticleListKey },
  (state, action) => {
    // A deleted article leaves all lists
    if (action.type === response(DELETE_ARTICLE) || action.type === REALTIME_ARTICLE_DESTROY) {
      const id = action.request?.articleId ?? action.articleId;
      return mapValues(state, (list) =>
        list.articles.some((a) => a.id === id)
          ? { ...list, articles: list.articles.filter((a) => a.id !== id) }
          : list,
      );
    }
    // A restored article returns to its author's list, if that list is loaded
    if (action.type === response(UNDO_ACTION) && action.request.subject === 'articleDelete') {
      const { article, users = [] } = action.payload;
      const author = users.find(({ id }) => id === article.authorId);
      const key =
        author && articleListKey({ published: !!article.postId, author: author.username });
      const list = state[key];
      if (!list || list.articles.some((a) => a.id === article.id)) {
        return state;
      }
      const articles = orderBy([...list.articles, omit(article, 'body')], 'createdAt', 'desc');
      return { ...state, [key]: { ...list, articles } };
    }
    return state;
  },
);
export const articleListStatuses = asyncStatesMap(GET_ARTICLES, {
  getKey: getArticleListKey,
});

const fullArticle = (payload) => ({
  data: payload.article,
  users: payload.users || [],
  posts: payload.posts,
  // Feeds of the announcement post (to determine its privacy)
  subscriptions: payload.subscriptions || [],
  subscribers: payload.subscribers || [],
});

// Keep submitted content as fallback in case the update response omits full fields
const mergeUpdatedArticle = (state, { payload, request }) => ({
  ...state,
  data: {
    ...state.data,
    ...(request?.body !== undefined && { body: request.body }),
    ...(request?.digest !== undefined && { digest: request.digest }),
    ...(request?.tags !== undefined && { tags: request.tags }),
    ...payload.article,
  },
  users: payload.users || state.users,
  posts: payload.posts ?? state.posts,
  subscriptions: payload.subscriptions || state.subscriptions,
  subscribers: payload.subscribers || state.subscribers,
});

export const article = fromResponse(
  GET_ARTICLE,
  ({ payload, request }) => ({ ...fullArticle(payload), requestId: request.articleId }),
  null,
  (state, action) => {
    if (action.type === response(CREATE_ARTICLE) && action.payload.article) {
      return { ...fullArticle(action.payload), requestId: action.payload.article.id };
    }
    if (state && action.payload?.article?.id === state.data.id) {
      if (action.type === response(UPDATE_ARTICLE)) {
        return mergeUpdatedArticle(state, action);
      }
      // Detaching and undoing (detach or delete) respond with the full article
      if (action.type === response(DETACH_ARTICLE) || action.type === response(UNDO_ACTION)) {
        return { ...state, ...fullArticle(action.payload) };
      }
    }
    return state;
  },
);
// The article (summary) that the post creation form should attach to a new
// post, or null. It is set by the "Publish" button and consumed by the form.
export function articleToPublish(state = null, action) {
  switch (action.type) {
    case SET_ARTICLE_TO_PUBLISH:
      return action.payload;
    case UNAUTHENTICATED:
      return null;
  }
  return state;
}

export const articleLoadStatus = asyncState(GET_ARTICLE);
export const articleSaveStatus = asyncState([CREATE_ARTICLE, UPDATE_ARTICLE]);

// Whether the last save failed because the article has a newer version on the server
export function articleSaveConflict(state = false, action) {
  if (![CREATE_ARTICLE, UPDATE_ARTICLE].includes(baseType(action.type))) {
    return state;
  }
  return action.type === fail(UPDATE_ARTICLE) && action.response?.status === 409;
}
// Status of the article page actions (unpublish, delete)
export const articleActionStatus = asyncState([DETACH_ARTICLE, DELETE_ARTICLE]);

// The list slot of the request that checks the existence of unpublished articles
export const ARTICLE_DRAFTS_LIST_KEY = 'has-drafts';

export const isArticleDraftsFlagLoading = (state) =>
  !!state.articleListStatuses[ARTICLE_DRAFTS_LIST_KEY]?.loading;

/**
 * Whether the current user has unpublished articles: null if unknown (not loaded
 * yet), otherwise true or false. It is loaded by the post creation form and kept
 * fresh by the 'articleDraftsMiddleware'.
 */
export function hasArticleDrafts(state = null, action) {
  switch (action.type) {
    case response(GET_ARTICLES): {
      return action.request.listKey === ARTICLE_DRAFTS_LIST_KEY
        ? action.payload.articles.length > 0
        : state;
    }
    case response(CREATE_ARTICLE):
    case ARTICLE_DRAFTS_FOUND: {
      // A newly created article is always unpublished
      return state === null ? null : true;
    }
    case UNAUTHENTICATED: {
      return null;
    }
  }
  return state;
}
