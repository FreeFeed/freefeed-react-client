import { useId, useMemo, useRef } from 'react';
import { Remarkable, utils } from 'remarkable';
import { linkify } from 'remarkable/linkify';
import { mentions } from 'social-text-tokenizer';
import { faTimes } from '@fortawesome/free-solid-svg-icons';

import { getDefaultAspectRatio } from '../link-preview/video';
import styles from './view.module.scss';
import { freefeedAttachmentId } from '../media-links/helpers';
import { useArticleImagePreviews } from './image-previews';
import { useLightboxItems } from '../post/attachments/visual/hooks';
import { attachmentPreviewUrl } from '../../services/api';
import { openLightbox } from '../../services/lightbox';
import { isLeftClick } from '../../utils';
import { articleBreakPattern, parseArticleObjects } from './markdown-objects';
import { getGallerySizes, gap } from '../post/attachments/visual/gallery';
import { useGallerySort } from './gallery-order';
import attachmentStyles from '../post/attachments/visual/visual.module.scss';

const tokenizeMentions = mentions();
const markdown = new Remarkable({ html: false, typographer: false }).use(linkify);
const renderImage = markdown.renderer.rules.image;
const [iconWidth, iconHeight, , , iconPath] = faTimes.icon;
const removeIcon = `<svg class="fa-icon" aria-hidden="true" focusable="false" viewBox="0 0 ${iconWidth} ${iconHeight}"><path fill="currentColor" d="${iconPath}" /></svg>`;

markdown.inline.ruler.before('htmltag', 'article_break', (state, silent) => {
  const match = articleBreakPattern.exec(state.src.slice(state.pos, state.posMax));
  if (!match) {
    return false;
  }
  if (!silent) {
    state.push({ type: 'article_break', level: state.level });
  }
  state.pos += match[0].length;
  return true;
});
markdown.renderer.rules.article_break = () => '<br>';

markdown.renderer.rules.image = (...args) => {
  const [tokens, index, options, env] = args;
  const preview = env.imagePreviews?.get(freefeedAttachmentId(tokens[index].src));
  if (!preview) {
    return utils.escapeHtml(tokens[index].alt || '');
  }
  const attachmentId = preview.attachment.id;
  const size = env.gallerySizes?.[env.galleryImageIndex++];
  const dimensions = size ?? preview;
  const src = size
    ? attachmentPreviewUrl(
        attachmentId,
        'image',
        Math.max(1, Math.round(size.width * (preview.pixelRatio ?? 1))),
        Math.max(1, Math.round(size.height * (preview.pixelRatio ?? 1))),
      )
    : preview.src;
  const id = utils.escapeHtml(`${env.imageIdPrefix}-${env.imageIndex++}`);
  const image = renderImage([{ ...tokens[index], src }], 0, options, env).replace(
    '<img',
    `<img id="${id}" data-attachment-id="${attachmentId}"${tokens[index].articleFrom !== undefined ? ` data-source-from="${tokens[index].articleFrom}"` : ''} width="${dimensions.width}" height="${dimensions.height}" loading="lazy" referrerpolicy="no-referrer"`,
  );
  const withRemoveButton = (content) => {
    if (!env.editableImages || tokens[index].articleFrom === undefined) {
      return content;
    }
    const label = utils.escapeHtml(
      `Remove image${tokens[index].alt ? `: ${tokens[index].alt}` : ''}`,
    );
    return `<span class="${styles.removableImage}">${content}<button type="button" class="${attachmentStyles.overlay} ${attachmentStyles['overlay--remove']} ${attachmentStyles['overlay--button']}" data-remove-image="${tokens[index].articleFrom}" aria-label="${label}" title="Remove image">${removeIcon}</button></span>`;
  };
  for (let previous = index - 1; previous >= 0; previous--) {
    if (tokens[previous].type === 'link_close') {
      break;
    }
    if (tokens[previous].type === 'link_open') {
      return withRemoveButton(image);
    }
  }
  return withRemoveButton(
    `<a href="${utils.escapeHtml(attachmentPreviewUrl(attachmentId, 'original'))}" target="_blank" rel="noreferrer">${image}</a>`,
  );
};
markdown.renderer.rules.figure_open = (tokens, index, options, env) => {
  const size = env.gallerySizes?.[env.galleryImageIndex];
  return size ? `<figure style="width:${size.width}px">` : '<figure>';
};
markdown.renderer.rules.figure_close = () => '</figure>';
markdown.renderer.rules.figcaption_open = () => '<figcaption>';
markdown.renderer.rules.figcaption_close = () => '</figcaption>';
markdown.renderer.rules.article_gallery = (tokens, index, options, env) =>
  renderGallery(env.source, tokens[index].gallery, env);

