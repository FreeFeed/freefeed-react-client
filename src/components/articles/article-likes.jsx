import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { likePost, unlikePost } from '../../redux/action-creators';
import { errorAsyncState, loadingAsyncState, successAsyncState } from '../../redux/async-helpers';
import { getLikesOnly } from '../../services/api';
import { pluralForm } from '../../utils';
import { ButtonLink } from '../button-link';
import { LikersPopup } from '../post/post-comment-likes';
import PostLikeLink from '../post/post-like-link';
import { UserPicture } from '../user-picture';
import styles from './article-likes.module.scss';

/**
 * Likes of the article's announcement post: the Like button, the pictures of the
 * likers the post comes with and the number of the others. Opens the full list
 * on click. The post is taken from the store, where the likes are updated.
 */
export function ArticleLikes({ post: loadedPost, users }) {
  const dispatch = useDispatch();
  const [opened, setOpened] = useState(false);
  const post = useSelector((state) => state.posts?.[loadedPost.id]) ?? loadedPost;
  const storedUsers = useSelector((state) => state.users);
  const me = useSelector((state) => state.user);
  const likes = post.likes ?? [];
  const omitted = post.omittedLikes ?? 0;
  const total = likes.length + omitted;
  // Authors cannot like their own posts
  const canLike = !!me?.id && me.id !== post.createdBy;
  if (total === 0 && !canLike) {
    return null;
  }

  const findUser = (id) =>
    storedUsers?.[id] ?? users.find((u) => u.id === id) ?? (id === me?.id ? me : null);
  const likers = likes.map(findUser).filter(Boolean);
  const didILike = likes.includes(me?.id);

  return (
    <div className={styles.likes}>
      {canLike && (
        <PostLikeLink
          didILikePost={didILike}
          likeError={post.likeError}
          onLikePost={() => dispatch(likePost(post.id, me.id))}
          onUnlikePost={() => dispatch(unlikePost(post.id, me.id))}
        />
      )}
      {total > 0 && (
        <ButtonLink
          className={styles.trigger}
          onClick={() => setOpened(true)}
          aria-label={`Show who liked the article (${pluralForm(total, 'like')})`}
        >
          <span className={styles.pictures}>
            {likers.map((u, i) => (
              <span key={u.id} className={styles.slot} style={{ zIndex: likers.length - i }}>
                <UserPicture user={u} size={28} withLink={false} className={styles.picture} />
              </span>
            ))}
          </span>
          {omitted > 0 ? `and ${omitted} more liked it` : 'liked it'}
        </ButtonLink>
      )}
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
