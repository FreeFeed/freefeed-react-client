import { memo, useEffect, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import cn from 'classnames';
import { faNewspaper } from '@fortawesome/free-regular-svg-icons';

import { parseArticleLink } from '../../utils/post-link-utils';
import { articleURI } from '../../utils/canonical-uri';
import { getArticleForPreview } from '../../redux/action-creators';
import { initialAsyncState } from '../../redux/async-helpers';
import { Link as RouterLink } from '../../services/nouter';
import { splitTitleEmoji } from '../article-card';
import { Icon } from '../fontawesome-icons';
import UserName from '../user-name';
import { UserPicture } from '../user-picture';
import TimeDisplay from '../time-display';
import FoldableContent from './helpers/foldable-content';
import styles from './freefeed-post.module.scss';

export function canShowURL(url) {
  return parseArticleLink(url) !== null;
}

export default memo(function FreeFeedArticlePreview({ url }) {
  const dispatch = useDispatch();
  const parsed = useMemo(() => parseArticleLink(url), [url]);
  const { username, articleId, hash } = parsed || {};

  const previewStatus = useSelector(
    (state) => (articleId && state.articlePreviewStatuses?.[articleId]) || initialAsyncState,
  );
  const previewMeta = useSelector(
    (state) => (articleId && state.articlePreviewsData?.[articleId]) || null,
  );
  const selectArticle = useMemo(() => {
    let prevArticles;
    let prevResult = null;
    return (state) => {
      if (!articleId || !state.articles) {
        return null;
      }
      const resolvedId = state.articlePreviewsData?.[articleId]?.id;
      if (resolvedId) {
        return state.articles[resolvedId] || null;
      }
      if (state.articles[articleId]) {
        return state.articles[articleId];
      }
      if (state.articles !== prevArticles) {
        prevArticles = state.articles;
        prevResult = Object.values(state.articles).find((a) => a?.shortId === articleId) || null;
      }
      return prevResult;
    };
  }, [articleId]);
  const article = useSelector(selectArticle);
  const author = useSelector(
    (state) => (article?.authorId && state.users?.[article.authorId]) || null,
  );
  const hasCachedArticleWithAuthor = Boolean(article && author);

  useEffect(() => {
    if (articleId && previewStatus.initial && !hasCachedArticleWithAuthor) {
      dispatch(getArticleForPreview(articleId));
    }
  }, [dispatch, articleId, previewStatus.initial, hasCachedArticleWithAuthor]);

  if (!parsed) {
    return null;
  }

  if ((previewStatus.initial || previewStatus.loading) && !article) {
    return (
      <div className="link-preview-content">
        <div className={cn(styles.preview, styles.loading)}>Loading article preview...</div>
      </div>
    );
  }

  if (!article) {
    return (
      <div className="link-preview-content">
        <div className={cn(styles.preview, styles.unavailable)}>Article isn&apos;t available</div>
      </div>
    );
  }

  const { emoji, title } = splitTitleEmoji(article.title);
  const targetUrl = `${articleURI(article, author?.username || username)}${hash || ''}`;
  const publishedAt = article.publishedAt || previewMeta?.publishedAt;
  const date = (article.postId && publishedAt) || article.createdAt;

  return (
    <div className="link-preview-content">
      <FoldableContent maxUnfoldedHeight={250} foldedHeight={200}>
        <div className={styles.preview}>
          {author && (
            <div className={styles.header}>
              <UserPicture user={author} size={24} />
              <div>
                Article by <UserName user={author} className={styles.author} />
                {date && (
                  <>
                    {', '}
                    <RouterLink to={targetUrl} className={styles.dateLink}>
                      <TimeDisplay timeStamp={date} inline />
                    </RouterLink>
                  </>
                )}
              </div>
            </div>
          )}
          <RouterLink to={targetUrl} className={styles.articleBody} aria-label={title}>
            <div className={styles.articleTitle}>
              {emoji ? (
                <span className={styles.articleEmoji} aria-hidden="true">
                  {emoji}
                </span>
              ) : (
                <Icon icon={faNewspaper} className={styles.articleIcon} />
              )}
              <span>{title}</span>
            </div>
            {article.digest && <div className={styles.text}>{article.digest}</div>}
          </RouterLink>
          <div className={styles.link}>
            <RouterLink to={targetUrl}>Go to the article</RouterLink>
          </div>
        </div>
      </FoldableContent>
    </div>
  );
});
