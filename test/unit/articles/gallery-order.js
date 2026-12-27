import { describe, expect, it } from 'vitest';

import { removeGalleryImage, reorderGallery } from '../../../src/components/articles/gallery-order';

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

  it('removes the selected image and its caption without changing other content or references', () => {
    expect(removeGalleryImage(source, order[1])).toBe(source.replace(`${second}\n`, ''));
    expect(removeGalleryImage(source, order[2])).toBe(source.replace(`${third}\n`, ''));
  });

  it('removes the gallery and its common caption after removing the last image', () => {
    const oneImage = `<Gallery>\n${first}\n</Gallery>\nCommon **caption**`;
    expect(removeGalleryImage(oneImage, oneImage.indexOf(first))).toBe('');
  });

  it('keeps the gallery and its common caption when non-image content remains', () => {
    const gallery = `<Gallery>\n${first}\n\nKeep me\n</Gallery>\nCommon **caption**`;
    expect(removeGalleryImage(gallery, gallery.indexOf(first))).toBe(
      '<Gallery>\n\nKeep me\n</Gallery>\nCommon **caption**',
    );
  });

  it('removes only the gallery whose last image was removed', () => {
    const oneImage = `<Gallery>\n${first}\n</Gallery>\nCommon **caption**`;
    const other = `<Gallery>\n${second}\n\n${third}\n</Gallery>\nOther **caption**`;
    const doc = `Before\n\n${oneImage}\n\nBetween\n\n${other}\n\nAfter`;
    expect(removeGalleryImage(doc, doc.indexOf(first))).toBe(
      `Before\n\n\nBetween\n\n${other}\n\nAfter`,
    );
  });

  it('ignores missing images and images outside a gallery', () => {
    expect(removeGalleryImage(source, 0)).toBe(source);
    expect(removeGalleryImage(first, 0)).toBe(first);
  });
});
