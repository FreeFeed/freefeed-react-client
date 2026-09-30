import { describe, expect, it } from 'vitest';

import { parseArticleObjects } from '../../../src/components/articles/markdown-objects';

describe('Gallery tag ranges', () => {
  it.each([
    '<Gallery>\n</Gallery>',
    'Before\n<Gallery>\nText\n\nMore text\n</Gallery>\nAfter',
    '  <Gallery>  \n\nContent\n\n  </Gallery>  ',
    '<Gallery>\n```\n</Gallery>\n```\n</Gallery>',
    '<Gallery>\n`code\n</Gallery>\ncode`\n</Gallery>',
  ])('recognizes standalone tags and preserves source positions: %s', (source) => {
    const galleries = parseArticleObjects(source).filter(({ type }) => type === 'gallery');
    expect(galleries).toHaveLength(1);
    const [gallery] = galleries;
    expect(source.slice(gallery.opening.from, gallery.opening.to)).toBe('<Gallery>');
    expect(source.slice(gallery.closing.from, gallery.closing.to)).toBe('</Gallery>');
    expect(gallery.from).toBe(source.lastIndexOf('\n', gallery.opening.from - 1) + 1);
    expect(source.slice(gallery.contentFrom, gallery.contentTo)).toBe(
      source.slice(
        source.indexOf('\n', gallery.opening.to) + 1,
        source.lastIndexOf('\n', gallery.closing.from - 1) + 1,
      ),
    );
    expect(source.slice(gallery.from, gallery.to).trim()).toMatch(/^<Gallery>[\s\S]*<\/Gallery>$/);
  });

  it.each([
    '<Gallery>\nUnclosed',
    '</Gallery>',
    '<gallery>\nText\n</gallery>',
    '<Gallery class="example">\nText\n</Gallery>',
    '<Gallery />',
    '<Gallery>Text</Gallery>',
    'Before <Gallery>\nText\n</Gallery>',
    '```\n<Gallery>\nText\n</Gallery>\n```',
    '`<Gallery>\nText\n</Gallery>`',
    '    <Gallery>\n    Text\n    </Gallery>',
    '> <Gallery>\n> Text\n> </Gallery>',
    '- <Gallery>\n  Text\n  </Gallery>',
    '<Gallery>\n<Gallery>\nText\n</Gallery>\n</Gallery>',
  ])('leaves unsupported or literal tags unrecognized: %s', (source) => {
    expect(parseArticleObjects(source).filter(({ type }) => type === 'gallery')).toEqual([]);
  });

  it('recognizes successive galleries after stray or nested tags', () => {
    const source =
      '</Gallery>\n<Gallery>\n<Gallery>\n</Gallery>\n</Gallery>\n<Gallery>\nFirst\n</Gallery>\n\n<Gallery>\nSecond\n</Gallery>';
    const galleries = parseArticleObjects(source).filter(({ type }) => type === 'gallery');
    expect(
      galleries.map(({ contentFrom, contentTo }) => source.slice(contentFrom, contentTo)),
    ).toEqual(['First\n', 'Second\n']);
  });

  it.each([
    ['Caption\nsecond line\n\nAfter', 'Caption\nsecond line'],
    ['\nNot a caption', null],
    ['Caption\n## Heading', 'Caption'],
    ['Caption\n<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>', 'Caption'],
    ['<Gallery>\n</Gallery>', null],
  ])(
    'bounds the common caption without treating closing tags as image captions: %s',
    (after, caption) => {
      const source = `<Gallery>\n![Image](https://example.com/image.jpg)\n</Gallery>\n${after}`;
      const [gallery, image] = parseArticleObjects(source);
      expect(gallery.caption?.text ?? null).toBe(caption);
      expect(image.caption).toBeNull();
      if (gallery.caption) {
        expect(source.slice(gallery.caption.from, gallery.caption.to)).toBe(caption);
      }
    },
  );
});
