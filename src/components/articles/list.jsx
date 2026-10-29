import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { combineAsyncStates, initialAsyncState } from '../../redux/async-helpers';
import { getArticles } from '../../redux/action-creators';
import { articleListKey } from '../../redux/reducers/articles';
import { existingArticleURI, newArticleURI } from '../../services/drafts';
import { Link, useNouter } from '../../services/nouter';
import { articleURI } from '../../utils/canonical-uri';
import { DraftIndicator } from '../post/draft-indicator';
import TimeDisplay from '../time-display';

const emptyArticles = [];

export default function ListPage() {
  const dispatch = useDispatch();
  const { params, location, navigate } = useNouter();
  const { userName } = params;
  const isOwn = useSelector(
    (state) =>
      !!state.user.username && state.user.username.toLowerCase() === userName.toLowerCase(),
  );
  const publishedKey = articleListKey({ published: true, author: userName });
  const draftsKey = articleListKey({ published: false, author: userName });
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
    dispatch(getArticles(true, { author: userName }));
    isOwn && dispatch(getArticles(false, { author: userName }));
  }, [dispatch, userName, isOwn]);

  // Replace URL to the canonical username (wrong case or renamed account). An
  // empty list has no author info, so the URL stays as is.
  useEffect(() => {
    const authorId = publishedList?.articles[0]?.authorId;
    const author = publishedList?.users?.find(({ id }) => id === authorId);
    if (author && author.username !== userName) {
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

  return (
    <div>
      {isOwn && (
        <>
          <p>
            <Link to="/articles/new">Create a new article</Link>{' '}
            <DraftIndicator draftKey={newArticleURI()} to="/articles/new" />
          </p>
          <ArticleList
            title="Drafts"
            emptyText="No drafts."
            articles={drafts}
            linkTo={editArticleURI}
          />
        </>
      )}
      <ArticleList
        title="Published articles"
        emptyText="No published articles."
        articles={published}
        linkTo={(article) => articleURI(article, userName)}
      />
    </div>
  );
}

// Drafts open in the editor, published articles open for reading
const editArticleURI = (article) => `/articles/${article.id}/edit`;

function ArticleList({ title, emptyText, articles, linkTo }) {
  return (
    <section>
      <h3>{title}</h3>
      {articles.length === 0 ? (
        <p>{emptyText}</p>
      ) : (
        <ul>
          {articles.map((article) => (
            <li key={article.id}>
              <strong>
                <Link to={linkTo(article)}>{article.title}</Link>
              </strong>
              {article.digest && <p>{article.digest}</p>}
              <TimeDisplay timeStamp={article.updatedAt} />{' '}
              <DraftIndicator
                draftKey={existingArticleURI(article.id)}
                to={editArticleURI(article)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
