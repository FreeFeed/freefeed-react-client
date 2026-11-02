import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import {
  createArticle,
  getArticle,
  resetArticle,
  resetSaveArticle,
  updateArticle,
} from '../../redux/action-creators';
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
import { extractTitle } from './article-mdast';
import styles from './new.module.scss';

const parseTags = (tags) =>
  tags
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);

// Body is compared without trailing whitespace because the editor normalizes it
const isSameAsArticle = ({ text, digest, tags }, article) =>
  text.trim() === article.body.trim() &&
  digest === article.digest &&
  parseTags(tags).join('\n') === article.tags.join('\n');

export default function ArticleEditorPage() {
  const dispatch = useDispatch();
  const loadedArticle = useSelector((state) => state.article);
  const loadStatus = useSelector((state) => state.articleLoadStatus);
  const { articleId } = useNouter().params;

  useEffect(() => {
    if (articleId) {
      dispatch(getArticle(articleId));
    }

    return () => {
      dispatch(resetArticle());
      dispatch(resetSaveArticle());
    };
  }, [articleId, dispatch]);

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
  const saveDrafts = useSelector((state) => state.user.frontendPreferences.saveDrafts);
  const saveConflict = useSelector((state) => state.articleSaveConflict);
  // The server version of the article that the changes are based on
  const [base, setBase] = useState(article);
  const [conflictError, setConflictError] = useState('');

  // The draft key is based on the loaded article id: the route may contain a short id
  const draftKey = article ? existingArticleURI(article.id) : newArticleURI();

  // Cleaning up new article draft before the first render
  useMemo(() => !articleId && deleteEmptyDraft(draftKey), [articleId, draftKey]);

  const [digest, setDigest] = useState(() => getDraft(draftKey)?.digest ?? article?.digest ?? '');
  const [tags, setTags] = useState(
    () => getDraft(draftKey)?.tags ?? article?.tags.join(', ') ?? '',
  );
  const [body, setBody] = useState(() => getDraft(draftKey)?.text ?? article?.body ?? '');
  const [isStale, setIsStale] = useState(() => {
    const draftVersion = getDraft(draftKey)?.version;
    return !!article && draftVersion !== undefined && draftVersion !== article.version;
  });
  // The editor is uncontrolled, so it is remounted to reset its content
  const [editorKey, setEditorKey] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

  const title = useMemo(() => extractTitle(body), [body]);

  const isFormDirty = base
    ? !isSameAsArticle({ text: body, digest, tags }, base)
    : !!(body.trim() || digest.trim() || tags.trim());

  // Saves the changed field to the draft or drops the draft if nothing differs from the article
  const changeField = (field, value) => {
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

  // The navigation happens after PreventPageLeaving is released
  useEffect(() => {
    saveStatus.success && navigate(listURI);
  }, [saveStatus.success, navigate, listURI]);

  const onSubmit = (event) => {
    event.preventDefault();
    if (!body.trim() || saveStatus.loading || isUploading) {
      return;
    }

    dispatch(
      articleId
        ? updateArticle(articleId, base.version, getContent(), { draftKey })
        : createArticle(getContent(), { draftKey }),
    );
  };

  const getContent = () => ({ digest, body, tags: parseTags(tags) });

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

  const saveMine = () =>
    resolveConflict((latest) =>
      dispatch(updateArticle(articleId, latest.version, getContent(), { draftKey })),
    );

  const loadLatest = () =>
    confirm('Discard your changes and load the latest version of the article?') &&
    resolveConflict((latest) => {
      resetTo(latest);
      dispatch(resetSaveArticle());
    });

  return (
    <form className={styles.form} onSubmit={onSubmit}>
      {/* Only own articles are editable, so the author is the current user */}
      <ArticleHeader
        article={article}
        title={title}
        author={user}
        post={article && loadedArticle.posts?.find(({ id }) => id === article.postId)}
        editing
        unsaved={isFormDirty}
      />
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
        <label htmlFor="article-tags">Topics</label>
        <input
          id="article-tags"
          className={`form-control ${styles.input}`}
          value={tags}
          onChange={onTagsChange}
          placeholder="Comma-separated topics"
          aria-describedby="article-tags-hint"
        />
        <span id="article-tags-hint" className={styles.hint}>
          The topics of your article, separated by commas. Readers can use them to find other
          articles on the same topics.
        </span>
      </div>
      <div className={styles.field}>
        <label htmlFor="article-digest">Digest</label>
        <textarea
          id="article-digest"
          className={`form-control ${styles.textarea}`}
          value={digest}
          onChange={onDigestChange}
          maxLength={2000}
          rows={3}
          aria-describedby="article-digest-hint"
        />
        <span id="article-digest-hint" className={styles.hint}>
          This text is shown in the post announcing the article and is used in article search.
        </span>
      </div>
      <div className={styles.field}>
        <ArticleEditor
          key={editorKey}
          label="Body"
          value={body}
          onChange={onBodyChange}
          onUploadingChange={setIsUploading}
        />
        <span className={styles.hint}>Use # for the article title.</span>
      </div>
      <div className={styles.actions}>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!body.trim() || saveStatus.loading || isUploading}
        >
          {saveStatus.loading ? 'Saving…' : articleId ? 'Save changes' : 'Save draft'}
        </button>
        <Link to={listURI} className="btn btn-default" onClick={onCancel}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
