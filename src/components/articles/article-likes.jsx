import { useEffect, useState } from 'react';

import { errorAsyncState, loadingAsyncState, successAsyncState } from '../../redux/async-helpers';
import { getLikesOnly } from '../../services/api';
import { pluralForm } from '../../utils';
import { ButtonLink } from '../button-link';
import { LikersPopup } from '../post/post-comment-likes';
import { UserPicture } from '../user-picture';
import styles from './article-likes.module.scss';

/**
 * Likes of the article's announcement post: the pictures of the likers the post
 * comes with and the number of the others. Opens the full list on click.
 */
export function ArticleLikes({ post, users }) {
  const [opened, setOpened] = useState(false);
  const likes = post.likes ?? [];
  const omitted = post.omittedLikes ?? 0;
  const total = likes.length + omitted;
  if (total === 0) {
    return null;
  }

  const likers = likes.map((id) => users.find((u) => u.id === id)).filter(Boolean);

  return (
    <div className={styles.likes}>
      <ButtonLink
        className={styles.trigger}
        onClick={() => setOpened(true)}
        aria-label={`Show who liked the article (${pluralForm(total, 'like')})`}
      >
        <span className={styles.pictures}>
          {likers.map((u) => (
            <UserPicture
              key={u.id}
              user={u}
              size={28}
              withLink={false}
              className={styles.picture}
            />
          ))}
        </span>
        {omitted > 0 ? `and ${omitted} more liked it` : 'liked it'}
      </ButtonLink>
      {opened && <AllLikers postId={post.id} close={() => setOpened(false)} />}
    </div>
  );
}

function AllLikers({ postId, close }) {
  const [state, setState] = useState({ status: loadingAsyncState, likers: [] });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await getLikesOnly({ postId });
        const data = await response.json();
        if (response.status !== 200) {
          throw new Error(data.err || `Cannot load likes (status ${response.status})`);
        }
        const usersById = new Map(data.users.map((u) => [u.id, u]));
        const likers = data.posts.likes.map((id) => usersById.get(id)).filter(Boolean);
        !cancelled && setState({ status: successAsyncState, likers });
      } catch (error) {
        !cancelled && setState({ status: errorAsyncState(error.message), likers: [] });
      }
    })();
    return () => void (cancelled = true);
  }, [postId]);

  return <LikersPopup {...state} subject="article" close={close} />;
}
