import { markdown } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { Decoration, ViewPlugin } from '@codemirror/view';
import { tags as highlightTags } from '@lezer/highlight';
import { EditorView, minimalSetup } from 'codemirror';
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import {
  createArticle,
  getArticle,
  resetArticle,
  resetSaveArticle,
  updateArticle,
} from '../../redux/action-creators';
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
  '.cm-markup': {
    color: '#6aa9d8',
  },
  '.cm-scroller': {
    fontFamily: 'inherit',
    minHeight: '240px',
    overflow: 'auto',
  },
});

const markdownHighlightStyle = HighlightStyle.define([
  {
    tag: highlightTags.heading1,
    fontSize: '2em',
    fontWeight: '600',
    textDecoration: 'none',
  },
  {
    tag: highlightTags.heading2,
    fontSize: '1.75em',
    fontWeight: '600',
    textDecoration: 'none',
  },
  {
    tag: highlightTags.heading3,
    fontSize: '1.5em',
    fontWeight: '600',
    textDecoration: 'none',
  },
  {
    tag: [highlightTags.heading4, highlightTags.heading5, highlightTags.heading6],
    fontSize: '1.25em',
    fontWeight: '600',
    textDecoration: 'none',
  },
]);

const hiddenHeadingPrefix = Decoration.replace({});
const visibleMarkup = Decoration.mark({ class: 'cm-markup' });

function getHeadingPrefixDecorations(view) {
  const decorations = [];

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        if (!/^ATXHeading[1-6]$/.test(node.name)) {
          return;
        }

        const prefix = /^#{1,6}[\t ]+/.exec(view.state.doc.sliceString(node.from, node.to));
        if (!prefix) {
          return;
        }

        const prefixTo = node.from + prefix[0].length;
        const isActive =
          view.hasFocus &&
          view.state.selection.ranges.some(
            (selection) => selection.from <= prefixTo && selection.to >= node.from,
          );

        if (isActive) {
          decorations.push(visibleMarkup.range(node.from, prefixTo));
        } else {
          decorations.push(hiddenHeadingPrefix.range(node.from, prefixTo));
        }
      },
    });
  }

  return Decoration.set(decorations, true);
}

const headingPrefixVisibility = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.decorations = getHeadingPrefixDecorations(view);
    }

    update(update) {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        update.focusChanged
      ) {
        this.decorations = getHeadingPrefixDecorations(update.view);
      }
    }
  },
  { decorations: (value) => value.decorations },
);

function ArticleEditor({ value, onChange }) {
  const editorRef = useRef(null);
  const initialValue = useRef(value);

  useEffect(() => {
    const editor = new EditorView({
      doc: initialValue.current,
      extensions: [
        minimalSetup,
        markdown(),
        syntaxHighlighting(markdownHighlightStyle),
        headingPrefixVisibility,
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
    if (!body.trim() || saveStatus.loading) {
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
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!body.trim() || saveStatus.loading}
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
