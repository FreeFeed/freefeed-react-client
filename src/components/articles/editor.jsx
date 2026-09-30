import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { indentWithTab } from '@codemirror/commands';
import { syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { Compartment, Facet } from '@codemirror/state';
import { Decoration, keymap, ViewPlugin, WidgetType } from '@codemirror/view';
import { EditorView, minimalSetup } from 'codemirror';
import { useCallback, useEffect, useRef, useState } from 'react';
import { mentions } from 'social-text-tokenizer';

import { attachmentPreviewUrl } from '../../services/api';
import { getDefaultAspectRatio } from '../link-preview/video';
import { useFile } from '../smart-textarea';
import { freefeedAttachmentId } from '../media-links/helpers';
import { UploadProgress } from '../uploader/progress';
import { useUploader } from '../uploader/uploader';
import styles from './editor.module.scss';
import { editorTheme, markdownHighlightStyle } from './editor-theme';
import { useArticleImagePreviews } from './image-previews';
import { articleMarkdownExtension, parseArticleObjects } from './markdown-objects';
import { renderArticleGallery } from './body';

const imagePreviews = Facet.define({ combine: (values) => values[0] });

const hiddenMarkup = Decoration.replace({});
const visibleMarkup = Decoration.mark({ class: 'cm-markup' });
const visibleListMarkup = Decoration.mark({ class: 'cm-list-marker cm-markup' });
const orderedListMarker = Decoration.mark({ class: 'cm-list-marker' });
const listIndent = Decoration.mark({ class: 'cm-list-indent' });
const visibleQuoteMarkup = Decoration.mark({ class: 'cm-markup cm-quote-marker' });

class BulletListMarker extends WidgetType {
  toDOM() {
    const marker = document.createElement('span');
    marker.className = 'cm-list-bullet cm-list-marker';
    marker.textContent = '\u2022 ';
    return marker;
  }

  ignoreEvent() {
    return false;
  }
}

class HorizontalRuleWidget extends WidgetType {
  constructor(from) {
    super();
    this.from = from;
  }

  eq(other) {
    return other.from === this.from;
  }

  toDOM(view) {
    const separator = document.createElement('hr');
    separator.className = 'cm-horizontal-rule';
    separator.addEventListener('mousedown', (event) => {
      event.preventDefault();
      view.focus();
      view.dispatch({ selection: { anchor: this.from + 1 }, scrollIntoView: true });
    });
    return separator;
  }
}

class ImageUploadWidget extends WidgetType {
  constructor(uploadId) {
    super();
    this.uploadId = uploadId;
  }

  eq(other) {
    return other.uploadId === this.uploadId;
  }

  toDOM() {
    const placeholder = document.createElement('span');
    placeholder.className = 'cm-image-upload';
    placeholder.setAttribute('role', 'status');

    const spinner = document.createElement('span');
    spinner.className = 'cm-image-upload-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    placeholder.append(spinner, 'Uploading image…');
    return placeholder;
  }
}

class ImageUploadsPlugin {
  constructor() {
    this.ranges = new Map();
    this.decorations = Decoration.none;
  }

  update(update) {
    if (update.docChanged) {
      for (const [uploadId, range] of this.ranges) {
        const collapsed = range.from === range.to;
        this.ranges.set(uploadId, {
          ...range,
          from: update.changes.mapPos(range.from, -1),
          to: update.changes.mapPos(range.to, collapsed ? -1 : 1),
        });
      }
      this.refreshDecorations();
    }
  }

  add(view, uploadIds, range) {
    this.ranges.set(uploadIds[0], {
      ...range,
      uploads: new Map(uploadIds.map((id) => [id, null])),
    });
    this.refreshDecorations();
    view.dispatch({});
  }

  finish(view, uploadId, attachment = false) {
    const entry = [...this.ranges].find(([, range]) => range.uploads.has(uploadId));
    if (!entry) {
      return;
    }
    const [id, range] = entry;
    range.uploads.set(uploadId, attachment);
    const attachments = [...range.uploads.values()];
    if (attachments.includes(null)) {
      return;
    }
    this.ranges.delete(id);
    this.refreshDecorations();
    insertUploadedImages(view, attachments.filter(Boolean), range, range.uploads.size > 1);
    view.dispatch({});
  }

  refreshDecorations() {
    this.decorations = Decoration.set(
      [...this.ranges].map(([uploadId, range]) =>
        Decoration.widget({ widget: new ImageUploadWidget(uploadId), side: 1 }).range(range.from),
      ),
      true,
    );
  }
}

const imageUploads = ViewPlugin.fromClass(ImageUploadsPlugin, {
  decorations: (value) => value.decorations,
});

const listBullet = Decoration.replace({ widget: new BulletListMarker() });
const bareLink = Decoration.mark({ class: 'cm-bare-link' });
const hiddenCaptionLine = Decoration.line({ class: 'cm-image-caption-source' });
const hiddenTableLine = Decoration.line({ class: 'cm-table-hidden-line' });
const hiddenEmbedLine = Decoration.line({ class: 'cm-embed-hidden-line' });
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

function insertHorizontalRule(view) {
  view.focus();
  const { from, to } = view.state.selection.main;
  const beforeText = view.state.doc.sliceString(0, from);
  const afterText = view.state.doc.sliceString(to);
  const before =
    from === 0 || beforeText.endsWith('\n\n') ? '' : beforeText.endsWith('\n') ? '\n' : '\n\n';
  const after =
    to === view.state.doc.length
      ? '\n'
      : afterText.startsWith('\n\n')
        ? ''
        : afterText.startsWith('\n')
          ? '\n'
          : '\n\n';
  const insert = `${before}---${after}`;
  const ruleEnd = from + before.length + 3;

  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: ruleEnd + (after || afterText.startsWith('\n') ? 1 : 0) },
    scrollIntoView: true,
  });
}

