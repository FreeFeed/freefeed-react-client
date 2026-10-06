import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import {
  createArticle,
  getArticle,
  resetArticle,
  resetSaveArticle,
  updateArticle,
} from '../../redux/action-creators';
import { Link, useNouter } from '../../services/nouter';
import ArticleEditor from './editor';
import styles from './new.module.scss';

export default function ArticleEditorPage() {
  const dispatch = useDispatch();
  const loadedArticle = useSelector((state) => state.article);
  const loadStatus = useSelector((state) => state.articleLoadStatus);
  const saveStatus = useSelector((state) => state.articleSaveStatus);
  const { navigate, params } = useNouter();
  const { articleId } = params;
  const [digest, setDigest] = useState('');
  const [tags, setTags] = useState('');
  const [body, setBody] = useState('');
  const [formArticleId, setFormArticleId] = useState(null);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    if (articleId) {
      dispatch(getArticle(articleId));
    }

    return () => {
      dispatch(resetArticle());
      dispatch(resetSaveArticle());
    };
  }, [articleId, dispatch]);

  useEffect(() => {
    if (articleId && loadedArticle?.requestId === articleId) {
      setDigest(loadedArticle.data.digest);
      setTags(loadedArticle.data.tags.join(', '));
      setBody(loadedArticle.data.body);
      setFormArticleId(articleId);
    }
  }, [articleId, loadedArticle]);

  if (articleId && loadStatus.error) {
    return <p className="alert alert-danger">Cannot load article: {loadStatus.errorText}</p>;
  }

  if (articleId && formArticleId !== articleId) {
    return <p>Loading article...</p>;
  }

  const onSubmit = (event) => {
    event.preventDefault();
    if (!body.trim() || saveStatus.loading || isUploading) {
      return;
    }

    const content = {
      digest,
      body,
      tags: tags
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
    };
    const onResponse = () => navigate('/articles');

    dispatch(
      articleId
        ? updateArticle(articleId, loadedArticle.data.version, content, onResponse)
        : createArticle(content, onResponse),
    );
  };

  return (
    <form className={styles.form} onSubmit={onSubmit}>
      {saveStatus.error && (
        <p className="alert alert-danger">Cannot save article: {saveStatus.errorText}</p>
      )}
      <div className={styles.field}>
        <ArticleEditor value={body} onChange={setBody} onUploadingChange={setIsUploading} />
        <span className={styles.hint}>Use # for the article title.</span>
      </div>
      <div className={styles.field}>
        <label htmlFor="article-digest">Digest</label>
        <textarea
          id="article-digest"
          className={`form-control ${styles.textarea}`}
          value={digest}
          onChange={(event) => setDigest(event.target.value)}
          maxLength={2000}
          rows={3}
        />
      </div>
      <div className={styles.field}>
        <label htmlFor="article-tags">Tags</label>
        <input
          id="article-tags"
          className={`form-control ${styles.input}`}
          value={tags}
          onChange={(event) => setTags(event.target.value)}
          placeholder="Comma-separated tags"
        />
      </div>
      <div className={styles.actions}>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!body.trim() || saveStatus.loading || isUploading}
        >
          {saveStatus.loading ? 'Saving…' : articleId ? 'Save changes' : 'Save draft'}
        </button>
        <Link to="/articles" className="btn btn-default">
          Cancel
        </Link>
      </div>
    </form>
  );
}
