import { describe, expect, it } from 'vitest';

import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';

import {
  getDefinitions,
  getImageUrls,
  maskMedia,
  parseArticle,
} from '../../../src/components/articles/article-mdast';

const url1 =
  'https://stable-media.freefeed.net/attachments/11111111-2222-3333-4444-555555555555.jpg';
const url2 =
  'https://stable-media.freefeed.net/attachments/22222222-3333-4444-5555-666666666666.jpg';
const embed = '<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>';

const text = (node) =>
  node.children?.map(text).join('') ?? (node.type === 'text' ? node.value : '');

describe('parseArticle', () => {
  it('parses a standalone image with a caption', () => {
    const source = `Before\n\n![Alt](${url1} "Title")\nA *caption* with @alice\n\nAfter`;
    const tree = parseArticle(source);
    expect(tree.children.map(({ type }) => type)).toEqual([
      'paragraph',
      'article_image',
      'paragraph',
    ]);
    const node = tree.children[1];
    const imageFrom = source.indexOf('![Alt]');
    expect(node.value).toBe(`![Alt](${url1} "Title")`);
    expect(node.image).toMatchObject({ type: 'image', url: url1, alt: 'Alt', title: 'Title' });
    expect(node.image.position.start.offset).toBe(imageFrom);
    expect(node.image.position.end.offset).toBe(imageFrom + node.value.length);
    expect(node.position.start.offset).toBe(imageFrom);
    expect(node.position.end.offset).toBe(source.indexOf('\n\nAfter'));
    expect(node.children.map(({ type }) => type)).toEqual(['text', 'emphasis', 'text']);
    expect(node.children[1].position.start.offset).toBe(source.indexOf('*caption*'));
  });

  it('parses an image without a caption and keeps following lines out of it', () => {
    const tree = parseArticle(`![Alt](${url1})\n\nNot a caption`);
    expect(tree.children.map(({ type }) => type)).toEqual(['article_image', 'paragraph']);
    expect(tree.children[0].children).toEqual([]);
  });

  it('keeps images in lists and quotes as ordinary content', () => {
    const tree = parseArticle(`- ![Alt](${url1})\n\n> ![Alt](${url1})`);
    expect(tree.children.map(({ type }) => type)).toEqual(['list', 'blockquote']);
    expect(JSON.stringify(tree)).not.toContain('article_');
  });

  it('parses embeds with url, video id and a multiline caption', () => {
    const source = `${embed}\nFirst **line**\nsecond line\n\nAfter`;
    const [node, after] = parseArticle(source).children;
    expect(node).toMatchObject({
      type: 'article_embed',
      value: embed,
      url: 'https://youtu.be/dQw4w9WgXcQ',
      videoId: 'dQw4w9WgXcQ',
    });
    expect(node.position.start.offset).toBe(0);
    expect(text(node)).toBe('First line\nsecond line');
    expect(node.children[1].type).toBe('strong');
    expect(node.children[1].position.start.offset).toBe(source.indexOf('**line**'));
    expect(after.position.start.offset).toBe(source.indexOf('After'));
  });

  it('parses galleries with inner images at full-source offsets', () => {
    const prefix = 'Intro **text**\n\n';
    const source = `${prefix}<Gallery>\n![First](${url1})\nOne _caption_\n\nText\n\n![Second](${url2})\n</Gallery>\nCommon *caption*\nsecond line\n\nAfter`;
    const tree = parseArticle(source);
    expect(tree.children.map(({ type }) => type)).toEqual([
      'paragraph',
      'article_gallery',
      'paragraph',
    ]);
    const gallery = tree.children[1];
    expect(gallery.position.start.offset).toBe(prefix.length);
    expect(source.slice(gallery.position.start.offset, gallery.position.end.offset)).toBe(
      `<Gallery>\n![First](${url1})\nOne _caption_\n\nText\n\n![Second](${url2})\n</Gallery>\nCommon *caption*\nsecond line`,
    );
    expect(text(gallery)).toBe('Common caption\nsecond line');
    expect(gallery.children[1].position.start.offset).toBe(source.indexOf('*caption*'));
    expect(gallery.blocks.map(({ type }) => type)).toEqual([
      'article_image',
      'paragraph',
      'article_image',
    ]);
    const [first, paragraph, second] = gallery.blocks;
    expect(first.image).toMatchObject({ type: 'image', url: url1, alt: 'First' });
    expect(first.image.position.start.offset).toBe(source.indexOf('![First]'));
    expect(first.position.start.offset).toBe(source.indexOf('![First]'));
    expect(text(first)).toBe('One caption');
    expect(first.children[1].position.start.offset).toBe(source.indexOf('_caption_'));
    expect(paragraph.position.start.offset).toBe(source.indexOf('Text\n'));
    expect(second.image).toMatchObject({ url: url2, alt: 'Second' });
    expect(second.image.position.start.offset).toBe(source.indexOf('![Second]'));
    expect(second.children).toEqual([]);
    expect(tree.children[2].position.start.offset).toBe(source.indexOf('After'));
  });

  it('parses galleries without images', () => {
    const [gallery] = parseArticle('<Gallery>\n</Gallery>').children;
    expect(gallery).toMatchObject({ type: 'article_gallery', blocks: [], children: [] });
  });

  it('keeps unsupported media markup as text', () => {
    const tree = parseArticle('<Embed>https://example.com/video</Embed>\n\n```\n<Gallery>\n```');
    expect(tree.children.map(({ type }) => type)).toEqual(['paragraph', 'code']);
  });

  it('restores source offsets around media objects', () => {
    const source = `# Title\n\nFirst *para*\n\n${embed}\nCaption\n\n- item\n\n![Alt](${url1})\nCaption\n\nLast **para**`;
    const tree = parseArticle(source);
    expect(tree.children.map(({ type }) => type)).toEqual([
      'heading',
      'paragraph',
      'article_embed',
      'list',
      'article_image',
      'paragraph',
    ]);
    const starts = tree.children.map(({ position }) => position.start.offset);
    expect(starts).toEqual(
      ['# Title', 'First', '<Embed>', '- item', '![Alt]', 'Last'].map((s) => source.indexOf(s)),
    );
    const last = tree.children[5];
    expect(last.position.end.offset).toBe(source.length);
    expect(last.children[1].position.start.offset).toBe(source.indexOf('**para**'));
    expect(tree.children[1].children[1].position.start.offset).toBe(source.indexOf('*para*'));
  });

  it('normalizes line endings', () => {
    const source = `![Alt](${url1})\r\nCaption\r\n\r\nNext`;
    const [image, next] = parseArticle(source).children;
    expect(image.value).toBe(`![Alt](${url1})`);
    expect(text(image)).toBe('Caption');
    expect(next.position.start.offset).toBe(source.replace(/\r\n/g, '\n').indexOf('Next'));
  });

  it.each(['<br>', '<br/>', '<br />', '<BR>', '<Br  />'])(
    'parses %s as inline HTML and does not start an HTML block',
    (tag) => {
      const tree = parseArticle(`First${tag}Second\n\n${tag}\nLeading\n\n\`${tag}\``);
      expect(tree.children.map(({ type }) => type)).toEqual([
        'paragraph',
        'paragraph',
        'paragraph',
      ]);
      expect(tree.children[0].children.map(({ type, value }) => [type, value])).toEqual([
        ['text', 'First'],
        ['html', tag],
        ['text', 'Second'],
      ]);
      expect(tree.children[1].children.map(({ type }) => type)).toEqual(['html', 'text']);
      expect(tree.children[2].children[0].type).toBe('inlineCode');
    },
  );

  it('parses GFM tables, strikethrough and bare links', () => {
    const tree = parseArticle('| A | B |\n| :-- | --: |\n| ~~1~~ | 2 |\n\nhttps://freefeed.net');
    expect(tree.children[0]).toMatchObject({ type: 'table', align: ['left', 'right'] });
    expect(tree.children[0].children[1].children[0].children[0].type).toBe('delete');
    expect(tree.children[1].children[0]).toMatchObject({
      type: 'link',
      url: 'https://freefeed.net',
    });
  });

  describe('references', () => {
    it('resolves reference images and links in media objects', () => {
      const source = `![Ref][photo]\n[Caption][link]\n\n<Gallery>\n![In gallery][photo]\n[Gallery caption][link]\n</Gallery>\n[Common][link]\n\n${embed}\n[Video][link]\n\n[photo]: ${url1}\n[link]: https://example.com`;
      const [image, gallery, video, ...definitions] = parseArticle(source).children;
      expect(image.image).toMatchObject({ type: 'imageReference', identifier: 'photo' });
      expect(image.image.position.start.offset).toBe(0);
      expect(image.children[0]).toMatchObject({ type: 'linkReference', identifier: 'link' });
      expect(gallery.blocks).toHaveLength(1);
      expect(gallery.blocks[0].image).toMatchObject({
        type: 'imageReference',
        identifier: 'photo',
      });
      expect(gallery.blocks[0].image.position.start.offset).toBe(source.indexOf('![In gallery]'));
      expect(gallery.blocks[0].children[0].type).toBe('linkReference');
      expect(gallery.children[0].type).toBe('linkReference');
      expect(video.children[0].type).toBe('linkReference');
      expect(definitions.map(({ type }) => type)).toEqual(['definition', 'definition']);
    });

    it('collects definitions and image URLs', () => {
      const tree = parseArticle(
        `![A](${url1})\n\n![B][b]\n\n<Gallery>\n![C][c]\n![D](${url2})\n</Gallery>\n\n\`![Code](${url1})\`\n\n![Missing][missing]\n\n[b]: ${url2}\n[c]: ${url1}\n[b]: https://example.com`,
      );
      expect([...getDefinitions(tree)].map(([id, { url }]) => [id, url])).toEqual([
        ['b', url2],
        ['c', url1],
      ]);
      expect(getImageUrls(tree)).toEqual([url1, url2, url1, url2]);
    });

    it('does not emit editor-only reference nodes', () => {
      const types = parseArticle(`![A](${url1})\n\n[a]: https://example.com`).children.map(
        ({ type }) => type,
      );
      expect(types).toEqual(['article_image', 'definition']);
    });
  });

  describe('verse', () => {
    const rawProcessor = unified().use(remarkParse).use(remarkGfm);
    const parseUnexpanded = (source) =>
      maskMedia(source, (input) => rawProcessor.parse(input), { expand: false });

    it('preserves leading spaces, tabs, multiple internal spaces, and blank stanza lines', () => {
      const source =
        'Intro\n\n<Verse>\n  two   spaces\n    four spaces\n\t*tabbed*\n\nnext stanza\n</Verse>\nAfter';
      const [, verse, after] = parseArticle(source).children;
      expect(verse.type).toBe('article_verse');
      expect(verse.position.start.offset).toBe(source.indexOf('<Verse>'));
      expect(verse.position.end.offset).toBe(source.indexOf('</Verse>') + '</Verse>'.length);
      expect(verse.children.map((n) => [n.type, n.value])).toEqual([
        ['text', '  two   spaces'],
        ['break', undefined],
        ['text', '    four spaces'],
        ['break', undefined],
        ['text', '\t'],
        ['emphasis', undefined],
        ['break', undefined],
        ['break', undefined],
        ['text', 'next stanza'],
      ]);
      expect(verse.children[0].position.start.offset).toBe(source.indexOf('  two'));
      expect(verse.children[2].position.start.offset).toBe(source.indexOf('    four'));
      expect(verse.children[4].position.start.offset).toBe(source.indexOf('\t*tabbed*'));
      expect(verse.children[5].position.start.offset).toBe(source.indexOf('*tabbed*'));
      expect(after.type).toBe('paragraph');
      expect(after.position.start.offset).toBe(source.indexOf('After'));
    });

    it('supports inline formatting and reference links inside verse', () => {
      const source =
        '<Verse>\n*em* **strong** ~~del~~ `code` [link](https://example.com) [ref][r]\n</Verse>\n\n[r]: https://freefeed.net';
      const [verse, def] = parseArticle(source).children;
      expect(verse.type).toBe('article_verse');
      expect(def.type).toBe('definition');
      expect(verse.children.map(({ type }) => type)).toEqual([
        'emphasis',
        'text',
        'strong',
        'text',
        'delete',
        'text',
        'inlineCode',
        'text',
        'link',
        'text',
        'linkReference',
      ]);
      expect(verse.children[0].position.start.offset).toBe(source.indexOf('*em*'));
      expect(verse.children[2].position.start.offset).toBe(source.indexOf('**strong**'));
      expect(verse.children[10]).toMatchObject({ type: 'linkReference', identifier: 'r' });
      expect(verse.children[10].position.start.offset).toBe(source.indexOf('[ref][r]'));
    });

    it('disables block syntax inside verse', () => {
      const source =
        '<Verse>\n- item\n1. ordered\n> quote\n# heading\n---\n```js\ncode\n```\n    indented\n| a | b |\n| --- | --- |\n\n</Verse>';
      const [verse] = parseArticle(source).children;
      expect(verse.type).toBe('article_verse');
      const lines = verse.children.filter((n) => n.type !== 'break');
      expect(lines.map(({ type, value }) => [type, value])).toEqual([
        ['text', '- item'],
        ['text', '1. ordered'],
        ['text', '> quote'],
        ['text', '# heading'],
        ['text', '---'],
        ['text', '```js'],
        ['text', 'code'],
        ['text', '```'],
        ['text', '    indented'],
        ['text', '| a | b |'],
        ['text', '| --- | --- |'],
      ]);
    });

    it('handles empty verse and populates children when expand is false', () => {
      const [empty] = parseArticle('<Verse>\n</Verse>').children;
      expect(empty).toMatchObject({ type: 'article_verse', children: [] });

      const source = 'Before\n\n<Verse>\n  *line*\n</Verse>';
      const [, verse] = parseUnexpanded(source).children;
      expect(verse.type).toBe('article_verse');
      expect(verse.position.start.offset).toBe(source.indexOf('<Verse>'));
      expect(verse.position.end.offset).toBe(source.length);
      expect(verse.children.map(({ type, value }) => [type, value])).toEqual([
        ['text', '  '],
        ['emphasis', undefined],
      ]);
      expect(verse.children[0].position.start.offset).toBe(source.indexOf('  *line*'));
      expect(verse.children[1].position.start.offset).toBe(source.indexOf('*line*'));
    });

    it('preserves definition-like and footnote-definition-like lines inside verse', () => {
      const source =
        '<Verse>\n[chorus]: repeat\n[^1]: refrain\n[ref][r]\n</Verse>\n\n[r]: https://freefeed.net';
      const [verse, def] = parseArticle(source).children;
      expect(verse.type).toBe('article_verse');
      expect(def.type).toBe('definition');
      expect(verse.children.map((n) => [n.type, n.value])).toEqual([
        ['text', '[chorus]: repeat'],
        ['break', undefined],
        ['text', '[^1]: refrain'],
        ['break', undefined],
        ['linkReference', undefined],
      ]);
      expect(verse.children[0].position.start.offset).toBe(source.indexOf('[chorus]: repeat'));
      expect(verse.children[2].position.start.offset).toBe(source.indexOf('[^1]: refrain'));
      expect(verse.children[4]).toMatchObject({ type: 'linkReference', identifier: 'r' });

      const noRefs = parseArticle('<Verse>\n[chorus]: repeat\n[^1]: refrain\n</Verse>').children[0];
      expect(noRefs.children.map((n) => [n.type, n.value])).toEqual([
        ['text', '[chorus]: repeat'],
        ['break', undefined],
        ['text', '[^1]: refrain'],
      ]);
    });

    it('preserves trailing spaces and tabs on verse lines', () => {
      const source = '<Verse>\nplain  \t\n*italic*  \n</Verse>';
      const [verse] = parseArticle(source).children;
      expect(verse.children.map((n) => [n.type, n.value])).toEqual([
        ['text', 'plain  \t'],
        ['break', undefined],
        ['emphasis', undefined],
        ['text', '  '],
      ]);
      expect(verse.children[0].position).toMatchObject({
        start: { offset: source.indexOf('plain') },
        end: { offset: source.indexOf('\n*italic*') },
      });
      expect(verse.children[2].position).toMatchObject({
        start: { offset: source.indexOf('*italic*') },
        end: { offset: source.indexOf('*italic*') + '*italic*'.length },
      });
      expect(verse.children[3].position).toMatchObject({
        start: { offset: source.indexOf('*italic*') + '*italic*'.length },
        end: { offset: source.indexOf('\n</Verse>') },
      });
    });

    it('does not recognize <Verse> when expanding <Gallery>', () => {
      const source = `<Gallery>\n<Verse>\n![Img](${url1})\n</Verse>\n</Gallery>`;
      const tree = parseArticle(source);
      expect(tree.children).toHaveLength(1);
      const [gallery] = tree.children;
      expect(gallery.type).toBe('article_gallery');
      expect(JSON.stringify(tree)).not.toContain('article_verse');
      expect(gallery.blocks.filter(({ type }) => type === 'article_image')).toHaveLength(1);
    });
  });
});
