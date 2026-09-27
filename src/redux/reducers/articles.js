import { GET_ARTICLES } from '../action-types';
import { asyncResultsMap, asyncStatesMap, getKeyBy } from '../async-helpers';

const getArticleListKey = getKeyBy(({ published }) => (published ? 'published' : 'drafts'));

export const articleLists = asyncResultsMap(GET_ARTICLES, { getKey: getArticleListKey });
export const articleListStatuses = asyncStatesMap(GET_ARTICLES, {
  getKey: getArticleListKey,
});