function renderGallery(source, gallery, env) {
  const body = source.slice(gallery.contentFrom, gallery.contentTo);
  const galleryEnv = {
    ...env,
    source: body,
    galleryImageIndex: 0,
    contentFrom: gallery.contentFrom,
  };
  const tokens = markdown.parse(body, galleryEnv);
  const sizes = tokens
    .flatMap((token) => token.children ?? [])
    .filter((token) => token.type === 'image')
    .map((token) => env.imagePreviews?.get(freefeedAttachmentId(token.src)))
    .filter(Boolean)
    .map(({ attachment }) => attachment);
  galleryEnv.gallerySizes = getGallerySizes(sizes, Math.max(1, Math.floor(env.width))).flatMap(
    ({ items }) => items,
  );
  decorateTokens(tokens, body, parseArticleObjects(body), galleryEnv);
  const content = markdown.renderer.render(tokens, markdown.options, galleryEnv);
  env.imageIndex = galleryEnv.imageIndex;
  const caption =
    gallery.caption && env.showGalleryCaption !== false
      ? `<figcaption>${renderInline(gallery.caption.text, env)}</figcaption>`
      : '';
  return `<figure class="${styles.gallery}" data-gallery-from="${gallery.from}"><div class="${styles.galleryImages}" style="--gallery-gap:${gap}px">${content}</div>${caption}</figure>`;
}

export function renderArticleGallery(source, gallery, imagePreviews, width, showGalleryCaption) {
  const env = {
    imagePreviews,
    width,
    showGalleryCaption,
    imageIndex: 0,
    imageIdPrefix: `gallery-${gallery.from}`,
  };
  markdown.parse(source, env);
  return renderGallery(source, gallery, env);
}
markdown.renderer.rules.youtube_embed = (tokens, index, options, env) => {
  const { caption, url, videoId } = tokens[index];
  const aspectRatio = 1 / getDefaultAspectRatio(url);
  const captionHtml = caption ? `<figcaption>${renderInline(caption.text, env)}</figcaption>` : '';

  return `<figure class="${styles.embed}">
    <div class="${styles.video}" style="--article-video-aspect-ratio:${aspectRatio}">
      <iframe
        src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}"
        title="YouTube video player"
        loading="lazy"
        referrerpolicy="strict-origin-when-cross-origin"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowfullscreen></iframe>
    </div>${captionHtml}
  </figure>`;
};

function linkMentions(tokens) {
  let linkDepth = 0;

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];

    if (token.type === 'link_open') {
      linkDepth++;
    } else if (token.type === 'link_close') {
      linkDepth--;
    } else if (token.type === 'text' && linkDepth === 0) {
      const found = tokenizeMentions(token.content);
      if (found.length === 0) {
        continue;
      }

      const replacement = [];
      let position = 0;
      for (const mention of found) {
        replacement.push({ ...token, content: token.content.slice(position, mention.offset) });
        replacement.push({ type: 'link_open', href: `/${mention.text.slice(1)}`, title: '' });
        replacement.push({ ...token, content: mention.text });
        replacement.push({ type: 'link_close' });
        position = mention.offset + mention.text.length;
      }
      replacement.push({ ...token, content: token.content.slice(position) });
      tokens.splice(index, 1, ...replacement);
      index += replacement.length - 1;
    }
  }
}

function mediaBlocks(open, inline, close, objects, source, from, to, env) {
  const blocks = [];
  const appendBlock = (type, text) => {
    const children = parseInline(text, env);
    blocks.push(
      { ...open, type: `${type}_open` },
      { ...inline, children },
      { ...close, type: `${type}_close` },
    );
  };
  let position = from;
  for (const object of objects) {
    const image =
      object.type === 'image' && parseInline(source.slice(object.from, object.to), env)[0];
    if (
      object.type === 'image' &&
      ((!object.caption && !env.gallerySizes && !env.editableImages) ||
        !env.imagePreviews?.has(freefeedAttachmentId(image?.src)))
    ) {
      continue;
    }
    const before = source.slice(position, object.from).trim();
    if (before) {
      appendBlock('paragraph', before);
    }
    if (object.type === 'gallery_open' || object.type === 'gallery_close') {
      blocks.push(object);
    } else if (object.type === 'embed') {
      blocks.push({ ...object, type: 'youtube_embed' });
    } else {
      image.articleFrom = object.from + (env.contentFrom ?? 0);
      blocks.push(
        { ...open, type: 'figure_open' },
        {
          ...inline,
          children: [
            image,
            ...(object.caption
              ? [
                  { type: 'figcaption_open' },
                  ...parseInline(object.caption.text, env),
                  { type: 'figcaption_close' },
                ]
              : []),
          ],
        },
        { ...close, type: 'figure_close' },
      );
    }
    position = object.caption?.to ?? object.to;
  }
  const after = source.slice(position, to).trim();
  if (blocks.length > 0 && after) {
    appendBlock('paragraph', after);
  }
  return blocks;
}

