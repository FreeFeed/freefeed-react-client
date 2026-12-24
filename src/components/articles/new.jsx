import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useEvent } from 'react-use-event-hook';

import {
  createArticle,
  getArticle,
  getArticleDraftsFlag,
  getArticles,
  resetArticle,
  resetSaveArticle,
  updateArticle,
} from '../../redux/action-creators';
import { ARTICLE_DRAFTS_LIST_KEY, articleListKey } from '../../redux/reducers/articles';
import {
  deleteDraft,
  deleteEmptyDraft,
  doneEditingAndDeleteDraft,
  existingArticleURI,
  getDraft,
  hasDraft,
  newArticleURI,
  setDraftFields,
} from '../../services/drafts';
import { fetchArticle } from '../../services/fetch-article';
import { Link, useNouter } from '../../services/nouter';
import { PreventPageLeaving } from '../prevent-page-leaving';
import ArticleEditor from './editor';
import { ArticleHeader } from './article-header';
import { matchesShortcut, shortcutTitle } from './editor-shortcuts';
import styles from './new.module.scss';

const parseTags = (tags) =>
  tags
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);

// Compare normalized values: the editor trims/adds trailing newlines, and the server may trim
// digest and normalize tags (deduplicate / case / whitespace).
const normalizeTags = (tags) => [...new Set(parseTags(tags).map((tag) => tag.toLowerCase()))];

const isSameAsArticle = ({ text, digest, tags }, article) =>
  text.trim() === (article.body || '').trim() &&
  digest.trim() === (article.digest || '').trim() &&
  normalizeTags(tags).join('\n') ===
    (article.tags || []).map((tag) => tag.toLowerCase()).join('\n');

export default function ArticleEditorPage() {
  const dispatch = useDispatch();
  const loadedArticle = useSelector((state) => state.article);
  const loadStatus = useSelector((state) => state.articleLoadStatus);
  const { articleId } = useNouter().params;

  const alreadyLoaded = !!articleId && loadedArticle?.requestId === articleId;

  useEffect(() => {
    if (articleId && !alreadyLoaded) {
      dispatch(getArticle(articleId));
    }
  }, [articleId, alreadyLoaded, dispatch]);

  useEffect(() => {
    return () => {
      dispatch(resetArticle());
      dispatch(resetSaveArticle());
    };
  }, [dispatch]);

  if (articleId && loadStatus.error) {
    return <p className="alert alert-danger">Cannot load article: {loadStatus.errorText}</p>;
  }

  if (articleId && loadedArticle?.requestId !== articleId) {
    return <p>Loading article...</p>;
  }

  return (
    <ArticleForm
      key={articleId ?? 'new'}
      articleId={articleId}
      article={articleId ? loadedArticle.data : null}
      loadedArticle={articleId ? loadedArticle : null}
    />
  );
}

