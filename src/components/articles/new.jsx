import { markdown } from '@codemirror/lang-markdown';
import { EditorView, minimalSetup } from 'codemirror';
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { createArticle, resetCreateArticle } from '../../redux/action-creators';
import { Link, useNouter } from '../../services/nouter';
import styles from './new.module.scss';

const editorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'transparent',
    border: '1px solid #ccc',
    borderRadius: '4px',
    color: 'inherit',
    fontFamily: 'inherit',
    minHeight: '240px',
  },
  '&.cm-focused': {
    borderColor: '#66afe9',
    boxShadow: '0 0 0 2px rgb(102 175 233 / 25%)',
    outline: 'none',
  },
  '.cm-content': {
    minHeight: '216px',
    padding: '12px',
  },
  '.cm-gutters': {
    display: 'none',
  },
  '.cm-line': {
    padding: '0',
  },
  '.cm-scroller': {
    fontFamily: 'inherit',
    minHeight: '240px',
    overflow: 'auto',
  },
});

function ArticleEditor({ value, onChange }) {
  const editorRef = useRef(null);

  useEffect(() => {
    const editor = new EditorView({
      doc: '',
      extensions: [
        minimalSetup,
        markdown(),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Body' }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChange(update.state.doc.toString());
          }
        }),
        editorTheme,
      ],
      parent: editorRef.current,
    });

    return () => editor.destroy();
  }, [onChange]);

  return (
    <div
      ref={editorRef}
      className={styles.editor}
      data-placeholder={value ? undefined : 'Write in Markdown…'}
    />
  );
}

export default function NewArticlePage() {
  const dispatch = useDispatch();
  const status = useSelector((state) => state.createArticleStatus);
  const { navigate } = useNouter();
  const [digest, setDigest] = useState('');
  const [tags, setTags] = useState('');
  const [body, setBody] = useState('');

  useEffect(() => () => void dispatch(resetCreateArticle()), [dispatch]);

  const onSubmit = (event) => {
    event.preventDefault();
    if (!body.trim() || status.loading) {
      return;
    }

    dispatch(
      createArticle(
        {
          digest,
          body,
          tags: tags
            .split(',')
            .map((tag) => tag.trim())
            .filter(Boolean),
        },
        () => navigate('/articles'),
      ),
    );
  };

  return (
    <form className={styles.form} onSubmit={onSubmit}>
      {status.error && <p className="alert alert-danger">Cannot save draft: {status.errorText}</p>}
      <div className={styles.field}>
        <strong>Body</strong>
        <ArticleEditor value={body} onChange={setBody} />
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
        <button type="submit" className="btn btn-primary" disabled={!body.trim() || status.loading}>
          {status.loading ? 'Saving…' : 'Save draft'}
        </button>
        <Link to="/articles" className="btn btn-default">
          Cancel
        </Link>
      </div>
    </form>
  );
}
