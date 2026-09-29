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
  '.cm-bare-link': {
    textDecoration: 'underline',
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
