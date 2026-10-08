import cn from 'classnames';
import { faNewspaper } from '@fortawesome/free-regular-svg-icons';
import { Link } from '../services/nouter';
import { articleURI } from '../utils/canonical-uri';
import { Icon } from './fontawesome-icons';
import styles from './article-card.module.scss';

/**
 * Presentational card of an article: icon, title (a link to the article page)
 * and digest.
 *
 * @param {{
 *   article: { id: string, shortId?: string, title: string, digest?: string } | null,
 *   username?: string,
 *   truncate?: boolean,
 *   newTab?: boolean,
 *   placeholder?: import('react').ReactNode,
 *   actions?: import('react').ReactNode,
 *   className?: string,
 *   'aria-label'?: string,
 * }} props
 *
 * - username: the username of the article author (used to build the article URL);
 * - truncate: cut the title and the digest to one line (otherwise the digest is
 *   shown in full);
 * - newTab: open the article in a new tab;
 * - placeholder: shown instead of the article content when there is no article;
 * - actions: extra controls displayed at the end of the card.
 */
export function ArticleCard({
  article,
  username,
  truncate = false,
  newTab = false,
  placeholder = null,
  actions = null,
  className,
  'aria-label': ariaLabel,
}) {
  return (
    <div
      className={cn(styles.card, truncate && styles.truncate, className)}
      role="group"
      aria-label={ariaLabel}
    >
      <Icon icon={faNewspaper} className={styles.icon} />
      <div className={styles.body}>
        {article ? (
          <>
            <Link
              className={styles.title}
              to={articleURI(article, username)}
              {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            >
              {article.title}
            </Link>
            {article.digest && <div className={styles.digest}>{article.digest}</div>}
          </>
        ) : (
          placeholder
        )}
      </div>
      {actions}
    </div>
  );
}
