import { EditorView } from 'codemirror';
import { HighlightStyle } from '@codemirror/language';
import { tags } from '@lezer/highlight';

export const editorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'transparent',
    border: '1px solid #ccc',
    borderRadius: '0 0 0.25rem 0.25rem',
    borderTop: 0,
    color: 'inherit',
    fontFamily: 'inherit',
    minHeight: '20rem',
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
    caretColor: 'currentColor',
    minHeight: '18.5rem',
    padding: '0.75rem',
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'currentColor',
  },
  '&.cm-editor .cm-selectionBackground': {
    backgroundColor: 'var(--cm-selection, #d9d9d9)',
  },
  '&.cm-editor.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
    backgroundColor: 'var(--cm-selection-focused, #d7d4f0)',
  },
  '.cm-gutters': {
    display: 'none',
  },
  '.cm-line': {
    padding: '0',
  },
  '.cm-scroller': {
    fontFamily: 'inherit',
    minHeight: '20rem',
    overflow: 'auto',
  },
});

export const editorHighlightStyle = HighlightStyle.define([
  { tag: tags.meta, color: 'var(--cm-meta, #404740)' },
  { tag: tags.link, textDecoration: 'underline' },
  { tag: tags.heading, textDecoration: 'underline', fontWeight: 'bold' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strong, fontWeight: 'bold' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  {
    tag: [tags.url, tags.contentSeparator, tags.labelName],
    color: 'var(--cm-url, #219)',
  },
  { tag: tags.string, color: 'var(--cm-string, #a11)' },
  { tag: tags.escape, color: 'var(--cm-escape, #e40)' },
  { tag: tags.comment, color: 'var(--cm-comment, #940)' },
]);
