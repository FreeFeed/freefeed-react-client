import { parser, GFM } from '@lezer/markdown';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';

import { articleMarkdownExtension, parseArticleObjects } from './markdown-objects';

const markdownParser = parser.configure([GFM, articleMarkdownExtension]);

const verseDisabledConstructs = [
  'blockQuote',
  'codeFenced',
  'codeIndented',
  'gfmFootnoteDefinition',
  'headingAtx',
  'htmlFlow',
  'list',
  'setextUnderline',
  'table',
  'thematicBreak',
];

function verseInlineSyntax({ disableDefinition = false } = {}) {
  this.data('micromarkExtensions', [
    ...(this.data('micromarkExtensions') ?? []),
    {
      disable: {
        null: disableDefinition
          ? [...verseDisabledConstructs, 'definition']
          : verseDisabledConstructs,
      },
    },
  ]);
}

const verseNoDefProcessor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(verseInlineSyntax, { disableDefinition: true });
const verseRefProcessor = unified().use(remarkParse).use(remarkGfm).use(verseInlineSyntax);

function parseVerseLine(line, lineStart, references) {
  const leading = /^[\t ]*/.exec(line)[0];
  const afterLeading = line.slice(leading.length);
  const trailing = /[\t ]*$/.exec(afterLeading)[0];
  const rest = trailing ? afterLeading.slice(0, -trailing.length) : afterLeading;
  let lineNodes = [];
  if (rest) {
    let first =
      references && rest.includes('[')
        ? verseRefProcessor.parse(`${rest}\n\n${references}`).children[0]
        : null;
    if (first?.type !== 'paragraph') {
      first = verseNoDefProcessor.parse(rest).children[0];
    }
    if (first?.type === 'paragraph') {
      lineNodes = first.children;
      const delta = lineStart + leading.length;
      lineNodes.forEach((child) => shiftOffsets(child, delta));
    }
  }
  if (leading) {
    const first = lineNodes[0];
    if (first?.type === 'text') {
      first.value = leading + first.value;
      if (first.position?.start) {
        first.position.start.offset = lineStart;
      }
    } else {
      lineNodes.unshift({
        type: 'text',
        value: leading,
        position: {
          start: { offset: lineStart },
          end: { offset: lineStart + leading.length },
        },
      });
    }
  }
  if (trailing) {
    const lineEnd = lineStart + line.length;
    const last = lineNodes.at(-1);
    if (last?.type === 'text') {
      last.value += trailing;
      if (last.position?.end) {
        last.position.end.offset = lineEnd;
      }
    } else {
      lineNodes.push({
        type: 'text',
        value: trailing,
        position: {
          start: { offset: lineEnd - trailing.length },
          end: { offset: lineEnd },
        },
      });
    }
  }
  return lineNodes;
}

function parseVerseContent(content, contentFrom, references) {
  if (!content) {
    return [];
  }
  const text = content.endsWith('\n') ? content.slice(0, -1) : content;
  const children = [];
  let lineOffset = 0;
  for (const [i, line] of text.split('\n').entries()) {
    if (i > 0) {
      children.push({ type: 'break' });
    }
    children.push(...parseVerseLine(line, contentFrom + lineOffset, references));
    lineOffset += line.length + 1;
  }
  return children;
}

// Positions of the nodes found in a separately parsed fragment are fragment-relative.
function shiftOffsets(node, delta) {
  for (const point of [node.position?.start, node.position?.end]) {
    if (point) {
      point.offset += delta;
    }
  }
  node.children?.forEach((child) => shiftOffsets(child, delta));
  node.blocks?.forEach((child) => shiftOffsets(child, delta));
  if (node.image) {
    shiftOffsets(node.image, delta);
  }
}

// Gives the renderer the position, the parsed image and the gallery content (all with
// full-source offsets). The references let the fragments resolve reference-style images.
function expandMedia(media, object, source, references, parse) {
  media.position = {
    start: { offset: object.from },
    end: { offset: object.caption?.to ?? object.to },
  };
  if (object.type === 'image') {
    const image = parse(`${media.value}\n\n${references}`).children[0]?.children?.[0];
    if (image) {
      shiftOffsets(image, object.from);
    }
    media.image = image;
  } else if (object.type === 'gallery') {
    const content = source.slice(object.contentFrom, object.contentTo);
    const inner = maskMedia(`${content}\n${references}`, parse, {
      expand: true,
      allowVerse: false,
    });
    media.blocks = inner.children.filter(({ position }) => position.start.offset < content.length);
    media.blocks.forEach((block) => shiftOffsets(block, object.contentFrom));
  }
}

