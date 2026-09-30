import { useId, useMemo, useRef } from 'react';
import { Remarkable, utils } from 'remarkable';
import { linkify } from 'remarkable/linkify';
import { mentions } from 'social-text-tokenizer';

import { getDefaultAspectRatio } from '../link-preview/video';
import styles from './view.module.scss';
import { freefeedAttachmentId } from '../media-links/helpers';
import { useArticleImagePreviews } from './image-previews';
import { useLightboxItems } from '../post/attachments/visual/hooks';
import { attachmentPreviewUrl } from '../../services/api';
import { openLightbox } from '../../services/lightbox';
import { isLeftClick } from '../../utils';
import { parseArticleObjects } from './markdown-objects';

const tokenizeMentions = mentions();
const markdown = new Remarkable({ html: false, typographer: false }).use(linkify);
const renderImage = markdown.renderer.rules.image;

markdown.renderer.rules.image = (...args) => {
  const [tokens, index, options, env] = args;
  const preview = env.imagePreviews?.get(freefeedAttachmentId(tokens[index].src));
  if (!preview) {
    return utils.escapeHtml(tokens[index].alt || '');
  }
  const attachmentId = preview.attachment.id;
  const id = utils.escapeHtml(`${env.imageIdPrefix}-${env.imageIndex++}`);
  const image = renderImage([{ ...tokens[index], src: preview.src }], 0, options, env).replace(
    '<img',
    `<img id="${id}" data-attachment-id="${attachmentId}" width="${preview.width}" height="${preview.height}" loading="lazy" referrerpolicy="no-referrer"`,
  );
  for (let previous = index - 1; previous >= 0; previous--) {
    if (tokens[previous].type === 'link_close') {
      break;
    }
    if (tokens[previous].type === 'link_open') {
      return image;
    }
  }
  return `<a href="${utils.escapeHtml(attachmentPreviewUrl(attachmentId, 'original'))}" target="_blank" rel="noreferrer">${image}</a>`;
};
markdown.renderer.rules.figure_open = () => '<figure>';
markdown.renderer.rules.figure_close = () => '</figure>';
markdown.renderer.rules.figcaption_open = () => '<figcaption>';
markdown.renderer.rules.figcaption_close = () => '</figcaption>';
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
      (!object.caption || !env.imagePreviews?.has(freefeedAttachmentId(image?.src)))
    ) {
      continue;
    }
    const before = source.slice(position, object.from).trim();
    if (before) {
      appendBlock('paragraph', before);
    }
    if (object.type === 'embed') {
      blocks.push({ ...object, type: 'youtube_embed' });
    } else {
      blocks.push(
        { ...open, type: 'figure_open' },
        {
          ...inline,
          children: [
            image,
            { type: 'figcaption_open' },
            ...parseInline(object.caption.text, env),
            { type: 'figcaption_close' },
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
}

function parseInline(source, env) {
  const [inline] = markdown.parseInline(source, env);
  linkMentions(inline.children);
  return inline.children;
}

function renderInline(source, env) {
  return markdown.renderer.renderInline(parseInline(source, env), markdown.options, env);
}

export function renderArticleBody(source, imagePreviews, imageIdPrefix = '') {
  source = source.replace(/\r\n?/g, '\n');
  const env = { imagePreviews, imageIdPrefix, imageIndex: 0 };
  const objects = parseArticleObjects(source).filter(({ type }) => type !== 'gallery');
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

export default function ArticleBody({ source }) {
  const elementRef = useRef(null);
  const imageIdPrefix = useId();
  const previews = useArticleImagePreviews(source, elementRef, window.innerHeight * 0.8);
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
    () => renderArticleBody(source, previews, imageIdPrefix),
    [source, previews, imageIdPrefix],
  );
  const onClick = (event) => {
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
