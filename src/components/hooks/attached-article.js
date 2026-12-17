import { useCallback, useEffect, useState } from 'react';
import { fetchArticle } from '../../services/fetch-article';
import { getDraft, setDraftField, setDraftFields, subscribeToDrafts } from '../../services/drafts';

export const ARTICLE_UNAVAILABLE = 'The attached article is no longer available.';
export const ARTICLE_PUBLISHED = 'The attached article has already been published.';

/**
 * State of the unpublished article attached to a new post. The draft keeps the
 * article id only, so the article itself is either passed from the picker or
 * fetched by id when the attachment is restored from the draft.
 *
 * @param {string} draftKey
 */
export function useAttachedArticle(draftKey) {
  const [articleId, setArticleId] = useState(() => getDraft(draftKey)?.articleId ?? null);
  // The article object. It is relevant only if its id equals the articleId.
  const [article, setArticle] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [warning, setWarning] = useState(null);

  const attach = useCallback(
    (a) => {
      setArticle(a);
      setArticleId(a.id);
      setLoadError(false);
      setWarning(null);
      setDraftField(draftKey, 'articleId', a.id);
    },
    [draftKey],
  );

  const detach = useCallback(() => {
    setArticleId(null);
    setArticle(null);
    setDraftFields(draftKey, { articleId: undefined });
  }, [draftKey]);

  // Resets the local state only (the draft is handled by the caller)
  const reset = useCallback(() => {
    setArticleId(null);
    setArticle(null);
    setLoadError(false);
    setWarning(null);
  }, []);

  // Sync with the draft changes made in other tabs
  useEffect(
    () => subscribeToDrafts(() => setArticleId(getDraft(draftKey)?.articleId ?? null)),
    [draftKey],
  );

  // Fetch the article if it is not known yet
  const loadedId = article?.id;
  useEffect(() => {
    if (!articleId || loadedId === articleId) {
      return;
    }
    let stale = false;
    setLoadError(false);
    (async () => {
      let result;
      try {
        result = await fetchArticle(articleId);
      } catch {
        !stale && setLoadError(true);
        return;
      }
      if (stale) {
        return;
      }
      if (result.article && !result.article.postId) {
        setArticle(result.article);
        return;
      }
      // The article cannot be attached anymore
      setWarning(result.article ? ARTICLE_PUBLISHED : ARTICLE_UNAVAILABLE);
      setArticleId(null);
      setDraftFields(draftKey, { articleId: undefined });
    })();
    return () => {
      stale = true;
    };
  }, [articleId, draftKey, loadedId]);

  return {
    articleId,
    article: article?.id === articleId ? article : null,
    loadError,
    warning,
    attach,
    detach,
    reset,
  };
}
