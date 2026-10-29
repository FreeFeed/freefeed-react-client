import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Helmet } from 'react-helmet';

import {
  deleteArticle,
  detachArticle,
  getArticle,
  resetArticle,
  setArticleToPublish,
} from '../../redux/action-creators';
import { Link, useNouter } from '../../services/nouter';
import { pluralForm } from '../../utils';
import { articleURI } from '../../utils/canonical-uri';
import TimeDisplay from '../time-display';
import ArticleBody from './body';
import { ArticleLikes } from './article-likes';
import styles from './view.module.scss';

export default function ArticlePage() {
  const dispatch = useDispatch();
  const loadedArticle = useSelector((state) => state.article);
  const status = useSelector((state) => state.articleLoadStatus);
  const actionStatus = useSelector((state) => state.articleActionStatus);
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
  const isOwn = ownUserId === article.authorId;
  const post = article.postId ? loadedArticle.posts?.find(({ id }) => id === article.postId) : null;

  const publish = () => {
    dispatch(setArticleToPublish(article));
    navigate('/');
  };

  const unpublish = () => dispatch(detachArticle(article.id));

  // Go to the own article list ('/articles' redirects there); the undo entry is global
  const remove = () =>
    confirm('Are you sure you want to delete this article?') &&
    dispatch(deleteArticle(article.id, () => navigate('/articles')));

  return (
    <article className={styles.article}>
      <Helmet title={article.title} />
      <header className={styles.header}>
        <h1 className={styles.title}>{article.title}</h1>
        <div className={styles.meta}>
          {author && (
            <>
              <Link to={`/${author.username}`}>{author.screenName || author.username}</Link>
              <span aria-hidden="true">·</span>
            </>
          )}
          {article.postId ? (
            post && <TimeDisplay timeStamp={+post.createdAt} />
          ) : (
            <>
              <span>Draft</span>
              <TimeDisplay timeStamp={article.updatedAt} />
            </>
          )}
          {isOwn && (
            <span className={styles.actions}>
              {article.postId ? (
                <button
                  type="button"
                  className="btn btn-default btn-xs"
                  onClick={unpublish}
                  disabled={actionStatus.loading}
                  title="Make the article a draft again; the post stays as a regular post"
                >
                  Unpublish
                </button>
              ) : (
                <button type="button" className="btn btn-success btn-xs" onClick={publish}>
                  Publish
                </button>
              )}
              <Link to={`/articles/${article.id}/edit`}>Edit</Link>
              <button
                type="button"
                className="btn btn-default btn-xs"
                onClick={remove}
                disabled={actionStatus.loading}
              >
                Delete
              </button>
            </span>
          )}
        </div>
        {post && <ArticleLikes post={post} users={loadedArticle.users} />}
        {post && author && <ArticleComments post={post} author={author} />}
      </header>
      {actionStatus.error && (
        <p className="alert alert-danger">Cannot change the article: {actionStatus.errorText}</p>
      )}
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

// The number of comments of the announcement post, with a link to the post
function ArticleComments({ post, author }) {
  const count = (post.comments?.length ?? 0) + (post.omittedComments ?? 0);
  return (
    <p className={styles.comments}>
      <Link to={`/${author.username}/${post.shortId}`}>
        {count > 0 ? pluralForm(count, 'comment') : 'Add your comment'}
      </Link>
    </p>
  );
}
