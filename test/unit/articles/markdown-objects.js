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

describe('Verse tag ranges', () => {
  it.each([
    '<Verse>\n</Verse>',
    'Before\n<Verse>\nLine 1\n\nLine 2\n</Verse>\nAfter',
    '  <Verse>  \n\nContent\n\n  </Verse>  ',
    '<Verse>\n- line\n</Verse>',
    '<Verse>\n1. line\n</Verse>',
    '<Verse>\n> line\n</Verse>',
    '<Verse>\n---\n</Verse>',
    '<Verse>\n===\n</Verse>',
  ])('recognizes standalone tags and preserves source positions: %s', (source) => {
    const verses = parseArticleObjects(source).filter(({ type }) => type === 'verse');
    expect(verses).toHaveLength(1);
    const [verse] = verses;
    expect(verse.caption).toBeNull();
    expect(source.slice(verse.opening.from, verse.opening.to)).toBe('<Verse>');
    expect(source.slice(verse.closing.from, verse.closing.to)).toBe('</Verse>');
    expect(verse.from).toBe(source.lastIndexOf('\n', verse.opening.from - 1) + 1);
    expect(source.slice(verse.contentFrom, verse.contentTo)).toBe(
      source.slice(
        source.indexOf('\n', verse.opening.to) + 1,
        source.lastIndexOf('\n', verse.closing.from - 1) + 1,
      ),
    );
    expect(source.slice(verse.from, verse.to).trim()).toMatch(/^<Verse>[\s\S]*<\/Verse>$/);
  });

  it.each([
    '<Verse>\nUnclosed',
    '</Verse>',
    '<verse>\nText\n</verse>',
    '<Verse class="example">\nText\n</Verse>',
    '<Verse />',
    '<Verse>Text</Verse>',
    'Before <Verse>\nText\n</Verse>',
    '```\n<Verse>\nText\n</Verse>\n```',
    '`<Verse>\nText\n</Verse>`',
    '    <Verse>\n    Text\n    </Verse>',
    '> <Verse>\n> Text\n> </Verse>',
    '> <Verse>\n> ---\n> </Verse>',
    '- <Verse>\n  Text\n  </Verse>',
    '<Verse>\n<Verse>\nText\n</Verse>\n</Verse>',
  ])('leaves unsupported or literal tags unrecognized: %s', (source) => {
    expect(parseArticleObjects(source).filter(({ type }) => type === 'verse')).toEqual([]);
  });

  it('closes at the first </Verse> line even after fence or inline code markers', () => {
    for (const [source, expected] of [
      ['<Verse>\n```\n</Verse>\n```\n</Verse>', '```\n'],
      ['<Verse>\n`code\n</Verse>\ncode`\n</Verse>', '`code\n'],
    ]) {
      const verses = parseArticleObjects(source).filter(({ type }) => type === 'verse');
      expect(verses).toHaveLength(1);
      expect(source.slice(verses[0].contentFrom, verses[0].contentTo)).toBe(expected);
    }
  });

  it('does not attach a caption after closing </Verse>', () => {
    const source = '<Verse>\nFirst line\n</Verse>\nNext paragraph';
    const [verse] = parseArticleObjects(source);
    expect(verse.type).toBe('verse');
    expect(verse.caption).toBeNull();
  });

  it('terminates captions of preceding media objects before <Verse>', () => {
    const imageSource =
      '![Image](https://example.com/image.jpg)\nImage caption\n<Verse>\nLine\n</Verse>';
    const [image, verse1] = parseArticleObjects(imageSource);
    expect(image.caption?.text).toBe('Image caption');
    expect(verse1.type).toBe('verse');

    const gallerySource =
      '<Gallery>\n![Image](https://example.com/image.jpg)\n</Gallery>\nGallery caption\n<Verse>\nLine\n</Verse>';
    const [gallery, , verse2] = parseArticleObjects(gallerySource);
    expect(gallery.caption?.text).toBe('Gallery caption');
    expect(verse2.type).toBe('verse');

    const embedSource =
      '<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\nEmbed caption\n<Verse>\nLine\n</Verse>';
    const [embed, verse3] = parseArticleObjects(embedSource);
    expect(embed.caption?.text).toBe('Embed caption');
    expect(verse3.type).toBe('verse');

    const noCaptionSource = '![Image](https://example.com/image.jpg)\n<Verse>\nLine\n</Verse>';
    expect(parseArticleObjects(noCaptionSource)[0].caption).toBeNull();
  });

  it('suppresses images, embeds, and galleries inside <Verse>', () => {
    const source =
      '<Verse>\n![Image](https://example.com/image.jpg)\n<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\n<Gallery>\n![Nested](https://example.com/nested.jpg)\n</Gallery>\n</Verse>';
    const objects = parseArticleObjects(source);
    expect(objects.map(({ type }) => type)).toEqual(['verse']);
  });

  it('ignores <Verse> inside <Gallery>', () => {
    const source =
      '<Gallery>\n<Verse>\nText\n</Verse>\n![Image](https://example.com/image.jpg)\n</Gallery>';
    const objects = parseArticleObjects(source);
    expect(objects.map(({ type }) => type)).toEqual(['gallery', 'image']);
  });

  it('ignores <Gallery> tags inside <Verse> so later galleries are unaffected', () => {
    const withGallery =
      '<Verse>\n<Gallery>\n</Verse>\n\n<Gallery>\n![Img](https://example.com/a.jpg)\n</Gallery>';
    expect(parseArticleObjects(withGallery).map(({ type }) => type)).toEqual([
      'verse',
      'gallery',
      'image',
    ]);

    const withClosingTag = '<Verse>\n<Gallery>\n</Verse>\n\n</Gallery>';
    expect(parseArticleObjects(withClosingTag).map(({ type }) => type)).toEqual(['verse']);

    const withNestedVerse =
      '<Verse>\n<Gallery>\n</Verse>\n\n<Gallery>\n<Verse>\n![Img](https://example.com/a.jpg)\n</Verse>\n</Gallery>';
    expect(parseArticleObjects(withNestedVerse).map(({ type }) => type)).toEqual([
      'verse',
      'gallery',
      'image',
    ]);
  });
});
