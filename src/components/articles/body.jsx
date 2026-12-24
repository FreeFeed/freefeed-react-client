import { Fragment, useEffect, useId, useMemo, useRef } from 'react';
import { mentions } from 'social-text-tokenizer';
import { faLink, faTimes } from '@fortawesome/free-solid-svg-icons';

import { getDefaultAspectRatio } from '../link-preview/video';
import styles from './view.module.scss';
import { freefeedAttachmentId } from '../media-links/helpers';
import { useArticleImagePreviews } from './image-previews';
import { useLightboxItems } from '../post/attachments/visual/hooks';
import { attachmentPreviewUrl } from '../../services/api';
import { openLightbox } from '../../services/lightbox';
import { isLeftClick } from '../../utils';
import { isLocalLink, trimOrigin } from '../../utils/parse-text';
import { Link, useNouter } from '../../services/nouter';
import { intentToScroll } from '../../services/unscroll';
import { articleBreakPattern } from './markdown-objects';
import { getDefinitions, nodeText, normalizeSource, parseArticle } from './article-mdast';
import { getGallerySizes, gap } from '../post/attachments/visual/gallery';
import { useGallerySort } from './gallery-order';
import attachmentStyles from '../post/attachments/visual/visual.module.scss';

const tokenizeMentions = mentions();
const [iconWidth, iconHeight, , , iconPath] = faTimes.icon;
const [linkIconWidth, linkIconHeight, , , linkIconPath] = faLink.icon;
const safeProtocols = new Set(['http', 'https', 'mailto']);