function insertTable(view) {
  view.focus();
  const { from, to } = view.state.selection.main;
  const beforeText = view.state.doc.sliceString(0, from);
  const afterText = view.state.doc.sliceString(to);
  const before =
    from === 0 || beforeText.endsWith('\n\n') ? '' : beforeText.endsWith('\n') ? '\n' : '\n\n';
  const after =
    to === view.state.doc.length
      ? '\n'
      : afterText.startsWith('\n\n')
        ? ''
        : afterText.startsWith('\n')
          ? '\n'
          : '\n\n';
  const table = '| Header | Header |\n| --- | --- |\n| Cell | Cell |';
  const insert = `${before}${table}${after}`;
  const firstHeader = from + before.length + 2;

  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: firstHeader, head: firstHeader + 6 },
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

function insertUploadedImages(view, attachments, range, gallery) {
  if (attachments.length === 0) {
    return;
  }

  const { from, to } = range;
  const firstLine = view.state.doc.lineAt(from);
  const lastLine = view.state.doc.lineAt(to);
  const before = from === firstLine.from ? '' : '\n';
  const after = to === lastLine.to ? '\n' : '\n\n';
  const images = attachments
    .map((attachment) => {
      const alt = (attachment.fileName || 'image')
        .replace(/[\r\n]+/g, ' ')
        .replace(/([\\[\]])/g, '\\$1');
      return `![${alt}](${attachmentPreviewUrl(attachment.id, 'image')})`;
    })
    .join('\n\n');
  const insideGallery =
    gallery &&
    parseArticleObjects(view.state.doc.toString(), syntaxTree(view.state)).some(
      (object) => object.type === 'gallery' && from >= object.contentFrom && to <= object.contentTo,
    );
  const markdown = gallery && !insideGallery ? `<Gallery>\n${images}\n</Gallery>` : images;
  const keepCursor =
    view.hasFocus && view.state.selection.main.from === from && view.state.selection.main.to === to;

  view.dispatch({
    changes: { from, to, insert: `${before}${markdown}${after}` },
    selection: keepCursor ? { anchor: from + before.length + markdown.length + 1 } : undefined,
    scrollIntoView: true,
  });
}

