import { useCallback, useEffect, useRef, useState } from 'react';
import { editorViewCtx } from '@milkdown/kit/core';
import { uploadPlugin } from '@milkdown/kit/plugin/upload';
import { attachmentPreviewUrl } from '../../services/api';
import { useUploader } from '../uploader/uploader';

export const mediaNodeNames = new Set(['article_image', 'article_embed', 'article_gallery']);

// Media and verse blocks cannot contain other blocks: insert after the block when inside one.
export function getMediaInsertPos(doc, position) {
  const $position = doc.resolve(position);
  const parentName = $position.parent.type.name;
  return mediaNodeNames.has(parentName) || parentName === 'article_verse'
    ? $position.after()
    : position;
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

  const uploadImagesMarkdown = useCallback(
    async (files, { gallery = false } = {}) => {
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
        return null;
      }
      const isGallery = gallery || images.length > 1;
      return {
        markdown: isGallery ? `<Gallery>\n${markdown}\n</Gallery>` : markdown,
        isGallery,
      };
    },
    [uploadFile],
  );
  const uploadImages = useCallback(
    async (files, schema, options) => {
      const uploaded = await uploadImagesMarkdown(files, options);
      if (!uploaded) {
        return [];
      }
      return uploaded.isGallery
        ? schema.nodes.article_gallery.create({ source: uploaded.markdown })
        : schema.nodes.article_image.create({ source: uploaded.markdown });
    },
    [uploadImagesMarkdown],
  );
  const uploader = useCallback((files, schema) => uploadImages(files, schema), [uploadImages]);

  return {
    uploader,
    uploadImages,
    uploadImagesMarkdown,
    isUploading: pendingCount > 0,
    uploadProgressProps,
  };
}
