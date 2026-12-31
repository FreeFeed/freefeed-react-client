import cn from 'classnames';
import { faNewspaper } from '@fortawesome/free-regular-svg-icons';
import { Link } from '../services/nouter';
import { articleURI } from '../utils/canonical-uri';
import { highlightRanges, shiftAndClampRanges } from '../utils/search-highlighter';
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
 * `{ emoji, title, titleOffset }` so cards can render the emoji in place of the
 * default icon. Leaves titles that are only an emoji untouched.
 */
export function splitTitleEmoji(title) {
  const trimmed = title?.trimStart() || '';
  if (!trimmed) {
    return { emoji: null, title: title || '', titleOffset: 0 };
  }
  const first = graphemeSegmenter
    ? graphemeSegmenter.segment(trimmed)[Symbol.iterator]().next().value?.segment
    : [...trimmed][0];
  if (!first || !LEADING_EMOJI_RE.test(first)) {
    return { emoji: null, title, titleOffset: 0 };
  }
  const rest = trimmed.slice(first.length).trimStart();
  if (!rest) {
    return { emoji: null, title, titleOffset: 0 };
  }
  return { emoji: first, title: rest, titleOffset: title.length - rest.length };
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
 *   titleHighlights?: [number, number][],
 *   digestHighlights?: [number, number][],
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
  titleHighlights = [],
  digestHighlights = [],
  'aria-label': ariaLabel,
}) {
  const { emoji, title, titleOffset } = article
    ? splitTitleEmoji(article.title)
    : { emoji: null, title: '', titleOffset: 0 };
  const effectiveTitleHighlights = shiftAndClampRanges(titleHighlights, titleOffset, title.length);

  const icon = emoji ? (
    <span className={styles.emojiIcon} aria-hidden="true">
      {emoji}
    </span>
  ) : (
    <Icon icon={faNewspaper} className={styles.icon} />
  );

  return (
    <div
      className={cn(styles.card, truncate && styles.truncate, className)}
      role="group"
      aria-label={ariaLabel}
    >
      {article ? (
        <Link
          className={styles.link}
          to={articleURI(article, username)}
          aria-label={title}
          {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        >
          {icon}
          <div className={styles.body}>
            <div className={styles.title}>{highlightRanges(title, effectiveTitleHighlights)}</div>
            {article.digest && (
              <div className={styles.digest}>
                {highlightRanges(article.digest, digestHighlights)}
              </div>
            )}
          </div>
        </Link>
      ) : (
        <>
          {icon}
          <div className={styles.body}>{placeholder}</div>
        </>
      )}
      {actions}
    </div>
  );
}
