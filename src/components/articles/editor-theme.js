import { HighlightStyle } from '@codemirror/language';
import { tags as highlightTags } from '@lezer/highlight';
import { EditorView } from 'codemirror';

export const editorTheme = EditorView.theme({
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
  '&.cm-source-mode': {
    fontFamily: 'monospace',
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
  '.cm-list-line': {
    paddingLeft: 'var(--cm-list-indent)',
    textIndent: 'var(--cm-list-hanging-indent)',
  },
  '.cm-list-line + .cm-list-line': {
    paddingTop: '0.2em',
  },
  '.cm-list-marker': {
    display: 'inline-block',
    textIndent: '0',
    width: 'var(--cm-list-marker-width)',
  },
  '.cm-list-indent': {
    display: 'inline-block',
    width: 'var(--cm-list-leading-indent)',
  },
  '.cm-quote-line': {
    backgroundImage:
      'repeating-linear-gradient(to right, #d5d5d5 0, #d5d5d5 3px, transparent 3px, transparent 1.25em)',
    backgroundRepeat: 'no-repeat',
    backgroundSize: 'var(--cm-quote-indent) 100%',
    paddingLeft: 'var(--cm-quote-indent)',
  },
  '.cm-quote-marker': {
    display: 'inline-block',
    marginLeft: 'var(--cm-quote-negative-indent)',
    width: 'var(--cm-quote-indent)',
  },
  '.cm-markup': {
    color: '#6aa9d8',
  },
  '.cm-bare-link': {
    textDecoration: 'underline',
  },
  '.cm-horizontal-rule': {
    border: '0',
    borderTop: '1px solid #ccc',
    margin: '0.75em 0',
  },
  '.cm-markdown-table-wrap': {
    display: 'block',
    maxWidth: '100%',
    overflowX: 'auto',
  },
  '.cm-markdown-table': {
    borderCollapse: 'collapse',
    minWidth: '100%',
    width: 'max-content',
  },
  '.cm-markdown-table th, .cm-markdown-table td': {
    border: '1px solid #ccc',
    padding: '0.35em 0.6em',
    verticalAlign: 'top',
  },
  '.cm-table-hidden-line': {
    display: 'none',
  },
  '.cm-embed-hidden-line': {
    display: 'none',
  },
  '.cm-gallery-preview': {
    display: 'block',
    margin: '0.5em 0',
    maxWidth: '100%',
  },
  '.cm-gallery-preview > figure': {
    margin: '0',
  },
  '.cm-gallery-preview img': {
    maxHeight: '400px',
  },
  '.cm-gallery-preview code': {
    fontFamily: 'monospace',
  },
  '.cm-youtube-preview': {
    aspectRatio: 'var(--cm-youtube-aspect-ratio)',
    backgroundColor: '#000',
    display: 'block',
    margin: '0.5em auto',
    maxHeight: '400px',
    maxWidth: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  '.cm-youtube-preview img': {
    height: '100%',
    objectFit: 'cover',
    width: '100%',
  },
  '.cm-youtube-play': {
    color: '#fff',
    filter: 'drop-shadow(0 0 10px rgb(0 0 0 / 50%))',
    fontSize: '3em',
    left: '50%',
    opacity: '0.8',
    position: 'absolute',
    top: '50%',
    transform: 'translate(-50%, -50%)',
  },
  '.cm-youtube-figure': {
    margin: '0',
    textAlign: 'center',
  },
  '.cm-youtube-figure figcaption': {
    marginTop: '4px',
  },
  '.cm-youtube-figure code': {
    fontFamily: 'monospace',
  },
  '.cm-markdown-image': {
    display: 'block',
    height: 'auto',
    margin: '0 auto',
    maxHeight: '400px',
    maxWidth: '100%',
  },
  '.cm-markdown-figure': {
    margin: '0',
    textAlign: 'center',
  },
  '.cm-markdown-figure figcaption': {
    marginTop: '4px',
  },
  '.cm-markdown-figure code': {
    fontFamily: 'monospace',
  },
  '.cm-caption-link, .cm-caption-mention': {
    color: '#337ab7',
    textDecoration: 'underline',
  },
  '.cm-image-caption-source': {
    display: 'none',
  },
  '.cm-scroller': {
    fontFamily: 'inherit',
    minHeight: '240px',
    overflow: 'auto',
  },
});

export const markdownHighlightStyle = HighlightStyle.define([
  {
    tag: highlightTags.strong,
    fontWeight: '700',
  },
  {
    tag: highlightTags.emphasis,
    fontStyle: 'italic',
  },
  {
    tag: highlightTags.monospace,
    fontFamily: 'monospace',
  },
  {
    tag: highlightTags.link,
    textDecoration: 'underline',
  },
  {
    tag: highlightTags.strikethrough,
    textDecoration: 'line-through',
  },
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