// Replaces media objects found by Lezer with placeholders, parses the rest with the
// regular Markdown parser and turns the placeholders into `article_*` nodes. All node
// offsets point into the original source. The options:
// - expand: add what the reading view needs (`position` and `image` of an article_image,
//   `blocks` of an article_gallery);
// - referenceNodes: emit `article_reference` nodes after the definitions (for Milkdown);
// - allowVerse: recognize `<Verse>` blocks (disabled when expanding a `<Gallery>`).
export function maskMedia(
  source,
  parse,
  { expand = false, referenceNodes = false, allowVerse = true } = {},
) {
  const tree = markdownParser.parse(source);
  const paragraphs = tree.topNode.getChildren('Paragraph');
  const objects = parseArticleObjects(source, tree, { allowVerse }).filter(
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
    if (object.type === 'embed') {
      Object.assign(media, { url: object.url, videoId: object.videoId });
    }
    replacements.set(masked.length, { media, object });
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
  const ast = parse(masked);
  const references = ast.children
    .filter((node) => node.type === 'definition')
    .map((node) => masked.slice(node.position.start.offset, node.position.end.offset))
    .join('\n');
  const mediaList = [...replacements.values()].map(({ media }) => media);
  const results = new Map();
  ast.children = ast.children.flatMap((node) => {
    const replacement = replacements.get(node.position.start.offset);
    if (replacement) {
      const { media, object } = replacement;
      media.children = ast.children
        .filter(
          (caption) =>
            caption.position.start.offset >= media.captionFrom &&
            caption.position.start.offset < media.captionTo,
        )
        .flatMap((caption) => caption.children ?? []);
      const result = { ...media, references };
      results.set(result, object);
      return [result];
    }
    if (
      mediaList.some(
        (media) =>
          node.position.start.offset >= media.captionFrom &&
          node.position.start.offset < media.captionTo,
      )
    ) {
      return [];
    }
    // Milkdown inlines ordinary references; media source still needs the definitions.
    return referenceNodes && node.type === 'definition'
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
  results.forEach((object, media) => {
    if (object.type === 'verse') {
      media.position = {
        start: { offset: object.from },
        end: { offset: object.to },
      };
      media.children = parseVerseContent(
        source.slice(object.contentFrom, object.contentTo),
        object.contentFrom,
        references,
      );
    }
  });
  if (expand) {
    results.forEach((object, media) => {
      if (object.type !== 'verse') {
        expandMedia(media, object, source, references, parse);
      }
    });
  }
  return ast;
}

export const normalizeSource = (source) => source.replace(/\r\n?/g, '\n');

// A unified plugin that wraps the parser of the processor it is attached to.
export function mediaSyntax(options) {
  // Match Lezer's disabled HTML blocks so a leading <br> cannot swallow the paragraph.
  this.data('micromarkExtensions', [
    ...(this.data('micromarkExtensions') ?? []),
    { disable: { null: ['htmlFlow'] } },
  ]);
  const parse = this.parser;
  this.parser = (source, ...args) =>
    maskMedia(normalizeSource(source), (text) => parse(text, ...args), options);
}

const processor = unified().use(remarkParse).use(remarkGfm).use(mediaSyntax, { expand: true });

// Parses an article into an mdast tree. Media objects are `article_image`, `article_embed`,
// `article_gallery` and `article_verse` nodes:
// - `value` is the raw Markdown of the object, `children` is its caption (inline nodes),
//   except for article_verse where `children` is the parsed inline content and line breaks;
// - article_image has `image`, the parsed image or imageReference node;
// - article_embed has `url` and `videoId`;
// - article_gallery has `blocks`, the parsed gallery content (with article_image nodes);
// - `position.start.offset` and `position.end.offset` point into the (newline-normalized)
//   source; lines and columns are not maintained.
export const parseArticle = (source) => processor.parse(source);

const plainProcessor = unified().use(remarkParse);
export const nodeText = (node) =>
  node.value ?? node.alt ?? node.children?.map(nodeText).join('') ?? '';

// The title as the server extracts it: the first top-level H1 or the whole source
export function extractTitle(source) {
  const heading = plainProcessor
    .parse(source)
    .children.find((node) => node.type === 'heading' && node.depth === 1);
  return (heading ? nodeText(heading) : source).slice(0, 255);
}

function walk(node, visit) {
  visit(node);
  node.children?.forEach((child) => walk(child, visit));
  node.blocks?.forEach((child) => walk(child, visit));
  if (node.image) {
    walk(node.image, visit);
  }
}

// Link reference definitions by identifier; the first definition wins.
export function getDefinitions(tree) {
  const definitions = new Map();
  walk(tree, (node) => {
    if (node.type === 'definition' && !definitions.has(node.identifier)) {
      definitions.set(node.identifier, node);
    }
  });
  return definitions;
}

// URLs of all images in the tree, including images in galleries and reference images.
export function getImageUrls(tree) {
  const definitions = getDefinitions(tree);
  const urls = [];
  walk(tree, (node) => {
    const url =
      node.type === 'image'
        ? node.url
        : node.type === 'imageReference'
          ? definitions.get(node.identifier)?.url
          : null;
    if (url) {
      urls.push(url);
    }
  });
  return urls;
}
