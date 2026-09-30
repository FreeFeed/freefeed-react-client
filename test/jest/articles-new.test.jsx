/* global vi, beforeAll, afterAll, beforeEach, describe, expect, it */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { applyMiddleware, combineReducers, createStore } from 'redux';
import { Provider } from 'react-redux';
import { EditorView } from 'codemirror';

import ArticleEditor from '../../src/components/articles/editor';
import ArticleEditorPage from '../../src/components/articles/new';
import { articleObjectCases } from '../fixtures/article-objects';
import { abortableUploadMiddleware } from '../../src/redux/middlewares/abortable-upload-mw';
import { apiMiddleware } from '../../src/redux/middlewares/api-mw';
import { asyncMiddleware } from '../../src/redux/middlewares/async-mw';
import { onResponseMiddleware } from '../../src/redux/middlewares/on-response-mw';
import {
  attachmentUploads,
  attachmentUploadStatuses,
} from '../../src/redux/reducers/attachment-uploads';
import { article, articleLoadStatus, articleSaveStatus } from '../../src/redux/reducers/articles';
import {
  createAttachment as createAttachmentRequest,
  createArticle as createArticleRequest,
  getArticle as getArticleRequest,
  updateArticle as updateArticleRequest,
  attachmentPreviewUrl,
  getAttachmentsInfo,
} from '../../src/services/api';

const imageId = '11111111-2222-3333-4444-555555555555';
const imageUrl = attachmentPreviewUrl(imageId, 'image');
const previewUrl = attachmentPreviewUrl(imageId, 'image', 533, 400);

const { navigate, routerParams } = vi.hoisted(() => ({ navigate: vi.fn(), routerParams: {} }));

vi.mock('../../src/services/nouter', async (importOriginal) => ({
  ...(await importOriginal()),
  Link: ({ to, ...props }) => <a href={to} {...props} />,
  useNouter: () => ({ navigate, params: routerParams }),
}));

vi.mock('../../src/services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  createAttachment: vi.fn(),
  createArticle: vi.fn(),
  getArticle: vi.fn(),
  updateArticle: vi.fn(),
  getAttachmentsInfo: vi.fn(),
}));

const originalRangeGetClientRects = Range.prototype.getClientRects;
const originalRangeGetBoundingClientRect = Range.prototype.getBoundingClientRect;

