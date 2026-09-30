import { useMemo } from 'react';
import { Remarkable, utils } from 'remarkable';
import { linkify } from 'remarkable/linkify';
import { mentions } from 'social-text-tokenizer';

import {
  getDefaultAspectRatio,
  getVideoId,
  getVideoType,
  T_YOUTUBE_VIDEO,
} from '../link-preview/video';
import styles from './view.module.scss';
import { isAttachmentUrl } from '../media-links/helpers';

const tokenizeMentions = mentions();
const markdown = new Remarkable({ html: false, typographer: false }).use(linkify);
const renderImage = markdown.renderer.rules.image;

markdown.renderer.rules.image = (...args) => {
  const [tokens, index] = args;
  if (!isAttachmentUrl(tokens[index].src)) {
    return utils.escapeHtml(tokens[index].alt || '');
  }
  return renderImage(...args).replace('<img', '<img loading="lazy" referrerpolicy="no-referrer"');
};
markdown.renderer.rules.figure_open = () => '<figure>';
markdown.renderer.rules.figure_close = () => '</figure>';
markdown.renderer.rules.figcaption_open = () => '<figcaption>';
markdown.renderer.rules.figcaption_close = () => '</figcaption>';
markdown.renderer.rules.youtube_embed = (tokens, index) => {
  const { caption, url, videoId } = tokens[index];
  const aspectRatio = 1 / getDefaultAspectRatio(url);
  const captionHtml = caption ? `<figcaption>${renderInline(caption)}</figcaption>` : '';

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

function getYouTubeEmbed(content) {
  const lines = content.split('\n');

  if (
    (lines.length !== 3 && lines.length !== 4) ||
    !/^:::\s*embed$/.test(lines[0].trim()) ||
    lines.at(-1).trim() !== ':::'
  ) {
    return null;
  }

  const url = lines[1].trim();
  const caption = lines.length === 4 ? lines[2].trim() : '';
  const videoId = getVideoType(url) === T_YOUTUBE_VIDEO && getVideoId(url);

  return videoId && (lines.length === 3 || caption) ? { caption, url, videoId } : null;
}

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

function decorateTokens(tokens) {
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];

    if (token.type === 'inline') {
      linkMentions(token.children);
    }

    if (
      token.type !== 'paragraph_open' ||
      tokens[index + 1]?.type !== 'inline' ||
      tokens[index + 2]?.type !== 'paragraph_close'
    ) {
      continue;
    }

    const inline = tokens[index + 1];
    const embed = token.level === 0 && getYouTubeEmbed(inline.content);
    if (embed) {
      tokens.splice(index, 3, { type: 'youtube_embed', ...embed });
      continue;
    }

    const children = inline.children;
    if (
      children[0]?.type === 'image' &&
      isAttachmentUrl(children[0].src) &&
      children[1]?.type === 'softbreak' &&
      !children.slice(2).some(({ type }) => type === 'softbreak' || type === 'image')
    ) {
      token.type = 'figure_open';
      tokens[index + 2].type = 'figure_close';
      children.splice(1, 1, { type: 'figcaption_open' });
      children.push({ type: 'figcaption_close' });
    }
  }
}

function renderInline(source) {
  const env = {};
  const [inline] = markdown.parseInline(source, env);
  linkMentions(inline.children);
  return markdown.renderer.renderInline(inline.children, markdown.options, env);
}

export function renderArticleBody(source) {
  const env = {};
  const tokens = markdown.parse(source, env);
  const titleIndex = tokens.findIndex(
    (token) => token.type === 'heading_open' && token.hLevel === 1,
  );

  if (titleIndex >= 0) {
    tokens.splice(titleIndex, 3);
  }

  decorateTokens(tokens);
  return markdown.renderer.render(tokens, markdown.options, env);
}

export default function ArticleBody({ source }) {
  const html = useMemo(() => renderArticleBody(source), [source]);
  return <div className={styles.body} dangerouslySetInnerHTML={{ __html: html }} />;
}
