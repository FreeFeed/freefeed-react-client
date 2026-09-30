import { useEffect, useMemo, useState } from 'react';
import { Remarkable } from 'remarkable';

import { attachmentPreviewUrl } from '../../services/api';
import { getAttachmentInfo } from '../../services/batch-attachments-info';
import { freefeedAttachmentId } from '../media-links/helpers';
import { usePixelRatio } from '../hooks/pixel-ratio';
import { fitIntoBox } from '../post/attachments/visual/geometry';
import { useWidthOf } from '../post/attachments/visual/hooks';

const markdown = new Remarkable({ html: false });

export function useArticleImagePreviews(source, elementRef, maxHeight, horizontalPadding = 0) {
  const idsKey = useMemo(() => {
    const ids = new Set();
    for (const token of markdown.parse(source, {})) {
      for (const child of token.children ?? []) {
        if (child.type === 'image') {
          const id = freefeedAttachmentId(child.src);
          if (id) {
            ids.add(id);
          }
        }
      }
    }
    return [...ids].sort().join(',');
  }, [source]);
  const [attachments, setAttachments] = useState(new Map());
  const width = useWidthOf(elementRef) - horizontalPadding;
  const pixelRatio = usePixelRatio();

  useEffect(() => {
    if (!idsKey) {
      return;
    }

    let cancelled = false;
    const ids = idsKey.split(',');
    async function loadAttachments() {
      const results = await Promise.allSettled(ids.map(getAttachmentInfo));
      if (!cancelled) {
        setAttachments(
          new Map(
            results.map((result, index) => [
              ids[index],
              result.status === 'fulfilled' ? result.value : null,
            ]),
          ),
        );
      }
    }
    loadAttachments();
    return () => {
      cancelled = true;
    };
  }, [idsKey]);

  const previews = useMemo(() => {
    const previews = new Map();
    if (width <= 0) {
      return previews;
    }
    for (const [id, attachment] of attachments) {
      const w = attachment?.width ?? attachment?.imageSizes?.o?.w;
      const h = attachment?.height ?? attachment?.imageSizes?.o?.h;
      if (!['image', 'video'].includes(attachment?.mediaType) || !w || !h) {
        continue;
      }
      const visualAttachment = { ...attachment, width: w, height: h };
      const size = fitIntoBox(visualAttachment, Math.floor(width), Math.floor(maxHeight));
      previews.set(id, {
        attachment: visualAttachment,
        pixelRatio,
        ...size,
        src: attachmentPreviewUrl(
          id,
          'image',
          Math.max(1, Math.round(size.width * pixelRatio)),
          Math.max(1, Math.round(size.height * pixelRatio)),
        ),
      });
    }
    return previews;
  }, [attachments, width, maxHeight, pixelRatio]);
  return { previews, width };
}
