import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { Provider, useStore } from 'react-redux';
import { faEye } from '@fortawesome/free-regular-svg-icons';
import { faCode } from '@fortawesome/free-solid-svg-icons';
import { EditorView, minimalSetup } from 'codemirror';
import { keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { syntaxHighlighting } from '@codemirror/language';
import { editorViewCtx, editorViewOptionsCtx, remarkStringifyOptionsCtx } from '@milkdown/kit/core';
import { CrepeBuilder } from '@milkdown/crepe/builder';
import { listenerCtx } from '@milkdown/kit/plugin/listener';
import { uploadConfig, uploadPlugin } from '@milkdown/kit/plugin/upload';
import { htmlSchema, imageSchema } from '@milkdown/kit/preset/commonmark';
import { lift, setBlockType } from '@milkdown/kit/prose/commands';
import { Fragment, Slice } from '@milkdown/kit/prose/model';
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state';
import { closeHistory } from '@milkdown/kit/prose/history';
import { Decoration } from '@milkdown/kit/prose/view';
import { $view, getMarkdown, replaceAll } from '@milkdown/kit/utils';
import '@milkdown/kit/prose/view/style/prosemirror.css';

import ArticleBody from './body';
import { articleBreakPattern, articleMarkdownExtension } from './markdown-objects';
import { editorHighlightStyle, editorTheme } from './editor-theme';
import { toSourcePosition, toVisualPosition } from './editor-position';
import { mediaNodes, mediaSyntaxPlugin, verseNode } from './milkdown-media';
import {
  addArticleFeatures,
  HEADING_SHORTCUT_KEYS,
  MEDIA_ITEMS,
  TOP_BAR_TOOLTIPS,
} from './crepe-features';
import { matchesShortcut, shortcutTitle } from './editor-shortcuts';
import { moveListItem } from './move-list-item';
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

// Block-level input rules from @milkdown/preset-commonmark and @milkdown/preset-gfm.
const verseBlockInputRulePatterns = [
  /^\s*>\s$/, // blockquote
  /^\s*[-+*]\s$/, // bullet list
  /^\s*\d+\.\s$/, // ordered list
  /^```[a-z]*[\s\n]$/, // code block
  /^#+\s$/, // heading
  /^(?:---|___\s|\*\*\*\s)$/, // horizontal rule
  /^\|\d+[xX]\d+\|\s$/, // table
  /^\[[\sx]]\s$/, // task list item
];

function handleQuoteBackspace(view, event) {
  if (view.composing || event.keyCode === 229) {
    return false;
  }
  const { selection } = view.state;
  const { $from } = selection;
  if (
    !selection.empty ||
    $from.depth < 2 ||
    $from.parentOffset !== 0 ||
    $from.parent.type.name !== 'paragraph' ||
    $from.node(-1).type.name !== 'blockquote'
  ) {
    return false;
  }
  return lift(view.state, view.dispatch);
}

function isParagraphRange(doc, startIndex, endIndex, paragraphType) {
  for (let i = startIndex; i <= endIndex; i++) {
    if (doc.child(i).type !== paragraphType) {
      return false;
    }
  }
  return true;
}

// Chromium gets stuck moving ArrowUp off a blank line between consecutive <br>s.
function handleVerseArrowUp(view, event) {
  if (!view.state.selection.empty && !event.shiftKey) {
    return false;
  }
  const { $head } = view.state.selection;
  if (
    $head.parent.type.name !== 'article_verse' ||
    $head.nodeBefore?.type.name !== 'hardbreak' ||
    ($head.nodeAfter?.type.name !== 'hardbreak' && $head.parentOffset !== $head.parent.content.size)
  ) {
    return false;
  }
  const prevLineEnd = $head.parentOffset - $head.nodeBefore.nodeSize;
  let prevLineStart = 0;
  $head.parent.forEach((child, offset) => {
    const end = offset + child.nodeSize;
    if (child.type.name === 'hardbreak' && end <= prevLineEnd) {
      prevLineStart = end;
    }
  });
  const targetPos = $head.start() + prevLineStart;
  const selection = event.shiftKey
    ? TextSelection.create(view.state.doc, view.state.selection.anchor, targetPos)
    : TextSelection.create(view.state.doc, targetPos);
  view.dispatch(view.state.tr.setSelection(selection).scrollIntoView());
  return true;
}

function MediaBlock({
  source,
  references,
  controls,
  onChange,
  onRemoveImage,
  onRemoveNode,
  onDraftBlankChange,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null);
  useEffect(() => {
    setDraft(null);
    onDraftBlankChange?.(false);
  }, [source, onDraftBlankChange]);
  const onReorderGallery = useCallback(
    (from, order) => onChange(reorderGallery(source, from, order), true),
    [source, onChange],
  );
  return (
    <>
      <ArticleBody
        source={`${draft ?? source}\n\n${references}`}
        onReorderGallery={onReorderGallery}
        onRemoveImage={onRemoveImage}
        maxImageHeight={400}
      />
      {createPortal(
        <>
          <button
            type="button"
            className="btn btn-default btn-xs"
            onClick={() => {
              if (editing && !(draft ?? source).trim()) {
                onRemoveNode();
              } else {
                setDraft(null);
                onDraftBlankChange?.(false);
                setEditing(!editing);
              }
            }}
          >
            {editing ? 'Hide Markdown' : 'Edit Markdown'}
          </button>
          {editing && (
            <textarea
              className={`form-control ${styles.mediaSource}`}
              aria-label="Media Markdown"
              value={draft ?? source}
              rows={Math.max(3, (draft ?? source).split('\n').length)}
              onChange={(event) => {
                const next = event.target.value;
                if (next.trim()) {
                  setDraft(null);
                  onDraftBlankChange?.(false);
                  onChange(next);
                } else {
                  setDraft(next);
                  onDraftBlankChange?.(true);
                }
              }}
            />
          )}
        </>,
        controls,
      )}
    </>
  );
}

function mediaView(store, pendingRemovals) {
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
    const removeNode = () => {
      pendingRemovals.delete(removeNode);
      const position = getPos();
      if (typeof position === 'number') {
        const transaction = view.state.tr.delete(position, position + node.nodeSize);
        view.dispatch(closeHistory(transaction).scrollIntoView());
      }
    };
    const onDraftBlankChange = (blank) =>
      blank ? pendingRemovals.add(removeNode) : pendingRemovals.delete(removeNode);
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
                const source = removeGalleryImage(node.attrs.source, from);
                if (!source.trim()) {
                  transaction.delete(position, position + node.nodeSize);
                } else {
                  transaction.setNodeMarkup(position, undefined, { ...node.attrs, source });
                }
              } else {
                return;
              }
              view.dispatch(closeHistory(transaction).scrollIntoView());
              view.focus();
            }}
            onRemoveNode={() => {
              removeNode();
              view.focus();
            }}
            onDraftBlankChange={onDraftBlankChange}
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
      destroy: () => {
        pendingRemovals.delete(removeNode);
        queueMicrotask(() => root.unmount());
      },
    };
  };
}

function insertInSource(view, snippet, cursorOffset = null) {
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
    selection: {
      anchor: cursorOffset === null ? from + text.length : from + before.length + cursorOffset,
    },
    scrollIntoView: true,
  });
  view.focus();
}

function SourceEditor({ value, onChange, viewRef, initialPos, barRef }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const view = new EditorView({
      parent: ref.current,
      doc: value,
      extensions: [
        minimalSetup,
        markdown({ extensions: [articleMarkdownExtension] }),
        syntaxHighlighting(editorHighlightStyle),
        keymap.of([indentWithTab]),
        editorTheme,
        EditorView.editorAttributes.of({ class: 'cm-source-mode' }),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Markdown source' }),
        EditorView.scrollMargins.of(() => ({ top: barRef.current?.offsetHeight ?? 0 })),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChange(update.state.doc.toString());
          }
        }),
      ],
    });
    viewRef.current = view;
    if (initialPos != null) {
      const anchor = Math.max(0, Math.min(view.state.doc.length, initialPos));
      view.dispatch({
        selection: { anchor },
        effects: EditorView.scrollIntoView(anchor, { y: 'center' }),
      });
      view.focus();
    }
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
export default function ArticleEditor({
  label,
  value,
  onChange,
  onUploadingChange,
  ref: handleRef,
}) {
  const store = useStore();
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const ref = useRef(null);
  const editorRef = useRef(null);
  const pendingMediaRemovalsRef = useRef(new Set());
  const sourceViewRef = useRef(null);
  const sourceBarRef = useRef(null);
  const [target, setTarget] = useState(null);
  const [topBarSlots, setTopBarSlots] = useState({ mode: null, help: null });
  const [initialValue] = useState(value);
  const [source, setSource] = useState(value);
  const [mode, setMode] = useState('visual');
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef(null);
  const [mediaUrls, setMediaUrls] = useState('');
  const [insertError, setInsertError] = useState('');
  const fileInputRef = useRef(null);
  const galleryPicker = useRef(false);
  const { uploader, uploadImages, uploadImagesMarkdown, isUploading, uploadProgressProps } =
    useMilkdownUpload();

  const flushPendingMediaRemovals = useCallback(() => {
    for (const removeNode of [...pendingMediaRemovalsRef.current]) {
      removeNode();
    }
  }, []);

  useImperativeHandle(
    handleRef,
    () => ({
      flush: () => {
        if (modeRef.current === 'visual' && editorRef.current?.status === 'Created') {
          flushPendingMediaRemovals();
          editorRef.current.action((ctx) => ctx.get(listenerCtx).flush());
        }
      },
    }),
    [flushPendingMediaRemovals],
  );

  const openMediaForm = useCallback((type) => {
    if (type === 'verse') {
      if (modeRef.current === 'source') {
        const view = sourceViewRef.current;
        const { from, to } = view ? view.state.selection.main : { from: 0, to: 0 };
        const selected = view && from < to ? view.state.doc.sliceString(from, to) : '';
        insertInSource(
          view,
          `<Verse>\n${selected}\n</Verse>`,
          '<Verse>\n'.length + selected.length,
        );
      } else {
        editorRef.current?.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          const { state } = view;
          const { $from, $to } = state.selection;
          const { article_verse: verseType, paragraph: paragraphType } = state.schema.nodes;
          if ($from.sameParent($to) && $from.depth === 1 && $from.parent.type === verseType) {
            setBlockType(paragraphType)(state, view.dispatch);
          } else if (
            $from.sameParent($to) &&
            $from.depth === 1 &&
            $from.parent.type === paragraphType
          ) {
            setBlockType(verseType)(state, view.dispatch);
          } else if (
            $from.depth === 1 &&
            $to.depth === 1 &&
            $from.index(0) < $to.index(0) &&
            isParagraphRange(state.doc, $from.index(0), $to.index(0), paragraphType)
          ) {
            const doc = state.doc;
            const startIndex = $from.index(0);
            const endIndex = $to.index(0);
            const fromPos = $from.before(1);
            const toPos = $to.after(1);
            const content = [];
            for (let i = startIndex; i <= endIndex; i++) {
              if (i > startIndex) {
                content.push(state.schema.nodes.hardbreak.create());
              }
              doc.child(i).content.forEach((node) => content.push(node));
            }
            const verse = verseType.create(null, Fragment.fromArray(content));
            const tr = state.tr.replaceWith(fromPos, toPos, verse);
            const newFrom = $from.pos;
            const newTo = $to.pos - (endIndex - startIndex);
            const forward = state.selection.anchor <= state.selection.head;
            tr.setSelection(
              TextSelection.create(tr.doc, forward ? newFrom : newTo, forward ? newTo : newFrom),
            );
            view.dispatch(tr.scrollIntoView());
          } else {
            const pos = $to.depth >= 1 ? $to.after(1) : $to.pos;
            const tr = state.tr.insert(pos, verseType.create());
            tr.setSelection(TextSelection.create(tr.doc, pos + 1));
            view.dispatch(tr.scrollIntoView());
          }
          view.focus();
        });
      }
    } else if (type === 'embed') {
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
    mount.addEventListener('pointerdown', (event) => {
      if (event.target.closest('.top-bar-heading-button')) {
        queueMicrotask(() => {
          for (const option of mount.querySelectorAll('.top-bar-heading-option')) {
            const text = option.textContent.trim();
            const key = HEADING_SHORTCUT_KEYS[text];
            if (key) {
              option.setAttribute('title', shortcutTitle(text, key));
            }
          }
        });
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
          handleTextInput: (view, from, to, text) => {
            if (view.composing) {
              return false;
            }
            const $from = view.state.doc.resolve(from);
            if ($from.parent.type.name !== 'article_verse') {
              return false;
            }
            // Match prosemirror-inputrules' 500-char window so block rules stay literal in verse
            // while inline mark shortcuts (*, **, ~~, `) continue to run.
            const textBefore =
              $from.parent.textBetween(
                Math.max(0, $from.parentOffset - 500),
                $from.parentOffset,
                null,
                '\uFFFC',
              ) + text;
            if (verseBlockInputRulePatterns.some((pattern) => pattern.test(textBefore))) {
              view.dispatch(view.state.tr.insertText(text, from, to).scrollIntoView());
              return true;
            }
            return false;
          },
          // File pastes take precedence over Crepe's HTML clipboard handler.
          handlePaste: (view, event, slice) => {
            if (
              Array.from(event.clipboardData?.files ?? []).some((file) =>
                file.type.startsWith('image/'),
              )
            ) {
              return uploadPlugin.key().get(view.state).props.handlePaste(view, event, slice);
            }
            const { $from, $to } = view.state.selection;
            const text = event.clipboardData?.getData('text/plain');
            if ($from.sameParent($to) && $from.parent.type.name === 'article_verse' && text) {
              const { schema } = view.state;
              const lines = text.replace(/\r\n?/g, '\n').split('\n');
              const nodes = [];
              for (const [index, line] of lines.entries()) {
                if (index > 0) {
                  nodes.push(schema.nodes.hardbreak.create());
                }
                if (line) {
                  nodes.push(schema.text(line));
                }
              }
              view.dispatch(
                view.state.tr
                  .replaceSelection(new Slice(Fragment.from(nodes), 0, 0))
                  .scrollIntoView(),
              );
              return true;
            }
            return false;
          },
          handleKeyDown: (view, event) => {
            if (matchesShortcut(event, 'Backspace')) {
              return handleQuoteBackspace(view, event);
            }
            if (matchesShortcut(event, 'move-list-up')) {
              return moveListItem(view, -1);
            }
            if (matchesShortcut(event, 'move-list-down')) {
              return moveListItem(view, 1);
            }
            if (event.key === 'ArrowUp' && !event.altKey && !event.ctrlKey && !event.metaKey) {
              return handleVerseArrowUp(view, event);
            }
            const { $from, $to } = view.state.selection;
            if (event.key !== 'Enter' || !$from.sameParent($to)) {
              return false;
            }
            const parentName = $from.parent.type.name;
            if (parentName === 'article_verse') {
              const { tr, schema } = view.state;
              if (event.ctrlKey || event.metaKey) {
                const position = $from.after();
                tr.insert(position, schema.nodes.paragraph.create());
                tr.setSelection(TextSelection.create(tr.doc, position + 1));
              } else if (
                $from.parentOffset === $from.parent.content.size &&
                $from.nodeBefore?.type.name === 'hardbreak'
              ) {
                // Double Enter at the end of a verse removes the trailing break and exits.
                tr.delete($from.pos - $from.nodeBefore.nodeSize, $from.pos);
                const position = tr.mapping.map($from.after());
                tr.insert(position, schema.nodes.paragraph.create());
                tr.setSelection(TextSelection.create(tr.doc, position + 1));
              } else {
                tr.replaceSelectionWith(schema.nodes.hardbreak.create(), false);
              }
              view.dispatch(tr.scrollIntoView());
              return true;
            }
            if (!mediaNodeNames.has(parentName)) {
              return false;
            }
            const tr = view.state.tr;
            if (event.shiftKey && parentName !== 'article_image') {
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
            articleVerse: (node, parent, state, info) => {
              const children = node.children ?? [];
              if (children.length === 0) {
                return '<Verse>\n</Verse>';
              }
              const lines = [[]];
              for (const child of children) {
                if (child.type === 'break') {
                  lines.push([]);
                } else {
                  lines[lines.length - 1].push(child);
                }
              }
              const exitParagraph = state.enter('paragraph');
              const exitPhrasing = state.enter('phrasing');
              const serialized = lines.map((line) => {
                if (line.length === 0) {
                  return '';
                }
                let leading = '';
                let trailing = '';
                let rest = line;
                if (line[0].type === 'text') {
                  const match = /^[\t ]+/.exec(line[0].value);
                  if (match) {
                    leading = match[0];
                    const remainder = line[0].value.slice(leading.length);
                    rest = remainder
                      ? [{ ...line[0], value: remainder }, ...line.slice(1)]
                      : line.slice(1);
                  }
                }
                const last = rest.at(-1);
                if (last?.type === 'text') {
                  const match = /[\t ]+$/.exec(last.value);
                  if (match) {
                    trailing = match[0];
                    const remainder = last.value.slice(0, -trailing.length);
                    rest = remainder
                      ? [...rest.slice(0, -1), { ...last, value: remainder }]
                      : rest.slice(0, -1);
                  }
                }
                if (rest.length === 0) {
                  return leading + trailing;
                }
                // Non-newline `before` prevents block-prefix escaping (-, 1., >, #)
                // while the phrasing stack keeps inline escapes (*, _, ~, `) intact.
                return (
                  leading +
                  state.containerPhrasing(
                    { type: 'paragraph', children: rest },
                    { ...info, before: ' ', after: '\n' },
                  ) +
                  trailing
                );
              });
              exitPhrasing();
              exitParagraph();
              return `<Verse>\n${serialized.join('\n')}\n</Verse>`;
            },
          },
        }));
      })
      .use(mediaSyntaxPlugin)
      .use(mediaNodes)
      .use(verseNode)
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
          .map((node) => $view(node, () => mediaView(store, pendingMediaRemovalsRef.current))),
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

  useLayoutEffect(() => {
    if (mode !== 'visual' || target?.mode !== 'visual') {
      return;
    }
    const { pos } = target;
    setTarget(null);
    editorRef.current?.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      const { doc } = view.state;
      const clamped = Math.max(0, Math.min(doc.content.size, pos));
      const tr = view.state.tr.setSelection(TextSelection.near(doc.resolve(clamped)));
      view.dispatch(tr.setMeta('addToHistory', false));
      view.focus();
      const coords = view.coordsAtPos(view.state.selection.head);
      const win = view.dom.ownerDocument.defaultView;
      if (win && coords.bottom > coords.top) {
        win.scrollBy(0, coords.top - win.innerHeight / 2);
      }
    });
  }, [mode, target]);

  const selectMode = (nextMode) => {
    if (nextMode === mode) {
      return;
    }
    try {
      if (nextMode === 'source') {
        flushPendingMediaRemovals();
        const next = editorRef.current.action((ctx) => {
          ctx.get(listenerCtx).flush();
          const markdown = getMarkdown()(ctx);
          const head = ctx.get(editorViewCtx).state.selection.head;
          return { markdown, pos: toSourcePosition(ctx, markdown, head) };
        });
        setSource(next.markdown);
        setTarget({ mode: 'source', pos: next.pos });
      } else {
        const sourceView = sourceViewRef.current;
        const markdown = sourceView ? sourceView.state.doc.toString() : source;
        const offset = sourceView ? sourceView.state.selection.main.head : 0;
        const pos = editorRef.current.action((ctx) => {
          replaceAll(markdown)(ctx);
          return toVisualPosition(ctx, markdown, offset);
        });
        setTarget({ mode: 'visual', pos });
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

  const onWrapperKeyDown = (event) => {
    if (event.defaultPrevented || event.nativeEvent?.isComposing) {
      return;
    }
    if (matchesShortcut(event, 'help')) {
      event.preventDefault();
      window.open('/articles/help', '_blank', 'noopener');
      return;
    }
    if (event.target.closest('input, textarea, select')) {
      return;
    }
    if (matchesShortcut(event, 'mode')) {
      event.preventDefault();
      if (!isUploading && ready) {
        selectMode(mode === 'visual' ? 'source' : 'visual');
      }
      return;
    }
    for (const [type] of MEDIA_ITEMS) {
      if (matchesShortcut(event, type)) {
        event.preventDefault();
        if (!isUploading) {
          openMediaForm(type);
        }
        return;
      }
    }
  };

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
      <div onKeyDown={onWrapperKeyDown} style={{ display: 'contents' }}>
        <div
          ref={ref}
          hidden={mode !== 'visual'}
          className={`${styles.visual} ${bodyStyles.body}`}
        />
        {mode === 'visual' &&
          topBarSlots.mode &&
          createPortal(
            <button
              type="button"
              className={`top-bar-item ${styles.modeButton}`}
              disabled={isUploading}
              title={shortcutTitle('Switch to Markdown source', 'mode')}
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
            <a
              className={styles.help}
              href="/articles/help"
              target="_blank"
              rel="noopener"
              title={shortcutTitle('Syntax help', 'help')}
            >
              Syntax help
            </a>,
            topBarSlots.help,
          )}
        <UploadProgress {...uploadProgressProps} allowRetry={false} />
        {mode === 'source' && (
          <div className={styles.source}>
            <div className={styles.sourceBar} ref={sourceBarRef}>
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
                <a
                  className={styles.help}
                  href="/articles/help"
                  target="_blank"
                  rel="noopener"
                  title={shortcutTitle('Syntax help', 'help')}
                >
                  Syntax help
                </a>
                <button
                  type="button"
                  className={`${styles.sourceBarButton} ${styles.modeButton}`}
                  disabled={isUploading || !ready}
                  title={shortcutTitle('Switch to visual editor', 'mode')}
                  onClick={() => selectMode('visual')}
                >
                  <Icon icon={faEye} /> Visual
                </button>
              </div>
            </div>
            <SourceEditor
              value={source}
              onChange={onSourceChange}
              viewRef={sourceViewRef}
              barRef={sourceBarRef}
              initialPos={target?.mode === 'source' ? target.pos : null}
            />
          </div>
        )}
      </div>
      <span className={styles.hint}>
        {mode === 'visual'
          ? 'The first line becomes the article title. You can paste or drop images directly into the text.'
          : 'Start the first line with # for the article title. Markdown and FreeFeed media tags are supported.'}
      </span>
    </>
  );
}