function ArticleForm({ articleId, article, loadedArticle }) {
  const dispatch = useDispatch();
  const { navigate } = useNouter();
  const user = useSelector((state) => state.user);
  const { username } = user;
  const listURI = `/${encodeURIComponent(username)}/articles`;
  const saveStatus = useSelector((state) => state.articleSaveStatus);
  const savedArticle = useSelector((state) => state.article?.data);
  const saveDrafts = useSelector((state) => state.user.frontendPreferences.saveDrafts);
  const saveConflict = useSelector((state) => state.articleSaveConflict);
  // The server version of the article that the changes are based on
  const [base, setBase] = useState(article);
  const [conflictError, setConflictError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  // The draft key is based on the loaded article id: the route may contain a short id
  const draftKey = article ? existingArticleURI(article.id) : newArticleURI();

  // Cleaning up new article draft before the first render
  useMemo(() => !articleId && deleteEmptyDraft(draftKey), [articleId, draftKey]);

  const [digest, setDigest] = useState(() => getDraft(draftKey)?.digest ?? article?.digest ?? '');
  const [tags, setTags] = useState(
    () => getDraft(draftKey)?.tags ?? article?.tags.join(', ') ?? '',
  );
  const [body, setBody] = useState(() => getDraft(draftKey)?.text ?? article?.body ?? '');
  const bodyRef = useRef(body);
  const editorRef = useRef(null);
  const [isStale, setIsStale] = useState(() => {
    const draftVersion = getDraft(draftKey)?.version;
    return !!article && draftVersion !== undefined && draftVersion !== article.version;
  });
  // The editor is uncontrolled, so it is remounted to reset its content
  const [editorKey, setEditorKey] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

  const isFirstArticle = useHasNoArticles(!articleId, username);

  const isFormDirty = base
    ? !isSameAsArticle({ text: body, digest, tags }, base)
    : !!(body.trim() || digest.trim() || tags.trim());

  // Saves the changed field to the draft or drops the draft if nothing differs from the article
  const changeField = (field, value) => {
    setSavedNotice(false);
    const values = { text: body, digest, tags, [field]: value };
    if (base && isSameAsArticle(values, base)) {
      deleteDraft(draftKey);
      setIsStale(false);
      return;
    }
    // An existing article draft is always stored as a whole, together with its base version
    setDraftFields(
      draftKey,
      base
        ? { ...values, version: getDraft(draftKey)?.version ?? base.version }
        : { [field]: value },
    );
  };

  const onBodyChange = (text) => {
    bodyRef.current = text;
    setBody(text);
    changeField('text', text);
  };

  const onDigestChange = (event) => {
    setDigest(event.target.value);
    changeField('digest', event.target.value);
  };

  const onTagsChange = (event) => {
    setTags(event.target.value);
    changeField('tags', event.target.value);
  };

  const resetTo = (source) => {
    deleteDraft(draftKey);
    bodyRef.current = source.body;
    setBody(source.body);
    setDigest(source.digest);
    setTags(source.tags.join(', '));
    setIsStale(false);
    setEditorKey((key) => key + 1);
  };

  const discardDraft = () => resetTo(base);

  const onCancel = (event) => {
    if (hasDraft(draftKey) && !confirm('Discard unsaved changes?')) {
      event.preventDefault();
      return;
    }
    doneEditingAndDeleteDraft(draftKey);
  };

  // After creating a new article, switch to its edit URL (replace so Back leaves the editor).
  // After updating an existing article, stay on the edit page and sync `base` with the saved version.
  useEffect(() => {
    if (!saveStatus.success || !savedArticle?.id) {
      return;
    }
    if (!articleId) {
      navigate(`/articles/${savedArticle.id}/edit`, { replace: true });
    } else if (savedArticle.id === article?.id) {
      setBase(savedArticle);
      // Sync normalized server values for digest and tags so the form matches `base`
      if (savedArticle.digest !== undefined) {
        setDigest(savedArticle.digest);
      }
      if (savedArticle.tags !== undefined) {
        setTags(savedArticle.tags.join(', '));
      }
      setIsStale(false);
      setSavedNotice(true);
      dispatch(resetSaveArticle());
    }
  }, [saveStatus.success, articleId, article?.id, savedArticle, navigate, dispatch]);

  const saveDisabled = !body.trim() || saveStatus.loading || isUploading;

  const getContent = () => ({ digest, body: bodyRef.current, tags: parseTags(tags) });

  const flushContent = () => {
    if (saveStatus.loading || isUploading) {
      return null;
    }
    editorRef.current?.flush();
    return bodyRef.current.trim() ? getContent() : null;
  };

  const saveArticle = () => {
    const content = flushContent();
    if (!content) {
      return;
    }

    dispatch(
      articleId
        ? updateArticle(articleId, base.version, content, { draftKey })
        : createArticle(content, { draftKey }),
    );
  };

  const onSubmit = (event) => {
    event.preventDefault();
    saveArticle();
  };

  const onKeyDown = useEvent((event) => {
    if (event.defaultPrevented || !matchesShortcut(event, 'save')) {
      return;
    }
    event.preventDefault();
    if (!event.repeat && !event.target?.closest?.('dialog')) {
      saveArticle();
    }
  });

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onKeyDown]);

  // Loads the newer version that caused the conflict and applies the chosen resolution
  const resolveConflict = async (resolve) => {
    setConflictError('');
    try {
      const { article: latest } = await fetchArticle(article.id);
      if (!latest) {
        throw new Error('the article is not available anymore');
      }
      setBase(latest);
      resolve(latest);
    } catch (error) {
      setConflictError(error.message);
    }
  };

  const saveMine = () => {
    const content = flushContent();
    if (content) {
      void resolveConflict((latest) =>
        dispatch(updateArticle(articleId, latest.version, content, { draftKey })),
      );
    }
  };

  const loadLatest = () =>
    confirm('Discard your changes and load the latest version of the article?') &&
    resolveConflict((latest) => {
      resetTo(latest);
      dispatch(resetSaveArticle());
    });

  return (
    <form className={styles.form} onSubmit={onSubmit}>
      {article && (
        /* Only own articles are editable, so the author is the current user */
        <ArticleHeader
          article={article}
          author={user}
          post={loadedArticle.posts?.find(({ id }) => id === article.postId)}
          editing
          unsaved={isFormDirty}
          onSave={saveArticle}
          saveDisabled={saveDisabled}
        />
      )}
      {isFirstArticle && (
        <div className={styles.firstArticle}>
          <p className={styles.firstArticleTitle}>Ready to write your first article?</p>
          <p className={styles.firstArticleText}>
            Start with whatever is on your mind — a story, a guide, a photo essay, or just rough
            notes. Everything stays a private draft until you decide to publish it, so there is no
            rush.
          </p>
        </div>
      )}
      <PreventPageLeaving prevent={!saveDrafts && isFormDirty && !saveStatus.success} />
      {isStale && (
        <div className="alert alert-warning">
          This draft was started from an older version of the article. Saving it will overwrite the
          newer changes.{' '}
          <button type="button" className="btn btn-default btn-xs" onClick={discardDraft}>
            Discard draft
          </button>
        </div>
      )}
      {saveConflict ? (
        <div className="alert alert-warning">
          This article has been changed elsewhere since you started editing it.{' '}
          <button type="button" className="btn btn-default btn-xs" onClick={saveMine}>
            Save my version
          </button>{' '}
          <button type="button" className="btn btn-default btn-xs" onClick={loadLatest}>
            Load the latest version
          </button>
          {conflictError && <p>Cannot load the latest version: {conflictError}</p>}
        </div>
      ) : (
        saveStatus.error && (
          <p className="alert alert-danger">Cannot save article: {saveStatus.errorText}</p>
        )
      )}
      <div className={styles.field}>
        <ArticleEditor
          ref={editorRef}
          key={editorKey}
          value={body}
          onChange={onBodyChange}
          onUploadingChange={setIsUploading}
        />
      </div>
      <div className={styles.details}>
        <div className={styles.field}>
          <label htmlFor="article-digest">Digest</label>
          <textarea
            id="article-digest"
            className={`form-control ${styles.textarea}`}
            value={digest}
            onChange={onDigestChange}
            placeholder="A short summary of your article…"
            maxLength={2000}
            rows={3}
            aria-describedby="article-digest-hint"
          />
          <span id="article-digest-hint" className={styles.hint}>
            A short preview shown in the post announcing your article and in article lists, and
            indexed by search. It helps readers understand what the article is about before opening
            it.
          </span>
        </div>
        <div className={styles.field}>
          <div className={styles.fieldHeader}>
            <label htmlFor="article-tags">Topics</label>
            <span className={styles.optional}>optional</span>
          </div>
          <input
            id="article-tags"
            className={`form-control ${styles.input}`}
            value={tags}
            onChange={onTagsChange}
            placeholder="e.g. travel, books, photography"
            aria-describedby="article-tags-hint"
          />
          <span id="article-tags-hint" className={styles.hint}>
            Comma-separated topics shown in the article header. Readers can click a topic to find
            other articles on the same subject.
          </span>
        </div>
      </div>
      <div className={styles.footer}>
        <div className={styles.actions}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saveDisabled}
            title={shortcutTitle(articleId ? 'Save changes' : 'Save draft', 'save')}
          >
            {getSubmitLabel(saveStatus.loading, articleId)}
          </button>
          <Link to={listURI} className="btn btn-default" onClick={onCancel}>
            Cancel
          </Link>
          {savedNotice && (
            <span className={styles.savedNotice} role="status">
              Saved
            </span>
          )}
        </div>
        {!articleId && (
          <p className={styles.hint}>
            Drafts are visible only to you. Once saved, you can publish the article by attaching it
            to a post.
          </p>
        )}
      </div>
    </form>
  );
}

