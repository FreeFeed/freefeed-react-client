import { describe, expect, it } from 'vitest';

import { reorderGallery } from '../../../src/components/articles/gallery-order';

describe('Gallery image order', () => {
  const first = '![First](https://example.org/image)\nFirst **caption**';
  const second = '![Second][photo]\nSecond *caption*';
  const third = '![Third](https://example.org/image)';
  const source = `Before\n\n<Gallery>\n${first}\n\n${second}\n\n${third}\n</Gallery>\nGallery caption\n\nAfter\n\n[photo]: https://example.org/image`;
  const from = source.indexOf('<Gallery>');
  const order = [first, second, third].map((image) => source.indexOf(image));

  it('moves complete image sources with captions without changing surrounding Markdown', () => {
    expect(reorderGallery(source, from, [order[2], order[0], order[1]])).toBe(
      `Before\n\n<Gallery>\n${third}\n\n${first}\n\n${second}\n</Gallery>\nGallery caption\n\nAfter\n\n[photo]: https://example.org/image`,
    );
  });

  it('leaves unrendered images in their slots', () => {
    expect(reorderGallery(source, from, [order[2], order[0]])).toBe(
      `Before\n\n<Gallery>\n${third}\n\n${second}\n\n${first}\n</Gallery>\nGallery caption\n\nAfter\n\n[photo]: https://example.org/image`,
    );
  });

  it('does not change an unchanged order', () => {
    expect(reorderGallery(source, from, order)).toBe(source);
  });

  it.each([[0], [order[0], order[0]], [source.length]])(
    'rejects invalid positions: %s',
    (...positions) => {
      expect(reorderGallery(source, from, positions)).toBe(source);
    },
  );

  it('does not reorder images outside the selected gallery', () => {
    expect(reorderGallery(source, 0, order)).toBe(source);
    expect(reorderGallery(source, from, [order[0], source.indexOf('Before')])).toBe(source);
  });
});