beforeAll(() => {
  Range.prototype.getClientRects = () => [];
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

afterAll(() => {
  Range.prototype.getClientRects = originalRangeGetClientRects;
  Range.prototype.getBoundingClientRect = originalRangeGetBoundingClientRect;
});

describe('Article editor page', () => {
  const rootReducer = combineReducers({
    article,
    articleLoadStatus,
    articleSaveStatus,
    attachmentUploads,
    attachmentUploadStatuses,
    serverInfo: (state = { attachments: { fileSizeLimit: Infinity } }) => state,
    serverInfoStatus: (state = { initial: false, success: true }) => state,
    serverTimeAhead: (state = 0) => state,
  });

  const createTestStore = () =>
    createStore(
      rootReducer,
      applyMiddleware(
        apiMiddleware,
        abortableUploadMiddleware,
        asyncMiddleware,
        onResponseMiddleware,
      ),
    );

  const renderPage = () => {
    const store = createTestStore();

    render(
      <Provider store={store}>
        <ArticleEditorPage />
      </Provider>,
    );
  };

  const renderEditor = (props) =>
    render(
      <Provider store={createTestStore()}>
        <ArticleEditor {...props} />
      </Provider>,
    );

  beforeEach(() => {
    vi.clearAllMocks();
    delete routerParams.articleId;
    getAttachmentsInfo.mockImplementation(async (ids) => ({
      json: async () => ({
        attachments: ids.map((id) => ({ id, mediaType: 'image', width: 1600, height: 1200 })),
        idsNotFound: [],
      }),
    }));
  });

  it.each(articleObjectCases)(
    'uses shared object boundaries: $name',
    async ({ source, types, captionText }) => {
      renderEditor({ value: source, onChange: vi.fn() });
      const body = screen.getByRole('textbox', { name: 'Body' });
      await waitFor(() => {
        expect(body.querySelectorAll('.cm-markdown-image, .cm-gallery-preview img')).toHaveLength(
          types.filter((type) => type === 'image').length,
        );
        expect(body.querySelectorAll('.cm-youtube-preview')).toHaveLength(
          types.filter((type) => type === 'embed').length,
        );
      });
      expect(
        [...body.querySelectorAll('figcaption')].map((caption) =>
          caption.textContent.replace(/\s+/g, ' ').trim(),
        ),
      ).toEqual(captionText);
      if (types.includes('gallery')) {
        expect(body.querySelector('.cm-gallery-preview')).not.toBeNull();
        expect(
          [...body.querySelectorAll('.cm-line')]
            .filter(
              (line) =>
                line.style.display !== 'none' && !line.classList.contains('cm-embed-hidden-line'),
            )
            .map((line) => line.textContent)
            .join('\n'),
        ).not.toContain('<Gallery>');
      }
    },
  );

  it('keeps the gallery preview while editing, without duplicate images or common captions', async () => {
    const onChange = vi.fn();
    const source = `<Gallery>\n![First](${imageUrl})\n**First caption**\n\n![Second](${imageUrl})\n</Gallery>\nCommon **caption** with @alice\n\nAfter`;
    renderEditor({ value: source, onChange });
    const body = screen.getByRole('textbox', { name: 'Body' });
    const image = await screen.findByRole('img', { name: 'Second' });
    expect(body.querySelectorAll('.cm-markdown-image')).toHaveLength(0);
    expect(body.querySelectorAll('.cm-gallery-preview img')).toHaveLength(2);
    const gallery = body.querySelector('.cm-gallery-preview');
    expect(gallery.querySelector(':scope > figure > figcaption strong')).toHaveTextContent(
      'caption',
    );
    expect(gallery.querySelector(':scope > figure > figcaption a')).toHaveAttribute(
      'href',
      '/alice',
    );
    fireEvent.mouseDown(image);
    await waitFor(() => expect(body).toHaveTextContent('![Second]'));
    expect(body.querySelectorAll('.cm-gallery-preview img')).toHaveLength(2);
    expect(body.querySelector('.cm-gallery-preview > figure > figcaption')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Source' }));
    expect(body.querySelector('.cm-gallery-preview')).toBeNull();
    expect(body).toHaveTextContent('<Gallery>');
    expect(body).toHaveTextContent('</Gallery>');
    fireEvent.click(screen.getByRole('button', { name: 'WYSIWYN' }));
    await waitFor(() => expect(body.querySelectorAll('.cm-gallery-preview img')).toHaveLength(2));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('renders fields and accepts Markdown in the Body textbox', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Digest')).toBeInTheDocument();
    expect(screen.getByLabelText('Tags')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Body' })).toHaveAttribute(
      'contenteditable',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/articles');

    const body = screen.getByRole('textbox', { name: 'Body' });
    await user.click(body);
    await user.type(body, '# Hello');

    expect(body).toHaveTextContent('Hello');
    expect(body).not.toHaveTextContent('# Hello');
    expect(body.querySelector('.cm-line span:last-child')).toHaveStyle({
      fontSize: '2em',
      textDecoration: 'none',
    });

    await user.keyboard('{Home}{ArrowRight}{ArrowRight}');
    expect(body).toHaveTextContent('# Hello');
    expect(body.querySelector('.cm-markup')).toHaveStyle({ color: '#6aa9d8' });

    await user.keyboard('{ArrowRight}');
    expect(body).not.toHaveTextContent('# Hello');
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  });

  it('keeps focus in the editor when Tab is pressed', async () => {
    const user = userEvent.setup();
    renderPage();

    const body = screen.getByRole('textbox', { name: 'Body' });
    await user.click(body);
    await user.type(body, 'Text');
    await user.tab();

    expect(body).toHaveFocus();
  });

  it('switches between WYSIWYN and source modes', async () => {
    const user = userEvent.setup();
    renderEditor({
      value: '# Heading\n\n<Embed>\nhttps://youtu.be/dQw4w9WgXcQ\n</Embed>',
      onChange: vi.fn(),
    });

    const body = screen.getByRole('textbox', { name: 'Body' });
    const editor = body.closest('.cm-editor');
    const wysiwynButton = screen.getByRole('button', { name: 'WYSIWYN' });
    const sourceButton = screen.getByRole('button', { name: 'Source' });

    expect(wysiwynButton).toHaveAttribute('aria-pressed', 'true');
    expect(body.querySelector('.cm-youtube-preview')).toBeInTheDocument();
    expect(body).not.toHaveTextContent('# Heading');

    await user.click(sourceButton);

    expect(sourceButton).toHaveAttribute('aria-pressed', 'true');
    expect(editor).toHaveClass('cm-source-mode');
    expect(editor).toHaveStyle({ fontFamily: 'monospace' });
    expect(body.querySelector('.cm-youtube-preview')).not.toBeInTheDocument();
    expect(body).toHaveTextContent('# Heading');
    expect(body).toHaveTextContent('<Embed>');

    await user.click(wysiwynButton);

    expect(editor).not.toHaveClass('cm-source-mode');
    expect(body.querySelector('.cm-youtube-preview')).toBeInTheDocument();
  });

  it('formats selected text from the toolbar', async () => {
    const user = userEvent.setup();
    renderPage();

    const body = screen.getByRole('textbox', { name: 'Body' });
    await user.click(body);
    await user.type(body, 'Text');
    await user.keyboard('{Shift>}{Home}{/Shift}');
    await user.click(screen.getByRole('button', { name: 'Bold' }));

    expect(body).toHaveFocus();
    expect(body).toHaveTextContent('**Text**');
    expect(screen.getByRole('button', { name: 'Heading 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Italic' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Strikethrough' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Insert link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Insert image' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quote' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bulleted list' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Insert table' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Horizontal rule' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Inline code' })).toBeInTheDocument();
  });

  it('inserts Markdown templates from the toolbar', () => {
    const actions = [
      ['Heading 2', '## '],
      ['Bold', '**bold text**'],
      ['Italic', '*italic text*'],
      ['Strikethrough', '~~strikethrough~~'],
      ['Insert link', '[link text](https://)'],
      ['Insert image', '![alt text](https://)'],
      ['Quote', '> '],
      ['Bulleted list', '- '],
      ['Insert table', '| Header | Header |\n| --- | --- |\n| Cell | Cell |\n'],
      ['Horizontal rule', '---\n'],
      ['Inline code', '`code`'],
    ];

    for (const [name, expected] of actions) {
      const onChange = vi.fn();
      const { unmount } = renderEditor({ value: '', onChange });

      fireEvent.click(screen.getByRole('button', { name }));

      expect(onChange).toHaveBeenLastCalledWith(expected);
      unmount();
    }
  });

  it('renders inactive unordered list markers as bullets', async () => {
    const user = userEvent.setup();
    renderPage();

    const body = screen.getByRole('textbox', { name: 'Body' });
    await user.click(body);
    await user.type(body, '- Item');

    expect(body).toHaveTextContent('• Item');
    expect(body).not.toHaveTextContent('- Item');

    await user.keyboard('{Home}{ArrowRight}{ArrowRight}');
    expect(body).toHaveTextContent('- Item');
    expect(body.querySelector('.cm-markup')).toHaveStyle({ color: '#6aa9d8' });

    await user.keyboard('{ArrowRight}');
    expect(body).toHaveTextContent('• Item');
  });

  it('aligns wrapped list text with the first line', () => {
    renderEditor({
      value: '- Unordered item\n    - Nested item\n\n12. Ordered item',
      onChange: vi.fn(),
    });

    const lines = screen.getByRole('textbox', { name: 'Body' }).querySelectorAll('.cm-list-line');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toHaveStyle({
      '--cm-list-leading-indent': '0em',
      '--cm-list-indent': 'calc(0.5em + 0em + 1.5em)',
      '--cm-list-hanging-indent': 'calc(-0em - 1.5em)',
      '--cm-list-marker-width': '1.5em',
      paddingLeft: 'var(--cm-list-indent)',
      textIndent: 'var(--cm-list-hanging-indent)',
    });
    expect(lines[0].querySelector('.cm-list-marker')).toHaveStyle({
      display: 'inline-block',
      width: 'var(--cm-list-marker-width)',
    });
    expect(lines[1]).toHaveStyle({
      '--cm-list-leading-indent': '1.5em',
      '--cm-list-indent': 'calc(0.5em + 1.5em + 1.5em)',
      paddingTop: '0.2em',
    });
    expect(lines[1].querySelector('.cm-list-indent')).toHaveStyle({
      display: 'inline-block',
      width: 'var(--cm-list-leading-indent)',
    });
    expect(lines[2]).toHaveStyle({
      '--cm-list-indent': 'calc(0.5em + 0em + 4ch)',
      '--cm-list-marker-width': '4ch',
    });
  });

  it('styles quotes and hides their inactive markers', () => {
    renderEditor({ value: '> Quote\n> > Nested quote', onChange: vi.fn() });

    const body = screen.getByRole('textbox', { name: 'Body' });
    const lines = body.querySelectorAll('.cm-quote-line');
    expect(lines).toHaveLength(2);
    expect(body).toHaveTextContent('Quote');
    expect(body).toHaveTextContent('Nested quote');
    expect(body).not.toHaveTextContent('>');
    expect(lines[0]).toHaveStyle({
      '--cm-quote-indent': '1.25em',
      paddingLeft: 'var(--cm-quote-indent)',
    });
    expect(lines[1]).toHaveStyle({ '--cm-quote-indent': '2.5em' });
  });

  it('styles inline formatting and hides inactive markers', async () => {
    const user = userEvent.setup();
    renderPage();

    const body = screen.getByRole('textbox', { name: 'Body' });
    await user.click(body);
    await user.type(body, '**Bold** *italic* `code` plain');

    expect(body).toHaveTextContent('Bold italic code plain');
    expect(body).not.toHaveTextContent('**Bold**');
    expect(
      [...body.querySelectorAll('span')].find((node) => node.textContent === 'Bold'),
    ).toHaveStyle({ fontWeight: '700' });
    expect(
      [...body.querySelectorAll('span')].find((node) => node.textContent === 'italic'),
    ).toHaveStyle({ fontStyle: 'italic' });
    expect(
      [...body.querySelectorAll('span')].find((node) => node.textContent === 'code'),
    ).toHaveStyle({ fontFamily: 'monospace' });

    await user.keyboard('{Home}{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(body).toHaveTextContent('**Bold** italic code plain');
    expect([...body.querySelectorAll('.cm-markup')].map((node) => node.textContent)).toEqual([
      '**',
      '**',
    ]);

    await user.keyboard('{End}');
    expect(body).not.toHaveTextContent('**Bold**');
  });

  it('styles strikethrough and reveals both markers while active', async () => {
    const user = userEvent.setup();
    renderPage();

    const body = screen.getByRole('textbox', { name: 'Body' });
    await user.click(body);
    await user.type(body, '~~Removed~~ plain');

    expect(body).toHaveTextContent('Removed plain');
    expect(body).not.toHaveTextContent('~~Removed~~');
    expect(
      [...body.querySelectorAll('span')].find((node) => node.textContent === 'Removed'),
    ).toHaveStyle({ textDecoration: 'line-through' });

    await user.keyboard('{Home}{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(body).toHaveTextContent('~~Removed~~ plain');
    expect([...body.querySelectorAll('.cm-markup')].map((node) => node.textContent)).toEqual([
      '~~',
      '~~',
    ]);
  });

  it('renders horizontal rules and reveals their source on click', () => {
    renderEditor({ value: 'Before\n\n---\n\nAfter', onChange: vi.fn() });

    const body = screen.getByRole('textbox', { name: 'Body' });
    const separator = body.querySelector('.cm-horizontal-rule');
    expect(separator).toHaveStyle({ borderTop: '1px solid #ccc', margin: '0.75em 0' });
    expect(body).not.toHaveTextContent('---');

    separator.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(body.querySelector('.cm-horizontal-rule')).not.toBeInTheDocument();
    expect(body.querySelector('.cm-markup')).toHaveTextContent('---');
  });

  it('renders inactive GFM tables and reveals their source on click', () => {
    renderEditor({
      value: '| Name | Value |\n| :--- | ---: |\n| **One** | 10 |',
      onChange: vi.fn(),
    });

    const body = screen.getByRole('textbox', { name: 'Body' });
    const wrapper = body.querySelector('.cm-markdown-table-wrap');
    const table = wrapper.querySelector('table');
    expect(wrapper).toHaveStyle({ maxWidth: '100%', overflowX: 'auto' });
    expect(table).toHaveStyle({ borderCollapse: 'collapse', minWidth: '100%' });
    expect(table.querySelectorAll('th')).toHaveLength(2);
    expect(table.querySelectorAll('td')).toHaveLength(2);
    expect(table.querySelector('strong')).toHaveTextContent('One');
    expect(table.querySelectorAll('th')[0]).toHaveStyle({ textAlign: 'left' });
    expect(table.querySelectorAll('th')[1]).toHaveStyle({ textAlign: 'right' });
    expect(body.querySelectorAll('.cm-table-hidden-line')).toHaveLength(2);
    expect(body.querySelector('.cm-table-hidden-line')).not.toBeVisible();

    table
      .querySelector('td')
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(body.querySelector('.cm-markdown-table-wrap')).not.toBeInTheDocument();
    expect(body).toHaveTextContent('| :--- | ---: |');
    expect(body).toHaveTextContent('**One**');
  });

  it('moves between table cells with Tab and Shift+Tab', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderEditor({
      value: '| First | Second |\n| --- | --- |\n| One | Two |',
      onChange,
    });

    const body = screen.getByRole('textbox', { name: 'Body' });
    body
      .querySelector('th')
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await user.keyboard('{Tab}{Shift>}{Tab}{/Shift}Changed');

    expect(onChange).toHaveBeenLastCalledWith('| Changed | Second |\n| --- | --- |\n| One | Two |');
    expect(body).toHaveFocus();
  });

  it('inserts a horizontal rule as a separate block', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderEditor({ value: 'Before', onChange });

    const body = screen.getByRole('textbox', { name: 'Body' });
    await user.click(body);
    await user.keyboard('{End}');
    await user.click(screen.getByRole('button', { name: 'Horizontal rule' }));

    expect(onChange).toHaveBeenLastCalledWith('Before\n\n---\n');
    expect(body.querySelector('.cm-horizontal-rule')).toBeInTheDocument();
  });

  it('reveals link markup while the cursor is inside the link', async () => {
    const user = userEvent.setup();
    renderPage();

    const body = screen.getByRole('textbox', { name: 'Body' });
    await user.click(body);
    await user.type(body, '[[FreeFeed](https://freefeed.net) plain');

    expect(body).toHaveTextContent('FreeFeed plain');
    expect(body).not.toHaveTextContent('https://freefeed.net');
    expect(
      [...body.querySelectorAll('span')].find((node) => node.textContent === 'FreeFeed'),
    ).toHaveStyle({ textDecoration: 'underline' });

    await user.keyboard('{Home}{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(body).toHaveTextContent('[FreeFeed](https://freefeed.net) plain');
    expect([...body.querySelectorAll('.cm-markup')].map((node) => node.textContent).join('')).toBe(
      '[](https://freefeed.net)',
    );

    await user.keyboard('{End}');
    expect(body).toHaveTextContent('FreeFeed plain');
    expect(body).not.toHaveTextContent('https://freefeed.net');
  });

  it('underlines bare URLs without making them clickable', async () => {
    const user = userEvent.setup();
    renderPage();

    const body = screen.getByRole('textbox', { name: 'Body' });
    await user.click(body);
    await user.type(body, 'https://freefeed.net/guide plain');

    expect(body).toHaveTextContent('https://freefeed.net/guide plain');
    expect(body.querySelector('a')).not.toBeInTheDocument();
    expect(body.querySelector('.cm-bare-link')).toHaveStyle({ textDecoration: 'underline' });
  });

  it.each([false, true])(
    'renders a YouTube embed tag as a static preview (multiline: %s)',
    (multiline) => {
      const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=123';
      const source = multiline ? `<Embed>\n${url}\n</Embed>` : `<Embed>${url}</Embed>`;
      renderEditor({ value: source, onChange: vi.fn() });

      const body = screen.getByRole('textbox', { name: 'Body' });
      const preview = body.querySelector('.cm-youtube-preview');
      expect(preview).toHaveAttribute('aria-label', 'YouTube video preview');
      expect(preview).toHaveStyle({ aspectRatio: 'var(--cm-youtube-aspect-ratio)' });
      expect(preview.querySelector('img')).toHaveAttribute(
        'src',
        'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      );
      expect(body.querySelectorAll('.cm-embed-hidden-line')).toHaveLength(multiline ? 2 : 0);

      preview.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      expect(body.querySelector('.cm-youtube-preview')).toBeInTheDocument();
      expect(body).toHaveTextContent('<Embed>');
      expect(body).toHaveTextContent(url);
      expect(body.querySelector('.cm-bare-link')).toHaveStyle({ textDecoration: 'underline' });
    },
  );

  it('does not preview an ordinary YouTube URL', () => {
    renderEditor({ value: 'https://youtu.be/dQw4w9WgXcQ', onChange: vi.fn() });

    const body = screen.getByRole('textbox', { name: 'Body' });
    expect(body.querySelector('.cm-youtube-preview')).not.toBeInTheDocument();
    expect(body.querySelector('.cm-bare-link')).toHaveTextContent('https://youtu.be/dQw4w9WgXcQ');
  });

  it('renders inline formatting in a YouTube embed caption without duplicating it', () => {
    const caption = 'Video **caption**\nwith *style* and @alice';
    renderEditor({
      value: `<Embed>\nhttps://youtu.be/dQw4w9WgXcQ\n</Embed>\n${caption}\n\nFollowing paragraph`,
      onChange: vi.fn(),
    });

    const body = screen.getByRole('textbox', { name: 'Body' });
    const figure = body.querySelector('.cm-youtube-figure');
    const captionElement = figure.querySelector('figcaption');
    expect(captionElement).toHaveTextContent('Video caption with style and @alice');
    expect(captionElement.querySelector('strong')).toHaveTextContent('caption');
    expect(captionElement.querySelector('em')).toHaveTextContent('style');
    expect(captionElement.querySelector('.cm-caption-mention')).toHaveTextContent('@alice');
    expect(body.querySelectorAll('.cm-embed-hidden-line')).toHaveLength(4);

    captionElement.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(body.querySelector('.cm-youtube-preview')).toBeInTheDocument();
    expect(body.querySelector('figcaption')).not.toBeInTheDocument();
    expect(body).toHaveTextContent('Video caption');
    expect(body).toHaveTextContent('with style and @alice');
    expect(body.textContent.match(/Video/g)).toHaveLength(1);
    expect(body).toHaveTextContent('Following paragraph');
  });

  it.each([
    '<Embed>https://example.com/video</Embed>',
    '<Embed>https://youtu.be/dQw4w9WgXcQ',
    '<Embed src="https://youtu.be/dQw4w9WgXcQ" />',
    '```\n<Embed>\nhttps://youtu.be/dQw4w9WgXcQ\n</Embed>\n```',
    '`<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>`',
    '`Code\n<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\ncode`',
    '## <Embed>https://youtu.be/dQw4w9WgXcQ</Embed>',
    '::: embed\nhttps://youtu.be/dQw4w9WgXcQ\n:::',
  ])('does not preview unsupported or literal embed markup: %s', (value) => {
    renderEditor({ value, onChange: vi.fn() });
    expect(
      screen.getByRole('textbox', { name: 'Body' }).querySelector('.cm-youtube-preview'),
    ).toBeNull();
  });

  it('ends embed captions before code and does not preview tags inside that code', () => {
    renderEditor({
      value:
        '<Embed>\nhttps://youtu.be/dQw4w9WgXcQ\n</Embed>\nCaption\n```\n<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\n```',
      onChange: vi.fn(),
    });
    const body = screen.getByRole('textbox', { name: 'Body' });
    expect(body.querySelectorAll('.cm-youtube-preview')).toHaveLength(1);
    expect(body.querySelector('figcaption')).toHaveTextContent('Caption');
    expect(body).toHaveTextContent('<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>');
  });

  it('does not treat a neighboring embed as an image caption', async () => {
    renderEditor({
      value: `![Image](${imageUrl})\n<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>`,
      onChange: vi.fn(),
    });
    const body = screen.getByRole('textbox', { name: 'Body' });
    await waitFor(() => expect(body.querySelector('.cm-markdown-image')).not.toBeNull());
    expect(body.querySelector('figcaption')).toBeNull();
    expect(body.querySelectorAll('.cm-youtube-preview')).toHaveLength(1);
  });

  it('batches image and video IDs and leaves missing and non-visual attachments editable', async () => {
    const ids = [
      '66666666-6666-4666-8666-666666666666',
      '77777777-7777-4777-8777-777777777777',
      '88888888-8888-4888-8888-888888888888',
      '99999999-9999-4999-8999-999999999999',
    ];
    getAttachmentsInfo.mockImplementationOnce(async () => ({
      json: async () => ({
        attachments: [
          { id: ids[0], mediaType: 'image', width: 1600, height: 1200 },
          { id: ids[1], mediaType: 'video', width: 1600, height: 1200 },
          { id: ids[3], mediaType: 'audio' },
        ],
        idsNotFound: [ids[2]],
      }),
    }));
    const onChange = vi.fn();
    renderEditor({
      value: `![Image](${attachmentPreviewUrl(ids[0], 'original')})\n\n![Again](https://stable-media.freefeed.net/attachments/p1/${ids[0]}.jpg)\n\n![Video](${attachmentPreviewUrl(ids[1], 'image')})\n\n![Missing](${attachmentPreviewUrl(ids[2], 'image')})\n\n![Audio](${attachmentPreviewUrl(ids[3], 'image')})`,
      onChange,
    });

    const body = screen.getByRole('textbox', { name: 'Body' });
    expect(body.querySelector('.cm-markdown-image')).not.toBeInTheDocument();
    await waitFor(() => expect(getAttachmentsInfo).toHaveBeenCalledExactlyOnceWith(ids));
    await waitFor(() => expect(body.querySelectorAll('.cm-markdown-image')).toHaveLength(3));
    expect(body.querySelector('.cm-markdown-image')).toHaveAttribute(
      'src',
      attachmentPreviewUrl(ids[0], 'image', 533, 400),
    );
    expect(body.querySelector('img[alt="Video"]')).toHaveAttribute(
      'src',
      attachmentPreviewUrl(ids[1], 'image', 533, 400),
    );
    expect(body).toHaveTextContent(`![Missing](${attachmentPreviewUrl(ids[2], 'image')})`);
    expect(body).toHaveTextContent(`![Audio](${attachmentPreviewUrl(ids[3], 'image')})`);
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    imageUrl,
    `https://stable-media.freefeed.net/attachments/${imageId}.jpg`,
    `https://stable-media.freefeed.net/attachments/p1/${imageId}.jpg`,
  ])('previews a FreeFeed attachment image: %s', async (url) => {
    renderEditor({ value: `![Preview](${url})`, onChange: vi.fn() });

    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: 'Body' }).querySelector('.cm-markdown-image'),
      ).toHaveAttribute('src', previewUrl),
    );
  });

  it.each([
    'https://example.com/image.jpg',
    `https://example.com/attachments/${imageId}.jpg`,
    `https://stable-media.freefeed.net.example.com/attachments/${imageId}.jpg`,
    'https://stable-media.freefeed.net/image.jpg',
    imageUrl.replace(imageId, 'not-an-attachment'),
    'data:image/png;base64,aGVsbG8=',
  ])('keeps unsupported image URLs as source text: %s', (url) => {
    renderEditor({ value: `![Preview](${url})\nCaption`, onChange: vi.fn() });

    const body = screen.getByRole('textbox', { name: 'Body' });
    expect(body.querySelector('img')).not.toBeInTheDocument();
    expect(body.querySelector('figcaption')).not.toBeInTheDocument();
    expect(body).toHaveTextContent(`![Preview](${url})`);
    expect(body).toHaveTextContent('Caption');
  });

  it('keeps the image preview while revealing its source on click', async () => {
    renderEditor({
      value: `![Preview](${imageUrl} "Image title")\nImage **caption** with *style*, ~~old~~ and @alice\n\nplain`,
      onChange: vi.fn(),
    });

    const body = screen.getByRole('textbox', { name: 'Body' });

    await waitFor(() => expect(body.querySelector('.cm-markdown-image')).toBeInTheDocument());
    const image = body.querySelector('.cm-markdown-image');
    const figure = body.querySelector('.cm-markdown-figure');
    const caption = figure.querySelector('figcaption');
    expect(image).toHaveAttribute('src', previewUrl);
    expect(image).toHaveAttribute('alt', 'Preview');
    expect(image).toHaveAttribute('title', 'Image title');
    expect(image).toHaveAttribute('loading', 'lazy');
    expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(image).toHaveStyle({ margin: '0 auto', maxHeight: '400px', maxWidth: '100%' });
    expect(figure).toContainElement(image);
    expect(caption).toHaveTextContent('Image caption with style, old and @alice');
    expect(figure.querySelector('strong')).toHaveTextContent('caption');
    expect(figure.querySelector('em')).toHaveTextContent('style');
    expect(figure.querySelector('s')).toHaveTextContent('old');
    expect(figure.querySelector('.cm-caption-mention')).toHaveTextContent('@alice');
    expect(body.querySelector('.cm-image-caption-source')).toHaveStyle({ display: 'none' });

    caption.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(body).toHaveTextContent(`![Preview](${imageUrl} "Image title")`);
    expect(body.querySelector('.cm-markdown-image')).toBeInTheDocument();
    expect(body.querySelector('figcaption')).not.toBeInTheDocument();
    expect(body.querySelector('.cm-image-caption-source')).not.toBeInTheDocument();
    expect(body.textContent.match(/Image caption with style, old and @alice/g)).toHaveLength(1);
  });

  it('does not use text after a blank line as an image caption', async () => {
    renderEditor({
      value: `![Preview](${imageUrl})\n\nSome text`,
      onChange: vi.fn(),
    });

    const body = screen.getByRole('textbox', { name: 'Body' });

    await waitFor(() => expect(body.querySelector('.cm-markdown-image')).toBeInTheDocument());
    expect(body.querySelector('figcaption')).not.toBeInTheDocument();
    expect(body).toHaveTextContent('Some text');
  });

  it.each([
    [
      'paste',
      (body, file) =>
        fireEvent.paste(body, {
          clipboardData: {
            items: [{ type: file.type, getAsFile: () => file }],
            getData: () => '',
          },
        }),
    ],
    [
      'drag and drop',
      (body, file) =>
        fireEvent.drop(body, {
          dataTransfer: { types: ['Files'], files: [file] },
        }),
    ],
  ])('uploads and inserts an image from %s', async (_name, insertFile) => {
    const attachment = { id: imageId, fileName: 'photo.png', mediaType: 'image' };
    let finishUpload;
    createAttachmentRequest.mockImplementation(
      () => new Promise((resolve) => (finishUpload = resolve)),
    );
    const onChange = vi.fn();
    renderEditor({ value: '', onChange });

    const body = screen.getByRole('textbox', { name: 'Body' });
    const file = new File(['image'], 'photo.png', { type: 'image/png', lastModified: 0 });
    insertFile(body, file);

    await waitFor(() =>
      expect(createAttachmentRequest).toHaveBeenCalledWith(
        expect.objectContaining({ file, name: 'photo.png' }),
        expect.objectContaining({ onProgress: expect.any(Function) }),
      ),
    );
    expect(screen.getByRole('status')).toHaveTextContent('Uploading image…');

    finishUpload({ attachments: attachment });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(`![photo.png](${imageUrl})\n`));
    await waitFor(() =>
      expect(body.querySelector('.cm-markdown-image')).toHaveAttribute('src', previewUrl),
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('wraps dropped images in a gallery in file order at the mapped drop position', async () => {
    const uploads = new Map();
    createAttachmentRequest.mockImplementation(
      ({ file }) => new Promise((resolve) => uploads.set(file.name, resolve)),
    );
    const files = ['first.png', 'second.png'].map(
      (name) => new File(['image'], name, { type: 'image/png' }),
    );
    const onChange = vi.fn();
    renderEditor({ value: 'Before after', onChange });
    const body = screen.getByRole('textbox', { name: 'Body' });
    const position = vi.spyOn(EditorView.prototype, 'posAtCoords').mockReturnValue(7);
    fireEvent.drop(body, {
      dataTransfer: {
        types: ['Files'],
        files: [files[0], new File(['text'], 'text.txt', { type: 'text/plain' }), files[1]],
      },
    });
    position.mockRestore();
    await waitFor(() => expect(uploads.size).toBe(2));
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    act(() => EditorView.findFromDOM(body).dispatch({ changes: { from: 0, insert: 'Edited ' } }));
    const secondId = '77777777-7777-4777-8777-777777777777';
    uploads.get('second.png')({
      attachments: { id: secondId, fileName: 'second.png', mediaType: 'image' },
    });
    await waitFor(() => expect(screen.queryByText('second.png')).not.toBeInTheDocument());
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith('Edited Before after');
    uploads.get('first.png')({
      attachments: { id: imageId, fileName: 'first.png', mediaType: 'image' },
    });
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        `Edited Before \n<Gallery>\n![first.png](${imageUrl})\n\n![second.png](${attachmentPreviewUrl(secondId, 'image')})\n</Gallery>\n\nafter`,
      ),
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await waitFor(() => expect(body.querySelectorAll('.cm-gallery-preview img')).toHaveLength(2));
  });

  it.each([false, true])(
    'finishes a gallery when some or all uploads fail (all failed: %s)',
    async (allFailed) => {
      const uploads = new Map();
      createAttachmentRequest.mockImplementation(
        ({ file }) => new Promise((resolve, reject) => uploads.set(file.name, { resolve, reject })),
      );
      const onChange = vi.fn();
      renderEditor({ value: '', onChange });
      const body = screen.getByRole('textbox', { name: 'Body' });
      fireEvent.drop(body, {
        dataTransfer: {
          types: ['Files'],
          files: ['first.png', 'second.png'].map(
            (name) => new File(['image'], name, { type: 'image/png' }),
          ),
        },
      });
      await waitFor(() => expect(uploads.size).toBe(2));
      uploads.get('second.png').reject(new Error('Upload failed'));
      await waitFor(() => expect(screen.getByText('Upload failed')).toBeInTheDocument());
      expect(screen.getByRole('status')).toBeInTheDocument();
      if (allFailed) {
        uploads.get('first.png').reject(new Error('First upload failed'));
      } else {
        uploads
          .get('first.png')
          .resolve({ attachments: { id: imageId, fileName: 'first.png', mediaType: 'image' } });
        await waitFor(() =>
          expect(onChange).toHaveBeenLastCalledWith(
            `<Gallery>\n![first.png](${imageUrl})\n</Gallery>\n`,
          ),
        );
      }
      await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
      if (allFailed) {
        expect(onChange).not.toHaveBeenCalled();
        expect(body).not.toHaveTextContent('<Gallery>');
      }
    },
  );

  it('adds multiple dropped images to an existing gallery without nesting tags', async () => {
    createAttachmentRequest.mockImplementation(async ({ file }) => ({
      attachments: { id: imageId, fileName: file.name, mediaType: 'image' },
    }));
    const onChange = vi.fn();
    renderEditor({ value: '<Gallery>\n\n</Gallery>', onChange });
    const body = screen.getByRole('textbox', { name: 'Body' });
    const position = vi.spyOn(EditorView.prototype, 'posAtCoords').mockReturnValue(10);
    fireEvent.drop(body, {
      dataTransfer: {
        types: ['Files'],
        files: ['first.png', 'second.png'].map(
          (name) => new File(['image'], name, { type: 'image/png' }),
        ),
      },
    });
    position.mockRestore();
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        `<Gallery>\n![first.png](${imageUrl})\n\n![second.png](${imageUrl})\n\n</Gallery>`,
      ),
    );
  });

  it('creates a draft through Redux and returns to the article list', async () => {
    const user = userEvent.setup();
    createArticleRequest.mockResolvedValue({
      status: 201,
      headers: { has: () => false },
      json: () => Promise.resolve({ article: { id: 'article-id' } }),
    });
    renderPage();

    await user.type(screen.getByRole('textbox', { name: 'Body' }), '# Hello');
    await user.type(screen.getByLabelText('Digest'), 'Short description');
    await user.type(screen.getByLabelText('Tags'), 'First, second');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() =>
      expect(createArticleRequest).toHaveBeenCalledWith(
        {
          digest: 'Short description',
          body: '# Hello',
          tags: ['First', 'second'],
        },
        undefined,
      ),
    );
    expect(navigate).toHaveBeenCalledWith('/articles');
  });

  it('keeps the form open when saving fails', async () => {
    const user = userEvent.setup();
    createArticleRequest.mockResolvedValue({
      status: 422,
      headers: { has: () => false },
      json: () => Promise.resolve({ err: 'Invalid article' }),
    });
    renderPage();

    await user.type(screen.getByRole('textbox', { name: 'Body' }), '# Hello');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByText('Cannot save article: Invalid article')).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('loads and updates an existing article', async () => {
    const user = userEvent.setup();
    routerParams.articleId = 'article-id';
    getArticleRequest.mockResolvedValue({
      status: 200,
      headers: { has: () => false },
      json: () =>
        Promise.resolve({
          article: {
            id: 'article-id',
            version: 3,
            digest: 'Existing digest',
            body: '# Existing article',
            tags: ['first', 'second'],
          },
        }),
    });
    updateArticleRequest.mockResolvedValue({
      status: 200,
      headers: { has: () => false },
      json: () => Promise.resolve({ article: { id: 'article-id', version: 4 } }),
    });
    renderPage();

    expect(screen.getByText('Loading article...')).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Existing digest')).toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: 'Body' })).toHaveTextContent(
      'Existing article',
    );
    expect(screen.getByLabelText('Tags')).toHaveValue('first, second');

    await user.clear(screen.getByLabelText('Digest'));
    await user.type(screen.getByLabelText('Digest'), 'Updated digest');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(updateArticleRequest).toHaveBeenCalledWith(
        {
          articleId: 'article-id',
          expectedVersion: 3,
          digest: 'Updated digest',
          body: '# Existing article',
          tags: ['first', 'second'],
        },
        undefined,
      ),
    );
    expect(navigate).toHaveBeenCalledWith('/articles');
  });
});
