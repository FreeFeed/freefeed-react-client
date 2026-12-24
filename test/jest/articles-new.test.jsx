/* global vi, beforeAll, afterAll, beforeEach, afterEach, describe, expect, it */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { applyMiddleware, combineReducers, createStore } from 'redux';
import { Provider } from 'react-redux';
import { EditorView } from 'codemirror';
import { EditorView as ProseMirrorView } from '@milkdown/kit/prose/view';

import ArticleEditorPage from '../../src/components/articles/new';
import { abortableUploadMiddleware } from '../../src/redux/middlewares/abortable-upload-mw';
import { apiMiddleware } from '../../src/redux/middlewares/api-mw';
import { asyncMiddleware } from '../../src/redux/middlewares/async-mw';
import { draftsMiddleware } from '../../src/redux/middlewares/drafts-mw';
import { onResponseMiddleware } from '../../src/redux/middlewares/on-response-mw';
import {
  attachmentUploads,
  attachmentUploadStatuses,
} from '../../src/redux/reducers/attachment-uploads';
import {
  article,
  articleActionStatus,
  articleLists,
  articleListStatuses,
  articleLoadStatus,
  articleSaveConflict,
  articleSaveStatus,
  hasArticleDrafts,
} from '../../src/redux/reducers/articles';
import {
  deleteAllDrafts,
  existingArticleURI,
  getDraft,
  hasDraft,
  newArticleURI,
  setDraftField,
  setSavingEnabled,
} from '../../src/services/drafts';
import {
  createAttachment as createAttachmentRequest,
  createArticle as createArticleRequest,
  getArticle as getArticleRequest,
  getArticles as getArticlesRequest,
  updateArticle as updateArticleRequest,
  getAttachmentsInfo,
} from '../../src/services/api';

const { navigate, routerParams, unblock, history } = vi.hoisted(() => {
  const unblock = vi.fn();
  return {
    navigate: vi.fn(),
    routerParams: {},
    unblock,
    history: { block: vi.fn(() => unblock) },
  };
});

vi.mock('../../src/services/nouter', async (importOriginal) => ({
  ...(await importOriginal()),
  Link: ({ to, onClick, ...props }) => (
    <a
      href={to}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          event.preventDefault();
          navigate(to);
        }
      }}
    />
  ),
  useNouter: () => ({ navigate, params: routerParams, history }),
}));

