import { getArticleDraftsFlag } from '../action-creators';
import { response } from '../async-helpers';
import {
  ARTICLE_DRAFTS_FOUND,
  CREATE_POST,
  REALTIME_ARTICLE_DESTROY,
  REALTIME_ARTICLE_NEW,
  REALTIME_ARTICLE_RESTORE,
  REALTIME_ARTICLE_UPDATE,
} from '../action-types';
import { isArticleDraftsFlagLoading } from '../reducers/articles';

/**
 * Keeps the 'hasArticleDrafts' flag fresh. Does nothing until the flag is loaded
 * for the first time. An own unpublished article in a realtime event proves that
 * the draft exists. When a draft may have disappeared (published or deleted), the
 * flag is requested again, unless the request is already in flight.
 */
export const articleDraftsMiddleware = (store) => (next) => (action) => {
  const result = next(action);
  const state = store.getState();
  if (state.hasArticleDrafts === null) {
    return result;
  }

  const { type } = action;
  if (
    type === REALTIME_ARTICLE_NEW ||
    type === REALTIME_ARTICLE_UPDATE ||
    type === REALTIME_ARTICLE_RESTORE
  ) {
    if (action.article.authorId !== state.user.id) {
      return result;
    }
    if (!action.article.postId) {
      store.dispatch({ type: ARTICLE_DRAFTS_FOUND });
      return result;
    }
  } else if (type === response(CREATE_POST)) {
    if (!action.request.more?.articleId) {
      return result;
    }
  } else if (type !== REALTIME_ARTICLE_DESTROY) {
    // The destroy event has no author, so it is always checked
    return result;
  }

  if (!isArticleDraftsFlagLoading(state)) {
    store.dispatch(getArticleDraftsFlag());
  }
  return result;
};
