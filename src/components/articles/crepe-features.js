import { blockEdit } from '@milkdown/crepe/feature/block-edit';
import { cursor } from '@milkdown/crepe/feature/cursor';
import { linkTooltip } from '@milkdown/crepe/feature/link-tooltip';
import { listItem } from '@milkdown/crepe/feature/list-item';
import { placeholder } from '@milkdown/crepe/feature/placeholder';
import { table } from '@milkdown/crepe/feature/table';
import { toolbar } from '@milkdown/crepe/feature/toolbar';
import { topBar } from '@milkdown/crepe/feature/top-bar';
import { blockConfig } from '@milkdown/kit/plugin/block';

import '@milkdown/crepe/theme/classic.css';
import '@milkdown/crepe/theme/common/block-edit.css';
import '@milkdown/crepe/theme/common/cursor.css';
import '@milkdown/crepe/theme/common/link-tooltip.css';
import '@milkdown/crepe/theme/common/list-item.css';
import '@milkdown/crepe/theme/common/placeholder.css';
import '@milkdown/crepe/theme/common/table.css';
import '@milkdown/crepe/theme/common/toolbar.css';
import '@milkdown/crepe/theme/common/top-bar.css';

export function addArticleFeatures(crepe, openMediaForm) {
  crepe
    .addFeature(cursor)
    .addFeature(linkTooltip)
    .addFeature(listItem)
    .addFeature(placeholder, { text: 'Write your article…', mode: 'doc' })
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
  // BlockProvider ignores shouldShow in Milkdown 7.22.2.
  crepe.editor.config((ctx) => {
    ctx.update(blockConfig.key, (options) => ({ ...options, filterNodes: () => false }));
  });
  return crepe;
}
