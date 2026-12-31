import { useSelector } from 'react-redux';
import { ArticleCard } from '../article-card';
import styles from './post-article.module.scss';

/**
 * The card of the article linked to the post. Renders nothing if the article
 * summary is not in the store.
 *
 * @param {{ articleId: string, wrapInPostBody?: boolean }} props
 */
export function PostArticle({ articleId, wrapInPostBody = false }) {
  const article = useSelector((state) => state.articles[articleId]);
  const username = useSelector((state) => state.users[article?.authorId]?.username);
  const highlights = useSelector((state) => state.searchHighlights?.articles?.[articleId]);
  if (!article) {
    return null;
  }
  const card = (
    <ArticleCard
      className={styles.card}
      aria-label="Post article"
      article={article}
      username={username}
      titleHighlights={highlights?.title}
      digestHighlights={highlights?.digest}
    />
  );
  return wrapInPostBody ? <div className="post-body">{card}</div> : card;
}
