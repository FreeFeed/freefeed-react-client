import { markdown } from '@codemirror/lang-markdown';
import { syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { Decoration, ViewPlugin, WidgetType } from '@codemirror/view';
import { EditorView, minimalSetup } from 'codemirror';
import { useEffect, useRef } from 'react';

import styles from './editor.module.scss';
import { editorTheme, markdownHighlightStyle } from './editor-theme';

const hiddenHeadingPrefix = Decoration.replace({});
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

function getMarkupDecorations(view) {
  const decorations = [];

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        let hiddenMarkup;
        let prefix;

        if (/^ATXHeading[1-6]$/.test(node.name)) {
          hiddenMarkup = hiddenHeadingPrefix;
          prefix = /^#{1,6}[\t ]+/.exec(view.state.doc.sliceString(node.from, node.to));
        } else if (node.name === 'ListMark') {
          const line = view.state.doc.lineAt(node.from);
          hiddenMarkup = listBullet;
          prefix = /^[-+*][\t ]+/.exec(view.state.doc.sliceString(node.from, line.to));
        } else {
          return;
        }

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
          decorations.push(hiddenMarkup.range(node.from, prefixTo));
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
  const initialValue = useRef(value);

  useEffect(() => {
    const editor = new EditorView({
      doc: initialValue.current,
      extensions: [
        minimalSetup,
        markdown(),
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