const toolbarActions = [
  ['Heading 2', 'H₂', (view) => toggleLinePrefix(view, /^#{1,6}[\t ]+/, '## ')],
  ['Bold', <strong key="bold">B</strong>, (view) => wrapSelection(view, '**', '**', 'bold text')],
  ['Italic', <em key="italic">I</em>, (view) => wrapSelection(view, '*', '*', 'italic text')],
  [
    'Strikethrough',
    <s key="strikethrough">S</s>,
    (view) => wrapSelection(view, '~~', '~~', 'strikethrough'),
  ],
  ['Insert link', 'Link', (view) => insertLink(view, false)],
  ['Insert image', 'Image', (view) => insertLink(view, true)],
  ['Quote', '>', (view) => toggleLinePrefix(view, /^>[\t ]?/, '> ')],
  ['Bulleted list', '• List', (view) => toggleLinePrefix(view, /^[-+*][\t ]+/, '- ')],
  ['Insert table', 'Table', insertTable],
  ['Horizontal rule', '―', insertHorizontalRule],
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

  if (node.name === 'StrongEmphasis' || node.name === 'Emphasis' || node.name === 'Strikethrough') {
    const marks = node.getChildren(
      node.name === 'Strikethrough' ? 'StrikethroughMark' : 'EmphasisMark',
    );
    const tagName =
      node.name === 'StrongEmphasis' ? 'strong' : node.name === 'Emphasis' ? 'em' : 's';
    element = document.createElement(tagName);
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
  constructor(source, alt, preview, title, caption, showCaption, from) {
    super();
    this.source = source;
    this.alt = alt;
    this.preview = preview;
    this.title = title;
    this.caption = caption;
    this.showCaption = showCaption;
    this.from = from;
  }

  eq(other) {
    return (
      other.source === this.source &&
      other.preview.src === this.preview.src &&
      other.preview.width === this.preview.width &&
      other.preview.height === this.preview.height &&
      other.caption?.text === this.caption?.text &&
      other.showCaption === this.showCaption &&
      other.from === this.from
    );
  }

  toDOM(view) {
    const image = document.createElement('img');
    image.className = 'cm-markdown-image';
    image.src = this.preview.src;
    image.width = this.preview.width;
    image.height = this.preview.height;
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

class YouTubeWidget extends WidgetType {
  constructor(url, videoId, caption, showCaption, from) {
    super();
    this.url = url;
    this.videoId = videoId;
    this.caption = caption;
    this.showCaption = showCaption;
    this.from = from;
  }

  eq(other) {
    return (
      other.url === this.url &&
      other.caption?.text === this.caption?.text &&
      other.showCaption === this.showCaption &&
      other.from === this.from
    );
  }

  toDOM(view) {
    const preview = document.createElement('div');
    const image = document.createElement('img');
    const play = document.createElement('span');
    const aspectRatio = 1 / getDefaultAspectRatio(this.url);
    preview.className = 'cm-youtube-preview';
    preview.style.setProperty('--cm-youtube-aspect-ratio', aspectRatio);
    preview.setAttribute('role', 'img');
    preview.setAttribute('aria-label', 'YouTube video preview');
    image.src = `https://i.ytimg.com/vi/${encodeURIComponent(this.videoId)}/hqdefault.jpg`;
    image.alt = '';
    image.loading = 'lazy';
    play.className = 'cm-youtube-play';
    play.setAttribute('aria-hidden', 'true');
    play.textContent = '\u25B6';
    preview.append(image, play);

    let widget = preview;

    if (this.caption) {
      widget = document.createElement('figure');
      widget.className = 'cm-youtube-figure';
      widget.append(preview);

      if (this.showCaption) {
        const caption = document.createElement('figcaption');
        appendInlineRange(
          caption,
          view.state.doc,
          this.caption.paragraph,
          this.caption.from,
          this.caption.to,
        );
        widget.append(caption);
      }
    }

    widget.addEventListener('mousedown', (event) => {
      event.preventDefault();
      view.focus();
      const anchor =
        this.caption && event.target.closest('figcaption') ? this.caption.from : this.from + 1;
      view.dispatch({ selection: { anchor }, scrollIntoView: true });
    });
    return widget;
  }
}

class GalleryWidget extends WidgetType {
  constructor(source, gallery, previews, width, showCaption) {
    super();
    Object.assign(this, { source, gallery, previews, width, showCaption });
  }

  eq(other) {
    return (
      other.source === this.source &&
      other.gallery.from === this.gallery.from &&
      other.previews === this.previews &&
      other.width === this.width &&
      other.showCaption === this.showCaption
    );
  }

  toDOM(view) {
    const preview = document.createElement('div');
    preview.className = 'cm-gallery-preview';
    preview.innerHTML = renderArticleGallery(
      this.source,
      this.gallery,
      this.previews,
      this.width,
      this.showCaption,
    );
    preview.addEventListener('mousedown', (event) => {
      event.preventDefault();
      view.focus();
      const image = event.target.closest('img[data-source-from]');
      const anchor = image
        ? Number(image.dataset.sourceFrom) + 2
        : event.target.closest('figcaption') && this.gallery.caption
          ? this.gallery.caption.from
          : this.gallery.from + 1;
      view.dispatch({ selection: { anchor }, scrollIntoView: true });
    });
    preview.addEventListener('click', (event) => event.preventDefault());
    return preview;
  }
}

function tableRows(node) {
  const rows = [];

  for (let row = node.firstChild; row; row = row.nextSibling) {
    if (row.name !== 'TableHeader' && row.name !== 'TableRow') {
      continue;
    }

    rows.push({
      header: row.name === 'TableHeader',
      cells: row.getChildren('TableCell'),
    });
  }

  return rows;
}

function tableAlignments(doc, node) {
  const delimiter = node.getChild('TableDelimiter');

  if (!delimiter) {
    return [];
  }

  return doc
    .sliceString(delimiter.from, delimiter.to)
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) =>
      part.startsWith(':') && part.endsWith(':') ? 'center' : part.endsWith(':') ? 'right' : 'left',
    );
}

class TableWidget extends WidgetType {
  constructor(source, node) {
    super();
    this.source = source;
    this.node = node;
  }

  eq(other) {
    return other.source === this.source && other.node.from === this.node.from;
  }

  toDOM(view) {
    const wrapper = document.createElement('div');
    const table = document.createElement('table');
    const alignments = tableAlignments(view.state.doc, this.node);
    wrapper.className = 'cm-markdown-table-wrap';
    table.className = 'cm-markdown-table';

    for (const row of tableRows(this.node)) {
      const section = row.header
        ? table.tHead || table.createTHead()
        : table.tBodies[0] || table.createTBody();
      const tableRow = section.insertRow();

      row.cells.forEach((cell, index) => {
        const element = document.createElement(row.header ? 'th' : 'td');
        element.dataset.from = cell.from;
        element.style.textAlign = alignments[index] || 'left';
        appendInlineRange(element, view.state.doc, cell, cell.from, cell.to);
        tableRow.append(element);
      });
    }

    wrapper.append(table);
    wrapper.addEventListener('mousedown', (event) => {
      event.preventDefault();
      const cell = event.target.closest('th, td');
      view.focus();
      view.dispatch({
        selection: { anchor: Number(cell?.dataset.from ?? this.node.from + 1) },
        scrollIntoView: true,
      });
    });
    return wrapper;
  }
}

function moveTableCell(direction) {
  return (view) => {
    const { head } = view.state.selection.main;
    let node = syntaxTree(view.state).resolveInner(head, -1);

    while (node && node.name !== 'Table') {
      node = node.parent;
    }

    if (!node) {
      return false;
    }

    const cells = tableRows(node).flatMap((row) => row.cells);
    const current = cells.findIndex((cell) => head >= cell.from && head <= cell.to);
    const target = cells[current + direction];

    if (target) {
      view.dispatch({
        selection: { anchor: target.from, head: target.to },
        scrollIntoView: true,
      });
    }

    return true;
  };
}

function selectionTouches(view, from, to) {
  return (
    view.hasFocus &&
    view.state.selection.ranges.some((selection) => selection.from <= to && selection.to >= from)
  );
}

function addListDecorations(view, node, decorations) {
  const line = view.state.doc.lineAt(node.from);
  const source = view.state.doc.sliceString(node.from, line.to);
  const listPrefix = /^(?:[-+*]|\d+[.)])[\t ]+/.exec(source);

  if (!listPrefix) {
    return null;
  }

  let listDepth = 0;
  for (let parent = node.node.parent; parent; parent = parent.parent) {
    if (parent.name === 'BulletList' || parent.name === 'OrderedList') {
      listDepth++;
    }
  }

  const leadingWidth = `${Math.max(0, listDepth - 1) * 1.5}em`;
  const isBullet = /^[-+*]/.test(listPrefix[0]);
  const markerWidth = isBullet ? '1.5em' : `${listPrefix[0].length}ch`;
  decorations.push(
    Decoration.line({
      attributes: {
        class: 'cm-list-line',
        style: `--cm-list-leading-indent: ${leadingWidth}; --cm-list-indent: calc(0.5em + ${leadingWidth} + ${markerWidth}); --cm-list-hanging-indent: calc(-${leadingWidth} - ${markerWidth}); --cm-list-marker-width: ${markerWidth}`,
      },
    }).range(line.from),
  );

  if (node.from > line.from) {
    decorations.push(listIndent.range(line.from, node.from));
  }

  if (!isBullet) {
    decorations.push(orderedListMarker.range(node.from, node.from + listPrefix[0].length));
    return null;
  }

  return {
    activeDecoration: visibleListMarkup,
    inactiveDecoration: listBullet,
    markupTo: node.from + listPrefix[0].length,
  };
}

function addQuoteDecorations(view, node, decorations) {
  const line = view.state.doc.lineAt(node.from);
  const prefix = /^(?:[\t ]*>[\t ]?)+/.exec(line.text);
  const firstMarker = prefix && line.from + prefix[0].indexOf('>');

  if (!prefix || node.from !== firstMarker) {
    return null;
  }

  const depth = [...prefix[0]].filter((character) => character === '>').length;
  const indent = depth * 1.25;
  decorations.push(
    Decoration.line({
      attributes: {
        class: 'cm-quote-line',
        style: `--cm-quote-indent: ${indent}em; --cm-quote-negative-indent: -${indent}em`,
      },
    }).range(line.from),
  );

  return {
    activeDecoration: visibleQuoteMarkup,
    inactiveDecoration: hiddenMarkup,
    markupFrom: node.from,
    markupTo: line.from + prefix[0].length,
  };
}

function addTablePreviewDecoration(view, node, decorations) {
  if (selectionTouches(view, node.from, node.to)) {
    return;
  }

  const { doc } = view.state;
  const source = doc.sliceString(node.from, node.to);
  const firstLine = doc.lineAt(node.from);
  decorations.push(
    Decoration.replace({ widget: new TableWidget(source, node.node) }).range(
      node.from,
      firstLine.to,
    ),
  );

  for (let number = firstLine.number + 1; number <= doc.lineAt(node.to).number; number++) {
    const line = doc.line(number);
    decorations.push(hiddenTableLine.range(line.from));
  }
}

function addYouTubeEmbedDecorations(view, decorations, embeds) {
  const { doc } = view.state;
  for (const video of embeds) {
    const { from } = video;
    const line = doc.lineAt(from);
    const to = video.caption?.to ?? video.to;
    const isActive = selectionTouches(view, from, to);
    const caption = video.caption
      ? {
          ...video.caption,
          paragraph: syntaxTree(view.state).resolve(video.opening.from, 1).parent,
        }
      : null;
    const widget = new YouTubeWidget(video.url, video.videoId, caption, !isActive, from);
    if (isActive) {
      decorations.push(Decoration.widget({ widget, side: -1 }).range(from));
      decorations.push(visibleMarkup.range(video.opening.from, video.opening.to));
      decorations.push(bareLink.range(video.urlFrom, video.urlTo));
      decorations.push(visibleMarkup.range(video.closing.from, video.closing.to));
    } else {
      decorations.push(Decoration.replace({ widget }).range(from, line.to));
      for (let hidden = line.number + 1; hidden <= doc.lineAt(to).number; hidden++) {
        decorations.push(hiddenEmbedLine.range(doc.line(hidden).from));
      }
    }
  }
}

function addGalleryDecorations(view, decorations, galleries) {
  const { doc } = view.state;
  const { previews, width } = view.state.facet(imagePreviews);
  for (const gallery of galleries) {
    const line = doc.lineAt(gallery.from);
    const to = gallery.caption?.to ?? gallery.to;
    const isActive = selectionTouches(view, gallery.from, to);
    const widget = new GalleryWidget(doc.toString(), gallery, previews, width, !isActive);
    if (isActive) {
      decorations.push(Decoration.widget({ widget, side: -1 }).range(gallery.from));
      decorations.push(visibleMarkup.range(gallery.opening.from, gallery.opening.to));
      decorations.push(visibleMarkup.range(gallery.closing.from, gallery.closing.to));
    } else {
      decorations.push(Decoration.replace({ widget }).range(line.from, line.to));
      for (let hidden = line.number + 1; hidden <= doc.lineAt(to).number; hidden++) {
        decorations.push(hiddenEmbedLine.range(doc.line(hidden).from));
      }
    }
  }
}

function isMediaContent(node, objects) {
  return (
    node.name !== 'Document' &&
    node.name !== 'Paragraph' &&
    objects.some(({ from, to }) => node.from >= from && node.to <= to)
  );
}

function addPreviewDecoration(view, node, decorations, objects, mediaObjects) {
  if (isMediaContent(node, mediaObjects)) {
    return true;
  }
  if (node.name === 'HorizontalRule') {
    if (selectionTouches(view, node.from, node.to)) {
      decorations.push(visibleMarkup.range(node.from, node.to));
    } else {
      decorations.push(
        Decoration.replace({ widget: new HorizontalRuleWidget(node.from) }).range(
          node.from,
          node.to,
        ),
      );
    }
    return true;
  }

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
  const preview = view.state.facet(imagePreviews).previews.get(freefeedAttachmentId(sourceSrc));
  if (!preview) {
    return false;
  }

  const titleNode = node.node.getChild('LinkTitle');
  const source = view.state.doc.sliceString(node.from, node.to);
  const alt = view.state.doc.sliceString(linkMarks[0].to, linkMarks[1].from);
  const title = titleNode
    ? view.state.doc.sliceString(titleNode.from + 1, titleNode.to - 1)
    : undefined;
  const object = objects.find((object) => object.from === node.from);
  const caption = object?.caption ? { ...object.caption, paragraph: node.node.parent } : null;
  const isActive = selectionTouches(view, node.from, caption?.to ?? node.to);
  const widget = new ImageWidget(source, alt, preview, title, caption, !isActive, node.from);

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

function getMarkupDecorations(view, objects) {
  const decorations = [];
  const galleries = objects.filter(({ type }) => type === 'gallery');
  const embeds = objects.filter(
    ({ type, from, to }) =>
      type === 'embed' &&
      !galleries.some((gallery) => from >= gallery.contentFrom && to <= gallery.contentTo),
  );
  addYouTubeEmbedDecorations(view, decorations, embeds);
  addGalleryDecorations(view, decorations, galleries);
  const mediaObjects = [...embeds, ...galleries];

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        if (addPreviewDecoration(view, node, decorations, objects, mediaObjects)) {
          return false;
        }
        if (node.name === 'Table') {
          addTablePreviewDecoration(view, node, decorations);
          return false;
        }

        const inlineMarkerName =
          node.name === 'InlineCode'
            ? 'CodeMark'
            : node.name === 'Strikethrough'
              ? 'StrikethroughMark'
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
        let activeDecoration = visibleMarkup;
        let markupFrom = node.from;
        let markupTo;

        if (/^ATXHeading[1-6]$/.test(node.name)) {
          const prefix = /^#{1,6}[\t ]+/.exec(view.state.doc.sliceString(node.from, node.to));
          inactiveDecoration = hiddenMarkup;
          markupTo = prefix && node.from + prefix[0].length;
        } else if (node.name === 'ListMark') {
          const listDecorations = addListDecorations(view, node, decorations);
          if (!listDecorations) {
            return;
          }
          ({ activeDecoration, inactiveDecoration, markupTo } = listDecorations);
        } else if (node.name === 'QuoteMark') {
          const quoteDecorations = addQuoteDecorations(view, node, decorations);
          if (!quoteDecorations) {
            return;
          }
          ({ activeDecoration, inactiveDecoration, markupFrom, markupTo } = quoteDecorations);
        } else {
          return;
        }

        if (!markupTo) {
          return;
        }

        const isActive = selectionTouches(view, markupFrom, markupTo);

        if (isActive) {
          decorations.push(activeDecoration.range(markupFrom, markupTo));
        } else {
          decorations.push(inactiveDecoration.range(markupFrom, markupTo));
        }
      },
    });
  }

  return Decoration.set(decorations, true);
}

