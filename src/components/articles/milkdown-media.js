import { parser, GFM } from '@lezer/markdown';
import { $node, $remark } from '@milkdown/kit/utils';

import { articleMarkdownExtension, parseArticleObjects } from './markdown-objects';

const markdownParser = parser.configure([GFM, articleMarkdownExtension]);

// Keep reference definitions document-wide, including editable captions.
function mediaSyntax() {
  // Match Lezer's disabled HTML blocks so a leading <br> cannot swallow the paragraph.
  this.data('micromarkExtensions', [
    ...(this.data('micromarkExtensions') ?? []),
    { disable: { null: ['htmlFlow'] } },
  ]);
  const parse = this.parser;
  this.parser = (source, ...args) => {
    source = source.replace(/\r\n?/g, '\n');
    const tree = markdownParser.parse(source);
    const paragraphs = tree.topNode.getChildren('Paragraph');
    const objects = parseArticleObjects(source, tree).filter(
      (object) =>
        object.type !== 'image' || paragraphs.some((node) => node.from === object.paragraph.from),
    );
    const replacements = new Map();
    const ranges = [];
    let masked = '';
    let offset = 0;
    const appendSource = (from, to) => {
      ranges.push({
        from: masked.length,
        to: masked.length + to - from,
        offset: from - masked.length,
      });
      masked += source.slice(from, to);
    };
    for (const object of objects) {
      if (object.from < offset) {
        continue;
      }
      appendSource(offset, object.from);
      masked += '\n\n';
      const media = {
        type: `article_${object.type}`,
        value: source.slice(object.from, object.to),
        children: [],
      };
      replacements.set(masked.length, media);
      masked += '```\n\n```\n\n';
      if (object.caption) {
        media.captionFrom = masked.length;
        appendSource(object.caption.from, object.caption.to);
        media.captionTo = masked.length;
        masked += '\n\n';
      }
      offset = object.caption?.to ?? object.to;
    }
    appendSource(offset, source.length);
    const ast = parse(masked, ...args);
    const references = ast.children
      .filter((node) => node.type === 'definition')
      .map((node) => masked.slice(node.position.start.offset, node.position.end.offset))
      .join('\n');
    ast.children = ast.children.flatMap((node) => {
      const media = replacements.get(node.position.start.offset);
      if (media) {
        media.children = ast.children
          .filter(
            (caption) =>
              caption.position.start.offset >= media.captionFrom &&
              caption.position.start.offset < media.captionTo,
          )
          .flatMap((caption) => caption.children ?? []);
        return [{ ...media, references }];
      }
      if (
        [...replacements.values()].some(
          (media) =>
            node.position.start.offset >= media.captionFrom &&
            node.position.start.offset < media.captionTo,
        )
      ) {
        return [];
      }
      // Milkdown inlines ordinary references; media source still needs the definitions.
      return node.type === 'definition'
        ? [
            node,
            {
              type: 'article_reference',
              value: masked.slice(node.position.start.offset, node.position.end.offset),
            },
          ]
        : [node];
    });
    // Milkdown reads emphasis delimiters from the original file using AST offsets.
    const restoreOffsets = (node) => {
      if (node.position) {
        for (const position of [node.position.start, node.position.end]) {
          const range = ranges.find(
            (range) => position.offset >= range.from && position.offset <= range.to,
          );
          if (range) {
            position.offset += range.offset;
          }
        }
      }
      node.children?.forEach(restoreOffsets);
    };
    restoreOffsets(ast);
    return ast;
  };
}

export const mediaSyntaxPlugin = $remark('articleMediaSyntax', () => mediaSyntax);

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
