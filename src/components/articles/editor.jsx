import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { Provider, useStore } from 'react-redux';
import { faEye } from '@fortawesome/free-regular-svg-icons';
import { faCode } from '@fortawesome/free-solid-svg-icons';
import { EditorView, minimalSetup } from 'codemirror';
import { keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { editorViewCtx, editorViewOptionsCtx, remarkStringifyOptionsCtx } from '@milkdown/kit/core';
import { CrepeBuilder } from '@milkdown/crepe/builder';
import { listenerCtx } from '@milkdown/kit/plugin/listener';
import { uploadConfig, uploadPlugin } from '@milkdown/kit/plugin/upload';
import { htmlSchema, imageSchema } from '@milkdown/kit/preset/commonmark';
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state';
import { closeHistory } from '@milkdown/kit/prose/history';
import { Decoration } from '@milkdown/kit/prose/view';
import { $view, getMarkdown, replaceAll } from '@milkdown/kit/utils';
import '@milkdown/kit/prose/view/style/prosemirror.css';

import ArticleBody from './body';
import { articleBreakPattern, articleMarkdownExtension } from './markdown-objects';
import { editorTheme } from './editor-theme';
import { mediaNodes, mediaSyntaxPlugin } from './milkdown-media';
import { addArticleFeatures, MEDIA_ITEMS, TOP_BAR_TOOLTIPS } from './crepe-features';
import {
  getMediaInsertPos,
  insertUploaded,
  mediaNodeNames,
  useMilkdownUpload,
} from './milkdown-upload';
import { removeGalleryImage, reorderGallery } from './gallery-order';
import { Icon } from '../fontawesome-icons';
import { UploadProgress } from '../uploader/progress';
import { getVideoId, getVideoType, T_YOUTUBE_VIDEO } from '../link-preview/video';
import styles from './editor.module.scss';
import bodyStyles from './view.module.scss';

function MediaBlock({ source, references, controls, onChange, onRemoveImage }) {
  const [editing, setEditing] = useState(false);
  const onReorderGallery = useCallback(
    (from, order) => onChange(reorderGallery(source, from, order), true),
    [source, onChange],
  );
  return (
    <>
      <ArticleBody
        source={`${source}\n\n${references}`}
        onReorderGallery={onReorderGallery}
        onRemoveImage={onRemoveImage}
        maxImageHeight={400}
      />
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
    preview.draggable = true;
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
            onRemoveImage={(from) => {
              const position = getPos();
              if (typeof position !== 'number') {
                return;
              }
              const transaction = view.state.tr;
              if (node.type.name === 'article_image') {
                transaction.delete(position, position + node.nodeSize);
              } else if (node.type.name === 'article_gallery') {
                transaction.setNodeMarkup(position, undefined, {
                  ...node.attrs,
                  source: removeGalleryImage(node.attrs.source, from),
                });
              } else {
                return;
              }
              view.dispatch(closeHistory(transaction).scrollIntoView());
              view.focus();
            }}
            onChange={(source, isolateHistory = false) => {
              const position = getPos();
              if (typeof position === 'number') {
                const transaction = view.state.tr.setNodeMarkup(position, undefined, {
                  ...node.attrs,
                  source,
                });
                view.dispatch(isolateHistory ? closeHistory(transaction) : transaction);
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
      stopEvent: (event) => {
        if (event.type.startsWith('drag') || event.type === 'drop') {
          // Gallery sorting owns its item drags; ProseMirror moves whole media blocks.
          if (
            event.target.closest('[data-gallery-item], button') ||
            controls.contains(event.target)
          ) {
            return true;
          }
          if (event.type === 'dragstart' && preview.contains(event.target)) {
            const position = getPos();
            if (typeof position === 'number') {
              view.dispatch(
                closeHistory(
                  view.state.tr.setSelection(NodeSelection.create(view.state.doc, position)),
                ),
              );
            }
          }
          return false;
        }
        return preview.contains(event.target) || controls.contains(event.target);
      },
      ignoreMutation: (mutation) =>
        mutation.type !== 'selection' && !contentDOM.contains(mutation.target),
      destroy: () => queueMicrotask(() => root.unmount()),
    };
  };
}

function insertInSource(view, snippet) {
  if (!view) {
    return;
  }
  const { from, to } = view.state.selection.main;
  const { doc } = view.state;
  const before = from > 0 && doc.sliceString(from - 1, from) !== '\n' ? '\n\n' : '';
  const after = to < doc.length && doc.sliceString(to, to + 1) !== '\n' ? '\n\n' : '';
  const text = `${before}${snippet}${after}`;
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + text.length },
    scrollIntoView: true,
  });
  view.focus();
}