const markupVisibility = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.objects = parseArticleObjects(view.state.doc.toString(), syntaxTree(view.state));
      this.decorations = getMarkupDecorations(view, this.objects);
    }

    update(update) {
      const treeChanged = syntaxTree(update.startState) !== syntaxTree(update.state);
      if (update.docChanged || treeChanged) {
        this.objects = parseArticleObjects(update.state.doc.toString(), syntaxTree(update.state));
      }
      if (
        update.docChanged ||
        treeChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        update.focusChanged ||
        update.startState.facet(imagePreviews) !== update.state.facet(imagePreviews)
      ) {
        this.decorations = getMarkupDecorations(update.view, this.objects);
      }
    }
  },
  { decorations: (value) => value.decorations },
);

const sourceMode = EditorView.editorAttributes.of({ class: 'cm-source-mode' });
const wysiwynMode = [syntaxHighlighting(markdownHighlightStyle), markupVisibility];

export default function ArticleEditor({ value, onChange }) {
  const [mode, setMode] = useState('wysiwyn');
  const [source, setSource] = useState(value);
  const editorRef = useRef(null);
  const editorViewRef = useRef(null);
  const modeCompartmentRef = useRef(new Compartment());
  const previewsCompartmentRef = useRef(new Compartment());
  const { previews, width } = useArticleImagePreviews(source, editorRef, 400, 26);
  const initialValue = useRef(value);
  const onUploadSuccess = useCallback((attachment, uploadId) => {
    const view = editorViewRef.current;
    view?.plugin(imageUploads)?.finish(view, uploadId, attachment);
  }, []);
  const { uploadFile, uploadProgressProps } = useUploader({ onSuccess: onUploadSuccess });
  const onFile = useCallback(
    (file, event) => {
      if (!file.type.startsWith('image/')) {
        return;
      }
      const files =
        event?.type === 'drop'
          ? [...event.dataTransfer.files].filter((file) => file.type.startsWith('image/'))
          : [file];
      if (file !== files[0]) {
        return;
      }

      const view = editorViewRef.current;
      let { from, to } = view.state.selection.main;

      if (event?.type === 'drop') {
        const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (position !== null) {
          from = position;
          to = position;
        }
      }

      const uploadIds = files.map(uploadFile);
      view.plugin(imageUploads)?.add(view, uploadIds, { from, to });
    },
    [uploadFile],
  );
  const draggingOver = useFile(onFile, editorRef, true);
  const selectMode = (nextMode) => {
    if (nextMode === mode) {
      return;
    }

    setMode(nextMode);
    editorViewRef.current?.dispatch({
      effects: modeCompartmentRef.current.reconfigure(
        nextMode === 'source' ? sourceMode : wysiwynMode,
      ),
    });
  };

  useEffect(() => {
    const editor = new EditorView({
      doc: initialValue.current,
      extensions: [
        minimalSetup,
        keymap.of([{ key: 'Tab', run: moveTableCell(1), shift: moveTableCell(-1) }, indentWithTab]),
        markdown({ base: markdownLanguage, extensions: [articleMarkdownExtension] }),
        modeCompartmentRef.current.of(wysiwynMode),
        previewsCompartmentRef.current.of(imagePreviews.of({ previews: new Map(), width: 0 })),
        imageUploads,
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Body' }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            const source = update.state.doc.toString();
            setSource(source);
            onChange(source);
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

  useEffect(() => {
    editorViewRef.current?.dispatch({
      effects: previewsCompartmentRef.current.reconfigure(imagePreviews.of({ previews, width })),
    });
  }, [previews, width, onChange]);

  useEffect(() => {
    const view = editorViewRef.current;
    const plugin = view?.plugin(imageUploads);

    for (const uploadId of uploadProgressProps.uploadIds) {
      const status = uploadProgressProps.statuses[uploadId];
      if (status?.error || status?.initial) {
        plugin?.finish(view, uploadId);
      }
    }
  }, [uploadProgressProps]);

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
        <div className={`btn-group ${styles.modeSwitch}`} role="group" aria-label="Editor mode">
          {[
            ['wysiwyn', 'WYSIWYN'],
            ['source', 'Source'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`btn btn-default btn-sm ${mode === value ? 'active' : ''}`}
              aria-pressed={mode === value}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectMode(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div
        ref={editorRef}
        className={`${styles.editor} ${draggingOver ? styles.dragging : ''}`}
        data-placeholder={value ? undefined : 'Write in Markdown…'}
      />
      <UploadProgress {...uploadProgressProps} />
    </>
  );
}
