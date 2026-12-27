import { blockEdit } from '@milkdown/crepe/feature/block-edit';
import { cursor } from '@milkdown/crepe/feature/cursor';
import { linkTooltip } from '@milkdown/crepe/feature/link-tooltip';
import { listItem } from '@milkdown/crepe/feature/list-item';
import { table } from '@milkdown/crepe/feature/table';
import { toolbar } from '@milkdown/crepe/feature/toolbar';
import { topBar } from '@milkdown/crepe/feature/top-bar';
import { linkTooltipAPI } from '@milkdown/kit/component/link-tooltip';
import { editorStateOptionsCtx, editorViewCtx, rootCtx } from '@milkdown/kit/core';
import { blockConfig } from '@milkdown/kit/plugin/block';
import {
  blockquoteKeymap,
  codeBlockSchema,
  headingKeymap,
  linkSchema,
  listItemKeymap,
  paragraphSchema,
} from '@milkdown/kit/preset/commonmark';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';
import { faImage, faImages, faPlayCircle } from '@fortawesome/free-regular-svg-icons';
import { faFeather } from '@fortawesome/free-solid-svg-icons';

import { formatShortcut, matchesShortcut, SHORTCUTS, shortcutTitle } from './editor-shortcuts';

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

const iconSvg = ({ icon: [width, height, , , path] }) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false"><path fill="currentColor" d="${path}"/></svg>`;

export const HEADING_SHORTCUT_KEYS = {
  Paragraph: 'paragraph',
  'Heading 1': 'heading-1',
  'Heading 2': 'heading-2',
  'Heading 3': 'heading-3',
  'Heading 4': 'heading-4',
  'Heading 5': 'heading-5',
  'Heading 6': 'heading-6',
};

const listMoveHint = `${formatShortcut('move-list-up')}/↓ to move`;

export const TOP_BAR_TOOLTIPS = {
  bold: shortcutTitle('Bold', 'bold'),
  italic: shortcutTitle('Italic', 'italic'),
  strikethrough: shortcutTitle('Strikethrough', 'strikethrough'),
  code: shortcutTitle('Inline code', 'code'),
  'bullet-list': `Bulleted list (${formatShortcut('bullet-list')}; ${listMoveHint})`,
  'ordered-list': `Numbered list (${formatShortcut('ordered-list')}; ${listMoveHint})`,
  link: shortcutTitle('Insert link', 'link'),
  table: shortcutTitle('Insert table', 'table'),
  'code-block': shortcutTitle('Code block', 'code-block'),
  quote: shortcutTitle('Quote', 'quote'),
  hr: shortcutTitle('Horizontal rule', 'hr'),
  image: shortcutTitle('Upload an image', 'image'),
  gallery: shortcutTitle('Upload a gallery of images', 'gallery'),
  embed: shortcutTitle('Embed a YouTube video', 'embed'),
  verse: shortcutTitle('Insert a verse block', 'verse'),
};

export const MEDIA_ITEMS = [
  ['image', 'Image', faImage],
  ['gallery', 'Gallery', faImages],
  ['embed', 'Embed', faPlayCircle],
  ['verse', 'Verse', faFeather],
];

const isEmpty = (node, type) => node?.type.name === type && node.content.size === 0;
const isEmptyDoc = (doc) => doc.childCount === 1 && isEmpty(doc.firstChild, 'paragraph');

// Finds the whole contiguous link span around a collapsed caret, including links
// split across several inline nodes by formatting marks.
function findLinkAtPos($pos, markType) {
  const { parent, parentOffset: caret } = $pos;
  if (!parent.inlineContent) {
    return null;
  }
  const children = [];
  let offset = 0;
  parent.forEach((node) => children.push({ node, start: offset, end: (offset += node.nodeSize) }));
  const linkAt = (node) => node?.marks.find((mark) => mark.type === markType);
  // Prefer the node starting at the caret, then the one ending there.
  let index = children.findIndex(({ start, end }) => start <= caret && caret < end);
  let mark = linkAt(children[index]?.node);
  if (!mark) {
    index = children.findIndex(({ end }) => end === caret);
    mark = linkAt(children[index]?.node);
    if (!mark) {
      return null;
    }
  }
  let first = index;
  let last = index;
  while (first > 0 && linkAt(children[first - 1].node)?.eq(mark)) {
    first -= 1;
  }
  while (last < children.length - 1 && linkAt(children[last + 1].node)?.eq(mark)) {
    last += 1;
  }
  return {
    mark,
    from: $pos.start() + children[first].start,
    to: $pos.start() + children[last].end,
  };
}

