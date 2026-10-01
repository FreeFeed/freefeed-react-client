import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { Provider, useStore } from 'react-redux';
import { EditorView, minimalSetup } from 'codemirror';
import { keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language';
import {
  Editor,
  defaultValueCtx,
  editorViewCtx,
  editorViewOptionsCtx,
  remarkStringifyOptionsCtx,
  rootCtx,
} from '@milkdown/kit/core';
import { commonmark, htmlSchema, imageSchema } from '@milkdown/kit/preset/commonmark';
import { gfm } from '@milkdown/kit/preset/gfm';
import { history } from '@milkdown/kit/plugin/history';
import { TextSelection } from '@milkdown/kit/prose/state';
import { $view, getMarkdown, replaceAll } from '@milkdown/kit/utils';
import '@milkdown/kit/prose/view/style/prosemirror.css';

import { attachmentPreviewUrl } from '../../services/api';
import ArticleBody from './body';
import Layout from './layout';
import { articleBreakPattern, articleMarkdownExtension } from './markdown-objects';
import { editorTheme } from './editor-theme';
import { mediaNodes, mediaSyntaxPlugin } from './milkdown-media';
import styles from './edit2.module.scss';
import bodyStyles from './view.module.scss';

const image = attachmentPreviewUrl('c0fe7b01-a33c-4c34-a23f-0d2e01494edc', 'image');
const secondImage = attachmentPreviewUrl('b780877f-8503-42f4-bf52-64bf521fda42', 'image');
export const sampleMarkdown = `# Тестовая статья

Обычный текст, **жирный**, *курсив*, ~~зачёркивание~~ и \`код\`. [FreeFeed](https://freefeed.net).

## Списки и цитата

* Первый пункт
* Второй пункт
  * Вложенный пункт

1. Первый шаг
2. Второй шаг

> Цитата с **выделением**.

---

| Название | Значение |
| --- | --- |
| Markdown | Текст |

\`\`\`js
const answer = 42;
\`\`\`

![Картинка](${image})
Подпись с *курсивом* и @david.

<Embed>
https://www.youtube.com/watch?v=dQw4w9WgXcQ
</Embed>
Подпись под **видео**.
Вторая строка подписи.

<Gallery>
![Первая](${image})
Подпись к первой картинке.

![Вторая](${secondImage})
Подпись ко второй картинке.
</Gallery>
Общая **подпись** галереи.

Последний абзац.
`;

function MediaBlock({ source, references, controls, onChange }) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <ArticleBody source={`${source}\n\n${references}`} />
      {createPortal(
        <>
          <button
            type="button"
            className="btn btn-default btn-xs"
            onClick={() => setEditing(!editing)}
          >
            {editing ? 'Hide Markdown' : 'Edit Markdown'}
          </button>
          {editing && (
            <textarea
              className={`form-control ${styles.mediaSource}`}
              aria-label="Media Markdown"
              value={source}
              rows={Math.max(3, source.split('\n').length)}
              onChange={(event) => onChange(event.target.value)}
            />
          )}
        </>,
        controls,
      )}
    </>
  );
}

function mediaView(store) {
  return (node, view, getPos) => {
    const dom = document.createElement('figure');
    dom.className = styles.media;
    dom.dataset.articleMedia = node.type.name.slice('article_'.length);
    const preview = document.createElement('div');
    preview.className = styles.mediaPreview;
    preview.contentEditable = 'false';
    const contentDOM = document.createElement('figcaption');
    contentDOM.className = styles.caption;
    const label = {
      article_image: 'Image caption',
      article_embed: 'Video caption',
      article_gallery: 'Gallery caption',
    }[node.type.name];
    contentDOM.setAttribute('role', 'textbox');
    contentDOM.setAttribute('aria-label', label);
    contentDOM.setAttribute('data-placeholder', 'Add a caption…');
    const controls = document.createElement('div');
    controls.contentEditable = 'false';
    controls.className = styles.mediaControls;
    dom.append(preview, contentDOM, controls);
    const root = createRoot(preview);
    const render = () =>
      root.render(
        <Provider store={store}>
          <MediaBlock
            source={node.attrs.source}
            references={node.attrs.references}
            controls={controls}
            onChange={(source) => {
              const position = getPos();
              if (typeof position === 'number') {
                view.dispatch(
                  view.state.tr.setNodeMarkup(position, undefined, { ...node.attrs, source }),
                );
              }
            }}
          />
        </Provider>,
      );
    const updateAttributes = () => {
      dom.dataset.source = node.attrs.source;
      dom.dataset.references = node.attrs.references;
      contentDOM.classList.toggle(styles.emptyCaption, node.content.size === 0);
    };
    updateAttributes();
    render();
    return {
      dom,
      contentDOM,
      update(next) {
        if (next.type !== node.type) {
          return false;
        }
        const sourceChanged =
          next.attrs.source !== node.attrs.source ||
          next.attrs.references !== node.attrs.references;
        node = next;
        updateAttributes();
        if (sourceChanged) {
          render();
        }
        return true;
      },
      stopEvent: (event) => preview.contains(event.target) || controls.contains(event.target),
      ignoreMutation: (mutation) =>
        mutation.type !== 'selection' && !contentDOM.contains(mutation.target),
      destroy: () => queueMicrotask(() => root.unmount()),
    };
  };
}

