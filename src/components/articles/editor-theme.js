import { EditorView } from 'codemirror';

export const editorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'transparent',
    border: '1px solid #ccc',
    borderRadius: '0 0 4px 4px',
    borderTop: 0,
    color: 'inherit',
    fontFamily: 'inherit',
    minHeight: '320px',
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
    minHeight: '296px',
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
    minHeight: '320px',
    overflow: 'auto',
  },
});
