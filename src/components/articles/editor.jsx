import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { indentWithTab } from '@codemirror/commands';
import { syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { Decoration, keymap, ViewPlugin, WidgetType } from '@codemirror/view';
import { EditorView, minimalSetup } from 'codemirror';
import { useEffect, useRef } from 'react';
import { mentions } from 'social-text-tokenizer';

import styles from './editor.module.scss';
import { editorTheme, markdownHighlightStyle } from './editor-theme';

const hiddenMarkup = Decoration.replace({});
const visibleMarkup = Decoration.mark({ class: 'cm-markup' });

class BulletListMarker extends WidgetType {
  toDOM() {
    const marker = document.createElement('span');
    marker.className = 'cm-list-bullet';
    marker.textContent = '\u2022 ';
    return marker;
  }

  ignoreEvent() {
    return false;
  }
}

const listBullet = Decoration.replace({ widget: new BulletListMarker() });
const bareLink = Decoration.mark({ class: 'cm-bare-link' });
const hiddenCaptionLine = Decoration.line({ class: 'cm-image-caption-source' });
const tokenizeMentions = mentions();

function wrapSelection(view, before, after, placeholder) {
  view.focus();
  const { from, to } = view.state.selection.main;
  const selected = view.state.doc.sliceString(from, to);
  const content = selected || placeholder;

  view.dispatch({
    changes: { from, to, insert: `${before}${content}${after}` },
    selection: {
      anchor: from + before.length,
      head: from + before.length + content.length,
    },
    scrollIntoView: true,
  });
}

function insertLink(view, image) {
  view.focus();
  const { from, to } = view.state.selection.main;
  const selected = view.state.doc.sliceString(from, to);
  const prefix = image ? '![' : '[';
  const label = selected || (image ? 'alt text' : 'link text');
  const url = 'https://';
  const urlFrom = from + prefix.length + label.length + 2;

  view.dispatch({
    changes: { from, to, insert: `${prefix}${label}](${url})` },
    selection: selected
      ? { anchor: urlFrom, head: urlFrom + url.length }
      : { anchor: from + prefix.length, head: from + prefix.length + label.length },
    scrollIntoView: true,
  });
}

function toggleLinePrefix(view, pattern, prefix) {
  view.focus();
  const { from, to } = view.state.selection.main;
  const end = to > from && view.state.doc.lineAt(to).from === to ? to - 1 : to;
  const firstLine = view.state.doc.lineAt(from);
  const lastLine = view.state.doc.lineAt(end);
  const lines = [];

  for (let number = firstLine.number; number <= lastLine.number; number++) {
    lines.push(view.state.doc.line(number));
  }

  const remove = lines.every((line) => line.text.startsWith(prefix));
  const changes = lines.map((line) => {
    const match = pattern.exec(line.text);
    return {
      from: line.from,
      to: line.from + (match?.[0].length ?? 0),
      insert: remove ? '' : prefix,
    };
  });

  view.dispatch({ changes, scrollIntoView: true });
}

const toolbarActions = [
  ['Heading 2', 'H₂', (view) => toggleLinePrefix(view, /^#{1,6}[\t ]+/, '## ')],
  ['Bold', <strong key="bold">B</strong>, (view) => wrapSelection(view, '**', '**', 'bold text')],
  ['Italic', <em key="italic">I</em>, (view) => wrapSelection(view, '*', '*', 'italic text')],
  ['Insert link', 'Link', (view) => insertLink(view, false)],
  ['Insert image', 'Image', (view) => insertLink(view, true)],
  ['Bulleted list', '• List', (view) => toggleLinePrefix(view, /^[-+*][\t ]+/, '- ')],
  ['Inline code', <code key="code">Code</code>, (view) => wrapSelection(view, '`', '`', 'code')],
];

function appendText(parent, text) {
  let position = 0;

  for (const token of tokenizeMentions(text)) {
    parent.append(text.slice(position, token.offset));

    const mention = document.createElement('span');
    mention.className = 'cm-caption-mention';
    mention.textContent = token.text;
    parent.append(mention);
    position = token.offset + token.text.length;
  }

  parent.append(text.slice(position));
}

function appendInlineNode(parent, doc, node) {
  let element;
  let from = node.from;
  let to = node.to;

  if (node.name === 'StrongEmphasis' || node.name === 'Emphasis') {
    const marks = node.getChildren('EmphasisMark');
    element = document.createElement(node.name === 'StrongEmphasis' ? 'strong' : 'em');
    from = marks[0].to;
    to = marks[marks.length - 1].from;
  } else if (node.name === 'InlineCode') {
    const marks = node.getChildren('CodeMark');
    element = document.createElement('code');
    element.textContent = doc.sliceString(marks[0].to, marks[marks.length - 1].from);
    parent.append(element);
    return;
  } else if (node.name === 'Link') {
    const marks = node.getChildren('LinkMark');
    element = document.createElement('span');
    element.className = 'cm-caption-link';
    from = marks[0].to;
    to = marks[1].from;
  } else if (node.name === 'URL') {
    element = document.createElement('span');
    element.className = 'cm-caption-link';
    element.textContent = doc.sliceString(from, to);
    parent.append(element);
    return;
  } else {
    appendText(parent, doc.sliceString(from, to));
    return;
  }

  appendInlineRange(element, doc, node, from, to);
  parent.append(element);
}

function appendInlineRange(parent, doc, node, from, to) {
  let position = from;

  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.to <= from) {
      continue;
    }

    if (child.from >= to) {
      break;
    }

    appendText(parent, doc.sliceString(position, child.from));
    appendInlineNode(parent, doc, child);
    position = child.to;
  }

  appendText(parent, doc.sliceString(position, to));
}

class ImageWidget extends WidgetType {
  constructor(source, alt, src, title, caption, showCaption, from) {
    super();
    this.source = source;
    this.alt = alt;
    this.src = src;
    this.title = title;
    this.caption = caption;
    this.showCaption = showCaption;
    this.from = from;
  }

  eq(other) {
    return (
      other.source === this.source &&
      other.caption?.text === this.caption?.text &&
      other.showCaption === this.showCaption &&
      other.from === this.from
    );
  }

  toDOM(view) {
    const image = document.createElement('img');
    image.className = 'cm-markdown-image';
    image.src = this.src;
    image.alt = this.alt;
    image.title = this.title || '';
    image.setAttribute('loading', 'lazy');
    image.setAttribute('referrerpolicy', 'no-referrer');

    let preview = image;

    if (this.caption) {
      preview = document.createElement('figure');
      preview.className = 'cm-markdown-figure';
      preview.append(image);

      if (this.showCaption) {
        const caption = document.createElement('figcaption');
        appendInlineRange(
          caption,
          view.state.doc,
          this.caption.paragraph,
          this.caption.from,
          this.caption.to,
        );
        preview.append(caption);
      }
    }

    preview.addEventListener('mousedown', (event) => {
      event.preventDefault();
      view.focus();
      const anchor = event.target.closest('figcaption') ? this.caption.from : this.from + 2;
      view.dispatch({ selection: { anchor }, scrollIntoView: true });
    });
    return preview;
  }
}

function selectionTouches(view, from, to) {
  return (
    view.hasFocus &&
    view.state.selection.ranges.some((selection) => selection.from <= to && selection.to >= from)
  );
}

function getImageCaption(view, node) {
  const { doc } = view.state;
  const imageLine = doc.lineAt(node.from);

  if (
    doc.sliceString(imageLine.from, node.from).trim() ||
    doc.sliceString(node.to, imageLine.to).trim() ||
    imageLine.number === doc.lines
  ) {
    return null;
  }

  const captionLine = doc.line(imageLine.number + 1);
  const paragraph = node.node.parent;
  const text = doc.sliceString(captionLine.from, captionLine.to).trim();

  if (paragraph?.name !== 'Paragraph' || paragraph.to < captionLine.to || !text) {
    return null;
  }

  if (
    paragraph
      .getChildren('Image')
      .some((image) => image.from >= captionLine.from && image.to <= captionLine.to)
  ) {
    return null;
  }

  return { from: captionLine.from, to: captionLine.to, text, paragraph };
}

function addPreviewDecoration(view, node, decorations) {
  if (node.name === 'URL' && node.node.parent?.name === 'Paragraph') {
    decorations.push(bareLink.range(node.from, node.to));
    return true;
  }

  if (node.name !== 'Image') {
    return false;
  }

  const urlNode = node.node.getChild('URL');
  const linkMarks = node.node.getChildren('LinkMark');

  if (!urlNode || linkMarks.length < 2) {
    return false;
  }

  const rawSrc = view.state.doc.sliceString(urlNode.from, urlNode.to);
  const sourceSrc = rawSrc.startsWith('<') ? rawSrc.slice(1, -1) : rawSrc;
  let src;

  try {
    const url = new URL(sourceSrc, window.location.href);

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return false;
    }

    src = url.href;
  } catch {
    return false;
  }

  const titleNode = node.node.getChild('LinkTitle');
  const source = view.state.doc.sliceString(node.from, node.to);
  const alt = view.state.doc.sliceString(linkMarks[0].to, linkMarks[1].from);
  const title = titleNode
    ? view.state.doc.sliceString(titleNode.from + 1, titleNode.to - 1)
    : undefined;
  const caption = getImageCaption(view, node);
  const isActive = selectionTouches(view, node.from, caption?.to ?? node.to);
  const widget = new ImageWidget(source, alt, src, title, caption, !isActive, node.from);

  if (isActive) {
    decorations.push(Decoration.widget({ widget, side: -1 }).range(node.from));
  } else {
    decorations.push(Decoration.replace({ widget }).range(node.from, node.to));

    if (caption) {
      decorations.push(hiddenCaptionLine.range(caption.from));
    }
  }

  return true;
}

