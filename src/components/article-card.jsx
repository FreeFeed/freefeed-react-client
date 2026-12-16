import cn from 'classnames';
import { faNewspaper } from '@fortawesome/free-regular-svg-icons';
import { Link } from '../services/nouter';
import { articleURI } from '../utils/canonical-uri';
import { Icon } from './fontawesome-icons';
import styles from './article-card.module.scss';

const graphemeSegmenter =
  typeof Intl !== 'undefined' && Intl.Segmenter
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

const LEADING_EMOJI_RE =
  /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)/u;

/**
 * If `title` starts with an emoji followed by non-empty text, splits it into
 * `{ emoji, title }` so cards can render the emoji in place of the default icon.
 * Leaves titles that are only an emoji untouched.
 */
export function splitTitleEmoji(title) {
  const trimmed = title?.trimStart() || '';
  if (!trimmed) {
    return { emoji: null, title: title || '' };
  }
  const first = graphemeSegmenter
    ? graphemeSegmenter.segment(trimmed)[Symbol.iterator]().next().value?.segment
    : [...trimmed][0];
  if (!first || !LEADING_EMOJI_RE.test(first)) {
    return { emoji: null, title };
  }
  const rest = trimmed.slice(first.length).trimStart();
  if (!rest) {
    return { emoji: null, title };
  }
  return { emoji: first, title: rest };
}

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
  const { emoji, title } = article ? splitTitleEmoji(article.title) : { emoji: null, title: '' };

  return (
    <div
      className={cn(styles.card, truncate && styles.truncate, className)}
      role="group"
      aria-label={ariaLabel}
    >
      {emoji ? (
        <span className={styles.emojiIcon} aria-hidden="true">
          {emoji}
        </span>
      ) : (
        <Icon icon={faNewspaper} className={styles.icon} />
      )}
      <div className={styles.body}>
        {article ? (
          <>
            <Link
              className={styles.title}
              to={articleURI(article, username)}
              {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            >
              {title}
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
