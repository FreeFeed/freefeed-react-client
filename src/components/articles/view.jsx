import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Helmet } from 'react-helmet';

import { getArticle, resetArticle } from '../../redux/action-creators';
import { Link, useNouter } from '../../services/nouter';
import { pluralForm } from '../../utils';
import { articleURI } from '../../utils/canonical-uri';
import ArticleBody from './body';
import { ArticleLikes } from './article-likes';
import { ArticleHeader } from './article-header';
import styles from './view.module.scss';

export default function ArticlePage() {
  const dispatch = useDispatch();
  const loadedArticle = useSelector((state) => state.article);
  const status = useSelector((state) => state.articleLoadStatus);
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
  const post = article.postId ? loadedArticle.posts?.find(({ id }) => id === article.postId) : null;

  return (
    <article className={styles.article}>
      <Helmet title={article.title} />
      {author && article.tags.length > 0 && (
        <ul className={styles.tags} aria-label="Topics">
          {article.tags.map((tag) => (
            <li key={tag}>
              <Link
                to={`/${encodeURIComponent(author.username)}/articles?tag=${encodeURIComponent(tag)}`}
              >
                {tag}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ArticleHeader article={article} author={author} post={post}>
        {post ? (
          <div className={styles.commentsAndLikes}>
            {author && <ArticleComments post={post} author={author} />}
            <ArticleLikes post={post} users={loadedArticle.users} />
          </div>
        ) : null}
      </ArticleHeader>
      <ArticleBody source={article.body} withNavigation />
    </article>
  );
}

// The number of comments of the announcement post, with a link to the post
function ArticleComments({ post, author }) {
  const count = (post.comments?.length ?? 0) + (post.omittedComments ?? 0);
  return (
    <div className={styles.comments}>
      <Link to={`/${author.username}/${post.shortId}`}>
        {count > 0 ? pluralForm(count, 'comment') : 'Add your comment'}
      </Link>
    </div>
  );
}
