import { useCallback, useEffect, useRef, useState } from 'react';
import { editorViewCtx } from '@milkdown/kit/core';
import { uploadPlugin } from '@milkdown/kit/plugin/upload';
import { attachmentPreviewUrl } from '../../services/api';
import { useUploader } from '../uploader/uploader';

export const mediaNodeNames = new Set(['article_image', 'article_embed', 'article_gallery']);

// Media blocks cannot contain other blocks: insert after the block when inside its caption.
export function getMediaInsertPos(doc, position) {
  const $position = doc.resolve(position);
  return mediaNodeNames.has($position.parent.type.name) ? $position.after() : position;
}

// Mirrors plugin-upload's internal handleUpload, which is not exported.
export function insertUploaded(ctx, upload) {
  const view = ctx.get(editorViewCtx);
  const key = uploadPlugin.key();
  const id = Symbol('upload symbol');
  const pos = getMediaInsertPos(view.state.doc, view.state.selection.from);
  view.dispatch(view.state.tr.setMeta(key, { add: { id, pos } }));
  return upload(view.state.schema)
    .then((fragment) => {
      const found = key.getState(view.state).find(undefined, undefined, (spec) => spec.id === id);
      if (found.length > 0) {
        view.dispatch(
          view.state.tr
            .replaceWith(found[0].from, found[0].from, fragment)
            .setMeta(key, { remove: { id } }),
        );
      }
      return null;
    })
    .catch((error) => {
      // eslint-disable-next-line no-console
      console.error(error);
      if (!view.isDestroyed) {
        view.dispatch(view.state.tr.setMeta(key, { remove: { id } }));
      }
    });
}

export function useMilkdownUpload() {
  const pending = useRef(new Map());
  const [pendingCount, setPendingCount] = useState(0);
  const finish = useCallback((attachment, id) => {
    const resolve = pending.current.get(id);
    if (resolve) {
      pending.current.delete(id);
      resolve(attachment);
      setPendingCount(pending.current.size);
    }
  }, []);
  const { uploadFile, uploadProgressProps } = useUploader({ onSuccess: finish });

  useEffect(() => {
    for (const id of uploadProgressProps.uploadIds) {
      const status = uploadProgressProps.statuses[id];
      if (status?.error || status?.initial) {
        finish(null, id);
      }
    }
  }, [finish, uploadProgressProps]);

  useEffect(() => {
    const uploads = pending.current;
    // Do not resolve promises after unmount: Milkdown would insert into a destroyed view.
    return () => uploads.clear();
  }, []);

  const uploadImages = useCallback(
    async (files, schema, { gallery = false } = {}) => {
      const images = Array.from(files).filter((file) => file.type.startsWith('image/'));
      const uploads = Promise.all(
        images.map(
          (file) =>
            new Promise((resolve) => {
              pending.current.set(uploadFile(file), resolve);
            }),
        ),
      );
      // Queueing starts before Redux reports the first upload as loading.
      setPendingCount(pending.current.size);
      const results = await uploads;
      const markdown = results
        .filter(Boolean)
        .map((attachment) => {
          const alt = (attachment.fileName || 'image')
            .replace(/[\r\n]+/g, ' ')
            .replace(/([\\[\]])/g, '\\$1');
          return `![${alt}](${attachmentPreviewUrl(attachment.id, 'image')})`;
        })
        .join('\n\n');
      if (!markdown) {
        return [];
      }
      return gallery || images.length > 1
        ? schema.nodes.article_gallery.create({ source: `<Gallery>\n${markdown}\n</Gallery>` })
        : schema.nodes.article_image.create({ source: markdown });
    },
    [uploadFile],
  );
  const uploader = useCallback((files, schema) => uploadImages(files, schema), [uploadImages]);

  return { uploader, uploadImages, isUploading: pendingCount > 0, uploadProgressProps };
}
