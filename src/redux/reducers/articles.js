import { CREATE_ARTICLE, GET_ARTICLES } from '../action-types';
import { asyncResultsMap, asyncState, asyncStatesMap, getKeyBy } from '../async-helpers';

const getArticleListKey = getKeyBy(({ published }) => (published ? 'published' : 'drafts'));

export const articleLists = asyncResultsMap(GET_ARTICLES, { getKey: getArticleListKey });
export const articleListStatuses = asyncStatesMap(GET_ARTICLES, {
  getKey: getArticleListKey,
});

export const createArticleStatus = asyncState(CREATE_ARTICLE);
