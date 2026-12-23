import { useSyncExternalStore } from 'react';
import { hasDraft, subscribeToDrafts } from '../../services/drafts';
import { Link } from '../../services/nouter';
import { ButtonLink } from '../button-link';
import style from './draft-indicator.module.scss';

export function DraftIndicator({
  draftKey,
  onClick,
  to,
  fallback = null,
  children = 'Continue editing',
}) {
  const draftExists = useSyncExternalStore(subscribeToDrafts, () => hasDraft(draftKey));

  if (draftExists) {
    const props = { className: style.indicator, title: 'Continue writing your saved draft' };
    return to ? (
      <Link to={to} {...props}>
        {children}
      </Link>
    ) : (
      <ButtonLink onClick={onClick} {...props}>
        {children}
      </ButtonLink>
    );
  }
  return fallback;
}