const getSubmitLabel = (loading, articleId) => {
  if (loading) {
    return 'Saving…';
  }
  return articleId ? 'Save changes' : 'Save draft';
};

// Returns true only once we know the user has neither published articles nor drafts.
// Reuses already loaded article lists / draft flag to avoid extra requests or flicker.
function useHasNoArticles(enabled, username) {
  const dispatch = useDispatch();
  const publishedKey = username ? articleListKey({ published: true, author: username }) : null;
  const draftsKey = username ? articleListKey({ published: false, author: username }) : null;
  const publishedCheckKey = username ? `has-published:${username}` : null;

  const hasPublished = useSelector((state) => {
    if (!publishedKey) {
      return null;
    }
    if (state.articleListStatuses?.[publishedKey]?.success) {
      return state.articleLists[publishedKey].articles.length > 0;
    }
    if (state.articleListStatuses?.[publishedCheckKey]?.success) {
      return state.articleLists[publishedCheckKey].articles.length > 0;
    }
    return null;
  });

  const hasDrafts = useSelector((state) => {
    if (!draftsKey) {
      return null;
    }
    if (state.hasArticleDrafts === true) {
      return true;
    }
    if (state.articleListStatuses?.[draftsKey]?.success) {
      return state.articleLists[draftsKey].articles.length > 0;
    }
    return state.hasArticleDrafts ?? null;
  });

  const publishedCheckStatus = useSelector(
    (state) => publishedCheckKey && state.articleListStatuses?.[publishedCheckKey],
  );
  const draftsCheckStatus = useSelector(
    (state) => state.articleListStatuses?.[ARTICLE_DRAFTS_LIST_KEY],
  );

  useEffect(() => {
    if (!enabled || !username || hasPublished === true || hasDrafts === true) {
      return;
    }
    if (hasPublished === null && !publishedCheckStatus?.loading && !publishedCheckStatus?.error) {
      dispatch(getArticles(true, { author: username, limit: 1, listKey: publishedCheckKey }));
    }
    if (hasDrafts === null && !draftsCheckStatus?.loading && !draftsCheckStatus?.error) {
      dispatch(getArticleDraftsFlag());
    }
  }, [
    enabled,
    username,
    hasPublished,
    hasDrafts,
    publishedCheckKey,
    publishedCheckStatus?.loading,
    publishedCheckStatus?.error,
    draftsCheckStatus?.loading,
    draftsCheckStatus?.error,
    dispatch,
  ]);

  return enabled && hasPublished === false && hasDrafts === false;
}
