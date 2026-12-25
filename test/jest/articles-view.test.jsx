/* global CONFIG, vi, beforeEach, afterEach, describe, expect, it */
import { createMemoryHistory } from 'history';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { applyMiddleware, combineReducers, createStore } from 'redux';
import { Provider } from 'react-redux';

import { articlesRoute } from '../../src/components/articles/routes';
import { apiMiddleware } from '../../src/redux/middlewares/api-mw';
import { onResponseMiddleware } from '../../src/redux/middlewares/on-response-mw';
import { optimisticLikesMiddleware } from '../../src/redux/middlewares/optimistic-likes-mw';
import { posts } from '../../src/redux/reducers/posts';
import { users } from '../../src/redux/reducers';
import {
  article,
  articleActionStatus,
  articleLoadStatus,
  articleToPublish,
} from '../../src/redux/reducers/articles';
import {
  attachmentPreviewUrl,
  deleteArticle as deleteArticleRequest,
  detachArticle as detachArticleRequest,
  getArticle as getArticleRequest,
  getLikesOnly as getLikesOnlyRequest,
  likePost as likePostRequest,
  unlikePost as unlikePostRequest,
  getAttachmentsInfo,
} from '../../src/services/api';
import ArticleBodyComponent from '../../src/components/articles/body';
import { Route, Router } from '../../src/services/nouter';
import { openLightbox } from '../../src/services/lightbox';
import {
  DISPLAYNAMES_BOTH,
  DISPLAYNAMES_DISPLAYNAME,
  DISPLAYNAMES_USERNAME,
} from '../../src/utils/frontend-preferences-options';
import { StateProvider } from './state-provider';
import { articleObjectCases } from '../fixtures/article-objects';
import { parseArticleObjects } from '../../src/components/articles/markdown-objects';
import { getGallerySizes } from '../../src/components/post/attachments/visual/gallery';

function ArticleBody({ showHDRImages = false, ...props }) {
  return (
    <StateProvider state={{ showHDRImages }}>
      <ArticleBodyComponent {...props} />
    </StateProvider>
  );
}

vi.mock('../../src/services/lightbox');
vi.mock('../../src/components/user-card', () => ({
  default: ({ username, forwardedRef }) => <div ref={forwardedRef}>Card of {username}</div>,
}));
vi.mock('../../src/components/articles/list', () => ({ default: () => null }));

vi.mock('../../src/services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getArticle: vi.fn(),
  detachArticle: vi.fn(),
  deleteArticle: vi.fn(),
  getLikesOnly: vi.fn(),
  likePost: vi.fn(),
  unlikePost: vi.fn(),
  getAttachmentsInfo: vi.fn(),
}));

const imageUrl = attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image');
const previewUrl = attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image', 600, 450);

