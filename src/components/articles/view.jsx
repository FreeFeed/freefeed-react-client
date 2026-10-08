import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Helmet } from 'react-helmet';

import { getArticle, resetArticle } from '../../redux/action-creators';
import { Link, useNouter } from '../../services/nouter';
import { articleURI } from '../../utils/canonical-uri';
import TimeDisplay from '../time-display';
import ArticleBody from './body';
import styles from './view.module.scss';

export default function ArticlePage() {
  const dispatch = useDispatch();
  const loadedArticle = useSelector((state) => state.article);
  const status = useSelector((state) => state.articleLoadStatus);
  const ownUserId = useSelector((state) => state.user?.id);
  const { params, location, navigate } = useNouter();
  const { articleId } = params;

  useEffect(() => {
    dispatch(getArticle(articleId));
    return () => dispatch(resetArticle());
  }, [articleId, dispatch]);

  // Replace URL to the canonical one, if necessary
  useEffect(() => {
    if (loadedArticle?.requestId !== articleId) {
      return;
    }
    const authorName = loadedArticle.users.find(
      ({ id }) => id === loadedArticle.data.authorId,
    )?.username;
    const canonicalURI = authorName && articleURI(loadedArticle.data, authorName);
    if (canonicalURI && location.pathname !== canonicalURI) {
      navigate({ ...location, pathname: canonicalURI }, { replace: true });
    }
  }, [articleId, loadedArticle, location, navigate]);

  if (status.error) {
    return <p className="alert alert-danger">Cannot load article: {status.errorText}</p>;
  }

  if (loadedArticle?.requestId !== articleId) {
    return <p>Loading article...</p>;
  }

  const article = loadedArticle.data;
  const author = loadedArticle.users.find(({ id }) => id === article.authorId);

  return (
    <article className={styles.article}>
      <Helmet title={article.title} />
      <h1 className={styles.title}>{article.title}</h1>
      {article.digest && <p className={styles.digest}>{article.digest}</p>}
      <div className={styles.meta}>
        {author && (
          <>
            <Link to={`/${author.username}`}>{author.screenName || author.username}</Link>
            <span aria-hidden="true">·</span>
          </>
        )}
        <TimeDisplay timeStamp={article.updatedAt} />
        {ownUserId === article.authorId && (
          <Link className={styles.edit} to={`/articles/${article.id}/edit`}>
            Edit
          </Link>
        )}
      </div>
      <ArticleBody source={article.body} />
      {article.tags.length > 0 && (
        <ul className={styles.tags} aria-label="Tags">
          {article.tags.map((tag) => (
            <li key={tag}>
              <Link to={`/search?q=${encodeURIComponent(`#${tag}`)}`}>#{tag}</Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