function decorateTokens(tokens, source, objects, env) {
  objects = objects
    .flatMap((object) =>
      object.type === 'gallery'
        ? [
            { ...object.opening, type: 'gallery_open', gallery: object, caption: null },
            { ...object.closing, type: 'gallery_close', gallery: object, caption: object.caption },
          ]
        : [object],
    )
    .sort((a, b) => a.from - b.from);
  const lineOffsets = [0];
  let offset = 0;
  for (const line of source.split('\n')) {
    offset += line.length + 1;
    lineOffsets.push(offset);
  }
  for (const token of tokens) {
    if (token.type === 'inline') {
      linkMentions(token.children);
    }
  }

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];

    if (
      token.type !== 'paragraph_open' ||
      tokens[index + 1]?.type !== 'inline' ||
      tokens[index + 2]?.type !== 'paragraph_close'
    ) {
      continue;
    }

    const inline = tokens[index + 1];
    const lineFrom = lineOffsets[token.lines[0]];
    const lineTo = Math.min(lineOffsets[token.lines[1]], source.length);
    const paragraphObjects = objects.filter(
      (object) => object.from >= lineFrom && object.to <= lineTo,
    );
    const from = paragraphObjects[0]?.paragraph.from ?? lineFrom;
    const to = paragraphObjects.at(-1)?.paragraph.to ?? lineTo;
    const blocks = mediaBlocks(
      token,
      inline,
      tokens[index + 2],
      paragraphObjects,
      source,
      from,
      to,
      env,
    );
    if (blocks.length > 0) {
      tokens.splice(index, 3, ...blocks);
      index += blocks.length - 1;
    }
  }
  for (let index = 0; index < tokens.length; index++) {
    if (tokens[index].type !== 'gallery_open') {
      continue;
    }
    const closing = tokens.findIndex(
      (token, position) => position > index && token.type === 'gallery_close',
    );
    tokens.splice(index, closing - index + 1, {
      type: 'article_gallery',
      gallery: tokens[index].gallery,
    });
  }
}

function parseInline(source, env) {
  const [inline] = markdown.parseInline(source, env);
  linkMentions(inline.children);
  return inline.children;
}

function renderInline(source, env) {
  return markdown.renderer.renderInline(parseInline(source, env), markdown.options, env);
}

export function renderArticleBody(
  source,
  imagePreviews,
  imageIdPrefix = '',
  width = 600,
  editableImages = false,
) {
  source = source.replace(/\r\n?/g, '\n');
  const env = { source, width, imagePreviews, imageIdPrefix, imageIndex: 0, editableImages };
  const objects = parseArticleObjects(source);
  const tokens = markdown.parse(source, env);
  const titleIndex = tokens.findIndex(
    (token) => token.type === 'heading_open' && token.hLevel === 1,
  );

  if (titleIndex >= 0) {
    tokens.splice(titleIndex, 3);
  }

  decorateTokens(tokens, source, objects, env);
  return markdown.renderer.render(tokens, markdown.options, env);
}

export default function ArticleBody({
  source,
  onReorderGallery,
  onRemoveImage,
  maxImageHeight = window.innerHeight * 0.8,
}) {
  const elementRef = useRef(null);
  const imageIdPrefix = useId();
  const { previews, width } = useArticleImagePreviews(source, elementRef, maxImageHeight);
  const attachments = useMemo(
    () => [...previews.values()].map(({ attachment }) => attachment),
    [previews],
  );
  const lightboxItems = useLightboxItems(attachments);
  const itemsById = useMemo(
    () => new Map(attachments.map((attachment, index) => [attachment.id, lightboxItems[index]])),
    [attachments, lightboxItems],
  );
  const html = useMemo(
    () => renderArticleBody(source, previews, imageIdPrefix, width, Boolean(onRemoveImage)),
    [source, previews, imageIdPrefix, width, onRemoveImage],
  );
  useGallerySort(elementRef, html, onReorderGallery);
  const onClick = (event) => {
    const removeButton = event.target.closest('button[data-remove-image]');
    if (removeButton && onRemoveImage) {
      event.preventDefault();
      event.stopPropagation();
      onRemoveImage(Number(removeButton.dataset.removeImage));
      return;
    }
    if (!isLeftClick(event)) {
      return;
    }
    const target =
      event.target.closest('img[data-attachment-id]') ??
      event.target.closest('a')?.querySelector('img[data-attachment-id]');
    if (!target) {
      return;
    }
    const images = [...elementRef.current.querySelectorAll('img[data-attachment-id]')];
    const items = images.map((image) => ({
      ...itemsById.get(image.dataset.attachmentId),
      pid: image.id,
      msrc: image.src,
      caption: image.closest('figure')?.querySelector('figcaption')?.innerHTML ?? '',
    }));
    event.preventDefault();
    openLightbox(images.indexOf(target), items);
  };
  return (
    <div
      ref={elementRef}
      className={styles.body}
      onClick={onClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
