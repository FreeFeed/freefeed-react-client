/* global vi, beforeAll, afterAll, beforeEach, describe, expect, it */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { applyMiddleware, combineReducers, createStore } from 'redux';
import { Provider } from 'react-redux';
import { EditorView } from 'codemirror';

import ArticleEditorPage from '../../src/components/articles/new';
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
  getAttachmentsInfo,
} from '../../src/services/api';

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

const originalDialog = {
  showModal: HTMLDialogElement.prototype.showModal,
  close: HTMLDialogElement.prototype.close,
};

beforeAll(() => {
  vi.stubGlobal(
    'ClipboardEvent',
    class extends Event {
      constructor(type, options) {
        super(type, options);
        this.clipboardData = options.clipboardData;
      }
    },
  );
  vi.stubGlobal(
    'DragEvent',
    class extends MouseEvent {
      constructor(type, options) {
        super(type, options);
        this.dataTransfer = options.dataTransfer;
      }
    },
  );
  Range.prototype.getClientRects = () => [];
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  // jsdom does not implement modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    if (this.open) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    }
  };
});

afterAll(() => {
  vi.unstubAllGlobals();
  Object.assign(HTMLDialogElement.prototype, originalDialog);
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

  // Waits for the visual editor and sets the body through the source mode.
  const setBody = async (markdown) => {
    await waitFor(() => expect(screen.getByText('Source')).toBeEnabled());
    fireEvent.click(screen.getByText('Source'));
    const view = EditorView.findFromDOM(screen.getByRole('textbox', { name: 'Markdown source' }));
    act(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: markdown } }));
    fireEvent.click(screen.getByText('Visual'));
  };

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

  it('renders fields and enables saving once the body is not empty', async () => {
    renderPage();

    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Digest')).toBeInTheDocument();
    expect(screen.getByLabelText('Tags')).toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: 'Visual Markdown' })).toHaveAttribute(
      'contenteditable',
      'true',
    );
    expect(screen.getByText('Use # for the article title.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/articles');

    await setBody('# Hello');
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  });

  it('does not save while an image is uploading', async () => {
    let finish;
    createAttachmentRequest.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    renderPage();
    await setBody('# Hello');
    const file = new File(['image'], 'photo.png', { type: 'image/png' });
    fireEvent.paste(screen.getByRole('textbox', { name: 'Visual Markdown' }), {
      clipboardData: { files: [file], getData: () => '' },
    });
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
    const save = screen.getByRole('button', { name: 'Save draft' });
    expect(save).toBeDisabled();
    fireEvent.submit(save.closest('form'));
    expect(createArticleRequest).not.toHaveBeenCalled();

    const id = '11111111-2222-3333-4444-555555555555';
    await act(async () => finish({ attachments: { id, fileName: file.name, mediaType: 'image' } }));
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    await waitFor(() => expect(save).toBeEnabled());
  });

  it('does not submit the article form from the embed dialog or editor buttons', async () => {
    renderPage();
    await setBody('# Hello');
    const form = screen.getByRole('button', { name: 'Save draft' }).closest('form');
    const submit = vi.fn((event) => event.preventDefault());
    form.addEventListener('submit', submit);
    for (const button of document.querySelectorAll('.milkdown-top-bar button')) {
      expect(button).toHaveAttribute('type', 'button');
    }
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Embed', exact: true }), { detail: 0 }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Embed a YouTube video' });
    expect(form.contains(dialog)).toBe(false);
    fireEvent.change(screen.getByLabelText('YouTube video URL'), {
      target: { value: 'https://youtu.be/dQw4w9WgXcQ' },
    });
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Insert', exact: true })),
    );
    expect(dialog).not.toHaveAttribute('open');
    expect(
      screen
        .getByRole('textbox', { name: 'Visual Markdown' })
        .querySelector('[data-article-media]'),
    ).not.toBeNull();
    expect(submit).not.toHaveBeenCalled();
    expect(createArticleRequest).not.toHaveBeenCalled();
  });

  it('creates a draft through Redux and returns to the article list', async () => {
    const user = userEvent.setup();
    createArticleRequest.mockResolvedValue({
      status: 201,
      headers: { has: () => false },
      json: () => Promise.resolve({ article: { id: 'article-id' } }),
    });
    renderPage();

    await setBody('# Hello');
    await user.type(screen.getByLabelText('Digest'), 'Short description');
    await user.type(screen.getByLabelText('Tags'), 'First, second');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() =>
      expect(createArticleRequest).toHaveBeenCalledWith(
        {
          digest: 'Short description',
          body: '# Hello\n',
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

    await setBody('# Hello');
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
    expect(await screen.findByRole('textbox', { name: 'Visual Markdown' })).toHaveTextContent(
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
