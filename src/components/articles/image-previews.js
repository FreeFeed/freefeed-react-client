import { useEffect, useMemo, useState } from 'react';

import { attachmentPreviewUrl } from '../../services/api';
import { getAttachmentInfo } from '../../services/batch-attachments-info';
import { freefeedAttachmentId } from '../media-links/helpers';
import { usePixelRatio } from '../hooks/pixel-ratio';
import { fitIntoBox } from '../post/attachments/visual/geometry';
import { useWidthOf } from '../post/attachments/visual/hooks';
import { getImageUrls } from './article-mdast';

export function useArticleImagePreviews(tree, elementRef, maxHeight, horizontalPadding = 0) {
  const idsKey = useMemo(() => {
    const ids = new Set(getImageUrls(tree).map(freefeedAttachmentId).filter(Boolean));
    return [...ids].sort().join(',');
  }, [tree]);
  // Attachments are stored with the key they were loaded for
  const [loaded, setLoaded] = useState({ idsKey: '', attachments: new Map() });
  const { attachments } = loaded;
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
        setLoaded({
          idsKey,
          attachments: new Map(
            results.map((result, index) => [
              ids[index],
              result.status === 'fulfilled' ? result.value : null,
            ]),
          ),
        });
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
  // Whether the previews are ready and the images have got their final sizes
  const ready = width > 0 && loaded.idsKey === idsKey;
  return { previews, width, ready };
}