function SourceEditor({ value, onChange, viewRef }) {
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
    viewRef.current = view;
    return () => {
      viewRef.current = null;
      view.destroy();
    };
    // The source view owns its document until the mode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref} />;
}

// `value` is the initial Markdown only: the editor is uncontrolled.
export default function ArticleEditor({ label, value, onChange, onUploadingChange }) {
  const store = useStore();
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const ref = useRef(null);
  const editorRef = useRef(null);
  const sourceViewRef = useRef(null);
  const [topBarSlots, setTopBarSlots] = useState({ mode: null, help: null });
  const [initialValue] = useState(value);
  const [source, setSource] = useState(value);
  const [mode, setMode] = useState('visual');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef(null);
  const [mediaUrls, setMediaUrls] = useState('');
  const [insertError, setInsertError] = useState('');
  const fileInputRef = useRef(null);
  const galleryPicker = useRef(false);
  const { uploader, uploadImages, uploadImagesMarkdown, isUploading, uploadProgressProps } =
    useMilkdownUpload();

  const openMediaForm = useCallback((type) => {
    if (type === 'embed') {
      setMediaUrls('');
      setInsertError('');
      dialogRef.current.showModal();
    } else {
      galleryPicker.current = type === 'gallery';
      fileInputRef.current.multiple = galleryPicker.current;
      fileInputRef.current.click();
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const mount = document.createElement('div');
    ref.current.appendChild(mount);
    // Crepe's top bar handles pointerdown only; native keyboard activation emits click.
    mount.addEventListener('click', (event) => {
      if (event.detail === 0 && !event.target.closest('.article-mode-slot')) {
        event.target
          .closest('.milkdown-top-bar button')
          ?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      }
    });
    const crepe = new CrepeBuilder({ root: mount, defaultValue: initialValue });
    addArticleFeatures(crepe, openMediaForm);
    const editor = crepe.editor
      .config((ctx) => {
        ctx.get(listenerCtx).markdownUpdated((_ctx, markdown) => onChangeRef.current?.(markdown));
        ctx.update(uploadConfig.key, (options) => ({
          ...options,
          uploader,
          enableHtmlFileUploader: true,
          getInsertPos: (event, ctx, position) =>
            getMediaInsertPos(ctx.get(editorViewCtx).state.doc, position),
          uploadWidgetFactory: (position, spec) => {
            const placeholder = document.createElement('span');
            placeholder.className = styles.uploadPlaceholder;
            placeholder.setAttribute('role', 'status');
            const spinner = document.createElement('span');
            spinner.className = styles.uploadSpinner;
            spinner.setAttribute('aria-hidden', 'true');
            placeholder.append(spinner, ' Uploading image…');
            return Decoration.widget(position, placeholder, spec);
          },
        }));
        ctx.update(editorViewOptionsCtx, (options) => ({
          ...options,
          attributes: { 'aria-label': 'Visual Markdown' },
          // File pastes take precedence over Crepe's HTML clipboard handler.
          handlePaste: (view, event, slice) =>
            Array.from(event.clipboardData?.files ?? []).some((file) =>
              file.type.startsWith('image/'),
            ) && uploadPlugin.key().get(view.state).props.handlePaste(view, event, slice),
          handleKeyDown: (view, event) => {
            const { $from, $to } = view.state.selection;
            if (
              event.key !== 'Enter' ||
              !$from.sameParent($to) ||
              !mediaNodeNames.has($from.parent.type.name)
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
        }));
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
          // Crepe's top bar renders plain <button>s without title attributes or row wrappers;
          // copy tooltips from our markers and mark the media divider so it breaks onto a second row.
          for (const marker of mount.querySelectorAll('.milkdown-top-bar [data-top-bar-title]')) {
            marker.closest('button')?.setAttribute('title', marker.dataset.topBarTitle);
          }
          mount
            .querySelector('.milkdown-top-bar .top-bar-heading-button')
            ?.setAttribute('title', 'Text style');
          const firstMediaButton = mount
            .querySelector('.milkdown-top-bar .article-media-btn')
            ?.closest('button');
          if (firstMediaButton) {
            const mediaBreak = firstMediaButton.previousElementSibling;
            mediaBreak?.classList.add('article-media-break');
            const modeSlot = document.createElement('span');
            modeSlot.className = 'article-mode-slot';
            mediaBreak?.before(modeSlot);
            const labelEl = document.createElement('span');
            labelEl.className = 'article-media-label';
            labelEl.textContent = 'Insert:';
            firstMediaButton.before(labelEl);
            const helpSlot = document.createElement('span');
            helpSlot.className = 'article-help-slot';
            firstMediaButton.parentElement?.append(helpSlot);
            setTopBarSlots({ mode: modeSlot, help: helpSlot });
          }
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
      setTopBarSlots({ mode: null, help: null });
      if (editor.status === 'Created') {
        void editor.destroy();
      }
      mount.remove();
    };
  }, [store, uploader, initialValue, openMediaForm]);

  useEffect(() => onUploadingChange?.(isUploading), [isUploading, onUploadingChange]);

  const onSourceChange = useCallback((text) => {
    setSource(text);
    onChangeRef.current?.(text);
  }, []);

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

  const pickFiles = (event) => {
    const input = event.target;
    const files = Array.from(input.files);
    // Allow choosing the same file again.
    input.value = '';
    if (files.length > 0) {
      const gallery = galleryPicker.current;
      if (mode === 'source') {
        void uploadImagesMarkdown(files, { gallery }).then((uploaded) => {
          if (uploaded) {
            insertInSource(sourceViewRef.current, uploaded.markdown);
          }
          return null;
        });
      } else {
        editorRef.current?.action((ctx) =>
          insertUploaded(ctx, (schema) => uploadImages(files, schema, { gallery })),
        );
      }
    }
  };

  const insertMedia = (event) => {
    event.preventDefault();
    // Submit events bubble through portals to the article form.
    event.stopPropagation();
    const url = mediaUrls.trim();
    if (!(getVideoType(url) === T_YOUTUBE_VIDEO && getVideoId(url))) {
      setInsertError('Enter a YouTube video URL.');
      return;
    }
    const embedSource = `<Embed>${new URL(url).href}</Embed>`;
    if (mode === 'source') {
      insertInSource(sourceViewRef.current, embedSource);
    } else {
      editorRef.current.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const node = view.state.schema.nodes.article_embed.create({ source: embedSource });
        const tr = view.state.tr;
        const { from } = view.state.selection;
        const position = getMediaInsertPos(view.state.doc, from);
        if (position !== from) {
          tr.insert(position, node);
          tr.setSelection(TextSelection.create(tr.doc, position + 1));
        } else {
          tr.replaceSelectionWith(node);
        }
        view.dispatch(tr.scrollIntoView());
      });
    }
    dialogRef.current.close();
  };

  // The modal dialog moves focus away; the editor keeps its selection in state.
  const focusEditor = () =>
    mode === 'source'
      ? sourceViewRef.current?.focus()
      : editorRef.current?.action((ctx) => ctx.get(editorViewCtx).focus());

  return (
    <>
      {label && <label className={styles.label}>{label}</label>}
      <input
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        ref={fileInputRef}
        onChange={pickFiles}
        aria-label="Choose images"
      />
      {createPortal(
        <dialog
          ref={dialogRef}
          className={styles.insertMedia}
          aria-labelledby="article-media-title"
          onClose={focusEditor}
        >
          <form onSubmit={insertMedia}>
            <h4 id="article-media-title">Embed a YouTube video</h4>
            <label htmlFor="article-media-url">YouTube video URL</label>
            <input
              id="article-media-url"
              type="url"
              className="form-control"
              value={mediaUrls}
              onChange={(event) => setMediaUrls(event.target.value)}
              aria-describedby="article-media-url-hint"
              required
            />
            <p id="article-media-url-hint" className="help-block">
              Only YouTube links are supported, e.g. https://www.youtube.com/watch?v=… or
              https://youtu.be/…
            </p>
            {insertError && <p role="alert">{insertError}</p>}
            <button type="submit" className="btn btn-default btn-sm">
              Insert
            </button>{' '}
            <button
              type="button"
              className="btn btn-default btn-sm"
              onClick={() => dialogRef.current.close()}
            >
              Cancel
            </button>
          </form>
        </dialog>,
        document.body,
      )}
      {error && <p className="alert alert-danger">Cannot open editor: {error}. Edit the source.</p>}
      {!ready && !error && <p>Loading editor…</p>}
      <div ref={ref} hidden={mode !== 'visual'} className={`${styles.visual} ${bodyStyles.body}`} />
      {mode === 'visual' &&
        topBarSlots.mode &&
        createPortal(
          <button
            type="button"
            className={`top-bar-item ${styles.modeButton}`}
            disabled={isUploading}
            title="Switch to Markdown source"
            onClick={() => selectMode('source')}
          >
            <Icon icon={faCode} /> Source
          </button>,
          topBarSlots.mode,
        )}
      {mode === 'visual' &&
        topBarSlots.help &&
        createPortal(
          /* A new tab keeps the unsaved article */
          <a className={styles.help} href="/articles/help" target="_blank" rel="noopener">
            Syntax help
          </a>,
          topBarSlots.help,
        )}
      <UploadProgress {...uploadProgressProps} allowRetry={false} />
      {mode === 'source' && (
        <div className={styles.source}>
          <div className={styles.sourceBar}>
            <span className={styles.sourceBarLabel}>Insert:</span>
            {MEDIA_ITEMS.map(([type, text, icon]) => (
              <button
                type="button"
                key={type}
                className={styles.sourceBarButton}
                disabled={isUploading}
                title={TOP_BAR_TOOLTIPS[type]}
                onClick={() => openMediaForm(type)}
              >
                <Icon icon={icon} /> {text}
              </button>
            ))}
            <div className={styles.sourceBarRight}>
              {/* A new tab keeps the unsaved article */}
              <a className={styles.help} href="/articles/help" target="_blank" rel="noopener">
                Syntax help
              </a>
              <button
                type="button"
                className={`${styles.sourceBarButton} ${styles.modeButton}`}
                disabled={isUploading || !ready}
                title="Switch to visual editor"
                onClick={() => selectMode('visual')}
              >
                <Icon icon={faEye} /> Visual
              </button>
            </div>
          </div>
          <SourceEditor value={source} onChange={onSourceChange} viewRef={sourceViewRef} />
        </div>
      )}
      <span className={styles.hint}>
        {mode === 'visual'
          ? 'The first line becomes the article title. You can paste or drop images directly into the text.'
          : 'Start the first line with # for the article title. Markdown and FreeFeed media tags are supported.'}
      </span>
    </>
  );
}
