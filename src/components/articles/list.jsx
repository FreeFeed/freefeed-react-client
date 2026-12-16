import { useEffect } from 'react';
import { orderBy } from 'lodash-es';
import { useDispatch, useSelector } from 'react-redux';

import { combineAsyncStates, initialAsyncState } from '../../redux/async-helpers';
import { getArticles } from '../../redux/action-creators';
import { articleListKey } from '../../redux/reducers/articles';
import { existingArticleURI, newArticleURI } from '../../services/drafts';
import { Link, useNouter } from '../../services/nouter';
import { articleURI } from '../../utils/canonical-uri';
import { DraftIndicator } from '../post/draft-indicator';
import { SignInLink } from '../sign-in-link';
import { ArticleDates } from './article-header';
import styles from './list.module.scss';

const emptyArticles = [];

// The list of the author's articles ('/:userName/articles'), or the published
// articles of all authors ('/articles'); both are optionally filtered by '?tag='
export default function ListPage() {
  const dispatch = useDispatch();
  const { params, location, navigate } = useNouter();
  const { userName } = params;
  const authenticated = useSelector((state) => state.authenticated);
  const isOwn = useSelector(
    (state) =>
      !!userName &&
      !!state.user.username &&
      state.user.username.toLowerCase() === userName.toLowerCase(),
  );
  const tag = new URLSearchParams(location.search).get('tag') || undefined;
  const publishedKey = articleListKey({ published: true, author: userName, tag });
  const draftsKey = articleListKey({ published: false, author: userName, tag });
  const publishedList = useSelector((state) => state.articleLists[publishedKey]);
  const published = publishedList?.articles || emptyArticles;
  const drafts = useSelector((state) => state.articleLists[draftsKey]?.articles || emptyArticles);
  const status = useSelector((state) =>
    combineAsyncStates(
      state.articleListStatuses[publishedKey] || initialAsyncState,
      // Drafts are visible to their author only
      ...(isOwn ? [state.articleListStatuses[draftsKey] || initialAsyncState] : []),
    ),
  );

  useEffect(() => {
    dispatch(getArticles(true, { author: userName, tag }));
    isOwn && dispatch(getArticles(false, { author: userName, tag }));
  }, [dispatch, userName, isOwn, tag]);

  // Replace URL to the canonical username (wrong case or renamed account). An
  // empty list has no author info, so the URL stays as is.
  useEffect(() => {
    const authorId = publishedList?.articles[0]?.authorId;
    const author = publishedList?.users?.find(({ id }) => id === authorId);
    if (userName && author && author.username !== userName) {
      navigate(
        `/${encodeURIComponent(author.username)}/articles${location.search}${location.hash}`,
        {
          replace: true,
        },
      );
    }
  }, [publishedList, userName, location.search, location.hash, navigate]);

  if (status.error) {
    return <p className="alert alert-danger">Cannot load articles: {status.errorText}</p>;
  }

  if (!status.success) {
    return <p>Loading articles...</p>;
  }

  const users = publishedList?.users || [];
  const articles = isOwn ? orderBy([...drafts, ...published], mainTime, 'desc') : published;
  const showOwnEmptyState = isOwn && !tag && articles.length === 0;
  const showAllEmptyState = !userName && !tag && articles.length === 0;

  return (
    <div>
      {tag && (
        <div className={styles.topic}>
          <h2 className={styles.topicTitle}>{tag}</h2>
          <p className={styles.topicLinks}>
            {userName ? (
              <>
                <Link to={`/${encodeURIComponent(userName)}/articles`}>
                  All articles by {userName}
                </Link>
                <span aria-hidden="true">·</span>
                <Link to={`/articles?tag=${encodeURIComponent(tag)}`}>
                  All authors on this topic
                </Link>
              </>
            ) : (
              <Link to="/articles">All articles</Link>
            )}
          </p>
        </div>
      )}
      {showOwnEmptyState ? (
        <OwnEmptyState />
      ) : showAllEmptyState ? (
        <AllEmptyState authenticated={authenticated} />
      ) : (
        <>
          {isOwn && (
            <p>
              <Link to="/articles/new">Create a new article</Link>{' '}
              <DraftIndicator draftKey={newArticleURI()} to="/articles/new" />
            </p>
          )}
          {/* Drafts are visible to their author only */}
          <ArticleList articles={articles} users={users} userName={userName} />
        </>
      )}
    </div>
  );
}

function OwnEmptyState() {
  return (
    <section className={styles.emptyState}>
      <h2 className={styles.emptyTitle}>You have no articles yet</h2>
      <p>
        Articles are for longer stories, guides, notes, and photo essays that need more room and
        structure than a regular post. You can format text with headings, lists, quotes, code, and
        tables, and place images, photo galleries, and YouTube videos right in the text with
        captions.
      </p>
      <p>
        New articles start as private drafts visible only to you, so you can take your time in the
        visual or Markdown editor. When an article is ready, publish it by attaching it to a post in
        your feed or a group — the post announces the article, controls who can see it, and holds
        its comments and likes.
      </p>
      <div className={styles.emptyActions}>
        <Link to="/articles/new" className="btn btn-primary">
          Create your first article
        </Link>
        <DraftIndicator draftKey={newArticleURI()} to="/articles/new" />
      </div>
    </section>
  );
}

function AllEmptyState({ authenticated }) {
  return (
    <section className={styles.emptyState}>
      <h2 className={styles.emptyTitle}>No articles yet</h2>
      <p>
        No one has published an article yet.{' '}
        {authenticated ? (
          'You can be the first to write one.'
        ) : (
          <>
            <SignInLink back="/articles/new">Sign in</SignInLink> to write the first one.
          </>
        )}
      </p>
      {authenticated && (
        <div className={styles.emptyActions}>
          <Link to="/articles/new" className="btn btn-primary">
            Create an article
          </Link>
          <DraftIndicator draftKey={newArticleURI()} to="/articles/new" />
        </div>
      )}
    </section>
  );
}

// The publication time of published articles and the creation time of drafts.
// ponytail: falls back to createdAt until the server sends publishedAt everywhere
const mainTime = (article) => (article.postId && article.publishedAt) || article.createdAt;

// Drafts open in the editor, published articles open for reading
const editArticleURI = (article) => `/articles/${article.id}/edit`;

// Without 'userName' (articles of all authors) every article shows its author
function ArticleList({ articles, users, userName }) {
  const authorOf = (article) => users.find(({ id }) => id === article.authorId);
  return (
    <section>
      {articles.length === 0 ? (
        <p>No articles.</p>
      ) : (
        <ul>
          {articles.map((article) => (
            <li key={article.id}>
              {!article.postId && '(Draft) '}
              <strong>
                <Link
                  to={
                    article.postId
                      ? articleURI(article, userName || authorOf(article)?.username)
                      : editArticleURI(article)
                  }
                >
                  {article.title}
                </Link>
              </strong>
              {article.digest && <p>{article.digest}</p>}
              <div>
                {!userName && authorOf(article) && (
                  <>
                    <Link to={`/${authorOf(article).username}`}>
                      {authorOf(article).screenName || authorOf(article).username}
                    </Link>
                    {' · '}
                  </>
                )}
                <ArticleDates
                  label={article.postId ? 'Published' : 'Created'}
                  time={mainTime(article)}
                  updatedAt={article.updatedAt}
                />{' '}
                <DraftIndicator
                  draftKey={existingArticleURI(article.id)}
                  to={editArticleURI(article)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
