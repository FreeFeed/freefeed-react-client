import { blockEdit } from '@milkdown/crepe/feature/block-edit';
import { cursor } from '@milkdown/crepe/feature/cursor';
import { linkTooltip } from '@milkdown/crepe/feature/link-tooltip';
import { listItem } from '@milkdown/crepe/feature/list-item';
import { table } from '@milkdown/crepe/feature/table';
import { toolbar } from '@milkdown/crepe/feature/toolbar';
import { topBar } from '@milkdown/crepe/feature/top-bar';
import { blockConfig } from '@milkdown/kit/plugin/block';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';

import '@milkdown/crepe/theme/classic.css';
import '@milkdown/crepe/theme/common/block-edit.css';
import '@milkdown/crepe/theme/common/cursor.css';
import '@milkdown/crepe/theme/common/link-tooltip.css';
import '@milkdown/crepe/theme/common/list-item.css';
import '@milkdown/crepe/theme/common/placeholder.css';
import '@milkdown/crepe/theme/common/table.css';
import '@milkdown/crepe/theme/common/toolbar.css';
import '@milkdown/crepe/theme/common/top-bar.css';

const titlePlaceholder = 'Article title';
const textPlaceholder = 'Write your article…';

const isEmpty = (node, type) => node?.type.name === type && node.content.size === 0;
const isEmptyDoc = (doc) => doc.childCount === 1 && isEmpty(doc.firstChild, 'paragraph');

// Placeholders of the article title and text. An empty document shows both (the
// 'article-empty' class), and the text typed into it becomes the title.
const articlePlaceholder = $prose(
  () =>
    new Plugin({
      key: new PluginKey('ARTICLE_PLACEHOLDER'),
      props: {
        decorations: ({ doc }) => {
          const placeholder = (pos, node, attrs) =>
            Decoration.node(pos, pos + node.nodeSize, { class: 'crepe-placeholder', ...attrs });
          const [first, second] = [doc.firstChild, doc.maybeChild(1)];
          const decorations = [];
          if (isEmptyDoc(doc)) {
            decorations.push(
              placeholder(0, first, {
                class: 'crepe-placeholder article-empty',
                'data-placeholder': titlePlaceholder,
                'data-text': textPlaceholder,
              }),
            );
          } else if (first.type.name === 'heading' && first.attrs.level === 1) {
            if (isEmpty(first, 'heading')) {
              decorations.push(placeholder(0, first, { 'data-placeholder': titlePlaceholder }));
            }
            if (doc.childCount === 2 && isEmpty(second, 'paragraph')) {
              decorations.push(
                placeholder(first.nodeSize, second, { 'data-placeholder': textPlaceholder }),
              );
            }
          }
          return DecorationSet.create(doc, decorations);
        },
        handleTextInput: (view, from, to, text) => {
          const { doc, schema, tr } = view.state;
          if (!isEmptyDoc(doc)) {
            return false;
          }
          tr.setBlockType(0, doc.firstChild.nodeSize, schema.nodes.heading, { level: 1 });
          view.dispatch(tr.insertText(text, from, to));
          return true;
        },
      },
    }),
);

export function addArticleFeatures(crepe, openMediaForm) {
  crepe
    .addFeature(cursor)
    .addFeature(linkTooltip)
    .addFeature(listItem)
    .addFeature(table)
    .addFeature(toolbar)
    .addFeature(blockEdit, {
      listGroup: { taskList: null },
      advancedGroup: { image: null, math: null },
    })
    .addFeature(topBar, {
      buildTopBar: (builder) => {
        const list = builder.getGroup('list').group;
        list.items = list.items.filter(({ key }) => key !== 'task-list');
        const media = builder.addGroup('media', 'Media');
        for (const [type, label] of [
          ['image', 'Image'],
          ['embed', 'Embed'],
          ['gallery', 'Gallery'],
        ]) {
          media.addItem(type, {
            icon: label,
            active: () => false,
            onRun: () => openMediaForm(type),
          });
        }
        // Crepe's top bar does not provide accessible names for its icon-only buttons.
        for (const group of builder.build()) {
          for (const item of group.items) {
            if (group.key !== 'media' && !item.selector) {
              const label = item.key.replaceAll('-', ' ');
              item.icon = `<span class="sr-only">${label}</span>${item.icon}`;
            }
          }
        }
      },
    });
  crepe.editor.use(articlePlaceholder);
  // BlockProvider ignores shouldShow in Milkdown 7.22.2.
  crepe.editor.config((ctx) => {
    ctx.update(blockConfig.key, (options) => ({ ...options, filterNodes: () => false }));
  });
  return crepe;
}
