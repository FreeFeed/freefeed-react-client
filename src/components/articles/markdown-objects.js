import { parser, GFM, Subscript, Superscript, Emoji } from '@lezer/markdown';

import { getVideoId, getVideoType, T_YOUTUBE_VIDEO } from '../link-preview/video';

// Raw tags must not swallow subsequent Markdown blocks, including fenced code.
export const articleMarkdownExtension = { remove: ['HTMLBlock'] };
export const articleBreakPattern = /^<br\s*\/?\s*>/i;
const articleParser = parser.configure([
  GFM,
  Subscript,
  Superscript,
  Emoji,
  articleMarkdownExtension,
]);

function parseEmbed(source, from) {
  const match =
    /^ {0,3}<Embed>[\t ]*(?:\n[\t ]*)?([^\s<>]+)[\t ]*(?:\n[\t ]*)?<\/Embed>[\t ]*(?=\n|$)/.exec(
      source,
    );
  const url = match?.[1];
  const videoId = url && getVideoType(url) === T_YOUTUBE_VIDEO && getVideoId(url);
  if (!videoId) {
    return null;
  }
  const openingFrom = from + match[0].indexOf('<Embed>');
  const closingFrom = from + match[0].indexOf('</Embed>');
  const urlFrom = from + match[0].indexOf(url);
  return {
    type: 'embed',
    from,
    to: from + match[0].length,
    url,
    videoId,
    opening: { from: openingFrom, to: openingFrom + '<Embed>'.length },
    closing: { from: closingFrom, to: closingFrom + '</Embed>'.length },
    urlFrom,
    urlTo: urlFrom + url.length,
  };
}

function parseGalleries(source, tree, lineAt) {
  const tags = [];
  tree.iterate({
    enter({ node }) {
      if (node.name !== 'Paragraph' || node.parent?.name !== 'Document') {
        return;
      }
      for (const tag of node.getChildren('HTMLTag')) {
        const line = lineAt(tag.from);
        if (!/^ {0,3}<\/?Gallery>[\t ]*$/.test(line.text)) {
          continue;
        }
        tags.push({
          from: tag.from,
          to: tag.to,
          paragraph: { from: node.from, to: node.to },
          opening: source.slice(tag.from, tag.to) === '<Gallery>',
        });
      }
      return false;
    },
  });
  const galleries = [];
  const stack = [];
  let nested = false;
  for (const tag of tags) {
    if (tag.opening) {
      nested ||= stack.length > 0;
      stack.push(tag);
      continue;
    }
    const opening = stack.pop();
    if (!opening || stack.length > 0) {
      continue;
    }
    if (!nested) {
      galleries.push({
        type: 'gallery',
        from: lineAt(opening.from).from,
        to: lineAt(tag.to).to,
        opening: { from: opening.from, to: opening.to, paragraph: opening.paragraph },
        closing: { from: tag.from, to: tag.to, paragraph: tag.paragraph },
        contentFrom: lineAt(opening.to).to + 1,
        contentTo: lineAt(tag.from).from,
        caption: null,
      });
    }
    nested = false;
  }
  return galleries;
}

function getCaption(source, object, paragraphTo, lines, lineAt, objects, images) {
  const line = lines[lineAt(object.to).number + 1];
  if (!line || !line.text.trim() || line.to > paragraphTo) {
    return null;
  }
  let to = object.type === 'image' ? line.to : paragraphTo;
  const nextObject = objects.find((next) => next.from >= line.from);
  if (nextObject) {
    to = Math.min(to, source.lastIndexOf('\n', nextObject.from - 1));
  }
  if (
    object.type === 'image' &&
    images.some((image) => image.from >= line.from && image.from < to)
  ) {
    to = line.from;
  }
  const text = source.slice(line.from, to);
  return text.trim() ? { from: line.from, to, text } : null;
}

export function parseArticleObjects(source, tree = articleParser.parse(source)) {
  const lines = [];
  const linesByFrom = new Map();
  let offset = 0;
  for (const text of source.split('\n')) {
    const line = { from: offset, to: offset + text.length, text, number: lines.length };
    lines.push(line);
    linesByFrom.set(offset, line);
    offset += text.length + 1;
  }
  const lineAt = (position) => linesByFrom.get(source.lastIndexOf('\n', position - 1) + 1);
  const galleries = parseGalleries(source, tree, lineAt);
  const galleryTags = galleries.flatMap(({ opening, closing }) => [opening, closing]);
  const objects = [];
  tree.iterate({
    enter({ node }) {
      if (node.name !== 'Paragraph') {
        return;
      }
      const paragraphObjects = [];
      const images = node.getChildren('Image');
      for (const line of lines.slice(lineAt(node.from).number, lineAt(node.to).number + 1)) {
        const image = images.find(
          (image) =>
            image.from >= line.from &&
            image.to <= line.to &&
            !source.slice(line.from, image.from).trim() &&
            !source.slice(image.to, line.to).trim(),
        );
        if (image) {
          paragraphObjects.push({ type: 'image', from: image.from, to: image.to });
          continue;
        }
        if (node.parent?.name !== 'Document' || !line.text.trimStart().startsWith('<Embed>')) {
          continue;
        }
        const openingNode = tree.resolve(line.from + line.text.indexOf('<Embed>'), 1);
        if (openingNode.name !== 'HTMLTag' || openingNode.parent?.name !== 'Paragraph') {
          continue;
        }
        const embed = parseEmbed(source.slice(line.from, node.to), line.from);
        if (embed) {
          paragraphObjects.push(embed);
        }
      }
      const boundaries = [...paragraphObjects, ...galleryTags].sort((a, b) => a.from - b.from);
      for (const object of paragraphObjects) {
        object.paragraph = { from: node.from, to: node.to };
        const caption = getCaption(source, object, node.to, lines, lineAt, boundaries, images);
        objects.push({ ...object, caption });
      }
      return false;
    },
  });
  const boundaries = [...objects, ...galleryTags].sort((a, b) => a.from - b.from);
  for (const gallery of galleries) {
    gallery.caption = getCaption(
      source,
      gallery.closing,
      gallery.closing.paragraph.to,
      lines,
      lineAt,
      boundaries,
      [],
    );
  }
  return [...objects, ...galleries].sort((a, b) => a.from - b.from);
}
