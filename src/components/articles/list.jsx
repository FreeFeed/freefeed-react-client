import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { combineAsyncStates, initialAsyncState } from '../../redux/async-helpers';
import { getArticles } from '../../redux/action-creators';
import { existingArticleURI, newArticleURI } from '../../services/drafts';
import { Link } from '../../services/nouter';
import { DraftIndicator } from '../post/draft-indicator';
import TimeDisplay from '../time-display';

const emptyArticles = [];

export default function ListPage() {
  const dispatch = useDispatch();
  const published = useSelector((state) => state.articleLists.published?.articles || emptyArticles);
  const drafts = useSelector((state) => state.articleLists.drafts?.articles || emptyArticles);
  const status = useSelector((state) =>
    combineAsyncStates(
      state.articleListStatuses.published || initialAsyncState,
      state.articleListStatuses.drafts || initialAsyncState,
    ),
  );

  useEffect(() => {
    dispatch(getArticles(true));
    dispatch(getArticles(false));
  }, [dispatch]);

  if (status.error) {
    return <p className="alert alert-danger">Cannot load articles: {status.errorText}</p>;
  }

  if (!status.success) {
    return <p>Loading articles...</p>;
  }

  return (
    <div>
      <p>
        <Link to="/articles/new">Create a new article</Link>{' '}
        <DraftIndicator draftKey={newArticleURI()} to="/articles/new" />
      </p>
      <ArticleList title="Drafts" emptyText="No drafts." articles={drafts} />
      <ArticleList
        title="Published articles"
        emptyText="No published articles."
        articles={published}
      />
    </div>
  );
}

function ArticleList({ title, emptyText, articles }) {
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
                <Link to={`/articles/${article.shortId || article.id}`}>{article.title}</Link>
              </strong>
              {article.digest && <p>{article.digest}</p>}
              <TimeDisplay timeStamp={article.updatedAt} />{' '}
              <DraftIndicator
                draftKey={existingArticleURI(article.id)}
                to={`/articles/${article.id}/edit`}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