function getMarkupDecorations(view) {
  const decorations = [];

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        if (addPreviewDecoration(view, node, decorations)) {
          return false;
        }

        const inlineMarkerName =
          node.name === 'InlineCode'
            ? 'CodeMark'
            : node.name === 'Emphasis' || node.name === 'StrongEmphasis'
              ? 'EmphasisMark'
              : null;
        let markers = inlineMarkerName ? node.node.getChildren(inlineMarkerName) : null;

        if (node.name === 'Link') {
          const linkMarks = node.node.getChildren('LinkMark');
          markers = [linkMarks[0], { from: linkMarks[1].from, to: node.to }];
        }

        if (markers) {
          const isActive = selectionTouches(view, node.from, node.to);
          const decoration = isActive ? visibleMarkup : hiddenMarkup;

          for (const marker of markers) {
            decorations.push(decoration.range(marker.from, marker.to));
          }

          return;
        }

        let inactiveDecoration;
        let markupTo;

        if (/^ATXHeading[1-6]$/.test(node.name)) {
          const prefix = /^#{1,6}[\t ]+/.exec(view.state.doc.sliceString(node.from, node.to));
          inactiveDecoration = hiddenMarkup;
          markupTo = prefix && node.from + prefix[0].length;
        } else if (node.name === 'ListMark') {
          const line = view.state.doc.lineAt(node.from);
          const prefix = /^[-+*][\t ]+/.exec(view.state.doc.sliceString(node.from, line.to));
          inactiveDecoration = listBullet;
          markupTo = prefix && node.from + prefix[0].length;
        } else {
          return;
        }

        if (!markupTo) {
          return;
        }

        const isActive = selectionTouches(view, node.from, markupTo);

        if (isActive) {
          decorations.push(visibleMarkup.range(node.from, markupTo));
        } else {
          decorations.push(inactiveDecoration.range(node.from, markupTo));
        }
      },
    });
  }

  return Decoration.set(decorations, true);
}