describe('Article page', () => {
  const rootReducer = combineReducers({
    article,
    articleActionStatus,
    articleLoadStatus,
    articleToPublish,
    posts,
    users,
    authenticated: (state = false) => state,
    serverTimeAhead: (state = 0) => state,
    user: (
      state = {
        id: 'author-id',
        frontendPreferences: { timeDisplay: { amPm: false, absolute: false } },
      },
    ) => state,
  });

  let lastStore;

  const renderPage = (
    path = '/articles/article-id',
    { userId = 'author-id', displayNames } = {},
  ) => {
    const store = (lastStore = createStore(
      rootReducer,
      {
        user: {
          id: userId,
          username: userId === 'author-id' ? 'david' : 'someone',
          frontendPreferences: { displayNames, timeDisplay: { amPm: false, absolute: false } },
        },
      },
      applyMiddleware(optimisticLikesMiddleware, apiMiddleware, onResponseMiddleware),
    ));
    const history = createMemoryHistory({ initialEntries: [path] });

    render(
      <Provider store={store}>
        <Router history={history}>
          <Route path="/" nest>
            {articlesRoute('articles')}
          </Route>
        </Router>
      </Provider>,
    );

    return history;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    getAttachmentsInfo.mockImplementation(async (ids) => ({
      json: async () => ({
        attachments: ids.map((id) => ({ id, mediaType: 'image', width: 1600, height: 1200 })),
        idsNotFound: [],
      }),
    }));
  });

  afterEach(() => vi.unstubAllGlobals());

  it('renders the syntax help page instead of an article', async () => {
    renderPage('/articles/help');

    expect(await screen.findByRole('heading', { name: /^Markdown syntax/ })).toBeVisible();
    expect(screen.getByText('Contents')).toBeInTheDocument();
    expect(getArticleRequest).not.toHaveBeenCalled();
  });

  it.each(['<br>', '<br/>', '<br />', '<BR>', '<Br  />'])(
    'renders only attribute-free breaks outside code: %s',
    (tag) => {
      const { container } = render(
        <ArticleBody
          source={`First${tag}Second\n\n${tag}\n\n<Gallery>\n</Gallery>\nCaption${tag}line\n\n| Cell |\n| --- |\n| First${tag}Second |\n\n\`${tag}\`\n\n\`\`\`html\n${tag}\n\`\`\`\n\n\\${tag}\n\n&lt;br&gt;\n\n<br onclick="alert(1)">\n\n<br class="example" />\n\n<script>alert(1)</script>`}
        />,
      );
      expect(container.querySelectorAll('br')).toHaveLength(4);
      expect(container.querySelector('p').innerHTML).toBe('First<br>Second');
      expect(container.querySelectorAll('p')[1].innerHTML).toBe('<br>');
      expect(container.querySelector('figcaption').innerHTML).toBe('Caption<br>line');
      expect(container.querySelector('td').innerHTML).toBe('First<br>Second');
      expect(container.querySelector('pre code').textContent).toBe(`${tag}\n`);
      expect(container).toHaveTextContent('<br onclick="alert(1)">');
      expect(container).toHaveTextContent('<br class="example" />');
      expect(container.querySelector('script, [onclick], br[class]')).toBeNull();
    },
  );

  it.each(articleObjectCases)(
    'uses shared object boundaries: $name',
    async ({ source, types, captions, captionText }) => {
      const objects = parseArticleObjects(source);
      expect(objects.map(({ type }) => type)).toEqual(types);
      expect(objects.map(({ caption }) => caption?.text ?? null)).toEqual(captions);
      for (const object of objects) {
        if (object.caption) {
          expect(source.slice(object.caption.from, object.caption.to)).toBe(object.caption.text);
        }
      }
      render(<ArticleBody source={source} />);
      await waitFor(() => {
        expect(document.querySelectorAll('img[data-attachment-id]')).toHaveLength(
          types.filter((type) => type === 'image').length,
        );
        expect(screen.queryAllByTitle('YouTube video player')).toHaveLength(
          types.filter((type) => type === 'embed').length,
        );
      });
      expect(
        [...document.querySelectorAll('figcaption')].map((caption) =>
          caption.textContent.replace(/\s+/g, ' ').trim(),
        ),
      ).toEqual(captionText);
      if (types.includes('gallery')) {
        expect(document.querySelector('figure[data-gallery-from]')).not.toBeNull();
        expect(document.body).not.toHaveTextContent('<Gallery>');
        expect(document.body).not.toHaveTextContent('</Gallery>');
        expect(document.querySelector('gallery')).toBeNull();
      }
    },
  );

  it('lays out a gallery using post geometry and opens individual captions in document order', async () => {
    vi.stubGlobal('devicePixelRatio', 2);
    const id = '66666666-6666-4666-8666-666666666666';
    const url = attachmentPreviewUrl(id, 'image');
    const source = `![Before](${url})\n\n<Gallery>\n![First](${url})\n**Caption** with @alice\n\n![Second](${url})\n</Gallery>\nCommon _caption_\nsecond line\n\n![After](${url})`;
    render(<ArticleBody source={source} />);
    const first = await screen.findByRole('img', { name: 'First' });
    const second = screen.getByRole('img', { name: 'Second' });
    expect(screen.queryByRole('button', { name: /^Remove image/ })).toBeNull();
    const gallery = first.closest('figure[data-gallery-from]');
    expect(gallery.querySelector(':scope > figcaption')).toHaveTextContent(
      'Common caption second line',
    );
    expect(gallery.querySelector(':scope > figcaption em')).toHaveTextContent('caption');
    const sizes = getGallerySizes(
      [
        { width: 1600, height: 1200 },
        { width: 1600, height: 1200 },
      ],
      600,
    ).flatMap(({ items }) => items);
    for (const [index, image] of [first, second].entries()) {
      expect(image).toHaveAttribute('width', `${sizes[index].width}`);
      expect(image).toHaveAttribute('height', `${sizes[index].height}`);
      expect(image).toHaveAttribute(
        'src',
        attachmentPreviewUrl(
          id,
          'image',
          Math.round(sizes[index].width * 2),
          Math.round(sizes[index].height * 2),
        ),
      );
      expect(image.closest('figure').style.width).toBe(`${sizes[index].width}px`);
    }
    expect(getAttachmentsInfo).toHaveBeenCalledTimes(1);
    fireEvent.click(second);
    const [index, items] = openLightbox.mock.calls[0];
    expect(index).toBe(2);
    expect(items).toHaveLength(4);
    expect(new Set(items.map(({ pid }) => pid)).size).toBe(4);
    expect(items[1].caption).toContain('<strong>Caption</strong>');
    expect(items[1].caption).toContain('href="/alice"');
    expect(items[2].caption).toBe('');
  });

  it('keeps reference images and safe fallback text inside galleries', async () => {
    render(
      <ArticleBody
        source={`<Gallery>\n![Reference][photo]\n[Caption][link]\n\n![External](https://example.com/image.jpg)\n</Gallery>\n[Common][link]\n\n[photo]: ${imageUrl}\n[link]: https://example.com`}
      />,
    );
    const image = await screen.findByRole('img', { name: 'Reference' });
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.getByText('External')).toBeVisible();
    const gallery = image.closest('figure[data-gallery-from]');
    expect(gallery.querySelector(':scope > figcaption a')).toHaveAttribute(
      'href',
      'https://example.com',
    );
    fireEvent.click(image);
    expect(openLightbox.mock.calls[0][1][0].caption).toContain('href="https://example.com"');
  });

  it.each([
    '<Gallery>\n</Gallery>',
    '<Gallery>\nFirst\n\nSecond\n</Gallery>\n\n<Gallery>\nThird\n</Gallery>\nCaption',
    'Before\n<Gallery>\nText\n</Gallery>\nCaption\n<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\nVideo caption',
  ])('renders gallery boundaries across paragraphs without leaking tags: %s', (source) => {
    render(<ArticleBody source={source} />);
    const objects = parseArticleObjects(source);
    expect(document.querySelectorAll('figure[data-gallery-from]')).toHaveLength(
      objects.filter(({ type }) => type === 'gallery').length,
    );
    expect(document.body).not.toHaveTextContent('<Gallery>');
    expect(document.body).not.toHaveTextContent('</Gallery>');
    for (const caption of objects
      .filter(({ type }) => type === 'gallery')
      .map(({ caption }) => caption?.text)
      .filter(Boolean)) {
      expect(screen.getByText(caption)).toBeVisible();
    }
  });

  it('renders verse with inline formatting, mentions, preserved spaces, and line breaks', () => {
    const source =
      '<Verse>\n  First   *line* with @alice\n\t**Second** ~~line~~ `code`\n\nNext stanza [link](https://example.com)\n</Verse>\nAfter';
    const { container } = render(<ArticleBody source={source} />);
    const verse = container.querySelector('[class*="verse"]');
    expect(verse).not.toBeNull();
    expect(document.body).not.toHaveTextContent('<Verse>');
    expect(document.body).not.toHaveTextContent('</Verse>');
    expect(verse.textContent).toBe('  First   line with @alice\tSecond line codeNext stanza link');
    expect(verse.querySelector('em')).toHaveTextContent('line');
    expect(verse.querySelector('strong')).toHaveTextContent('Second');
    expect(verse.querySelector('del')).toHaveTextContent('line');
    expect(verse.querySelector('code')).toHaveTextContent('code');
    expect(verse.querySelector('a[href="/alice"]')).toHaveTextContent('@alice');
    expect(verse.querySelector('a[href="https://example.com"]')).toHaveTextContent('link');
    expect(verse.querySelectorAll('br')).toHaveLength(3);
    expect(verse.nextElementSibling.tagName).toBe('P');
    expect(verse.nextElementSibling).toHaveTextContent('After');
  });

  it.each(['<Verse>\n</Verse>', '<Verse>\n   \n\t\n</Verse>'])(
    'ignores empty or whitespace-only verse blocks: %s',
    (source) => {
      const { container } = render(<ArticleBody source={`Before\n\n${source}\n\nAfter`} />);
      expect(container.querySelector('[class*="verse"]')).toBeNull();
      expect(document.body).not.toHaveTextContent('<Verse>');
      expect(document.body).not.toHaveTextContent('</Verse>');
    },
  );

  it('batches unique visual attachment IDs and displays existing previews at the required resolution', async () => {
    vi.stubGlobal('devicePixelRatio', 2);
    const ids = [
      '22222222-2222-4222-8222-222222222222',
      '33333333-3333-4333-8333-333333333333',
      '44444444-4444-4444-8444-444444444444',
      '55555555-5555-4555-8555-555555555555',
      '99999999-9999-4999-8999-999999999999',
    ];
    let finishRequest;
    getAttachmentsInfo.mockImplementationOnce(
      () => new Promise((resolve) => (finishRequest = resolve)),
    );
    const source = `![Wide](https://stable-media.freefeed.net/attachments/p1/${ids[0]}.jpg)

![Repeated](${attachmentPreviewUrl(ids[0], 'original')})

![Small][picture]

[picture]: ${attachmentPreviewUrl(ids[1], 'image')}

![Missing](${attachmentPreviewUrl(ids[2], 'image')})

![Video](${attachmentPreviewUrl(ids[3], 'image')})

![Audio](${attachmentPreviewUrl(ids[4], 'image')})

\`![Code](${imageUrl})\`

${imageUrl}`;
    const { rerender } = render(<ArticleBody source={source} />);

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await waitFor(() => expect(getAttachmentsInfo).toHaveBeenCalledExactlyOnceWith(ids));
    finishRequest({
      json: async () => ({
        attachments: [
          { id: ids[0], mediaType: 'image', width: 1600, height: 1200 },
          { id: ids[1], mediaType: 'image', width: 100, height: 100 },
          { id: ids[3], mediaType: 'video', width: 1600, height: 1200 },
          { id: ids[4], mediaType: 'audio' },
        ],
        idsNotFound: [ids[2]],
      }),
    });

    expect(await screen.findByRole('img', { name: 'Wide' })).toHaveAttribute(
      'src',
      attachmentPreviewUrl(ids[0], 'image', 1200, 900),
    );
    expect(screen.getByRole('img', { name: 'Repeated' })).toHaveAttribute(
      'src',
      attachmentPreviewUrl(ids[0], 'image', 1200, 900),
    );
    expect(screen.getByRole('img', { name: 'Small' })).toHaveAttribute(
      'src',
      attachmentPreviewUrl(ids[1], 'image', 200, 200),
    );
    expect(screen.getByRole('img', { name: 'Video' })).toHaveAttribute(
      'src',
      attachmentPreviewUrl(ids[3], 'image', 1200, 900),
    );
    expect(screen.getAllByRole('img')).toHaveLength(4);
    expect(screen.getByText('Missing')).toBeVisible();
    expect(screen.getByText('Audio')).toBeVisible();

    fireEvent.click(screen.getByRole('img', { name: 'Video' }));
    expect(openLightbox).toHaveBeenCalledWith(
      3,
      expect.arrayContaining([
        expect.objectContaining({
          type: 'video',
          videoSrc: attachmentPreviewUrl(ids[3], 'video'),
          msrc: attachmentPreviewUrl(ids[3], 'image', 1200, 900),
          width: 1600,
          height: 1200,
        }),
      ]),
    );

    rerender(<ArticleBody source={`${source}\n\nMore text`} />);
    expect(getAttachmentsInfo).toHaveBeenCalledTimes(1);
  });

  it('opens images in document order with captions and distinct thumbnails', async () => {
    render(
      <ArticleBody
        source={`![First](${imageUrl})\n**Caption** with @alice\n\n![Second](${imageUrl})\n\n[![Linked](${imageUrl})](https://example.com)`}
      />,
    );
    const first = await screen.findByRole('img', { name: 'First' });
    const second = screen.getByRole('img', { name: 'Second' });
    const linked = screen.getByRole('img', { name: 'Linked' });

    fireEvent.click(second);

    const [index, items] = openLightbox.mock.calls[0];
    expect(index).toBe(1);
    expect(items).toHaveLength(3);
    expect(items.map(({ pid }) => pid)).toEqual([first.id, second.id, linked.id]);
    expect(new Set(items.map(({ pid }) => pid)).size).toBe(3);
    expect(items[0].caption).toContain('<strong>Caption</strong>');
    expect(items[0]).toMatchObject({
      type: 'image',
      src: imageUrl,
      msrc: previewUrl,
      originalSrc: attachmentPreviewUrl(
        '11111111-2222-3333-4444-555555555555',
        'original',
        null,
        null,
        {
          download: true,
        },
      ),
      width: 1600,
      height: 1200,
    });
    expect(first.closest('a')).toHaveAttribute(
      'href',
      attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'original'),
    );
    expect(linked.closest('a')).toHaveAttribute('href', 'https://example.com');
    expect(linked.closest('a').parentElement.closest('a')).toBeNull();

    fireEvent.click(linked);
    expect(openLightbox).toHaveBeenLastCalledWith(2, expect.any(Array));
    fireEvent.click(first.closest('a'));
    expect(openLightbox).toHaveBeenLastCalledWith(0, expect.any(Array));
  });

  it('preserves modified clicks and honors the HDR preference in the lightbox', async () => {
    render(
      <div onClick={(event) => event.preventDefault()}>
        <ArticleBody source={`![Image](${imageUrl})`} showHDRImages />
      </div>,
    );
    const image = await screen.findByRole('img', { name: 'Image' });
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) {
      fireEvent.click(image, { [modifier]: true });
    }
    expect(openLightbox).not.toHaveBeenCalled();

    fireEvent.click(image);
    expect(openLightbox).toHaveBeenCalledWith(0, [
      expect.objectContaining({
        src: attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image', null, null, {
          variant: 'hdr',
        }),
      }),
    ]);
  });

  it.each([
    imageUrl,
    'https://stable-media.freefeed.net/attachments/11111111-2222-3333-4444-555555555555.jpg',
    'https://stable-media.freefeed.net/attachments/p1/11111111-2222-3333-4444-555555555555.jpg',
  ])('renders a FreeFeed attachment image: %s', async (url) => {
    render(<ArticleBody source={`![Image](${url})\nCaption`} />);

    expect(await screen.findByRole('img', { name: 'Image' })).toHaveAttribute('src', previewUrl);
    expect(screen.getByRole('img', { name: 'Image' })).toHaveAttribute('width', '600');
    expect(screen.getByRole('img', { name: 'Image' })).toHaveAttribute('height', '450');
    expect(document.querySelector('figcaption')).toHaveTextContent('Caption');
  });

  it('recognizes formatted image captions within a paragraph', async () => {
    render(
      <ArticleBody
        source={`[Saved posts](http://localhost:3333/filter/saves)\n ![Картинка](${imageUrl}&width=267.57500994205475&height=356.12501323223114)\nЭто _картинка_\nFollowing text\n![Next](${imageUrl})  \n**Caption** with @alice`}
      />,
    );

    const image = await screen.findByRole('img', { name: 'Картинка' });
    const figure = image.closest('figure');
    expect(figure).not.toBeNull();
    expect(figure.querySelector('figcaption')).toHaveTextContent('Это картинка');
    expect(figure.querySelector('figcaption em')).toHaveTextContent('картинка');
    expect(screen.getByRole('link', { name: 'Saved posts' }).closest('p')).not.toBeNull();
    expect(screen.getByText('Following text').closest('p')).not.toBeNull();
    const nextFigure = screen.getByRole('img', { name: 'Next' }).closest('figure');
    expect(nextFigure.querySelector('figcaption strong')).toHaveTextContent('Caption');
    expect(nextFigure.querySelector('figcaption a')).toHaveAttribute('href', '/alice');

    fireEvent.click(image);
    expect(openLightbox.mock.calls[0][1][0].caption).toBe('Это <em>картинка</em>');
  });

  it.each([
    'https://example.com/image.jpg',
    'https://example.com/attachments/11111111-2222-3333-4444-555555555555.jpg',
    'https://stable-media.freefeed.net.example.com/attachments/11111111-2222-3333-4444-555555555555.jpg',
    'https://stable-media.freefeed.net/image.jpg',
    imageUrl.replace('11111111-2222-3333-4444-555555555555', 'not-an-attachment'),
    'data:image/png;base64,aGVsbG8=',
  ])('does not load unsupported image URLs: %s', (url) => {
    render(
      <ArticleBody
        source={`![Image](${url})\nCaption\n\n| Image |\n| --- |\n| ![Cell](${url}) |\n\n<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\nVideo caption`}
      />,
    );

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(document.querySelector('td')).toHaveTextContent('Cell');
    expect(document.querySelector('p')).toHaveTextContent('Image');
    expect(document.querySelector('p')).toHaveTextContent('Caption');
    expect(document.querySelector('figcaption')).toHaveTextContent('Video caption');
  });

  it.each([
    '<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>',
    '<Embed>\nhttps://youtu.be/dQw4w9WgXcQ\n</Embed>',
  ])('renders an embed with a multiline caption: %s', (embed) => {
    render(
      <ArticleBody
        source={`${embed}\nVideo **caption**\nwith *style* and @alice\n\nFollowing paragraph`}
      />,
    );
    const figure = screen.getByTitle('YouTube video player').closest('figure');
    expect(figure.querySelector('figcaption')).toHaveTextContent(
      'Video caption with style and @alice',
    );
    expect(figure.querySelector('figcaption strong')).toHaveTextContent('caption');
    expect(figure.querySelector('figcaption em')).toHaveTextContent('style');
    expect(figure.querySelector('figcaption a')).toHaveAttribute('href', '/alice');
    expect(screen.getByText('Following paragraph').closest('figure')).toBeNull();
  });

  it('ends embed captions at another object or a Markdown block', () => {
    render(
      <ArticleBody
        source={`<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\nFirst caption\n<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\nSecond caption\n## Heading\n\n<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\n\nSeparate paragraph`}
      />,
    );
    const figures = screen
      .getAllByTitle('YouTube video player')
      .map((frame) => frame.closest('figure'));
    expect(figures[0].querySelector('figcaption')).toHaveTextContent('First caption');
    expect(figures[1].querySelector('figcaption')).toHaveTextContent('Second caption');
    expect(figures[2].querySelector('figcaption')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Heading' }).closest('figure')).toBeNull();
  });

  it('keeps neighboring image and embed objects separate', async () => {
    render(
      <ArticleBody
        source={`![Image](${imageUrl})\n<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\nVideo caption\n![Next](${imageUrl})\nImage caption`}
      />,
    );
    const image = await screen.findByRole('img', { name: 'Image' });
    expect(image.closest('figure')).toBeNull();
    expect(
      screen.getByTitle('YouTube video player').closest('figure').querySelector('figcaption'),
    ).toHaveTextContent('Video caption');
    expect(
      screen.getByRole('img', { name: 'Next' }).closest('figure').querySelector('figcaption'),
    ).toHaveTextContent('Image caption');
  });

  it.each([
    '<Embed>https://example.com/video</Embed>',
    '<Embed>https://youtu.be/dQw4w9WgXcQ',
    '<Embed src="https://youtu.be/dQw4w9WgXcQ" />',
    '<Gallery>https://youtu.be/dQw4w9WgXcQ</Gallery>',
    '```\n<Embed>\nhttps://youtu.be/dQw4w9WgXcQ\n</Embed>\n```',
    '`<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>`',
    '`Code\n<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\ncode`',
    '## <Embed>https://youtu.be/dQw4w9WgXcQ</Embed>',
    '::: embed\nhttps://youtu.be/dQw4w9WgXcQ\n:::',
  ])('keeps unsupported or literal embeds as text: %s', (source) => {
    const { container } = render(<ArticleBody source={source} />);
    expect(screen.queryByTitle('YouTube video player')).toBeNull();
    expect(container.querySelector('embed, gallery, script')).toBeNull();
    expect(container).toHaveTextContent(
      source.includes(':::') ? '::: embed' : source.includes('Gallery') ? '<Gallery>' : '<Embed',
    );
  });

  it('renders safe Markdown, captions and YouTube embeds', async () => {
    getArticleRequest.mockResolvedValue({
      status: 200,
      headers: { has: () => false },
      json: () =>
        Promise.resolve({
          article: {
            id: 'article-id',
            authorId: 'author-id',
            title: 'Article title',
            digest: 'Article digest',
            body: `# Article title

Hello **world**, @alice. [Unsafe](javascript:alert(1)).

![Image](${imageUrl})
Image *caption*

| A | B |
| --- | --- |
| 1 | 2 |

<Embed>
https://youtu.be/dQw4w9WgXcQ
</Embed>
Video **caption**

<script>alert('unsafe')</script>`,
            tags: ['example'],
            createdAt: '2026-09-28T10:00:00.000Z',
            updatedAt: '2026-09-29T10:00:00.000Z',
          },
          users: [{ id: 'author-id', username: 'david', screenName: 'David' }],
        }),
    });

    renderPage();

    const title = await screen.findByRole('heading', { level: 1, name: /^Article title/ });
    expect(title).toBeVisible();
    // The digest is for announcements, the author is shown right under the title
    expect(screen.queryByText('Article digest')).not.toBeInTheDocument();
    expect(title.nextElementSibling).toContainElement(screen.getByRole('link', { name: 'You' }));
    expect(screen.getByRole('link', { name: 'You' })).toHaveAttribute('href', '/david/articles');
    expect(screen.getByRole('link', { name: 'Profile picture of david' })).toHaveAttribute(
      'href',
      '/david/articles',
    );
    expect(screen.getByRole('link', { name: '@alice' })).toHaveAttribute('href', '/alice');
    expect(screen.queryByRole('link', { name: 'Unsafe' })).not.toBeInTheDocument();
    expect(screen.getByText('world').tagName).toBe('STRONG');
    const imageFigure = (await screen.findByRole('img', { name: 'Image' })).closest('figure');
    expect(imageFigure.querySelector('figcaption')).toHaveTextContent('Image caption');
    expect(imageFigure.querySelector('em')).toHaveTextContent('caption');
    expect(screen.getByRole('table')).toBeVisible();
    expect(screen.getByTitle('YouTube video player')).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    );
    const videoFigure = screen.getByTitle('YouTube video player').closest('figure');
    expect(videoFigure.querySelector('figcaption')).toHaveTextContent('Video caption');
    expect(videoFigure.querySelector('strong')).toHaveTextContent('caption');
    expect(document.querySelector('script')).not.toBeInTheDocument();
    expect(screen.getByText("<script>alert('unsafe')</script>")).toBeVisible();
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/articles/article-id/edit',
    );
    expect(screen.getByRole('link', { name: 'example' })).toHaveAttribute(
      'href',
      '/david/articles?tag=example',
    );
    // Topics are above the title
    expect(
      screen.getByRole('list', { name: 'Topics' }).compareDocumentPosition(title) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await waitFor(() =>
      expect(getArticleRequest).toHaveBeenCalledWith({ articleId: 'article-id' }, undefined),
    );
  });

  describe('publication', () => {
    const mockArticle = (articleFields, posts, extra = {}) =>
      getArticleRequest.mockResolvedValue({
        status: 200,
        headers: { has: () => false },
        json: () =>
          Promise.resolve({
            article: {
              id: 'article-id',
              authorId: 'author-id',
              title: 'Article title',
              body: 'Text',
              tags: [],
              postId: null,
              createdAt: '2026-09-28T10:00:00.000Z',
              updatedAt: '2026-09-29T10:00:00.000Z',
              ...articleFields,
            },
            users: [{ id: 'author-id', username: 'david', screenName: 'David' }],
            posts,
            ...extra,
          }),
      });

    const post = { id: 'post-id', shortId: 'abc', createdAt: '1761658642562' };

    it.each([
      [DISPLAYNAMES_DISPLAYNAME, 'David'],
      [DISPLAYNAMES_BOTH, 'David (david)'],
      [DISPLAYNAMES_USERNAME, 'david'],
    ])('shows the author name with the display option %d as "%s"', async (displayOption, name) => {
      mockArticle({ postId: 'post-id' }, [post]);
      renderPage('/articles/article-id', { userId: 'other-id', displayNames: { displayOption } });

      expect(await screen.findByRole('link', { name })).toHaveAttribute('href', '/david/articles');
    });

    it('shows the user card when hovering over the author name', async () => {
      mockArticle({ postId: 'post-id' }, [post]);
      renderPage('/articles/article-id', { userId: 'other-id' });

      fireEvent.mouseEnter(await screen.findByRole('link', { name: 'David' }));
      expect(await screen.findByText('Card of david')).toBeInTheDocument();
    });

    it.each([
      // The post is published at 2025-10-28T13:37:22Z
      ['2025-10-28T20:00:00.000Z', /^Published .+$/],
      ['2025-11-05T10:00:00.000Z', /^Published .+, updated .+$/],
    ])('shows the publication date of an article updated at %s', async (updatedAt, text) => {
      mockArticle({ postId: 'post-id', updatedAt }, [post]);
      renderPage();

      const publishedLink = await screen.findByRole('link', { name: 'Published' });
      expect(publishedLink).toHaveAttribute('href', '/david/abc');
      const time = publishedLink.parentElement;
      expect(time).toHaveTextContent(text);
      expect(time.querySelector('time')).toHaveAttribute(
        'datetime',
        new Date(1761658642562).toISOString(),
      );
    });

    it.each([
      ['2026-09-28T10:30:00.000Z', /^Created .+$/],
      ['2026-10-05T10:00:00.000Z', /^Created .+, updated .+$/],
    ])('shows the creation date of a draft updated at %s', async (updatedAt, text) => {
      mockArticle({ createdAt: '2026-09-28T10:00:00.000Z', updatedAt });
      renderPage();

      expect(await screen.findByText(/^Created/)).toHaveTextContent(text);
    });

    it.each([
      ['0', '0', 'This article is public'],
      ['1', '0', 'This article is only visible to FreeFeed users'],
      ['1', '1', 'This article is private'],
    ])(
      'shows the privacy of the post (isProtected=%s, isPrivate=%s)',
      async (isProtected, isPrivate, title) => {
        mockArticle(
          { postId: 'post-id' },
          [{ ...post, createdBy: 'author-id', postedTo: ['feed-id'] }],
          {
            users: [
              { id: 'author-id', username: 'david', screenName: 'David', isProtected, isPrivate },
            ],
            subscriptions: [{ id: 'feed-id', name: 'Posts', user: 'author-id' }],
          },
        );
        renderPage();

        expect(await screen.findByTitle(title)).toBeInTheDocument();
      },
    );

    it('resolves group feed privacy from subscribers', async () => {
      mockArticle(
        { postId: 'post-id' },
        [{ ...post, createdBy: 'author-id', postedTo: ['author-feed', 'group-feed'] }],
        {
          users: [
            {
              id: 'author-id',
              username: 'david',
              screenName: 'David',
              isProtected: '1',
              isPrivate: '1',
            },
          ],
          subscribers: [
            {
              id: 'group-id',
              username: 'devs',
              type: 'group',
              isProtected: '1',
              isPrivate: '0',
            },
          ],
          subscriptions: [
            { id: 'author-feed', name: 'Posts', user: 'author-id' },
            { id: 'group-feed', name: 'Posts', user: 'group-id' },
          ],
        },
      );
      renderPage();

      expect(
        await screen.findByTitle('This article is only visible to FreeFeed users'),
      ).toBeInTheDocument();
    });

    it.each([
      ['0', '0'],
      ['1', '0'],
    ])(
      'treats a direct post from an author (isProtected=%s, isPrivate=%s) as private',
      async (isProtected, isPrivate) => {
        mockArticle(
          { postId: 'post-id' },
          [{ ...post, createdBy: 'author-id', postedTo: ['directs-feed'] }],
          {
            users: [
              { id: 'author-id', username: 'david', screenName: 'David', isProtected, isPrivate },
            ],
            subscriptions: [{ id: 'directs-feed', name: 'Directs', user: 'author-id' }],
          },
        );
        renderPage();

        expect(await screen.findByTitle('This article is private')).toBeInTheDocument();
      },
    );

    it('shows the post date and the post link for a published article', async () => {
      mockArticle({ postId: 'post-id' }, [post]);
      renderPage();

      expect(await screen.findByRole('link', { name: 'Add your comment' })).toHaveAttribute(
        'href',
        '/david/abc',
      );
      expect(document.querySelector('time')).toHaveAttribute(
        'datetime',
        new Date(1761658642562).toISOString(),
      );
      expect(screen.queryByText('Draft')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
    });

    it('shows the Draft label and the Publish button to the author', async () => {
      mockArticle({});
      renderPage();

      expect(await screen.findByText('Draft')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Publish' })).toBeVisible();
      expect(screen.queryByRole('link', { name: 'Add your comment' })).not.toBeInTheDocument();
      expect(screen.queryByText(/comment/)).not.toBeInTheDocument();
    });

    it('does not show the Publish button to others', async () => {
      mockArticle({ authorId: 'someone-else' });
      renderPage();

      expect(await screen.findByText('Draft')).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
    });

    it('sets the publishing intent and goes to the home page', async () => {
      mockArticle({});
      const history = renderPage();

      fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));

      expect(lastStore.getState().articleToPublish).toMatchObject({ id: 'article-id' });
      expect(history.location.pathname).toBe('/');
    });

    it('shows the Unpublish action in the More actions menu to the author of a published article', async () => {
      mockArticle({ postId: 'post-id' }, [post]);
      renderPage();

      expect(screen.queryByRole('button', { name: 'Unpublish' })).not.toBeInTheDocument();
      fireEvent.click(await screen.findByRole('button', { name: 'More actions' }));
      expect(screen.getByRole('button', { name: 'Unpublish' })).toBeVisible();
    });

    it('does not show the More actions menu or Unpublish to others', async () => {
      mockArticle({ authorId: 'someone-else', postId: 'post-id' }, [post]);
      renderPage();

      await screen.findByRole('heading', { name: /^Article title/ });
      expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Unpublish' })).not.toBeInTheDocument();
    });

    it('turns the article into a draft after unpublishing', async () => {
      mockArticle({ postId: 'post-id' }, [post]);
      detachArticleRequest.mockResolvedValue({
        status: 200,
        headers: { has: () => false },
        json: () =>
          Promise.resolve({
            article: {
              id: 'article-id',
              authorId: 'author-id',
              title: 'Article title',
              body: 'Text',
              tags: [],
              postId: null,
              createdAt: '2026-09-28T10:00:00.000Z',
              updatedAt: '2026-09-29T10:00:00.000Z',
            },
            users: [{ id: 'author-id', username: 'david', screenName: 'David' }],
            posts: [],
            undo: [{ subject: 'articleDetach', token: 'token', message: 'm', expiresInSec: 60 }],
          }),
      });
      renderPage();

      fireEvent.click(await screen.findByRole('button', { name: 'More actions' }));
      fireEvent.click(screen.getByRole('button', { name: 'Unpublish' }));

      expect(await screen.findByText('Draft')).toBeVisible();
      expect(detachArticleRequest.mock.calls[0][0]).toEqual({ articleId: 'article-id' });
      expect(screen.getByRole('button', { name: 'Publish' })).toBeVisible();
      expect(screen.queryByRole('link', { name: 'Add your comment' })).not.toBeInTheDocument();
    });

    it('shows an error if unpublishing fails', async () => {
      mockArticle({ postId: 'post-id' }, [post]);
      detachArticleRequest.mockResolvedValue({
        status: 403,
        headers: { has: () => false },
        json: () => Promise.resolve({ err: 'Forbidden' }),
      });
      renderPage();

      fireEvent.click(await screen.findByRole('button', { name: 'More actions' }));
      fireEvent.click(screen.getByRole('button', { name: 'Unpublish' }));

      expect(await screen.findByText(/Cannot change the article/)).toBeVisible();
      expect(screen.getByRole('link', { name: 'Add your comment' })).toBeVisible();
    });
  });

  describe('likes', () => {
    const users = [
      { id: 'author-id', username: 'david', screenName: 'David' },
      { id: 'u1', username: 'alice', screenName: 'Alice' },
      { id: 'u2', username: 'bob', screenName: 'Bob' },
    ];
    const ok = (body) => ({
      status: 200,
      headers: { has: () => false },
      json: () => Promise.resolve(body),
    });
    const openArticle = (postFields, options) => {
      getArticleRequest.mockResolvedValue(
        ok({
          article: {
            id: 'article-id',
            authorId: 'author-id',
            title: 'Article title',
            body: 'Text',
            tags: [],
            postId: 'post-id',
            createdAt: '2026-09-28T10:00:00.000Z',
            updatedAt: '2026-09-29T10:00:00.000Z',
          },
          users,
          posts: [
            {
              id: 'post-id',
              shortId: 'abc',
              createdAt: '1761658642562',
              createdBy: 'author-id',
              likes: [],
              omittedLikes: 0,
              ...postFields,
            },
          ],
        }),
      );
      renderPage(undefined, options);
      return screen.findByRole('heading', { name: /^Article title/ });
    };

    it('does not show the likes row without likes', async () => {
      await openArticle({});
      expect(screen.queryByText(/liked it/)).not.toBeInTheDocument();
    });

    it('shows the pictures of the likers and the number of the others', async () => {
      await openArticle({ likes: ['u1', 'u2'], omittedLikes: 3 });

      const trigger = screen.getByRole('button', { name: /Show who liked the article/ });
      expect(trigger).toHaveTextContent('and 3 more liked it');
      expect(trigger).toHaveAccessibleName('Show who liked the article (5 likes)');
      expect(screen.getByAltText('Profile picture of alice')).toBeInTheDocument();
      expect(screen.getByAltText('Profile picture of bob')).toBeInTheDocument();
    });

    it('says just "liked it" when all the likers are shown', async () => {
      await openArticle({ likes: ['u1'] });
      expect(screen.getByRole('button', { name: /Show who liked/ })).toHaveTextContent(
        /^liked it$/,
      );
    });

    it('shows all the likers in a popup', async () => {
      await openArticle({ likes: ['u1'], omittedLikes: 1 });
      getLikesOnlyRequest.mockResolvedValue(
        ok({ posts: { id: 'post-id', likes: ['u1', 'u2'] }, users }),
      );

      fireEvent.click(screen.getByRole('button', { name: /Show who liked/ }));

      expect(
        await screen.findByRole('heading', { name: 'Users liked this article' }),
      ).toBeVisible();
      expect(getLikesOnlyRequest.mock.calls[0][0]).toEqual({ postId: 'post-id' });
      expect(screen.getByText('Bob')).toBeVisible();
    });

    it('shows the number of comments with a link to the post', async () => {
      await openArticle({ comments: ['c1', 'c2'], omittedComments: 3 });
      expect(screen.getByRole('link', { name: '5 comments' })).toHaveAttribute(
        'href',
        '/david/abc',
      );
    });

    it('invites to comment when there are no comments', async () => {
      await openArticle({ comments: [] });
      expect(screen.getByRole('link', { name: 'Add your comment' })).toHaveAttribute(
        'href',
        '/david/abc',
      );
    });

    it('does not let the author like the own article', async () => {
      await openArticle({});
      expect(screen.queryByRole('button', { name: 'Like' })).not.toBeInTheDocument();
    });

    it('does not show the Like button to anonymous users', async () => {
      await openArticle({}, { userId: undefined });
      expect(screen.queryByRole('button', { name: 'Like' })).not.toBeInTheDocument();
    });

    it('likes the article and shows the own picture at once', async () => {
      likePostRequest.mockResolvedValue(ok({}));
      await openArticle({ likes: ['u1'] }, { userId: 'u2' });

      fireEvent.click(screen.getByRole('button', { name: 'Like' }));

      expect(screen.getByRole('button', { name: 'Un-like' })).toBeVisible();
      expect(screen.getByAltText('Profile picture of bob')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Show who liked/ })).toHaveAccessibleName(
        'Show who liked the article (2 likes)',
      );
      await waitFor(() => expect(likePostRequest).toHaveBeenCalled());
      expect(likePostRequest.mock.calls[0][0]).toMatchObject({ postId: 'post-id', userId: 'u2' });
    });

    it('unlikes the article', async () => {
      unlikePostRequest.mockResolvedValue(ok({}));
      await openArticle({ likes: ['u1', 'u2'] }, { userId: 'u2' });

      fireEvent.click(screen.getByRole('button', { name: 'Un-like' }));

      expect(screen.getByRole('button', { name: 'Like' })).toBeVisible();
      expect(screen.queryByAltText('Profile picture of bob')).not.toBeInTheDocument();
      await waitFor(() => expect(unlikePostRequest).toHaveBeenCalled());
    });

    it('reverts the like if it fails', async () => {
      likePostRequest.mockResolvedValue({
        status: 500,
        headers: { has: () => false },
        json: () => Promise.resolve({ err: 'Server error' }),
      });
      await openArticle({}, { userId: 'u2' });

      fireEvent.click(screen.getByRole('button', { name: 'Like' }));

      expect(await screen.findByTitle('Cannot like post: Server error')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Like' })).toBeVisible();
    });

    it('shows an error if the likers cannot be loaded', async () => {
      await openArticle({ likes: ['u1'] });
      getLikesOnlyRequest.mockResolvedValue({
        status: 500,
        json: () => Promise.resolve({ err: 'Server error' }),
      });

      fireEvent.click(screen.getByRole('button', { name: /Show who liked/ }));

      expect(await screen.findByText('Error: Server error')).toBeVisible();
    });
  });

  describe('deletion', () => {
    const mockArticle = (articleFields) =>
      getArticleRequest.mockResolvedValue({
        status: 200,
        headers: { has: () => false },
        json: () =>
          Promise.resolve({
            article: {
              id: 'article-id',
              authorId: 'author-id',
              title: 'Article title',
              body: 'Text',
              tags: [],
              postId: null,
              createdAt: '2026-09-28T10:00:00.000Z',
              updatedAt: '2026-09-29T10:00:00.000Z',
              ...articleFields,
            },
            users: [{ id: 'author-id', username: 'david', screenName: 'David' }],
          }),
      });

    const mockDeletion = (status, body) =>
      deleteArticleRequest.mockResolvedValue({
        status,
        headers: { has: () => false },
        json: () => Promise.resolve(body),
      });

    it('shows the Delete action to the author only', async () => {
      mockArticle({ authorId: 'someone-else' });
      renderPage();

      await screen.findByRole('heading', { name: /^Article title/ });
      expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    });

    let confirmResult;
    beforeEach(() => {
      confirmResult = true;
      vi.stubGlobal(
        'confirm',
        vi.fn(() => confirmResult),
      );
    });

    it('does nothing if the deletion is not confirmed', async () => {
      mockArticle({});
      confirmResult = false;
      const history = renderPage();

      fireEvent.click(await screen.findByRole('button', { name: 'More actions' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

      expect(window.confirm).toHaveBeenCalled();
      expect(deleteArticleRequest).not.toHaveBeenCalled();
      expect(history.location.pathname).toBe('/david/articles/article-id');
    });

    it('deletes the article and goes to the own article list', async () => {
      mockArticle({});
      mockDeletion(200, { undo: [] });
      const history = renderPage();
      const paths = [];
      history.listen(({ location }) => paths.push(location.pathname));

      fireEvent.click(await screen.findByRole('button', { name: 'More actions' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

      await waitFor(() => expect(paths).toContain('/david/articles'));
      expect(deleteArticleRequest.mock.calls[0][0]).toEqual({ articleId: 'article-id' });
    });

    it('stays on the page and shows an error if the deletion fails', async () => {
      mockArticle({});
      mockDeletion(403, { err: 'Forbidden' });
      const history = renderPage();

      fireEvent.click(await screen.findByRole('button', { name: 'More actions' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

      expect(await screen.findByText(/Cannot change the article: Forbidden/)).toBeVisible();
      expect(history.location.pathname).toBe('/david/articles/article-id');
    });
  });

  it('wraps list items in paragraphs only in loose lists', () => {
    const { container } = render(
      <ArticleBody
        source={
          '- Tight one\n- Tight two\n  - Nested\n\n3. Third\n4. Fourth\n\n- Loose one\n\n- Loose two'
        }
      />,
    );
    const lists = container.querySelectorAll(':scope > div > ul, :scope > div > ol');
    expect(lists).toHaveLength(3);
    expect(lists[0].querySelector('li > p')).toBeNull();
    expect(lists[0].children[0].innerHTML).toBe('Tight one');
    expect(lists[0].querySelector('li li').innerHTML).toBe('Nested');
    expect(lists[1].tagName).toBe('OL');
    expect(lists[1]).toHaveAttribute('start', '3');
    expect(lists[1].querySelector('p')).toBeNull();
    expect(lists[2].querySelectorAll(':scope > li > p')).toHaveLength(2);
  });

  it.each([
    ['[Link](https://example.com/path)', 'https://example.com/path'],
    ['[Link](http://example.com)', 'http://example.com'],
    ['[Link](mailto:me@example.com)', 'mailto:me@example.com'],
    ['[Link](/relative/path?q=1#hash)', '/relative/path?q=1#hash'],
    ['[Link](relative.html)', 'relative.html'],
    ['[Link](//example.com/x)', '//example.com/x'],
    ['[Link][ref]\n\n[ref]: https://example.com', 'https://example.com'],
  ])('links safe URLs: %s', (source, href) => {
    render(<ArticleBody source={source} />);
    expect(screen.getByRole('link', { name: 'Link' })).toHaveAttribute('href', href);
  });

  it.each([
    '[Link](javascript:alert(1))',
    '[Link](JavaScript:alert(1))',
    '[Link](<java&#x09;script:alert(1)>)',
    '[Link](&#106;avascript:alert(1))',
    '[Link](vbscript:msgbox(1))',
    '[Link](data:text/html;base64,PHNjcmlwdD4=)',
    '[Link](file:///etc/passwd)',
    '[Link][ref]\n\n[ref]: javascript:alert(1)',
  ])('does not link unsafe URLs: %s', (source) => {
    const { container } = render(<ArticleBody source={source} />);
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('p')).toHaveTextContent('Link');
  });

  it('links mentions in text but not in links or code', () => {
    const { container } = render(
      <ArticleBody
        source={
          'Hi @alice and **@bob**, [@carol](https://example.com) `@dave` https://example.com/@erin\n\n```\n@frank\n```\n\n# Title\n\n## @grace'
        }
      />,
    );
    expect(
      [...container.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]),
    ).toEqual([
      ['@alice', '/alice'],
      ['@bob', '/bob'],
      ['@carol', 'https://example.com'],
      ['https://example.com/@erin', 'https://example.com/@erin'],
      ['@grace', '/grace'],
    ]);
    expect(container.querySelector('p code').textContent).toBe('@dave');
    expect(container.querySelector('pre code').textContent).toBe('@frank\n');
  });

  it('navigates to mentioned users through the router', () => {
    const history = createMemoryHistory({ initialEntries: ['/articles/article-id'] });
    const push = vi.spyOn(history, 'push');
    let prevented;
    const { container } = render(
      <div
        onClick={(event) => {
          prevented = event.defaultPrevented;
          event.preventDefault();
        }}
      >
        <Router history={history}>
          <ArticleBody source="Hi @alice!" />
        </Router>
      </div>,
    );
    expect(container.querySelector('p').innerHTML).toBe('Hi <a href="/alice">@alice</a>!');
    fireEvent.click(screen.getByRole('link', { name: '@alice' }));
    expect(push).toHaveBeenCalledExactlyOnceWith('/alice');
    expect(prevented).toBe(true);
  });

  it.each([
    ['[x](/path)', '/path', '/path'],
    ['[x](path?q=1)', 'path?q=1', '/articles/path?q=1'],
    ['[x][ref]\n\n[ref]: /path "Title"', '/path', '/path'],
  ])('navigates relative links through the router: %s', (source, href, pushed) => {
    const history = createMemoryHistory({ initialEntries: ['/articles/article-id'] });
    const push = vi.spyOn(history, 'push');
    let prevented;
    render(
      <div
        onClick={(event) => {
          prevented = event.defaultPrevented;
          event.preventDefault();
        }}
      >
        <Router history={history}>
          <ArticleBody source={source} />
        </Router>
      </div>,
    );
    const link = screen.getByRole('link', { name: 'x' });
    expect(link).toHaveAttribute('href', href);
    if (source.includes('Title')) {
      expect(link).toHaveAttribute('title', 'Title');
    }
    fireEvent.click(link);
    expect(push).toHaveBeenCalledExactlyOnceWith(pushed);
    expect(prevented).toBe(true);
  });

  describe('absolute links', () => {
    const [mainDomain, otherDomain] = CONFIG.siteDomains;

    it.each([
      [`https://${mainDomain}/user/post-id`, '/user/post-id'],
      [`http://${mainDomain}/user/post-id?a=1#b`, '/user/post-id?a=1#b'],
      [`https://${mainDomain}/`, '/'],
      [`https://${otherDomain}/some/path`, '/some/path'],
    ])('navigates links to site domains through the router: %s', (url, to) => {
      const history = createMemoryHistory({ initialEntries: ['/articles/article-id'] });
      const push = vi.spyOn(history, 'push');
      let prevented;
      render(
        <div
          onClick={(event) => {
            prevented = event.defaultPrevented;
            event.preventDefault();
          }}
        >
          <Router history={history}>
            <ArticleBody
              source={`[${url}](${url} "Title")

[x][ref]

[ref]: ${url}`}
            />
          </Router>
        </div>,
      );
      const [link, referenceLink] = screen.getAllByRole('link');
      expect(link).toHaveAttribute('href', to);
      expect(link).toHaveAttribute('title', 'Title');
      // The link text is not shortened
      expect(link).toHaveTextContent(url);
      expect(referenceLink).toHaveAttribute('href', to);
      fireEvent.click(link);
      expect(push).toHaveBeenCalledExactlyOnceWith(to);
      expect(prevented).toBe(true);
    });

    it.each([`https://${otherDomain}/`, 'https://example.com/x', 'https://example.com'])(
      'leaves other absolute links to the browser: %s',
      (url) => {
        const history = createMemoryHistory({ initialEntries: ['/articles/article-id'] });
        const push = vi.spyOn(history, 'push');
        let prevented;
        render(
          <div
            onClick={(event) => {
              prevented = event.defaultPrevented;
              event.preventDefault();
            }}
          >
            <Router history={history}>
              <ArticleBody source={`[x](${url})`} />
            </Router>
          </div>,
        );
        expect(screen.getByRole('link', { name: 'x' })).toHaveAttribute('href', url);
        fireEvent.click(screen.getByRole('link', { name: 'x' }));
        expect(push).not.toHaveBeenCalled();
        expect(prevented).toBe(false);
      },
    );
  });

  it.each(['#top', '//example.com', 'https://example.com', 'mailto:me@example.com'])(
    'leaves non-relative links to the browser: %s',
    (url) => {
      const history = createMemoryHistory({ initialEntries: ['/articles/article-id'] });
      const push = vi.spyOn(history, 'push');
      let prevented;
      render(
        <div
          onClick={(event) => {
            prevented = event.defaultPrevented;
            event.preventDefault();
          }}
        >
          <Router history={history}>
            <ArticleBody source={`[x](${url})`} />
          </Router>
        </div>,
      );
      const link = screen.getByRole('link', { name: 'x' });
      expect(link).toHaveAttribute('href', url);
      fireEvent.click(link);
      expect(push).not.toHaveBeenCalled();
      expect(prevented).toBe(false);
    },
  );

  it('links mentions natively outside of a router', () => {
    let prevented;
    render(
      <div
        onClick={(event) => {
          prevented = event.defaultPrevented;
          event.preventDefault();
        }}
      >
        <ArticleBody source="Hi @alice!" />
      </div>,
    );
    fireEvent.click(screen.getByRole('link', { name: '@alice' }));
    expect(screen.getByRole('link', { name: '@alice' })).toHaveAttribute('href', '/alice');
    expect(prevented).toBe(false);
  });

  it('renders reference-style links and images', async () => {
    const { container } = render(
      <ArticleBody
        source={`[Full][one] and [collapsed][] and [shortcut] and [missing][nothing]\n\nInline ![Pic][photo] and ![Other][nothing]\n\n![Block][photo]\n\n[one]: https://example.com/1 "Title one"\n[collapsed]: https://example.com/2\n[shortcut]: /three\n[photo]: ${imageUrl}`}
      />,
    );
    expect(screen.getByRole('link', { name: 'Full' })).toHaveAttribute(
      'href',
      'https://example.com/1',
    );
    expect(screen.getByRole('link', { name: 'Full' })).toHaveAttribute('title', 'Title one');
    expect(screen.getByRole('link', { name: 'collapsed' })).toHaveAttribute(
      'href',
      'https://example.com/2',
    );
    expect(screen.getByRole('link', { name: 'shortcut' })).toHaveAttribute('href', '/three');
    expect(screen.queryByRole('link', { name: 'missing' })).toBeNull();
    expect(await screen.findAllByRole('img', { name: /Pic|Block/ })).toHaveLength(2);
    expect(screen.getByRole('img', { name: 'Pic' }).closest('p')).toHaveTextContent('Inline');
    expect(container).toHaveTextContent('[missing][nothing]');
    expect(container).toHaveTextContent('![Other][nothing]');
    expect(container).not.toHaveTextContent('[one]:');
  });

  it('shows raw HTML as text', () => {
    const { container } = render(
      <ArticleBody
        source={
          '<div class="x">Block</div>\n\nInline <b>bold</b> and <img src=x onerror=alert(1)>\n\n<iframe src="https://example.com"></iframe>\n\n<a href="https://example.com">raw link</a>'
        }
      />,
    );
    expect(container.querySelector('.body div, b, img, iframe, a, [onerror]')).toBeNull();
    expect(container).toHaveTextContent('<div class="x">Block</div>');
    expect(container).toHaveTextContent('Inline <b>bold</b> and <img src=x onerror=alert(1)>');
    expect(container).toHaveTextContent('<iframe src="https://example.com"></iframe>');
    expect(container).toHaveTextContent('<a href="https://example.com">raw link</a>');
  });

  it('does not render the first level-one heading, the article title', () => {
    const { container } = render(
      <ArticleBody
        source={
          'Intro\n\n# Article title\n\nText\n\n# Second heading\n\n## Section\n\nSetext\n======='
        }
      />,
    );
    expect([...container.querySelectorAll('h1, h2')].map((h) => h.textContent)).toEqual([
      'Second heading',
      'Section',
      'Setext',
    ]);
    expect(container).not.toHaveTextContent('Article title');
    expect(container).toHaveTextContent('Intro');
  });

  it('renders code blocks, quotes, rules, hard breaks and tables with alignment', () => {
    const { container } = render(
      <ArticleBody
        source={
          '```javascript\nconst a = 1;\n```\n\n    indented\n\n> Quote *em*\n\n---\n\n~~old~~ `code` line  \nbreak\n\n| L | C | R | N |\n| :-- | :-: | --: | --- |\n| 1 | 2 | 3 | 4 |'
        }
      />,
    );
    expect(container.querySelector('pre > code.language-javascript').textContent).toBe(
      'const a = 1;\n',
    );
    expect(container.querySelectorAll('pre')[1].querySelector('code').className).toBe('');
    expect(container.querySelector('blockquote em')).toHaveTextContent('em');
    expect(container.querySelector('hr')).not.toBeNull();
    expect(container.querySelector('del')).toHaveTextContent('old');
    expect(container.querySelector('p br')).not.toBeNull();
    const aligns = (selector) =>
      [...container.querySelectorAll(selector)].map((c) => c.style.textAlign);
    expect(aligns('thead th')).toEqual(['left', 'center', 'right', '']);
    expect(aligns('tbody td')).toEqual(['left', 'center', 'right', '']);
  });

  describe('canonical URL', () => {
    const mockArticle = () =>
      getArticleRequest.mockImplementation(async ({ articleId }) => ({
        status: 200,
        headers: { has: () => false },
        json: async () => ({
          article: {
            id: 'article-uuid',
            shortId: 'short1',
            authorId: 'author-id',
            title: 'Article title',
            body: '# Article title\n\nText',
            tags: [],
            createdAt: '2026-09-28T10:00:00.000Z',
            updatedAt: '2026-09-29T10:00:00.000Z',
            requested: articleId,
          },
          users: [{ id: 'author-id', username: 'david', screenName: 'David' }],
        }),
      }));

    it.each([
      ['the legacy URL', '/articles/short1?a=1#b'],
      ['a wrong username', '/someone/articles/short1?a=1#b'],
      ['the UUID', '/david/articles/article-uuid?a=1#b'],
    ])('replaces %s with the canonical one', async (_, path) => {
      mockArticle();
      const history = renderPage(path);
      const replace = vi.spyOn(history, 'replace');
      const push = vi.spyOn(history, 'push');

      await waitFor(() => expect(history.location.pathname).toBe('/david/articles/short1'));
      expect(history.location.search).toBe('?a=1');
      expect(history.location.hash).toBe('#b');
      expect(replace).toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
      expect(
        await screen.findByRole('heading', { level: 1, name: /^Article title/ }),
      ).toBeVisible();
    });

    it('keeps the canonical URL', async () => {
      mockArticle();
      const history = renderPage('/david/articles/short1');
      const replace = vi.spyOn(history, 'replace');

      expect(
        await screen.findByRole('heading', { level: 1, name: /^Article title/ }),
      ).toBeVisible();
      expect(history.location.pathname).toBe('/david/articles/short1');
      expect(replace).not.toHaveBeenCalled();
      expect(getArticleRequest).toHaveBeenCalledTimes(1);
    });
  });

  it('shows an article loading error', async () => {
    getArticleRequest.mockResolvedValue({
      status: 404,
      headers: { has: () => false },
      json: () => Promise.resolve({ err: 'Article not found' }),
    });

    renderPage();

    expect(await screen.findByText('Cannot load article: Article not found')).toBeVisible();
  });
});
