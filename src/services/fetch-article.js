import { getArticle } from './api';

/**
 * Loads an article by its id (without touching the redux store).
 *
 * Resolves to `{ article }` or to `{ notFound: true }` if the article does not
 * exist or is not accessible. Rejects on any other error.
 *
 * @param {string} articleId
 * @returns {Promise<{ article: object } | { notFound: true }>}
 */
export async function fetchArticle(articleId) {
  const response = await getArticle({ articleId });
  if (response.status === 403 || response.status === 404) {
    return { notFound: true };
  }
  const body = await response.json();
  if (response.status < 200 || response.status >= 300) {
    throw new Error(body?.err || `Cannot load the article (status ${response.status})`);
  }
  return { article: body.article };
}