vi.mock('../../src/services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  createAttachment: vi.fn(),
  createArticle: vi.fn(),
  getArticle: vi.fn(),
  getArticles: vi.fn(),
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

// Milkdown is slow in jsdom: long scenarios take several seconds even without load
describe('Article editor page', { timeout: 20000 }, () => {
  const rootReducer = combineReducers({
    article,
    articleActionStatus,
    articleLists,
    articleListStatuses,
    articleLoadStatus,
    articleSaveConflict,
    articleSaveStatus,
    hasArticleDrafts,
    attachmentUploads,
    attachmentUploadStatuses,
    serverInfo: (state = { attachments: { fileSizeLimit: Infinity } }) => state,
    serverInfoStatus: (state = { initial: false, success: true }) => state,
    serverTimeAhead: (state = 0) => state,
    user: (state = { frontendPreferences: { saveDrafts: true } }) => state,
  });

  const createTestStore = (saveDrafts, initialState = {}) =>
    createStore(
      rootReducer,
      {
        user: {
          id: 'user-id',
          username: 'alice',
          frontendPreferences: { saveDrafts, timeDisplay: { amPm: false, absolute: false } },
        },
        ...initialState,
      },
      applyMiddleware(
        draftsMiddleware,
        apiMiddleware,
        abortableUploadMiddleware,
        asyncMiddleware,
        onResponseMiddleware,
      ),
    );

  const renderPage = ({ saveDrafts = true, initialState } = {}) => {
    const store = createTestStore(saveDrafts, initialState);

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

  // The body is normalized by the editor, so a trailing newline may or may not be there yet
  const bodyText = (markdown) => expect.stringMatching(new RegExp(`^${markdown}\\n?$`));

  let confirmSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    setSavingEnabled('user-id', true);
    deleteAllDrafts();
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    delete routerParams.articleId;
    getArticlesRequest.mockImplementation(() => new Promise(() => {}));
    getAttachmentsInfo.mockImplementation(async (ids) => ({
      json: async () => ({
        attachments: ids.map((id) => ({ id, mediaType: 'image', width: 1600, height: 1200 })),
        idsNotFound: [],
      }),
    }));
  });

  // Unmount inside async act so ProseMirror mediaView's queued root.unmount() settles cleanly
  afterEach(async () => {
    await act(async () => cleanup());
  });

  it('renders the editor first, followed by Digest and Topics, and enables saving once the body is not empty', async () => {
    renderPage();

    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
    const editor = await screen.findByRole('textbox', { name: 'Visual Markdown' });
    const digest = screen.getByLabelText('Digest');
    const topics = screen.getByLabelText('Topics');
    expect(editor).toHaveAttribute('contenteditable', 'true');
    expect(editor.compareDocumentPosition(digest)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(digest.compareDocumentPosition(topics)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(
      screen.getByText(
        'The first line becomes the article title. You can paste or drop images directly into the text.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Drafts are visible only to you/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/alice/articles');

    await waitFor(() => expect(screen.getByText('Source')).toBeEnabled());
    fireEvent.click(screen.getByText('Source'));
    expect(
      screen.getByText(
        'Start the first line with # for the article title. Markdown and FreeFeed media tags are supported.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText('Visual'));

    await setBody('# Hello');
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  });

  describe('first article welcome message', () => {
    const listResponse = (articles) => ({
      status: 200,
      headers: { has: () => false },
      json: () => Promise.resolve({ articles, isLastPage: true }),
    });

    it('shows a motivating note above the form when the user has no articles yet', async () => {
      getArticlesRequest.mockResolvedValue(listResponse([]));
      renderPage();

      expect(await screen.findByText('Ready to write your first article?')).toBeInTheDocument();
      expect(screen.getByText(/Start with whatever is on your mind/)).toBeInTheDocument();
      expect(getArticlesRequest).toHaveBeenCalledWith(
        expect.objectContaining({ published: true, author: 'alice', limit: 1 }),
        undefined,
      );
      expect(getArticlesRequest).toHaveBeenCalledWith(
        expect.objectContaining({ published: false, limit: 1 }),
        undefined,
      );
    });

    it('reuses already loaded empty lists without extra requests', async () => {
      renderPage({
        initialState: {
          articleLists: {
            'alice/published': { articles: [] },
            'alice/drafts': { articles: [] },
          },
          articleListStatuses: {
            'alice/published': { success: true },
            'alice/drafts': { success: true },
          },
        },
      });

      expect(screen.getByText('Ready to write your first article?')).toBeInTheDocument();
      expect(getArticlesRequest).not.toHaveBeenCalled();
    });

    it('does not show the note when the user already has a published article', async () => {
      getArticlesRequest.mockImplementation(({ published }) =>
        Promise.resolve(listResponse(published ? [{ id: 'a1' }] : [])),
      );
      renderPage();

      await waitFor(() => expect(getArticlesRequest).toHaveBeenCalledTimes(2));
      expect(screen.queryByText('Ready to write your first article?')).not.toBeInTheDocument();
    });

    it('does not show the note when the user already has a draft', async () => {
      renderPage({ initialState: { hasArticleDrafts: true } });

      expect(screen.queryByText('Ready to write your first article?')).not.toBeInTheDocument();
      expect(getArticlesRequest).not.toHaveBeenCalled();
    });

    it('does not show the note or check article lists when editing an existing article', async () => {
      routerParams.articleId = 'article-id';
      getArticleRequest.mockResolvedValue({
        status: 200,
        headers: { has: () => false },
        json: () =>
          Promise.resolve({
            article: {
              id: 'article-id',
              authorId: 'user-id',
              version: 1,
              createdAt: '2026-09-27T09:00:00.000Z',
              updatedAt: '2026-09-27T09:00:00.000Z',
              digest: '',
              body: '# Existing',
              tags: [],
            },
          }),
      });
      renderPage();

      await screen.findByLabelText('Digest');
      expect(screen.queryByText('Ready to write your first article?')).not.toBeInTheDocument();
      expect(getArticlesRequest).not.toHaveBeenCalled();
    });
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

  it('creates a draft through Redux and opens its edit page', async () => {
    const user = userEvent.setup();
    createArticleRequest.mockResolvedValue({
      status: 201,
      headers: { has: () => false },
      json: () => Promise.resolve({ article: { id: 'article-id' } }),
    });
    renderPage();

    await setBody('# Hello');
    await user.type(screen.getByLabelText('Digest'), 'Short description');
    await user.type(screen.getByLabelText('Topics'), 'First, second');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() =>
      expect(createArticleRequest).toHaveBeenCalledWith(
        {
          digest: 'Short description',
          body: bodyText('# Hello'),
          tags: ['First', 'second'],
        },
        undefined,
      ),
    );
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith('/articles/article-id/edit', { replace: true }),
    );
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
            createdAt: '2026-09-27T09:00:00.000Z',
            updatedAt: '2026-09-27T10:00:00.000Z',
            digest: 'Existing digest',
            body: '# Existing article',
            tags: ['first', 'second'],
          },
        }),
    });
    updateArticleRequest.mockResolvedValue({
      status: 200,
      headers: { has: () => false },
      json: () =>
        Promise.resolve({
          article: {
            id: 'article-id',
            version: 4,
            createdAt: '2026-09-27T09:00:00.000Z',
            updatedAt: '2026-09-27T11:00:00.000Z',
            digest: 'Updated digest',
            body: '# Existing article',
            tags: ['first', 'second'],
          },
        }),
    });
    renderPage();

    expect(screen.getByText('Loading article...')).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Existing digest')).toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: 'Visual Markdown' })).toHaveTextContent(
      'Existing article',
    );
    expect(screen.getByLabelText('Topics')).toHaveValue('first, second');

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
    expect(await screen.findByText('Saved')).toBeVisible();
    expect(navigate).not.toHaveBeenCalled();

    // A subsequent save uses the updated version and keeps the user on the edit page
    await user.type(screen.getByLabelText('Digest'), '!');
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(updateArticleRequest.mock.calls.at(-1)[0]).toMatchObject({
        articleId: 'article-id',
        expectedVersion: 4,
        digest: 'Updated digest!',
      }),
    );
  });

  describe('drafts', () => {
    const newKey = newArticleURI();
    const existingKey = existingArticleURI('article-id');
    const article = {
      id: 'article-id',
      authorId: 'user-id',
      version: 3,
      createdAt: '2026-09-27T09:00:00.000Z',
      updatedAt: '2026-09-27T10:00:00.000Z',
      digest: 'Existing digest',
      body: '# Existing article',
      tags: ['first', 'second'],
    };
    const okResponse = (body) => ({
      status: 200,
      headers: { has: () => false },
      json: () => Promise.resolve(body),
    });

    afterEach(() => confirmSpy.mockRestore());

    const openExisting = async ({ saveDrafts = true } = {}) => {
      routerParams.articleId = 'article-id';
      getArticleRequest.mockResolvedValue(okResponse({ article }));
      updateArticleRequest.mockImplementation(({ digest, body, tags, expectedVersion }) =>
        Promise.resolve(
          okResponse({
            article: {
              ...article,
              version: expectedVersion + 1,
              digest: digest ?? article.digest,
              body: body ?? article.body,
              tags: tags ?? article.tags,
            },
          }),
        ),
      );
      renderPage({ saveDrafts });
      await screen.findByLabelText('Digest');
      await waitFor(() => expect(screen.getByText('Source')).toBeEnabled());
    };

    const openNew = async (options) => {
      renderPage(options);
      await waitFor(() => expect(screen.getByText('Source')).toBeEnabled());
    };

    const editorText = () => screen.getByRole('textbox', { name: 'Visual Markdown' }).textContent;

    it('shows a compact status bar without duplicate title or author when editing an article', async () => {
      await openExisting();

      expect(document.querySelector('header h1')).toBeNull();
      expect(screen.queryByRole('link', { name: 'alice' })).not.toBeInTheDocument();
      expect(screen.getByText('Draft')).toBeVisible();
      expect(screen.getByText(/^Created/)).toBeVisible();
      expect(screen.getByRole('link', { name: 'View' })).toHaveAttribute(
        'href',
        '/articles/article-id',
      );
      expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      expect(screen.getByRole('button', { name: 'Delete' })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Unpublish' })).not.toBeInTheDocument();
    });

    it('marks unsaved changes with a save now link and disables Publish', async () => {
      await openExisting();
      expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled();
      expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'save now' })).not.toBeInTheDocument();

      fireEvent.change(screen.getByLabelText('Digest'), { target: { value: 'Changed' } });

      expect(screen.getByText('Unsaved changes')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();

      fireEvent.click(screen.getByRole('button', { name: 'save now' }));
      await waitFor(() =>
        expect(updateArticleRequest).toHaveBeenCalledWith(
          expect.objectContaining({
            articleId: 'article-id',
            expectedVersion: 3,
            digest: 'Changed',
          }),
          undefined,
        ),
      );
    });

    it('omits the article header placeholders on a new article page', async () => {
      await openNew();

      expect(document.querySelector('header')).toBeNull();
      expect(screen.queryByText('Article date')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
    });

    it('does not create a draft when a new article page is opened', async () => {
      await openNew();
      expect(hasDraft(newKey)).toBe(false);
    });

    it('does not create a draft when an existing article page is opened', async () => {
      await openExisting();
      expect(hasDraft(existingKey)).toBe(false);
      expect(screen.getByLabelText('Digest')).toHaveValue('Existing digest');
    });

    it('restores a new article draft', async () => {
      setDraftField(newKey, 'text', '# Draft title\n\nDraft body');
      setDraftField(newKey, 'digest', 'Draft digest');
      setDraftField(newKey, 'tags', 'one,  two');
      await openNew();

      expect(editorText()).toContain('Draft title');
      expect(editorText()).toContain('Draft body');
      expect(screen.getByLabelText('Digest')).toHaveValue('Draft digest');
      expect(screen.getByLabelText('Topics')).toHaveValue('one,  two');
      expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
    });

    it('restores an existing article draft', async () => {
      setDraftField(existingKey, 'text', '# Draft title');
      setDraftField(existingKey, 'digest', 'Draft digest');
      setDraftField(existingKey, 'tags', 'draft');
      setDraftField(existingKey, 'version', 3);
      await openExisting();

      expect(editorText()).toContain('Draft title');
      expect(screen.getByLabelText('Digest')).toHaveValue('Draft digest');
      expect(screen.getByLabelText('Topics')).toHaveValue('draft');
      expect(screen.queryByText(/started from an older version/)).not.toBeInTheDocument();
    });

    describe('when opened by a short id', () => {
      const openByShortId = async () => {
        routerParams.articleId = 'short-id';
        getArticleRequest.mockResolvedValue(
          okResponse({ article: { ...article, shortId: 'short-id' } }),
        );
        renderPage();
        await screen.findByLabelText('Digest');
        await waitFor(() => expect(screen.getByText('Source')).toBeEnabled());
      };

      it('restores the draft stored under the article id', async () => {
        setDraftField(existingKey, 'digest', 'Draft digest');
        setDraftField(existingKey, 'version', 3);
        await openByShortId();

        expect(screen.getByLabelText('Digest')).toHaveValue('Draft digest');
      });

      it('writes the draft under the article id', async () => {
        const user = userEvent.setup();
        await openByShortId();

        await user.type(screen.getByLabelText('Digest'), '!');

        expect(getDraft(existingKey)).toMatchObject({ digest: 'Existing digest!', version: 3 });
        expect(hasDraft(existingArticleURI('short-id'))).toBe(false);
      });
    });

    it('writes a new article draft on field changes', async () => {
      const user = userEvent.setup();
      await openNew();

      await setBody('# Hello');
      expect(getDraft(newKey)).toMatchObject({ text: bodyText('# Hello') });

      await user.type(screen.getByLabelText('Digest'), 'Short');
      expect(getDraft(newKey)).toMatchObject({ text: bodyText('# Hello'), digest: 'Short' });

      await user.type(screen.getByLabelText('Topics'), 'a, b');
      expect(getDraft(newKey)).toMatchObject({
        text: bodyText('# Hello'),
        digest: 'Short',
        tags: 'a, b',
      });
      expect(getDraft(newKey).version).toBeUndefined();
    });

    it('writes an existing article draft with the article version', async () => {
      const user = userEvent.setup();
      await openExisting();

      await user.type(screen.getByLabelText('Topics'), ', third');
      expect(getDraft(existingKey)).toMatchObject({
        text: '# Existing article',
        digest: 'Existing digest',
        tags: 'first, second, third',
        version: 3,
      });

      await setBody('# Changed');
      expect(getDraft(existingKey)).toMatchObject({ text: bodyText('# Changed'), version: 3 });
    });

    it('deletes the existing article draft when it equals the article again', async () => {
      const user = userEvent.setup();
      await openExisting();

      await user.type(screen.getByLabelText('Digest'), '!');
      expect(hasDraft(existingKey)).toBe(true);
      await user.type(screen.getByLabelText('Digest'), '{Backspace}');
      expect(hasDraft(existingKey)).toBe(false);

      await setBody('# Changed');
      expect(hasDraft(existingKey)).toBe(true);
      await setBody('# Existing article');
      expect(hasDraft(existingKey)).toBe(false);
    });

    it('deletes the new article draft after a successful save', async () => {
      const user = userEvent.setup();
      createArticleRequest.mockResolvedValue({
        status: 201,
        headers: { has: () => false },
        json: () => Promise.resolve({ article: { id: 'article-id' } }),
      });
      await openNew();
      await setBody('# Hello');
      await user.type(screen.getByLabelText('Digest'), 'Short');
      expect(hasDraft(newKey)).toBe(true);

      await user.click(screen.getByRole('button', { name: 'Save draft' }));

      await waitFor(() =>
        expect(navigate).toHaveBeenCalledWith('/articles/article-id/edit', { replace: true }),
      );
      expect(hasDraft(newKey)).toBe(false);
    });

    it('deletes the existing article draft and stays on the edit page after a successful save', async () => {
      const user = userEvent.setup();
      await openExisting();
      await user.type(screen.getByLabelText('Digest'), '!');
      expect(hasDraft(existingKey)).toBe(true);

      await user.click(screen.getByRole('button', { name: 'Save changes' }));

      expect(await screen.findByText('Saved')).toBeVisible();
      expect(navigate).not.toHaveBeenCalled();
      expect(hasDraft(existingKey)).toBe(false);
      expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled();
    });

    it('clears Unsaved changes even when the update response omits body or normalizes digest/tags', async () => {
      const user = userEvent.setup();
      await openExisting();
      updateArticleRequest.mockResolvedValueOnce(
        okResponse({
          article: {
            id: 'article-id',
            version: 4,
            digest: 'Existing digest!',
            tags: ['first', 'second'],
          },
        }),
      );

      await user.type(screen.getByLabelText('Digest'), '!  ');
      await setBody('# Updated title');
      expect(screen.getByText('Unsaved changes')).toBeVisible();

      await user.click(screen.getByRole('button', { name: 'Save changes' }));

      expect(await screen.findByText('Saved')).toBeVisible();
      expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled();
      expect(screen.getByLabelText('Digest')).toHaveValue('Existing digest!');
    });

    it('keeps the draft when saving fails', async () => {
      const user = userEvent.setup();
      createArticleRequest.mockResolvedValue({
        status: 422,
        headers: { has: () => false },
        json: () => Promise.resolve({ err: 'Invalid article' }),
      });
      await openNew();
      await setBody('# Hello');
      await user.click(screen.getByRole('button', { name: 'Save draft' }));

      expect(await screen.findByText('Cannot save article: Invalid article')).toBeInTheDocument();
      expect(getDraft(newKey)).toMatchObject({ text: bodyText('# Hello') });
      expect(navigate).not.toHaveBeenCalled();
    });

    it('keeps the existing article draft when saving fails', async () => {
      const user = userEvent.setup();
      await openExisting();
      updateArticleRequest.mockResolvedValue({
        status: 500,
        headers: { has: () => false },
        json: () => Promise.resolve({ err: 'Server error' }),
      });
      await user.type(screen.getByLabelText('Digest'), '!');
      await user.click(screen.getByRole('button', { name: 'Save changes' }));

      expect(await screen.findByText('Cannot save article: Server error')).toBeInTheDocument();
      expect(getDraft(existingKey)).toMatchObject({ digest: 'Existing digest!', version: 3 });
    });

    describe('version conflict', () => {
      const latest = {
        id: 'article-id',
        version: 5,
        digest: 'Latest digest',
        body: '# Latest article',
        tags: ['latest'],
      };

      // Opens the article, edits the digest and gets a conflict on saving
      const getConflict = async (options) => {
        const user = userEvent.setup();
        await openExisting(options);
        updateArticleRequest.mockResolvedValueOnce({
          status: 409,
          headers: { has: () => false },
          json: () => Promise.resolve({ err: 'Article version is mismatched' }),
        });
        await user.type(screen.getByLabelText('Digest'), '!');
        await user.click(screen.getByRole('button', { name: 'Save changes' }));
        await screen.findByText(/changed elsewhere since you started editing/);
        getArticleRequest.mockResolvedValue(okResponse({ article: latest }));
        return user;
      };

      it('explains the conflict instead of showing the raw error', async () => {
        await getConflict();
        expect(screen.queryByText(/Cannot save article/)).not.toBeInTheDocument();
        expect(getDraft(existingKey)).toMatchObject({ digest: 'Existing digest!', version: 3 });
      });

      it('saves the own version over the latest one', async () => {
        const user = await getConflict();
        await user.click(screen.getByRole('button', { name: 'Save my version' }));

        await waitFor(() => expect(updateArticleRequest).toHaveBeenCalledTimes(2));
        expect(updateArticleRequest.mock.calls[1][0]).toMatchObject({
          articleId: 'article-id',
          expectedVersion: 5,
          digest: 'Existing digest!',
          body: bodyText('# Existing article'),
        });
        expect(await screen.findByText('Saved')).toBeVisible();
        expect(navigate).not.toHaveBeenCalled();
        expect(hasDraft(existingKey)).toBe(false);
      });

      it('saves the own version even when local drafts are disabled', async () => {
        const user = await getConflict({ saveDrafts: false });
        await user.click(screen.getByRole('button', { name: 'Save my version' }));

        await waitFor(() => expect(updateArticleRequest).toHaveBeenCalledTimes(2));
        expect(updateArticleRequest.mock.calls[1][0]).toMatchObject({
          expectedVersion: 5,
          digest: 'Existing digest!',
        });
      });

      it('snapshots flushed content before fetching the latest version in saveMine', async () => {
        const user = await getConflict();
        let finishFetch;
        getArticleRequest.mockImplementation(
          () => new Promise((resolve) => (finishFetch = resolve)),
        );
        await user.click(screen.getByRole('button', { name: 'Save my version' }));
        // Edit digest while latest article fetch is in flight
        fireEvent.change(screen.getByLabelText('Digest'), { target: { value: 'Later edit' } });
        await act(async () => finishFetch(okResponse({ article: latest })));

        await waitFor(() => expect(updateArticleRequest).toHaveBeenCalledTimes(2));
        expect(updateArticleRequest.mock.calls[1][0]).toMatchObject({
          expectedVersion: 5,
          digest: 'Existing digest!',
          body: bodyText('# Existing article'),
        });
      });

      it('replaces the changes with the latest version after confirmation', async () => {
        const user = await getConflict();
        await user.click(screen.getByRole('button', { name: 'Load the latest version' }));

        expect(confirmSpy).toHaveBeenCalled();
        await waitFor(() => expect(screen.getByLabelText('Digest')).toHaveValue('Latest digest'));
        expect(screen.getByLabelText('Topics')).toHaveValue('latest');
        await waitFor(() => expect(editorText()).toContain('Latest article'));
        expect(screen.queryByText(/changed elsewhere/)).not.toBeInTheDocument();
        expect(hasDraft(existingKey)).toBe(false);
        expect(updateArticleRequest).toHaveBeenCalledTimes(1);

        // The next save is based on the latest version
        await user.type(screen.getByLabelText('Digest'), '!');
        await user.click(screen.getByRole('button', { name: 'Save changes' }));
        await waitFor(() => expect(updateArticleRequest).toHaveBeenCalledTimes(2));
        expect(updateArticleRequest.mock.calls[1][0]).toMatchObject({ expectedVersion: 5 });
      });

      it('keeps the changes if loading the latest version is not confirmed', async () => {
        const user = await getConflict();
        confirmSpy.mockReturnValue(false);
        await user.click(screen.getByRole('button', { name: 'Load the latest version' }));

        expect(getArticleRequest).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText('Digest')).toHaveValue('Existing digest!');
      });

      it('reports a failure to load the latest version', async () => {
        const user = await getConflict();
        getArticleRequest.mockResolvedValue({
          status: 404,
          headers: { has: () => false },
          json: () => Promise.resolve({ err: 'Not found' }),
        });
        await user.click(screen.getByRole('button', { name: 'Save my version' }));

        expect(
          await screen.findByText(/Cannot load the latest version: the article is not available/),
        ).toBeInTheDocument();
        expect(updateArticleRequest).toHaveBeenCalledTimes(1);
      });
    });

    it('discards the draft on Cancel after confirmation', async () => {
      const user = userEvent.setup();
      await openNew();
      await user.type(screen.getByLabelText('Digest'), 'Short');

      await user.click(screen.getByRole('link', { name: 'Cancel' }));

      expect(confirmSpy).toHaveBeenCalledWith('Discard unsaved changes?');
      expect(hasDraft(newKey)).toBe(false);
      expect(navigate).toHaveBeenCalledWith('/alice/articles');
    });

    it('keeps the draft and stays on the page when Cancel is not confirmed', async () => {
      const user = userEvent.setup();
      confirmSpy.mockReturnValue(false);
      await openNew();
      await user.type(screen.getByLabelText('Digest'), 'Short');

      await user.click(screen.getByRole('link', { name: 'Cancel' }));

      expect(hasDraft(newKey)).toBe(true);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('does not ask for confirmation on Cancel when there is no draft', async () => {
      const user = userEvent.setup();
      await openExisting();

      await user.click(screen.getByRole('link', { name: 'Cancel' }));

      expect(confirmSpy).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith('/alice/articles');
    });

    it('warns about a draft started from an older version and lets discard it', async () => {
      const user = userEvent.setup();
      setDraftField(existingKey, 'text', '# Old draft');
      setDraftField(existingKey, 'digest', 'Old digest');
      setDraftField(existingKey, 'tags', 'old');
      setDraftField(existingKey, 'version', 2);
      await openExisting();

      expect(
        screen.getByText(/This draft was started from an older version of the article/),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Digest')).toHaveValue('Old digest');
      expect(editorText()).toContain('Old draft');

      await user.click(screen.getByRole('button', { name: 'Discard draft' }));

      expect(hasDraft(existingKey)).toBe(false);
      expect(screen.queryByText(/started from an older version/)).not.toBeInTheDocument();
      expect(screen.getByLabelText('Digest')).toHaveValue('Existing digest');
      expect(screen.getByLabelText('Topics')).toHaveValue('first, second');
      await waitFor(() => expect(editorText()).toContain('Existing article'));
      expect(editorText()).not.toContain('Old draft');
    });

    it('saves an outdated draft with the loaded article version', async () => {
      const user = userEvent.setup();
      setDraftField(existingKey, 'text', '# Old draft');
      setDraftField(existingKey, 'digest', 'Old digest');
      setDraftField(existingKey, 'tags', 'old');
      setDraftField(existingKey, 'version', 2);
      await openExisting();

      await user.click(screen.getByRole('button', { name: 'Save changes' }));

      await waitFor(() =>
        expect(updateArticleRequest).toHaveBeenCalledWith(
          {
            articleId: 'article-id',
            expectedVersion: 3,
            digest: 'Old digest',
            body: '# Old draft',
            tags: ['old'],
          },
          undefined,
        ),
      );
      await waitFor(() => expect(hasDraft(existingKey)).toBe(false));
    });

    it('keeps the original draft version while editing an outdated draft', async () => {
      const user = userEvent.setup();
      setDraftField(existingKey, 'text', '# Old draft');
      setDraftField(existingKey, 'version', 2);
      await openExisting();

      await user.type(screen.getByLabelText('Digest'), '!');

      expect(getDraft(existingKey)).toMatchObject({ digest: 'Existing digest!', version: 2 });
    });

    it('does not prevent leaving the page when drafts are saved', async () => {
      const user = userEvent.setup();
      await openNew();
      await user.type(screen.getByLabelText('Digest'), 'Short');

      expect(history.block).not.toHaveBeenCalled();
    });

    describe('when saving drafts is disabled', () => {
      beforeEach(() => setSavingEnabled('user-id', false));

      it('does not create drafts', async () => {
        const user = userEvent.setup();
        await openNew({ saveDrafts: false });
        await user.type(screen.getByLabelText('Digest'), 'Short');

        expect(hasDraft(newKey)).toBe(false);
      });

      it('prevents leaving the page only when the new article form is dirty', async () => {
        const user = userEvent.setup();
        await openNew({ saveDrafts: false });
        expect(history.block).not.toHaveBeenCalled();

        await user.type(screen.getByLabelText('Digest'), 'Short');
        expect(history.block).toHaveBeenCalled();

        unblock.mockClear();
        await user.clear(screen.getByLabelText('Digest'));
        expect(unblock).toHaveBeenCalled();
      });

      it('prevents leaving the page when the existing article form is changed', async () => {
        const user = userEvent.setup();
        await openExisting({ saveDrafts: false });
        expect(history.block).not.toHaveBeenCalled();

        await user.type(screen.getByLabelText('Topics'), ', third');
        expect(history.block).toHaveBeenCalled();
      });

      it('does not block the navigation after a successful save', async () => {
        const user = userEvent.setup();
        createArticleRequest.mockResolvedValue({
          status: 201,
          headers: { has: () => false },
          json: () => Promise.resolve({ article: { id: 'article-id' } }),
        });
        await openNew({ saveDrafts: false });
        await setBody('# Hello');
        unblock.mockClear();

        await user.click(screen.getByRole('button', { name: 'Save draft' }));

        await waitFor(() =>
          expect(navigate).toHaveBeenCalledWith('/articles/article-id/edit', { replace: true }),
        );
        expect(unblock).toHaveBeenCalled();
      });
    });
  });

  describe('save shortcut', () => {
    const existingArticle = {
      id: 'article-id',
      authorId: 'user-id',
      version: 3,
      createdAt: '2026-09-27T09:00:00.000Z',
      updatedAt: '2026-09-27T10:00:00.000Z',
      digest: 'Existing digest',
      body: '# Existing article',
      tags: ['first', 'second'],
    };
    const okResponse = (body) => ({
      status: 200,
      headers: { has: () => false },
      json: () => Promise.resolve(body),
    });

    const getVisualView = (visual) => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      try {
        fireEvent.keyDown(visual, { key: 'Shift' });
        const view = someProp.mock.contexts.find((context) => context.dom === visual);
        expect(view).toBeDefined();
        return view;
      } finally {
        someProp.mockRestore();
      }
    };

    const pressKey = (target, options) => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...options });
      fireEvent(target, event);
      return event;
    };

    it('flushes pending visual typing on Ctrl+S and guards empty or modified keys', async () => {
      createArticleRequest.mockResolvedValue({
        status: 201,
        headers: { has: () => false },
        json: () => Promise.resolve({ article: { id: 'article-id' } }),
      });
      renderPage();

      const visual = await screen.findByRole('textbox', { name: 'Visual Markdown' });
      await waitFor(() => expect(screen.getByText('Source')).toBeEnabled());
      expect(screen.getByRole('button', { name: 'Save draft' })).toHaveAttribute(
        'title',
        'Save draft (Ctrl+S)',
      );

      // Empty body prevents browser save without submitting
      expect(pressKey(visual, { key: 's', code: 'KeyS', ctrlKey: true }).defaultPrevented).toBe(
        true,
      );
      expect(createArticleRequest).not.toHaveBeenCalled();

      // Extra modifiers, AltGraph, and IME composition are ignored
      for (const extra of [
        { altKey: true },
        { shiftKey: true },
        { isComposing: true },
        { modifierAltGraph: true },
      ]) {
        expect(
          pressKey(visual, { key: 's', code: 'KeyS', ctrlKey: true, ...extra }).defaultPrevented,
        ).toBe(false);
      }
      expect(createArticleRequest).not.toHaveBeenCalled();

      // Save immediately after a visual edit, before the listener debounce fires
      const view = getVisualView(visual);
      act(() => view.dispatch(view.state.tr.insertText('Flushed title')));
      expect(pressKey(visual, { key: 's', code: 'KeyS', ctrlKey: true }).defaultPrevented).toBe(
        true,
      );
      expect(createArticleRequest).toHaveBeenCalledTimes(1);
      expect(createArticleRequest).toHaveBeenCalledWith(
        { digest: '', body: bodyText('Flushed title'), tags: [] },
        undefined,
      );
      await waitFor(() =>
        expect(navigate).toHaveBeenCalledWith('/articles/article-id/edit', { replace: true }),
      );
    });

    it('saves from Source mode on Cyrillic layout via event.code and sets edit save titles', async () => {
      routerParams.articleId = 'article-id';
      getArticleRequest.mockResolvedValue(okResponse({ article: existingArticle }));
      updateArticleRequest.mockResolvedValue(
        okResponse({ article: { ...existingArticle, version: 4, body: '# Updated from source' } }),
      );
      renderPage();

      await screen.findByLabelText('Digest');
      await waitFor(() => expect(screen.getByText('Source')).toBeEnabled());
      expect(screen.getByRole('button', { name: 'Save changes' })).toHaveAttribute(
        'title',
        'Save changes (Ctrl+S)',
      );

      fireEvent.click(screen.getByText('Source'));
      const source = screen.getByRole('textbox', { name: 'Markdown source' });
      const view = EditorView.findFromDOM(source);
      act(() =>
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: '# Updated from source' },
        }),
      );
      expect(screen.getByRole('button', { name: 'save now' })).toHaveAttribute(
        'title',
        'Save now (Ctrl+S)',
      );

      expect(pressKey(source, { key: 'ы', code: 'KeyS', ctrlKey: true }).defaultPrevented).toBe(
        true,
      );
      expect(updateArticleRequest).toHaveBeenCalledTimes(1);
      expect(updateArticleRequest).toHaveBeenCalledWith(
        {
          articleId: 'article-id',
          expectedVersion: 3,
          digest: 'Existing digest',
          body: '# Updated from source',
          tags: ['first', 'second'],
        },
        undefined,
      );
      expect(await screen.findByText('Saved')).toBeVisible();
    });

    it('does not save an existing article after clearing the visual editor before debounce', async () => {
      routerParams.articleId = 'article-id';
      getArticleRequest.mockResolvedValue(okResponse({ article: existingArticle }));
      renderPage();

      const visual = await screen.findByRole('textbox', { name: 'Visual Markdown' });
      await waitFor(() => expect(screen.getByText('Source')).toBeEnabled());

      const view = getVisualView(visual);
      act(() =>
        view.dispatch(
          view.state.tr.replaceWith(
            0,
            view.state.doc.content.size,
            view.state.schema.nodes.paragraph.create(),
          ),
        ),
      );
      expect(pressKey(visual, { key: 's', code: 'KeyS', ctrlKey: true }).defaultPrevented).toBe(
        true,
      );
      expect(updateArticleRequest).not.toHaveBeenCalled();
    });

    it('blocks repeated, dialog, uploading, and in-flight Ctrl+S saves while preventing default', async () => {
      let finishUpload;
      createAttachmentRequest.mockImplementation(
        () => new Promise((resolve) => (finishUpload = resolve)),
      );
      let finishSave;
      createArticleRequest.mockImplementation(
        () => new Promise((resolve) => (finishSave = resolve)),
      );
      renderPage();
      await setBody('# Hello');
      const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });

      expect(
        pressKey(visual, { key: 's', code: 'KeyS', ctrlKey: true, repeat: true }).defaultPrevented,
      ).toBe(true);
      expect(createArticleRequest).not.toHaveBeenCalled();

      await act(async () =>
        fireEvent.click(screen.getByRole('button', { name: 'Embed', exact: true }), { detail: 0 }),
      );
      const urlInput = screen.getByLabelText('YouTube video URL');
      expect(pressKey(urlInput, { key: 's', code: 'KeyS', ctrlKey: true }).defaultPrevented).toBe(
        true,
      );
      expect(createArticleRequest).not.toHaveBeenCalled();
      await act(async () =>
        fireEvent.click(screen.getByRole('button', { name: 'Cancel', exact: true })),
      );

      const file = new File(['image'], 'photo.png', { type: 'image/png' });
      fireEvent.paste(visual, { clipboardData: { files: [file], getData: () => '' } });
      await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
      expect(pressKey(visual, { key: 's', code: 'KeyS', ctrlKey: true }).defaultPrevented).toBe(
        true,
      );
      expect(createArticleRequest).not.toHaveBeenCalled();

      const id = '11111111-2222-3333-4444-555555555555';
      await act(async () =>
        finishUpload({ attachments: { id, fileName: file.name, mediaType: 'image' } }),
      );
      await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
      await waitFor(() => expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled());

      expect(pressKey(visual, { key: 's', code: 'KeyS', ctrlKey: true }).defaultPrevented).toBe(
        true,
      );
      expect(createArticleRequest).toHaveBeenCalledTimes(1);
      expect(pressKey(visual, { key: 's', code: 'KeyS', ctrlKey: true }).defaultPrevented).toBe(
        true,
      );
      expect(createArticleRequest).toHaveBeenCalledTimes(1);

      await act(async () =>
        finishSave({
          status: 201,
          headers: { has: () => false },
          json: () => Promise.resolve({ article: { id: 'article-id' } }),
        }),
      );
      await waitFor(() =>
        expect(navigate).toHaveBeenCalledWith('/articles/article-id/edit', { replace: true }),
      );
    });
  });
});