// Converts the code blocks touched by the selection into paragraphs (one per line).
// Returns false when the selection is not entirely inside code blocks.
function replaceCodeBlocksWithParagraphs(view, codeBlockType, paragraphType) {
  const { state } = view;
  const { selection } = state;
  const { $from, $to } = selection;

  let blocks;
  let nodeSelection = false;
  if (selection.node?.type === codeBlockType) {
    nodeSelection = true;
    blocks = [{ pos: selection.from, node: selection.node }];
  } else if (selection.empty) {
    if ($from.parent.type !== codeBlockType) {
      return false;
    }
    blocks = [{ pos: $from.before(), node: $from.parent }];
  } else {
    const end = $to.parentOffset === 0 ? Math.max(selection.from, selection.to - 1) : selection.to;
    blocks = [];
    let valid = true;
    state.doc.nodesBetween(selection.from, end, (node, pos) => {
      if (!node.isTextblock) {
        return;
      }
      if (node.type !== codeBlockType) {
        valid = false;
        return;
      }
      blocks.push({ pos, node });
    });
    if (!valid || blocks.length === 0) {
      return false;
    }
  }

  const ranges = [];
  let delta = 0;
  for (const block of blocks) {
    const lines = block.node.textContent.split('\n');
    const nodes = lines.map((line) =>
      paragraphType.create(null, line ? state.schema.text(line) : null),
    );
    const newSize = nodes.reduce((size, node) => size + node.nodeSize, 0);
    ranges.push({
      oldStart: block.pos,
      oldEnd: block.pos + block.node.nodeSize,
      newStart: block.pos + delta,
      newSize,
      lines,
      nodes,
      contentSize: block.node.content.size,
    });
    delta += newSize - block.node.nodeSize;
  }

  const mapPos = (pos) => {
    let shift = 0;
    for (const range of ranges) {
      if (pos <= range.oldStart) {
        return pos + shift;
      }
      if (pos >= range.oldEnd) {
        shift += range.newSize - (range.oldEnd - range.oldStart);
        continue;
      }
      let offset = Math.min(Math.max(0, pos - range.oldStart - 1), range.contentSize);
      let mapped = range.newStart;
      for (let i = 0; i < range.lines.length - 1 && offset > range.lines[i].length; i++) {
        offset -= range.lines[i].length + 1;
        mapped += range.nodes[i].nodeSize;
      }
      return mapped + 1 + offset;
    }
    return pos + shift;
  };

  const anchor = nodeSelection ? selection.from + 1 : mapPos(selection.anchor);
  const head = nodeSelection ? anchor : mapPos(selection.head);

  const tr = state.tr;
  for (let i = ranges.length - 1; i >= 0; i--) {
    tr.replaceWith(ranges[i].oldStart, ranges[i].oldEnd, ranges[i].nodes);
  }
  tr.setSelection(TextSelection.between(tr.doc.resolve(anchor), tr.doc.resolve(head)));
  view.dispatch(tr.scrollIntoView());
  view.focus();
  return true;
}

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
  const topBarActions = new Map();
  crepe
    .addFeature(cursor, { virtual: false })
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
        for (const [type, label, icon] of MEDIA_ITEMS) {
          media.addItem(type, {
            icon: `<span class="article-media-btn" data-top-bar-title="${TOP_BAR_TOOLTIPS[type]}">${iconSvg(icon)}<span>${label}</span></span>`,
            active:
              type === 'verse'
                ? (ctx) => {
                    const { $from, $to } = ctx.get(editorViewCtx).state.selection;
                    return $from.sameParent($to) && $from.parent.type.name === 'article_verse';
                  }
                : () => false,
            onRun: () => openMediaForm(type),
          });
        }
        const linkItem = builder.getGroup('insert').group.items.find(({ key }) => key === 'link');
        if (linkItem) {
          const defaultRun = linkItem.onRun;
          linkItem.onRun = (ctx) => {
            const { state } = ctx.get(editorViewCtx);
            if (state.selection.empty) {
              const link = findLinkAtPos(state.selection.$from, linkSchema.type(ctx));
              if (link) {
                ctx.get(linkTooltipAPI.key).editLink(link.mark, link.from, link.to);
                return;
              }
            }
            defaultRun(ctx);
          };
        }
        const codeBlockItem = builder
          .getGroup('block')
          .group.items.find(({ key }) => key === 'code-block');
        if (codeBlockItem) {
          const defaultRun = codeBlockItem.onRun;
          codeBlockItem.onRun = (ctx) => {
            const view = ctx.get(editorViewCtx);
            const codeBlockType = codeBlockSchema.type(ctx);
            const paragraphType = paragraphSchema.type(ctx);
            if (!replaceCodeBlocksWithParagraphs(view, codeBlockType, paragraphType)) {
              defaultRun(ctx);
            }
          };
        }
        // Crepe's top bar does not provide accessible names or tooltips for its buttons.
        for (const group of builder.build()) {
          for (const item of group.items) {
            if (item.selector) {
              for (const option of item.selector.options) {
                const key = HEADING_SHORTCUT_KEYS[option.label];
                if (key && option.onSelect) {
                  topBarActions.set(key, option.onSelect);
                }
              }
            } else if (group.key !== 'media') {
              const label = item.key.replaceAll('-', ' ');
              const title = TOP_BAR_TOOLTIPS[item.key] || label;
              item.icon = `<span class="sr-only" data-top-bar-title="${title}">${label}</span>${item.icon}`;
              if (item.onRun && SHORTCUTS[item.key]) {
                topBarActions.set(item.key, item.onRun);
              }
            }
          }
        }
      },
    });
  crepe.editor.use(articlePlaceholder);
  // BlockProvider ignores shouldShow in Milkdown 7.22.2.
  crepe.editor.config((ctx) => {
    ctx.update(blockConfig.key, (options) => ({ ...options, filterNodes: () => false }));
    ctx.update(headingKeymap.key, (keymap) => ({
      ...keymap,
      DowngradeHeading: {
        ...keymap.DowngradeHeading,
        shortcuts: ['Backspace'],
      },
    }));
    ctx.update(listItemKeymap.key, (keymap) => ({
      ...keymap,
      LiftFirstListItem: {
        ...keymap.LiftFirstListItem,
        shortcuts: ['Backspace'],
      },
    }));
    // Built-in Mod-Shift-b wraps instead of toggling; article shortcuts own the binding.
    ctx.update(blockquoteKeymap.key, (keymap) => ({
      ...keymap,
      WrapInBlockquote: {
        ...keymap.WrapInBlockquote,
        shortcuts: [],
      },
    }));
    const shortcutPlugin = new Plugin({
      key: new PluginKey('ARTICLE_SHORTCUTS'),
      props: {
        handleKeyDown: (view, event) => {
          if (!view.editable) {
            return false;
          }
          for (const [key, action] of topBarActions) {
            if (matchesShortcut(event, key)) {
              action(ctx);
              return true;
            }
          }
          return false;
        },
      },
    });
    // Keeps the caret from hiding behind the sticky top bar when keyboard navigation scrolls it into view.
    const stickyToolbarScrollPlugin = new Plugin({
      key: new PluginKey('ARTICLE_STICKY_TOOLBAR_SCROLL'),
      view: () => ({
        update: (nextView, prevState) => {
          if (nextView.state.selection.eq(prevState.selection) || !nextView.hasFocus()) {
            return;
          }
          const topBar = ctx.get(rootCtx)?.querySelector('.milkdown-top-bar');
          const barRect = topBar?.getBoundingClientRect();
          if (!barRect || barRect.height <= 0 || barRect.top > 1) {
            return;
          }
          let caretRect;
          try {
            caretRect = nextView.coordsAtPos(nextView.state.selection.head);
          } catch {
            return;
          }
          const minTop = barRect.bottom + 8;
          if (caretRect.top < minTop) {
            window.scrollBy(0, caretRect.top - minTop);
          }
        },
      }),
    });
    // ProseMirror checks handleKeyDown in plugin order; prepend so article shortcuts win over Milkdown's keymap.
    ctx.update(editorStateOptionsCtx, (override) => (options) => {
      const next = override(options);
      return {
        ...next,
        plugins: [shortcutPlugin, stickyToolbarScrollPlugin, ...(next.plugins ?? [])],
      };
    });
  });
  return crepe;
}
