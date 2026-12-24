/* global CONFIG */
import cn from 'classnames';
import { Portal } from 'react-portal';
import { useDispatch, useSelector } from 'react-redux';
import { faEyeSlash, faTrashAlt } from '@fortawesome/free-regular-svg-icons';
import { faGlobeAmericas, faLock, faUserFriends } from '@fortawesome/free-solid-svg-icons';

import { deleteArticle, detachArticle, setArticleToPublish } from '../../redux/action-creators';
import { Link, useNouter } from '../../services/nouter';
import { ButtonLink } from '../button-link';
import TimeDisplay from '../time-display';
import { Icon } from '../fontawesome-icons';
import { faEllipsis } from '../fontawesome-custom-icons';
import { BOTTOM_LEFT, CLOSE_ON_CLICK_OUTSIDE } from '../hooks/drop-down';
import { useDropDownKbd } from '../hooks/drop-down-kbd';
import menuStyles from '../dropdown-menu.module.scss';
import { shortcutTitle } from './editor-shortcuts';
import styles from './view.module.scss';
import likesStyles from './article-likes.module.scss';
import { UserPicture } from '../user-picture';

/**
 * Full article header on the reading/preview page (title, draft badge, author, dates,
 * author actions, and optional likes/comments children), or a compact status/action bar
 * on the editor page (without the duplicate title and author name).
 */
export function ArticleHeader({
  article,
  author,
  post,
  editing = false,
  unsaved = false,
  onSave,
  saveDisabled = false,
  children,
}) {
  const actionStatus = useSelector((state) => state.articleActionStatus);
  const isOwn = useSelector((state) => state.user?.id) === article?.authorId;

  const dates = article.postId ? (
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
  );

  const actions = isOwn && (
    <AuthorActions
      article={article}
      editing={editing}
      unsaved={unsaved}
      disabled={actionStatus.loading}
    />
  );

  return (
    <>
      {editing ? (
        <header className={styles.editBar}>
          <div className={styles.metaInfo}>
            {!article.postId && <span className={styles.draftBadge}>Draft</span>}
            {post && <PostPrivacyIcon post={post} />}
            {dates}
            {unsaved && (
              <>
                <span aria-hidden="true">·</span>
                <span className={styles.unsaved}>Unsaved changes</span>
                {onSave && (
                  <span>
                    (
                    <ButtonLink
                      onClick={onSave}
                      disabled={saveDisabled}
                      title={shortcutTitle('Save now', 'save')}
                    >
                      save now
                    </ButtonLink>
                    )
                  </span>
                )}
              </>
            )}
          </div>
          {actions}
        </header>
      ) : (
        <header className={styles.header}>
          <h1 className={styles.title}>
            {article.title}
            {!article.postId && (
              <>
                {' '}
                <span className={styles.draftBadge}>Draft</span>
              </>
            )}
          </h1>
          <div className={styles.meta}>
            <div className={styles.metaInfo}>
              {author && (
                <>
                  <Link to={`/${author.username}/articles`} className={styles.authorLink}>
                    <UserPicture
                      user={author}
                      size={28}
                      withLink={false}
                      aria-hidden="true"
                      className={likesStyles.picture}
                    />
                    {author.screenName || author.username}
                  </Link>
                  <span aria-hidden="true">·</span>
                </>
              )}
              {post && <PostPrivacyIcon post={post} />}
              {dates}
            </div>
            {actions}
          </div>
          {children}
        </header>
      )}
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
  const {
    subscriptions = [],
    subscribers = [],
    users = [],
  } = useSelector((state) => state.article) ?? {};
  const feedOwners = (post.postedTo ?? [])
    .map((id) => subscriptions.find((s) => s.id === id))
    .filter((s) => s && !(s.user === post.createdBy && s.name === 'Directs'))
    .map((s) => subscribers.find((u) => u.id === s.user) || users.find((u) => u.id === s.user))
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
    <div className={styles.actions}>
      {!article.postId && (
        // The saved version is published, so the changes must be saved first
        <button
          type="button"
          className="btn btn-success btn-sm"
          onClick={publish}
          disabled={unsaved || disabled}
          title={unsaved ? 'Save the changes before publishing' : undefined}
        >
          Publish
        </button>
      )}
      {/* The reading page replaces this URL with the canonical one */}
      {editing ? (
        <Link to={`/articles/${article.id}`} className="btn btn-default btn-sm">
          View
        </Link>
      ) : (
        <Link to={`/articles/${article.id}/edit`} className="btn btn-default btn-sm">
          Edit
        </Link>
      )}
      <MoreActionsMenu
        published={!!article.postId}
        disabled={disabled}
        onUnpublish={unpublish}
        onDelete={remove}
      />
    </div>
  );
}

function MoreActionsMenu({ published, disabled, onUnpublish, onDelete }) {
  const { opened, toggle, pivotRef, menuRef, close } = useDropDownKbd({
    closeOn: CLOSE_ON_CLICK_OUTSIDE,
    position: BOTTOM_LEFT,
  });

  const run = (action) => (event) => {
    event.preventDefault();
    close();
    action();
  };

  return (
    <>
      <button
        type="button"
        ref={pivotRef}
        className={`btn btn-default btn-sm ${styles.moreButton}`}
        onClick={toggle}
        disabled={disabled}
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={opened}
        title="More actions"
      >
        <Icon icon={faEllipsis} />
      </button>
      {opened && (
        <Portal>
          <ul ref={menuRef} className={menuStyles.list}>
            {published && (
              <li className={menuStyles.item}>
                <ButtonLink
                  className={menuStyles.link}
                  onClick={run(onUnpublish)}
                  disabled={disabled}
                  title="Make the article a draft again; the post stays as a regular post"
                >
                  <span className={menuStyles.iconicCentered}>
                    <span className={menuStyles.iconicIcon}>
                      <Icon icon={faEyeSlash} />
                    </span>
                    <span>Unpublish</span>
                  </span>
                </ButtonLink>
              </li>
            )}
            <li className={menuStyles.item}>
              <ButtonLink
                className={cn(menuStyles.link, menuStyles.danger)}
                onClick={run(onDelete)}
                disabled={disabled}
              >
                <span className={menuStyles.iconicCentered}>
                  <span className={menuStyles.iconicIcon}>
                    <Icon icon={faTrashAlt} />
                  </span>
                  <span>Delete</span>
                </span>
              </ButtonLink>
            </li>
          </ul>
        </Portal>
      )}
    </>
  );
}
