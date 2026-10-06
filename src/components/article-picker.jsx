import { useCallback, useEffect, useLayoutEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Portal } from 'react-portal';
import cn from 'classnames';
import { faNewspaper } from '@fortawesome/free-regular-svg-icons';
import { faTimes } from '@fortawesome/free-solid-svg-icons';
import { getArticles } from '../redux/action-creators';
import { initialAsyncState } from '../redux/async-helpers';
import { Link } from '../services/nouter';
import { ButtonLink } from './button-link';
import { Icon } from './fontawesome-icons';
import { CLOSE_ON_CLICK_OUTSIDE } from './hooks/drop-down';
import { useDropDownKbd } from './hooks/drop-down-kbd';
import TimeDisplay from './time-display';
import menuStyles from './dropdown-menu.module.scss';
import styles from './article-picker.module.scss';

const PICKER_LIST_KEY = 'picker';
const PICKER_LIMIT = 10;

/**
 * The "Attach article" button with the dropdown list of the recent unpublished
 * articles of the current user.
 *
 * @param {{ onChoose: (article: object) => void }} props
 */
export function ArticlePicker({ onChoose }) {
  const { opened, toggle, pivotRef, menuRef, close } = useDropDownKbd({
    closeOn: CLOSE_ON_CLICK_OUTSIDE,
  });

  const choose = useCallback(
    (article) => {
      close();
      onChoose(article);
    },
    [close, onChoose],
  );

  // The menu has no focusable elements in the loading/error/empty states, so
  // handle Escape on the whole page
  useEffect(() => {
    if (!opened) {
      return;
    }
    const h = (e) => e.key === 'Escape' && close();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [opened, close]);

  return (
    <>
      <ButtonLink
        className="post-edit-attachments post-edit-attach-article"
        ref={pivotRef}
        onClick={toggle}
        aria-haspopup
        aria-expanded={opened}
      >
        <Icon icon={faNewspaper} className="upload-icon" /> Attach article
      </ButtonLink>
      {opened && (
        <Portal>
          <div className={cn(menuStyles.list, styles.picker)} ref={menuRef}>
            <PickerContent onChoose={choose} />
          </div>
        </Portal>
      )}
    </>
  );
}

function PickerContent({ onChoose }) {
  const dispatch = useDispatch();
  const articles = useSelector((state) => state.articleLists[PICKER_LIST_KEY]?.articles);
  const status = useSelector((state) => state.articleListStatuses[PICKER_LIST_KEY]);

  // Always fetch fresh data when the picker opens. The layout effect makes the
  // request status (and so the "Loading" text) replace the previous result
  // before the browser paints.
  useLayoutEffect(() => {
    dispatch(getArticles(false, { limit: PICKER_LIMIT, listKey: PICKER_LIST_KEY }));
  }, [dispatch]);

  const { error, errorText, success } = status || initialAsyncState;

  if (error) {
    return <p className={menuStyles.content}>Cannot load articles: {errorText}</p>;
  }
  if (!success) {
    return <p className={menuStyles.content}>Loading articles...</p>;
  }
  if (!articles?.length) {
    return <p className={menuStyles.content}>You have no unpublished articles.</p>;
  }
  return (
    <ul className={styles.list}>
      {articles.map((article) => (
        <ArticleOption key={article.id} article={article} onChoose={onChoose} />
      ))}
    </ul>
  );
}

function ArticleOption({ article, onChoose }) {
  const choose = useCallback(() => onChoose(article), [article, onChoose]);
  return (
    <li className={menuStyles.item}>
      <ButtonLink className={menuStyles.link} onClick={choose}>
        <span className={styles.optionTitle}>{article.title}</span>
        <TimeDisplay className={styles.optionDate} timeStamp={article.updatedAt} />
      </ButtonLink>
    </li>
  );
}

/**
 * Compact card of the article attached to the post being created. The article
 * is null while it is being loaded (or if loading has failed).
 *
 * @param {{
 *   article: { id: string, shortId?: string, title: string, digest?: string } | null,
 *   loadError?: boolean,
 *   onRemove: () => void,
 * }} props
 */
export function AttachedArticle({ article, loadError = false, onRemove }) {
  return (
    <div className={styles.card} role="group" aria-label="Attached article">
      <Icon icon={faNewspaper} className={styles.cardIcon} />
      <div className={styles.cardBody}>
        {article ? (
          <>
            <Link
              className={styles.cardTitle}
              to={`/articles/${article.shortId || article.id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {article.title}
            </Link>
            {article.digest && <div className={styles.cardDigest}>{article.digest}</div>}
          </>
        ) : loadError ? (
          <span className={styles.cardError}>Cannot load the attached article.</span>
        ) : (
          <span className={styles.cardDigest}>Loading article…</span>
        )}
      </div>
      <ButtonLink className={styles.cardRemove} aria-label="Remove article" onClick={onRemove}>
        <Icon icon={faTimes} />
      </ButtonLink>
    </div>
  );
}
