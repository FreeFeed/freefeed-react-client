import { useEffect } from 'react';

import { parseArticleObjects } from './markdown-objects';
import styles from './view.module.scss';
import attachmentStyles from '../post/attachments/visual/visual.module.scss';

export function removeGalleryImage(source, imageFrom) {
  const objects = parseArticleObjects(source);
  const image = objects.find(({ type, from }) => type === 'image' && from === imageFrom);
  const gallery =
    image &&
    objects.find(
      ({ type, contentFrom, contentTo }) =>
        type === 'gallery' && image.from >= contentFrom && image.to <= contentTo,
    );
  if (!image || !gallery) {
    return source;
  }
  const end = image.caption?.to ?? image.to;
  const cutEnd = end + (source[end] === '\n' ? 1 : 0);
  const removed = source.slice(0, image.from) + source.slice(cutEnd);
  const remaining = removed.slice(gallery.contentFrom, gallery.contentTo - (cutEnd - image.from));
  if (!remaining.trim()) {
    const galleryEnd = gallery.caption?.to ?? gallery.to;
    return (
      source.slice(0, gallery.from) +
      source.slice(galleryEnd + (source[galleryEnd] === '\n' ? 1 : 0))
    );
  }
  return removed;
}

export function reorderGallery(source, galleryFrom, order) {
  const objects = parseArticleObjects(source);
  const gallery = objects.find(({ type, from }) => type === 'gallery' && from === galleryFrom);
  if (!gallery) {
    return source;
  }
  const images = objects.filter(
    ({ type, from, to }) =>
      type === 'image' &&
      from >= gallery.contentFrom &&
      to <= gallery.contentTo &&
      order.includes(from),
  );
  if (images.length !== order.length || new Set(order).size !== order.length) {
    return source;
  }
  const fragments = new Map(
    images.map((image) => [image.from, source.slice(image.from, image.caption?.to ?? image.to)]),
  );
  for (let index = images.length - 1; index >= 0; index--) {
    const image = images[index];
    source =
      source.slice(0, image.from) +
      fragments.get(order[index]) +
      source.slice(image.caption?.to ?? image.to);
  }
  return source;
}

export function useGallerySort(elementRef, content, onReorder) {
  useEffect(() => {
    if (!onReorder) {
      return;
    }
    let cancelled = false;
    const sortables = [];
    async function attachSortables() {
      const { default: Sortable } = await import('sortablejs');
      if (cancelled) {
        return;
      }
      for (const container of elementRef.current.querySelectorAll(`.${styles.galleryImages}`)) {
        const figures = [...container.children].filter((element) =>
          element.querySelector('img[data-source-from]'),
        );
        if (figures.length < 2) {
          continue;
        }
        for (const figure of figures) {
          figure.dataset.galleryItem = '';
        }
        container.classList.add(styles.sortableGallery);
        const dragContainer = container.closest('[draggable="true"]');
        sortables.push(
          new Sortable(container, {
            draggable: '> figure[data-gallery-item]',
            forceFallback: true,
            animation: 150,
            ghostClass: styles.galleryGhost,
            filter: `.${attachmentStyles['overlay--button']}`,
            preventOnFilter: false,
            onChoose() {
              if (dragContainer) {
                dragContainer.draggable = false;
              }
            },
            onUnchoose() {
              if (dragContainer) {
                dragContainer.draggable = true;
              }
            },
            onEnd({ item, oldIndex, newIndex }) {
              if (oldIndex === newIndex) {
                return;
              }
              const order = [...container.children].flatMap((element) => {
                const image = element.querySelector('img[data-source-from]');
                return image ? [Number(image.dataset.sourceFrom)] : [];
              });
              // Restore React's DOM before updating the Markdown and rendering the new order.
              item.remove();
              container.insertBefore(item, container.children[oldIndex] ?? null);
              onReorder(Number(container.parentElement.dataset.galleryFrom), order);
            },
          }),
        );
      }
    }
    // eslint-disable-next-line no-console
    attachSortables().catch(console.error);
    return () => {
      cancelled = true;
      for (const sortable of sortables) {
        sortable.el.classList.remove(styles.sortableGallery);
        sortable.options.onUnchoose();
        sortable.destroy();
      }
    };
  }, [elementRef, content, onReorder]);
}
