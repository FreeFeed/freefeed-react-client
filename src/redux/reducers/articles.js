import { CREATE_ARTICLE, GET_ARTICLE, GET_ARTICLES, UPDATE_ARTICLE } from '../action-types';
import {
  asyncResultsMap,
  asyncState,
  asyncStatesMap,
  fromResponse,
  getKeyBy,
} from '../async-helpers';

// Key of the author's article list on the article list page
export const articleListKey = ({ published, author }) =>
  `${author}/${published ? 'published' : 'drafts'}`;

// Lists requested with an explicit 'listKey' (like the article picker in the post
// form) are stored in separate slots, so they don't disturb the article list page.
const getArticleListKey = getKeyBy(
  ({ published, author, listKey }) => listKey || articleListKey({ published, author }),
);

export const articleLists = asyncResultsMap(GET_ARTICLES, { getKey: getArticleListKey });
export const articleListStatuses = asyncStatesMap(GET_ARTICLES, {
  getKey: getArticleListKey,
});

export const article = fromResponse(GET_ARTICLE, ({ payload, request }) => ({
  data: payload.article,
  requestId: request.articleId,
  users: payload.users || [],
}));
export const articleLoadStatus = asyncState(GET_ARTICLE);
export const articleSaveStatus = asyncState([CREATE_ARTICLE, UPDATE_ARTICLE]);