const markupVisibility = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.decorations = getMarkupDecorations(view);
    }

    update(update) {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        update.focusChanged
      ) {
        this.decorations = getMarkupDecorations(update.view);
      }
    }
  },
  { decorations: (value) => value.decorations },
);

export default function ArticleEditor({ value, onChange }) {
  const editorRef = useRef(null);
  const editorViewRef = useRef(null);
  const initialValue = useRef(value);

  useEffect(() => {
    const editor = new EditorView({
      doc: initialValue.current,
      extensions: [
        minimalSetup,
        keymap.of([indentWithTab]),
        markdown({ base: markdownLanguage }),
        syntaxHighlighting(markdownHighlightStyle),
        markupVisibility,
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
    editorViewRef.current = editor;

    return () => {
      editorViewRef.current = null;
      editor.destroy();
    };
  }, [onChange]);

  return (
    <>
      <div className={styles.toolbar} role="toolbar" aria-label="Text formatting">
        {toolbarActions.map(([label, content, run]) => (
          <button
            key={label}
            type="button"
            className={`btn btn-default btn-sm ${styles.button}`}
            aria-label={label}
            title={label}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run(editorViewRef.current)}
          >
            {content}
          </button>
        ))}
      </div>
      <div
        ref={editorRef}
        className={styles.editor}
        data-placeholder={value ? undefined : 'Write in Markdown…'}
      />
    </>
  );
}
