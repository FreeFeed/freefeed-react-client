import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { Decoration, ViewPlugin, WidgetType } from '@codemirror/view';
import { EditorView, minimalSetup } from 'codemirror';
import { useEffect, useRef } from 'react';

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

function selectionTouches(view, from, to) {
  return (
    view.hasFocus &&
    view.state.selection.ranges.some((selection) => selection.from <= to && selection.to >= from)
  );
}

function addBareLinkDecoration(node, decorations) {
  if (node.name !== 'URL' || node.node.parent?.name !== 'Paragraph') {
    return false;
  }

  decorations.push(bareLink.range(node.from, node.to));
  return true;
}

function getMarkupDecorations(view) {
  const decorations = [];

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        if (addBareLinkDecoration(node, decorations)) {
          return;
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
  const initialValue = useRef(value);

  useEffect(() => {
    const editor = new EditorView({
      doc: initialValue.current,
      extensions: [
        minimalSetup,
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