function SourceEditor({ value, onChange }) {
  const ref = useRef(null);
  useEffect(() => {
    const view = new EditorView({
      parent: ref.current,
      doc: value,
      extensions: [
        minimalSetup,
        markdown({ extensions: [articleMarkdownExtension] }),
        syntaxHighlighting(defaultHighlightStyle),
        keymap.of([indentWithTab]),
        editorTheme,
        EditorView.editorAttributes.of({ class: 'cm-source-mode' }),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Markdown source' }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChange(update.state.doc.toString());
          }
        }),
      ],
    });
    return () => view.destroy();
    // The source view owns its document until the mode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref} />;
}

export function ExperimentalEditor() {
  const store = useStore();
  const ref = useRef(null);
  const editorRef = useRef(null);
  const [source, setSource] = useState(sampleMarkdown);
  const [mode, setMode] = useState('visual');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const mount = document.createElement('div');
    ref.current.appendChild(mount);
    const editor = Editor.make()
      .config((ctx) => {
        ctx.set(rootCtx, mount);
        ctx.set(defaultValueCtx, sampleMarkdown);
        ctx.set(editorViewOptionsCtx, {
          attributes: { 'aria-label': 'Visual Markdown' },
          handleKeyDown: (view, event) => {
            const { $from, $to } = view.state.selection;
            if (
              event.key !== 'Enter' ||
              !$from.sameParent($to) ||
              !['article_image', 'article_embed', 'article_gallery'].includes(
                $from.parent.type.name,
              )
            ) {
              return false;
            }
            const tr = view.state.tr;
            if (event.shiftKey && $from.parent.type.name !== 'article_image') {
              tr.replaceSelectionWith(view.state.schema.nodes.hardbreak.create({ isInline: true }));
            } else {
              const position = $from.after();
              tr.insert(position, view.state.schema.nodes.paragraph.create());
              tr.setSelection(TextSelection.create(tr.doc, position + 1));
            }
            view.dispatch(tr.scrollIntoView());
            return true;
          },
        });
        ctx.update(remarkStringifyOptionsCtx, (options) => ({
          ...options,
          handlers: {
            ...options.handlers,
            articleMedia: (node, parent, state, info) => {
              const caption = state.handle(
                { type: 'paragraph', children: node.children },
                parent,
                state,
                info,
              );
              return (node.value ?? '') + (caption ? `\n${caption}` : '');
            },
          },
        }));
      })
      .use(commonmark)
      .use(gfm)
      .use(history)
      .use(mediaSyntaxPlugin)
      .use(mediaNodes)
      .use(
        htmlSchema.extendSchema((previous) => (ctx) => ({
          ...previous(ctx),
          toDOM: (node) =>
            articleBreakPattern.exec(node.attrs.value)?.[0] === node.attrs.value
              ? ['br', { 'data-type': 'html', 'data-value': node.attrs.value }]
              : previous(ctx).toDOM(node),
          parseDOM: [
            {
              tag: 'br[data-type="html"]',
              priority: 60,
              getAttrs: (dom) => ({ value: dom.dataset.value }),
            },
            ...previous(ctx).parseDOM,
          ],
        })),
      )
      .use(
        mediaNodes
          .filter((node) => node.id !== 'article_reference')
          .map((node) => $view(node, () => mediaView(store))),
      )
      .use(
        imageSchema.extendSchema((previous) => (ctx) => ({
          ...previous(ctx),
          parseMarkdown: {
            ...previous(ctx).parseMarkdown,
            runner: (state, node, type) =>
              state.addNode(type, {
                src: node.url,
                alt: node.alt ?? '',
                title: node.title ?? '',
              }),
          },
          // ponytail: inline images show alt text; add a safe node view if the experiment needs them.
          toDOM: (node) => ['span', {}, node.attrs.alt],
        })),
      );
    editor
      .create()
      .then(() => {
        if (cancelled) {
          void editor.destroy();
        } else {
          editorRef.current = editor;
          setReady(true);
        }
        return null;
      })
      .catch((error) => {
        if (!cancelled) {
          setError(error.message);
          setMode('source');
        }
      });
    return () => {
      cancelled = true;
      editorRef.current = null;
      if (editor.status === 'Created') {
        void editor.destroy();
      }
      mount.remove();
    };
  }, [store]);

  const selectMode = (nextMode) => {
    if (nextMode === mode) {
      return;
    }
    try {
      if (nextMode === 'source') {
        setSource(editorRef.current.action(getMarkdown()));
      } else {
        editorRef.current.action(replaceAll(source));
        editorRef.current.action((ctx) => ctx.get(editorViewCtx).focus());
      }
      setMode(nextMode);
      setError('');
    } catch (error) {
      setError(error.message);
    }
  };

  return (
    <>
      <p className="text-muted">Experimental editor. Changes are not saved.</p>
      <div className={styles.toolbar} role="group" aria-label="Editor mode">
        {[
          ['visual', 'Visual'],
          ['source', 'Source'],
        ].map(([value, label]) => (
          <button
            type="button"
            key={value}
            className={`btn btn-default btn-sm ${mode === value ? 'active' : ''}`}
            aria-pressed={mode === value}
            disabled={!ready && (value === 'visual' || !error)}
            onClick={() => selectMode(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <p className="alert alert-danger">Cannot open editor: {error}. Edit the source.</p>}
      {!ready && !error && <p>Loading editor…</p>}
      <div ref={ref} hidden={mode !== 'visual'} className={`${styles.visual} ${bodyStyles.body}`} />
      {mode === 'source' && <SourceEditor value={source} onChange={setSource} />}
    </>
  );
}

export default function ExperimentalEditorPage() {
  return (
    <Layout>
      <ExperimentalEditor />
    </Layout>
  );
}
