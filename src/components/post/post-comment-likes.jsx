import { pluralForm } from '../../utils';
import { useCommentLikers } from '../comment-likers';
import { OverlayPopup } from '../overlay-popup';
import { Throbber } from '../throbber';
import UserName from '../user-name';
import { UserPicture } from '../user-picture';

import styles from './post-comment-likes.module.scss';

export function PostCommentLikes({ id, close }) {
  const { status, likers } = useCommentLikers(id);

  return <LikersPopup status={status} likers={likers} subject="comment" close={close} />;
}

/**
 * Popup with the list of users who liked something (a comment, an article…)
 */
export function LikersPopup({ status, likers, subject, close }) {
  return (
    <OverlayPopup close={close}>
      <section className={styles.container}>
        <header className={styles.header}>
          <h3>
            {pluralForm(likers?.length, 'User', 'Users', 'w')} liked this {subject}
          </h3>
        </header>
        <main className={styles.body}>
          {status.loading && <Throbber />}
          {status.error && `Error: ${status.errorText}`}
          {status.success && (
            <ul className={styles.list}>
              {likers.map((u) => (
                <li key={u.id} className={styles.item}>
                  <UserPicture user={u} />
                  <UserName user={u} userCardMode="none" />
                </li>
              ))}
            </ul>
          )}
        </main>
      </section>
    </OverlayPopup>
  );
}
