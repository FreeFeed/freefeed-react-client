import { $node, $remark } from '@milkdown/kit/utils';

import { mediaSyntax } from './article-mdast';

export const mediaSyntaxPlugin = $remark('articleMediaSyntax', () => mediaSyntax, {
  referenceNodes: true,
});

export const mediaNodes = ['embed', 'gallery', 'image', 'reference'].map((name) =>
  $node(`article_${name}`, () => ({
    group: 'block',
    ...(name === 'reference' ? { atom: true } : { content: 'inline*', defining: true }),
    isolating: true,
    draggable: name !== 'reference',
    attrs: {
      source: { default: '', validate: 'string' },
      references: { default: '', validate: 'string' },
    },
    parseDOM:
      name === 'reference'
        ? []
        : [
            {
              tag: `figure[data-article-media="${name}"]`,
              getAttrs: (dom) => ({
                source: dom.dataset.source ?? '',
                references: dom.dataset.references ?? '',
              }),
              contentElement: 'figcaption',
            },
          ],
    toDOM: (node) =>
      name === 'reference'
        ? ['div', { hidden: true }, node.attrs.source]
        : [
            'figure',
            {
              'data-article-media': name,
              'data-source': node.attrs.source,
              'data-references': node.attrs.references,
            },
            ['div', { contenteditable: 'false' }, node.attrs.source],
            ['figcaption', 0],
          ],
    parseMarkdown: {
      match: (node) => node.type === `article_${name}`,
      runner: (state, node, type) => {
        state.openNode(type, { source: node.value, references: node.references ?? '' });
        state.next(node.children ?? []);
        state.closeNode();
      },
    },
    toMarkdown: {
      match: (node) => node.type.name === `article_${name}`,
      runner: (state, node) => {
        state.openNode('articleMedia', node.attrs.source);
        state.next(node.content);
        state.closeNode();
      },
    },
  })),
);

export const verseNode = $node('article_verse', () => ({
  group: 'block',
  content: 'inline*',
  defining: true,
  whitespace: 'pre',
  parseDOM: [{ tag: 'div[data-article-verse]', preserveWhitespace: 'full' }],
  toDOM: () => ['div', { 'data-article-verse': '' }, 0],
  parseMarkdown: {
    match: (node) => node.type === 'article_verse',
    runner: (state, node, type) => {
      state.openNode(type);
      state.next(node.children ?? []);
      state.closeNode();
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === 'article_verse',
    runner: (state, node) => {
      state.openNode('articleVerse');
      state.next(node.content);
      state.closeNode();
    },
  },
}));
