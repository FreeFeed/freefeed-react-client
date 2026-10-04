import { useCallback, useEffect, useRef, useState } from 'react';
import { attachmentPreviewUrl } from '../../services/api';
import { useUploader } from '../uploader/uploader';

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

  const uploader = useCallback(
    async (files, schema) => {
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
      return images.length > 1
        ? schema.nodes.article_gallery.create({ source: `<Gallery>\n${markdown}\n</Gallery>` })
        : schema.nodes.article_image.create({ source: markdown });
    },
    [uploadFile],
  );

  return { uploader, isUploading: pendingCount > 0, uploadProgressProps };
}