// Only web, mail and relative URLs are safe to link.
function isSafeUrl(url) {
  const protocol = /^([^/?#:]+):/.exec(url.replace(/[\p{Cc}\s]/gu, ''))?.[1];
  return !protocol || safeProtocols.has(protocol.toLowerCase());
}

// A safe URL that is neither absolute, protocol-relative nor a fragment of this page.
function isRelativeUrl(url) {
  const clean = url.replace(/[\p{Cc}\s]/gu, '');
  return clean !== '' && isSafeUrl(clean) && !/^([^/?#:]+:|#|[/\\]{2})/.test(clean);
}

function findTitle(node) {
  if (node.type === 'heading' && node.depth === 1) {
    return node;
  }
  for (const child of node.children ?? []) {
    const title = findTitle(child);
    if (title) {
      return title;
    }
  }
  return null;
}

// Ids for the top-level headings below the title, unique within the article
function getHeadingIds(tree, title) {
  const ids = new Map();
  const used = new Set();
  for (const node of tree.children) {
    if (node.type !== 'heading' || node === title) {
      continue;
    }
    const base =
      nodeText(node)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-|-$/g, '') || 'section';
    let id = base;
    for (let n = 2; used.has(id); n++) {
      id = `${base}-${n}`;
    }
    used.add(id);
    ids.set(node, id);
  }
  return ids;
}

function scrollToHeading(id) {
  const heading = document.querySelector(`#${CSS.escape(id)}`);
  if (heading) {
    intentToScroll();
    heading.scrollIntoView({ behavior: 'smooth' });
  }
}

function decodeHash(hash) {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return '';
  }
}

// A left click on a heading link puts its hash into the URL and smoothly scrolls to the heading
function followHeadingLink(event, { location, navigate }) {
  const link = event.target.closest('a[data-heading-link]');
  if (!link || !isLeftClick(event)) {
    return false;
  }
  event.preventDefault();
  navigate({ ...location, hash: link.hash });
  scrollToHeading(decodeHash(link.hash));
  return true;
}

// A collapsed list of the headings, shown when they have at least two different levels
function TableOfContents({ tree }) {
  const nouter = useNouter();
  const headings = useMemo(() => [...getHeadingIds(tree, findTitle(tree))], [tree]);
  const depths = headings.map(([node]) => node.depth);
  if (new Set(depths).size < 2) {
    return null;
  }
  const minDepth = Math.min(...depths);
  return (
    <details className={styles.toc}>
      <summary>Contents</summary>
      <ul onClick={(event) => followHeadingLink(event, nouter)}>
        {headings.map(([node, id]) => (
          <li key={id} style={{ '--toc-level': node.depth - minDepth }}>
            <a href={`#${id}`} data-heading-link>
              {nodeText(node)}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

const renderChildren = (node, ctx) =>
  node.children?.map((child, index) => renderNode(child, ctx, index)) ?? [];

// The source text of a node that cannot be rendered.
const sourceText = ({ position }, ctx) =>
  ctx.source.slice(position.start.offset, position.end.offset);

function renderText({ value }, ctx, key) {
  const found = ctx.inLink ? [] : tokenizeMentions(value);
  if (found.length === 0) {
    return value;
  }
  const parts = [];
  let position = 0;
  for (const mention of found) {
    parts.push(
      value.slice(position, mention.offset),
      <Link key={mention.offset} to={`/${mention.text.slice(1)}`}>
        {mention.text}
      </Link>,
    );
    position = mention.offset + mention.text.length;
  }
  parts.push(value.slice(position));
  return <Fragment key={key}>{parts}</Fragment>;
}

// Relative links and links to the site's own domains go through the router.
function getRouterPath(url) {
  if (isRelativeUrl(url)) {
    return url;
  }
  return /^https?:\/\//i.test(url) && isLocalLink(url) ? trimOrigin(url) : null;
}

function renderLink({ url, title }, node, ctx, key) {
  const content = renderChildren(node, { ...ctx, inLink: true });
  const to = getRouterPath(url);
  if (to !== null) {
    return (
      <Link key={key} to={to} title={title ?? undefined}>
        {content}
      </Link>
    );
  }
  return isSafeUrl(url) ? (
    <a key={key} href={url} title={title ?? undefined}>
      {content}
    </a>
  ) : (
    <Fragment key={key}>{content}</Fragment>
  );
}

function resolveImage(node, ctx) {
  const target = node.type === 'imageReference' ? ctx.definitions.get(node.identifier) : node;
  return target && { url: target.url, title: target.title, alt: node.alt };
}

const getPreview = (node, ctx) => {
  const image = resolveImage(node, ctx);
  return image && ctx.previews?.get(freefeedAttachmentId(image.url));
};

// An image with a loaded preview becomes a sized <img>, any other image becomes its alt text.
// The size is set for gallery images; the source offset for the editable media images.
function renderImage(node, ctx, key, { size, sourceFrom } = {}) {
  const image = resolveImage(node, ctx);
  if (!image) {
    return sourceText(node, ctx);
  }
  const preview = getPreview(node, ctx);
  if (!preview) {
    return image.alt || '';
  }
  const attachmentId = preview.attachment.id;
  const dimensions = size ?? preview;
  const src = size
    ? attachmentPreviewUrl(
        attachmentId,
        'image',
        Math.max(1, Math.round(size.width * (preview.pixelRatio ?? 1))),
        Math.max(1, Math.round(size.height * (preview.pixelRatio ?? 1))),
      )
    : preview.src;
  const element = (
    <img
      src={src}
      alt={image.alt || ''}
      title={image.title ?? undefined}
      id={`${ctx.idPrefix}-${ctx.counter.index++}`}
      data-attachment-id={attachmentId}
      data-source-from={sourceFrom}
      width={dimensions.width}
      height={dimensions.height}
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  );
  const content = ctx.inLink ? (
    element
  ) : (
    <a href={attachmentPreviewUrl(attachmentId, 'original')} target="_blank" rel="noreferrer">
      {element}
    </a>
  );
  if (!ctx.editable || sourceFrom === undefined) {
    return <Fragment key={key}>{content}</Fragment>;
  }
  return (
    <span key={key} className={styles.removableImage}>
      {content}
      <button
        type="button"
        className={`${attachmentStyles.overlay} ${attachmentStyles['overlay--remove']} ${attachmentStyles['overlay--button']}`}
        data-remove-image={sourceFrom}
        aria-label={`Remove image${image.alt ? `: ${image.alt}` : ''}`}
        title="Remove image"
      >
        <svg
          className="fa-icon"
          aria-hidden="true"
          focusable="false"
          viewBox={`0 0 ${iconWidth} ${iconHeight}`}
        >
          <path fill="currentColor" d={iconPath} />
        </svg>
      </button>
    </span>
  );
}

// A standalone or gallery image with an optional caption. Images without a preview, and
// captionless images outside galleries (unless editable), stay inline in a paragraph.
function renderMediaImage(node, ctx, key) {
  const size = ctx.sizes?.get(node);
  const caption = node.children;
  if (
    !node.image ||
    !getPreview(node.image, ctx) ||
    (caption.length === 0 && !ctx.sizes && !ctx.editable)
  ) {
    return (
      <p key={key}>
        {node.image ? renderNode(node.image, ctx, 0) : node.value}
        {caption.length > 0 && ['\n', renderChildren(node, ctx)]}
      </p>
    );
  }
  const image = renderImage(node.image, ctx, 0, {
    size,
    sourceFrom: node.image.position.start.offset,
  });
  return (
    <figure key={key} style={size ? { width: size.width } : undefined}>
      {image}
      {caption.length > 0 && <figcaption>{renderChildren(node, ctx)}</figcaption>}
    </figure>
  );
}

function renderGallery(node, ctx, key) {
  const images = node.blocks.filter(
    (block) => block.type === 'article_image' && block.image && getPreview(block.image, ctx),
  );
  const layout = getGallerySizes(
    images.map((block) => getPreview(block.image, ctx).attachment),
    Math.max(1, Math.floor(ctx.width)),
  ).flatMap(({ items }) => items);
  const inner = { ...ctx, sizes: new Map(images.map((block, index) => [block, layout[index]])) };
  return (
    <figure key={key} className={styles.gallery} data-gallery-from={node.position.start.offset}>
      <div className={styles.galleryImages} style={{ '--gallery-gap': `${gap}px` }}>
        {node.blocks.map((block, index) => renderNode(block, inner, index))}
      </div>
      {node.children.length > 0 && <figcaption>{renderChildren(node, ctx)}</figcaption>}
    </figure>
  );
}

function renderVerse(node, ctx, key) {
  if (node.children.length === 0 || !node.children.map(nodeText).join('').trim()) {
    return null;
  }
  return (
    <div key={key} className={styles.verse}>
      {renderChildren(node, ctx)}
    </div>
  );
}

function renderEmbed(node, ctx, key) {
  return (
    <figure key={key} className={styles.embed}>
      <div
        className={styles.video}
        style={{ '--article-video-aspect-ratio': 1 / getDefaultAspectRatio(node.url) }}
      >
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(node.videoId)}`}
          title="YouTube video player"
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
        />
      </div>
      {node.children.length > 0 && <figcaption>{renderChildren(node, ctx)}</figcaption>}
    </figure>
  );
}

// Like mdast-util-to-hast: a list is loose if it or any of its items is spread.
function isLooseList({ spread, children }) {
  return spread || children.some((item) => item.spread ?? item.children.length > 1);
}

function renderListItem(node, ctx, key, tight) {
  return (
    <li key={key}>
      {typeof node.checked === 'boolean' && (
        <input type="checkbox" checked={node.checked} disabled readOnly />
      )}
      {node.children.map((child, index) =>
        tight && child.type === 'paragraph' ? (
          <Fragment key={index}>{renderChildren(child, ctx)}</Fragment>
        ) : (
          renderNode(child, ctx, index)
        ),
      )}
    </li>
  );
}

function renderTable(node, ctx, key) {
  const [head, ...body] = node.children;
  const renderRow = (row, Cell, index) => (
    <tr key={index}>
      {row.children.map((cell, column) => (
        <Cell
          key={column}
          style={node.align?.[column] ? { textAlign: node.align[column] } : undefined}
        >
          {renderChildren(cell, ctx)}
        </Cell>
      ))}
    </tr>
  );
  return (
    <table key={key}>
      <thead>{renderRow(head, 'th', 0)}</thead>
      {body.length > 0 && <tbody>{body.map((row, index) => renderRow(row, 'td', index))}</tbody>}
    </table>
  );
}

const elements = {
  paragraph: 'p',
  emphasis: 'em',
  strong: 'strong',
  delete: 'del',
  blockquote: 'blockquote',
};

function renderHeading(node, ctx, key) {
  const Heading = `h${node.depth}`;
  if (node === ctx.title) {
    return null;
  }
  const id = ctx.headingIds.get(node);
  return (
    <Heading key={key} id={id}>
      {renderChildren(node, ctx)}
      {ctx.headingLinks && id && (
        <a
          href={`#${id}`}
          className={styles.headingLink}
          data-heading-link
          aria-label="Link to this section"
          title="Link to this section"
        >
          <svg
            className="fa-icon"
            aria-hidden="true"
            focusable="false"
            viewBox={`0 0 ${linkIconWidth} ${linkIconHeight}`}
          >
            <path fill="currentColor" d={linkIconPath} />
          </svg>
        </a>
      )}
    </Heading>
  );
}

function renderList(node, ctx, key) {
  const List = node.ordered ? 'ol' : 'ul';
  const tight = !isLooseList(node);
  return (
    <List key={key} start={node.ordered && node.start !== 1 ? node.start : undefined}>
      {node.children.map((item, index) => renderListItem(item, ctx, index, tight))}
    </List>
  );
}

function renderLinkReference(node, ctx, key) {
  const definition = ctx.definitions.get(node.identifier);
  return definition ? renderLink(definition, node, ctx, key) : sourceText(node, ctx);
}

// Only a bare <br> is HTML that is rendered, any other HTML is shown as text.
function renderHtml({ value }, ctx, key) {
  const match = articleBreakPattern.exec(value);
  return match?.[0].length === value.length ? <br key={key} /> : value;
}

const renderers = {
  text: renderText,
  heading: renderHeading,
  inlineCode: (node, ctx, key) => <code key={key}>{node.value}</code>,
  code: (node, ctx, key) => (
    <pre key={key}>
      <code className={node.lang ? `language-${node.lang}` : undefined}>{`${node.value}\n`}</code>
    </pre>
  ),
  list: renderList,
  thematicBreak: (node, ctx, key) => <hr key={key} />,
  break: (node, ctx, key) => <br key={key} />,
  link: (node, ctx, key) => renderLink(node, node, ctx, key),
  linkReference: renderLinkReference,
  image: renderImage,
  imageReference: renderImage,
  definition: () => null,
  html: renderHtml,
  table: renderTable,
  footnoteReference: sourceText,
  footnoteDefinition: (node, ctx, key) => <p key={key}>{sourceText(node, ctx)}</p>,
  article_image: renderMediaImage,
  article_embed: renderEmbed,
  article_gallery: renderGallery,
  article_verse: renderVerse,
};

// Unknown nodes are replaced with their children.
function renderNode(node, ctx, key) {
  const Element = elements[node.type];
  if (Element) {
    return <Element key={key}>{renderChildren(node, ctx)}</Element>;
  }
  const render = renderers[node.type];
  if (render) {
    return render(node, ctx, key);
  }
  return node.children ? <Fragment key={key}>{renderChildren(node, ctx)}</Fragment> : null;
}

// Renders a tree made by parseArticle() into React elements. The source is used for the
// constructs that are shown as is.
export function renderArticle(
  tree,
  source,
  { previews, imageIdPrefix = '', width = 600, editableImages = false, headingLinks = false },
) {
  const title = findTitle(tree);
  const ctx = {
    source,
    previews,
    width,
    idPrefix: imageIdPrefix,
    editable: editableImages,
    definitions: getDefinitions(tree),
    title,
    headingIds: getHeadingIds(tree, title),
    headingLinks,
    counter: { index: 0 },
  };
  return renderChildren(tree, ctx);
}

export function renderArticleBody(
  source,
  imagePreviews,
  imageIdPrefix = '',
  width = 600,
  editableImages = false,
) {
  source = normalizeSource(source);
  return renderArticle(parseArticle(source), source, {
    previews: imagePreviews,
    imageIdPrefix,
    width,
    editableImages,
  });
}

export default function ArticleBody({
  source,
  onReorderGallery,
  onRemoveImage,
  withNavigation = false,
  maxImageHeight = window.innerHeight * 0.8,
}) {
  const elementRef = useRef(null);
  const imageIdPrefix = useId();
  const tree = useMemo(() => parseArticle(source), [source]);
  const { previews, width, ready } = useArticleImagePreviews(tree, elementRef, maxImageHeight);
  const attachments = useMemo(
    () => [...previews.values()].map(({ attachment }) => attachment),
    [previews],
  );
  const lightboxItems = useLightboxItems(attachments);
  const itemsById = useMemo(
    () => new Map(attachments.map((attachment, index) => [attachment.id, lightboxItems[index]])),
    [attachments, lightboxItems],
  );
  const editableImages = Boolean(onRemoveImage);
  const content = useMemo(
    () =>
      renderArticle(tree, normalizeSource(source), {
        previews,
        imageIdPrefix,
        width,
        editableImages,
        headingLinks: withNavigation,
      }),
    [tree, source, previews, imageIdPrefix, width, editableImages, withNavigation],
  );
  useGallerySort(elementRef, content, onReorderGallery);

  // Scroll to the heading from the URL hash once the images have got their sizes
  const nouter = useNouter();
  const hashId = withNavigation ? decodeHash(nouter.location.hash) : '';
  useEffect(() => {
    if (hashId && ready) {
      scrollToHeading(hashId);
    }
  }, [hashId, ready]);
  const onClick = (event) => {
    if (withNavigation && followHeadingLink(event, nouter)) {
      return;
    }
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
    <>
      {withNavigation && <TableOfContents tree={tree} />}
      <div ref={elementRef} className={styles.body} onClick={onClick}>
        {content}
      </div>
    </>
  );
}
