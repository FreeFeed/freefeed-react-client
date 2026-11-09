/* global CONFIG */
import { useDispatch, useSelector } from 'react-redux';
import { faGlobeAmericas, faLock, faUserFriends } from '@fortawesome/free-solid-svg-icons';

import { deleteArticle, detachArticle, setArticleToPublish } from '../../redux/action-creators';
import { Link, useNouter } from '../../services/nouter';
import TimeDisplay from '../time-display';
import { Icon } from '../fontawesome-icons';
import styles from './view.module.scss';

/**
 * The article title, author, date (of the announcement post, if published) and the
 * author actions. Used on the reading page (with likes and comments as children) and
 * on the editor page, where the title follows the edited text and Edit is replaced
 * by View. A new article (no `article`) has placeholders instead of the title and date.
 */
export function ArticleHeader({
  article,
  author,
  post,
  title = article?.title,
  editing = false,
  unsaved = false,
  children,
}) {
  const actionStatus = useSelector((state) => state.articleActionStatus);
  const isOwn = useSelector((state) => state.user?.id) === article?.authorId;

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>
          {title || <span className={styles.muted}>Article title</span>}
          {!article?.postId && <span className={styles.muted}> (Draft)</span>}
        </h1>
        <div className={styles.meta}>
          {post && <PostPrivacyIcon post={post} />}
          {author && (
            <>
              <Link to={`/${author.username}/articles`}>
                {author.screenName || author.username}
              </Link>
              <span aria-hidden="true">·</span>
            </>
          )}
          {!article ? (
            <span>Article date</span>
          ) : article.postId ? (
            post && (
              <ArticleDates
                label="Published"
                labelTo={author && `/${author.username}/${post.shortId}`}
                time={+post.createdAt}
                updatedAt={article.updatedAt}
              />
            )
          ) : (
            <ArticleDates label="Created" time={article.createdAt} updatedAt={article.updatedAt} />
          )}
          {isOwn && (
            <AuthorActions
              article={article}
              editing={editing}
              unsaved={unsaved}
              disabled={actionStatus.loading}
            />
          )}
        </div>
        {children}
      </header>
      {actionStatus.error && (
        <p className="alert alert-danger">Cannot change the article: {actionStatus.errorText}</p>
      )}
    </>
  );
}

// The update time is shown only if it is noticeably later than the main time
const UPDATE_THRESHOLD = 24 * 60 * 60 * 1000;

// With labelTo, the label links to it (to the announcement post)
export function ArticleDates({ label, labelTo, time, updatedAt }) {
  const isUpdated = new Date(updatedAt) - new Date(time) > UPDATE_THRESHOLD;
  return (
    <span>
      {labelTo ? <Link to={labelTo}>{label}</Link> : label} <TimeDisplay timeStamp={time} inline />
      {isUpdated && (
        <>
          , updated <TimeDisplay timeStamp={updatedAt} inline />
        </>
      )}
    </span>
  );
}

// The same rules as in the post footer: the post is as open as the most open of
// its author's and group feeds it is posted to
function PostPrivacyIcon({ post }) {
  const { subscriptions = [], users = [] } = useSelector((state) => state.article) ?? {};
  const feedOwners = (post.postedTo ?? [])
    .map((id) => subscriptions.find((s) => s.id === id))
    .map((s) => s && users.find((u) => u.id === s.user))
    .filter((u) => u && (u.id === post.createdBy || u.type === 'group'));
  const isPrivate = !feedOwners.some((u) => u.isPrivate === '0');
  const isProtected = isPrivate || !feedOwners.some((u) => u.isProtected === '0');

  return isPrivate ? (
    <Icon icon={faLock} title="This article is private" />
  ) : isProtected ? (
    <Icon
      icon={faUserFriends}
      title={`This article is only visible to ${CONFIG.siteTitle} users`}
    />
  ) : (
    <Icon icon={faGlobeAmericas} title="This article is public" />
  );
}

function AuthorActions({ article, editing, unsaved, disabled }) {
  const dispatch = useDispatch();
  const { navigate } = useNouter();
  const username = useSelector((state) => state.user.username);

  const publish = () => {
    dispatch(setArticleToPublish(article));
    navigate('/');
  };

  const unpublish = () => dispatch(detachArticle(article.id));

  // Go to the own article list; the undo entry is global
  const remove = () =>
    confirm('Are you sure you want to delete this article?') &&
    dispatch(
      deleteArticle(article.id, () => navigate(`/${encodeURIComponent(username)}/articles`)),
    );

  return (
    <span className={styles.actions}>
      {unsaved && (
        <>
          <span>Unsaved changes</span>
          {/* The header is inside the editor form */}
          <button type="submit" className="btn btn-primary btn-xs">
            Save
          </button>
        </>
      )}
      {article.postId ? (
        <button
          type="button"
          className="btn btn-default btn-xs"
          onClick={unpublish}
          disabled={disabled}
          title="Make the article a draft again; the post stays as a regular post"
        >
          Unpublish
        </button>
      ) : (
        // The saved version is published, so the changes must be saved first
        <button
          type="button"
          className="btn btn-success btn-xs"
          onClick={publish}
          disabled={unsaved}
          title={unsaved ? 'Save the changes before publishing' : undefined}
        >
          Publish
        </button>
      )}
      {/* The reading page replaces this URL with the canonical one */}
      {editing ? (
        <Link to={`/articles/${article.id}`}>View</Link>
      ) : (
        <Link to={`/articles/${article.id}/edit`}>Edit</Link>
      )}
      <button type="button" className="btn btn-default btn-xs" onClick={remove} disabled={disabled}>
        Delete
      </button>
    </span>
  );
}
