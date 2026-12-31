/* global vi, describe, it, expect, beforeEach, beforeAll, afterAll */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { EditorView } from 'codemirror';
import { CrepeBuilder } from '@milkdown/crepe/builder';
import { editorViewCtx } from '@milkdown/kit/core';
import { blockConfig } from '@milkdown/kit/plugin/block';
import { TextSelection } from '@milkdown/kit/prose/state';
import { EditorView as ProseMirrorView } from '@milkdown/kit/prose/view';
import { applyMiddleware, combineReducers, createStore } from 'redux';
import { Provider } from 'react-redux';
import SortableJS from 'sortablejs';
import { renderToStaticMarkup } from 'react-dom/server';

import ArticleEditor from '../../src/components/articles/editor';
import { renderArticleBody } from '../../src/components/articles/body';
import { parseArticleObjects } from '../../src/components/articles/markdown-objects';
import { openLightbox } from '../../src/services/lightbox';
import { attachmentPreviewUrl, getAttachmentsInfo, createAttachment } from '../../src/services/api';
import { addArticleFeatures } from '../../src/components/articles/crepe-features';
import { abortableUploadMiddleware } from '../../src/redux/middlewares/abortable-upload-mw';
import { asyncMiddleware } from '../../src/redux/middlewares/async-mw';
import {
  attachmentUploads,
  attachmentUploadStatuses,
} from '../../src/redux/reducers/attachment-uploads';

vi.mock('../../src/services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getAttachmentsInfo: vi.fn(),
  createAttachment: vi.fn(),
}));

vi.mock('sortablejs', () => ({
  default: vi.fn(function (el, options) {
    this.el = el;
    this.options = options;
    this.destroy = vi.fn();
  }),
}));

vi.mock('../../src/services/lightbox', () => ({ openLightbox: vi.fn() }));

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
  Range.prototype.getClientRects = originalRangeGetClientRects;
  Range.prototype.getBoundingClientRect = originalRangeGetBoundingClientRect;
  Object.assign(HTMLDialogElement.prototype, originalDialog);
});

async function openEditor({ value = sampleMarkdown, onChange, onUploadingChange } = {}) {
  const store = createStore(
    combineReducers({
      attachmentUploads,
      attachmentUploadStatuses,
      serverInfo: (state = { attachments: { fileSizeLimit: Infinity } }) => state,
      serverInfoStatus: (state = { initial: false, success: true }) => state,
      showHDRImages: (state = false) => state,
    }),
    applyMiddleware(abortableUploadMiddleware, asyncMiddleware),
  );
  let result;
  await act(async () => {
    result = render(
      <Provider store={store}>
        <ArticleEditor value={value} onChange={onChange} onUploadingChange={onUploadingChange} />
      </Provider>,
    );
  });
  await waitFor(() => expect(screen.getByText('Source')).toBeEnabled());
  expect(screen.queryByRole('alert')).toBeNull();
  return result;
}

// The drop indicator library does not clear its 30 ms hide timer on destroy, and
// the timer throws once the editor is gone: let it fire before unmounting.
const settleDropIndicator = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

function sourceView() {
  return EditorView.findFromDOM(screen.getByRole('textbox', { name: 'Markdown source' }));
}

function setSource(source) {
  const view = sourceView();
  act(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source } }));
}

const image = attachmentPreviewUrl('c0fe7b01-a33c-4c34-a23f-0d2e01494edc', 'image');
const secondImage = attachmentPreviewUrl('b780877f-8503-42f4-bf52-64bf521fda42', 'image');
const sampleMarkdown = `# Тестовая статья

Обычный текст, **жирный**, *курсив*, ~~зачёркивание~~ и \`код\`. [FreeFeed](https://freefeed.net).

## Списки и цитата

* Первый пункт
* Второй пункт
  * Вложенный пункт

1. Первый шаг
2. Второй шаг

> Цитата с **выделением**.

---

| Название | Значение |
| --- | --- |
| Markdown | Текст |

\`\`\`js
const answer = 42;
\`\`\`

![Картинка](${image})
Подпись с *курсивом* и @david.

<Embed>
https://www.youtube.com/watch?v=dQw4w9WgXcQ
</Embed>
Подпись под **видео**.
Вторая строка подписи.

<Gallery>
![Первая](${image})
Подпись к первой картинке.

![Вторая](${secondImage})
Подпись ко второй картинке.
</Gallery>
Общая **подпись** галереи.

Последний абзац.
`;

// Milkdown is slow in jsdom: long scenarios take several seconds even without load
describe('Article editor', { timeout: 20000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAttachmentsInfo.mockImplementation(async (ids) => ({
      json: async () => ({
        attachments: ids.map((id) => ({ id, mediaType: 'image', width: 1200, height: 900 })),
        idsNotFound: [],
      }),
    }));
  });

  it.each([
    [1200, 1600, 300, 400],
    [1200, 900, 533, 400],
    [1600, 800, 600, 300],
    [200, 100, 200, 100],
  ])(
    'fits a %s × %s image into the editor without changing its proportions',
    async (width, height, previewWidth, previewHeight) => {
      getAttachmentsInfo.mockImplementation(async (ids) => ({
        json: async () => ({
          attachments: ids.map((id) => ({ id, mediaType: 'image', width, height })),
          idsNotFound: [],
        }),
      }));
      const { unmount } = await openEditor();
      await act(async () => fireEvent.click(screen.getByText('Source')));
      const id = `11111111-2222-3333-4444-${String(width * 10000 + height).padStart(12, '0')}`;
      setSource(`![Photo](${attachmentPreviewUrl(id, 'image')})`);
      await act(async () => fireEvent.click(screen.getByText('Visual')));
      const image = await screen.findByRole('img', { name: 'Photo' });
      expect(image).toHaveAttribute('width', String(previewWidth));
      expect(image).toHaveAttribute('height', String(previewHeight));
      expect(image).toHaveAttribute(
        'src',
        attachmentPreviewUrl(id, 'image', previewWidth, previewHeight),
      );
      await act(async () => unmount());
    },
  );

  it.each(['image', 'embed', 'gallery'])(
    'moves a whole %s block with its caption and supports undo/redo',
    async (type) => {
      const { unmount } = await openEditor();
      await act(async () => fireEvent.click(screen.getByText('Source')));
      const url = attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image');
      const source = {
        image: `![Photo](${url})`,
        embed: '<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>',
        gallery: `<Gallery>\n![First](${url})\nFirst *caption*\n\n![Second](${url})\nSecond **caption**\n</Gallery>`,
      }[type];
      setSource(`Before\n\n${source}\nCaption with **formatting** and @david.\n\nAfter`);
      await act(async () => fireEvent.click(screen.getByText('Visual')));
      const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
      const block = visual.querySelector('[data-article-media]');
      if (type !== 'embed') {
        await waitFor(() => expect(block.querySelector('img')).not.toBeNull());
      }
      const data = new Map();
      const dataTransfer = {
        files: [],
        clearData: () => data.clear(),
        setData: (type, value) => data.set(type, value),
        getData: (type) => data.get(type) ?? '',
      };
      const coords = vi.spyOn(ProseMirrorView.prototype, 'posAtCoords').mockReturnValue({
        pos: 0,
        inside: -1,
      });
      const updates = vi.spyOn(ProseMirrorView.prototype, 'updateState');
      try {
        // Images start from the actual preview, other blocks from its surrounding area.
        const target = type === 'image' ? block.querySelector('img') : block.firstChild;
        await act(async () => fireEvent.dragStart(target, { dataTransfer }));
        const view = updates.mock.contexts.at(-1);
        expect(view.dragging.slice.content.firstChild.type.name).toBe(`article_${type}`);
        expect(view.dragging.slice.content.firstChild.textContent).toBe(
          'Caption with formatting and @david.',
        );
        expect(data.get('text/html')).toContain(`data-article-media="${type}"`);
        for (const [index, element] of [...visual.children].entries()) {
          vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(
            new DOMRect(0, index * 100, 600, 100),
          );
        }
        coords.mockReturnValue({ pos: view.state.doc.content.size, inside: -1 });
        await act(async () => fireEvent.drop(visual, { dataTransfer, clientY: 1000 }));
        expect(view.state.doc.child(1).textContent).toBe('After');
        expect(view.state.doc.child(2).type.name).toBe(`article_${type}`);
        expect(visual.querySelectorAll('[data-article-media]')).toHaveLength(1);
        expect(createAttachment).not.toHaveBeenCalled();
        await act(async () => fireEvent.keyDown(visual, { key: 'z', code: 'KeyZ', ctrlKey: true }));
        expect(view.state.doc.child(1).type.name).toBe(`article_${type}`);
        await act(async () =>
          fireEvent.keyDown(visual, { key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: true }),
        );
        expect(view.state.doc.child(2).type.name).toBe(`article_${type}`);
        await act(async () => fireEvent.click(screen.getByText('Source')));
        expect(sourceView().state.doc.toString().trim()).toBe(
          `Before\n\nAfter\n\n${source}\nCaption with **formatting** and @david.`,
        );
      } finally {
        coords.mockRestore();
        updates.mockRestore();
        await settleDropIndicator();
        await act(async () => unmount());
      }
    },
  );

  it.each([false, true])(
    'removes a standalone image and supports undo/redo (caption: %s)',
    async (caption) => {
      const { unmount } = await openEditor();
      await act(async () => fireEvent.click(screen.getByText('Source')));
      const url = attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image');
      const image = `![Photo](${url})${caption ? '\nPhoto **caption**' : ''}`;
      setSource(`Before\n\n${image}\n\nAfter`);
      await act(async () => fireEvent.click(screen.getByText('Visual')));
      const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
      const button = await screen.findByRole('button', { name: 'Remove image: Photo' });
      expect(button).toHaveAttribute('type', 'button');
      await act(async () => fireEvent.click(button));
      expect(visual.querySelector('[data-article-media="image"]')).toBeNull();
      expect(visual).toHaveFocus();
      expect(visual).toHaveTextContent('Before');
      expect(visual).toHaveTextContent('After');
      expect(openLightbox).not.toHaveBeenCalled();
      await act(async () => fireEvent.keyDown(visual, { key: 'z', code: 'KeyZ', ctrlKey: true }));
      await screen.findByRole('button', { name: 'Remove image: Photo' });
      if (caption) {
        expect(screen.getByRole('textbox', { name: 'Image caption' })).toHaveTextContent(
          'Photo caption',
        );
      }
      await act(async () =>
        fireEvent.keyDown(visual, { key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: true }),
      );
      expect(visual.querySelector('[data-article-media="image"]')).toBeNull();
      await act(async () => fireEvent.click(screen.getByText('Source')));
      expect(sourceView().state.doc.toString().trim()).toBe('Before\n\nAfter');
      await act(async () => unmount());
    },
  );

  it('keeps the editor usable after removing its only image and restores it with undo', async () => {
    const { unmount } = await openEditor();
    await act(async () => fireEvent.click(screen.getByText('Source')));
    const url = attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image');
    setSource(`![Only image](${url})\nOnly **caption**`);
    await act(async () => fireEvent.click(screen.getByText('Visual')));
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    await act(async () =>
      fireEvent.click(await screen.findByRole('button', { name: 'Remove image: Only image' })),
    );
    expect(visual.querySelector('[data-article-media]')).toBeNull();
    expect(visual.querySelector('p')).not.toBeNull();
    expect(visual).toHaveFocus();
    await act(async () => fireEvent.keyDown(visual, { key: 'z', code: 'KeyZ', ctrlKey: true }));
    await screen.findByRole('button', { name: 'Remove image: Only image' });
    expect(screen.getByRole('textbox', { name: 'Image caption' })).toHaveTextContent(
      'Only caption',
    );
    await act(async () => unmount());
  });

  it('removes a gallery image independently, retains captions and restores the last image with undo', async () => {
    const { unmount } = await openEditor();
    await act(async () => fireEvent.click(screen.getByText('Source')));
    const url = attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image');
    const first = `![First](${url})\nFirst **caption**`;
    const second = `![Second](${url})\nSecond *caption*`;
    const gallery = `<Gallery>\n${first}\n\n${second}\n</Gallery>`;
    setSource(`${gallery}\nCommon **caption**\n\nAfter`);
    await act(async () => fireEvent.click(screen.getByText('Visual')));
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    const button = await screen.findByRole('button', { name: 'Remove image: Second' });
    await act(async () => fireEvent.click(button.querySelector('path')));
    await waitFor(() => expect(visual.querySelectorAll('img')).toHaveLength(1));
    const node = visual.querySelector('[data-article-media="gallery"]');
    expect(node.dataset.source).toContain(first);
    expect(node.dataset.source).not.toContain(second);
    expect(screen.getByRole('textbox', { name: 'Gallery caption' })).toHaveTextContent(
      'Common caption',
    );
    expect(openLightbox).not.toHaveBeenCalled();
    await act(async () => fireEvent.keyDown(visual, { key: 'z', code: 'KeyZ', ctrlKey: true }));
    await screen.findByRole('button', { name: 'Remove image: Second' });
    expect(node.dataset.source).toBe(gallery);
    await act(async () =>
      fireEvent.keyDown(visual, { key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: true }),
    );
    await waitFor(() => expect(visual.querySelectorAll('img')).toHaveLength(1));
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Remove image: First' })),
    );
    await waitFor(() => expect(visual.querySelector('[data-article-media="gallery"]')).toBeNull());
    expect(screen.queryByRole('textbox', { name: 'Gallery caption' })).toBeNull();
    await act(async () => fireEvent.keyDown(visual, { key: 'z', code: 'KeyZ', ctrlKey: true }));
    await screen.findByRole('button', { name: 'Remove image: First' });
    expect(visual.querySelector('[data-article-media="gallery"]')).not.toBeNull();
    expect(visual.querySelectorAll('img')).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Gallery caption' })).toHaveTextContent(
      'Common caption',
    );
    await act(async () => fireEvent.click(screen.getByText('Source')));
    const source = sourceView().state.doc.toString();
    expect(source).toContain(first);
    expect(source).not.toContain(second);
    expect(source).toContain('</Gallery>\nCommon **caption**');
    expect(source).toContain('After');
    await act(async () => unmount());
  });

  it('removes a media block whose Markdown is cleared and restores it with undo', async () => {
    const { unmount } = await openEditor();
    await act(async () => fireEvent.click(screen.getByText('Source')));
    const url = attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image');
    setSource(`Before\n\n![Photo](${url})\nPhoto **caption**\n\nAfter`);
    await act(async () => fireEvent.click(screen.getByText('Visual')));
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    await screen.findByRole('button', { name: 'Remove image: Photo' });
    await act(async () => fireEvent.click(screen.getByText('Edit Markdown')));
    fireEvent.change(screen.getByRole('textbox', { name: 'Media Markdown' }), {
      target: { value: '' },
    });
    await act(async () => fireEvent.click(screen.getByText('Hide Markdown')));
    expect(visual.querySelector('[data-article-media="image"]')).toBeNull();
    await act(async () => fireEvent.keyDown(visual, { key: 'z', code: 'KeyZ', ctrlKey: true }));
    await waitFor(() =>
      expect(visual.querySelector('[data-article-media="image"]')).not.toBeNull(),
    );
    await waitFor(() => expect(visual.querySelectorAll('img')).toHaveLength(1));
    expect(screen.getByRole('textbox', { name: 'Image caption' })).toHaveTextContent(
      'Photo caption',
    );
    await act(async () => unmount());
  });

  it('clears the image preview immediately and omits it from Source', async () => {
    const { unmount } = await openEditor();
    await act(async () => fireEvent.click(screen.getByText('Source')));
    const url = attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image');
    setSource(`Before\n\n![Photo](${url})\nPhoto **caption**\n\nAfter`);
    await act(async () => fireEvent.click(screen.getByText('Visual')));
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    await screen.findByRole('button', { name: 'Remove image: Photo' });
    expect(visual.querySelectorAll('img')).toHaveLength(1);
    await act(async () => fireEvent.click(screen.getByText('Edit Markdown')));
    fireEvent.change(screen.getByRole('textbox', { name: 'Media Markdown' }), {
      target: { value: '' },
    });
    await waitFor(() => expect(visual.querySelector('img')).toBeNull());
    await act(async () => fireEvent.click(screen.getByText('Source')));
    const source = sourceView().state.doc.toString();
    expect(source).toContain('Before');
    expect(source).toContain('After');
    expect(source).not.toContain(url);
    expect(source).not.toContain('Photo');
    await act(async () => unmount());
  });

  it('reorders gallery images with their captions, supports undo and leaves other galleries alone', async () => {
    const { unmount } = await openEditor();
    await act(async () => fireEvent.click(screen.getByText('Source')));
    const url = attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image');
    const first = `![First](${url})\nFirst **caption**`;
    const second = `![Second](${url})\nSecond *caption*`;
    const gallery = `<Gallery>\n${first}\n\n${second}\n</Gallery>`;
    setSource(`${gallery}\nCommon **caption**\n\n${gallery}\nOther caption`);
    await act(async () => fireEvent.click(screen.getByText('Visual')));
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    await waitFor(() => expect(visual.querySelectorAll('img')).toHaveLength(4));
    const container = visual.querySelector('[data-gallery-from] > div');
    await waitFor(() =>
      expect(
        SortableJS.mock.instances.findLast((instance) => instance.el === container),
      ).toBeDefined(),
    );
    const sortable = SortableJS.mock.instances.findLast((instance) => instance.el === container);
    expect(sortable.options.forceFallback).toBe(true);
    const preview = container.closest('[draggable="true"]');
    sortable.options.onChoose();
    expect(preview.draggable).toBe(false);
    sortable.options.onUnchoose();
    expect(preview.draggable).toBe(true);
    const setData = vi.fn();
    const dataTransfer = {
      files: [],
      setData,
      clearData: vi.fn(),
    };
    await act(async () => fireEvent.dragStart(container.querySelector('img'), { dataTransfer }));
    expect(setData).not.toHaveBeenCalled();
    const item = container.firstElementChild;
    await act(async () => {
      container.append(item);
      sortable.options.onEnd({ item, oldIndex: 0, newIndex: 1 });
    });
    await waitFor(() => expect(visual.querySelector('img')).toHaveAttribute('alt', 'Second'));
    const galleries = visual.querySelectorAll('[data-article-media="gallery"]');
    expect(galleries[0].dataset.source).toBe(`<Gallery>\n${second}\n\n${first}\n</Gallery>`);
    expect(galleries[1].dataset.source).toBe(gallery);
    expect(screen.getAllByRole('textbox', { name: 'Gallery caption' })[0]).toHaveTextContent(
      'Common caption',
    );
    expect(sortable.destroy).toHaveBeenCalled();
    await act(async () => fireEvent.keyDown(visual, { key: 'z', code: 'KeyZ', ctrlKey: true }));
    await waitFor(() => expect(galleries[0].dataset.source).toBe(gallery));
    await act(async () =>
      fireEvent.keyDown(visual, { key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: true }),
    );
    await waitFor(() => expect(galleries[0].dataset.source).toContain(`${second}\n\n${first}`));
    await act(async () => fireEvent.click(screen.getByText('Source')));
    expect(sourceView().state.doc.toString()).toContain(
      `${second}\n\n${first}\n</Gallery>\nCommon **caption**`,
    );
    expect(sourceView().state.doc.toString()).toContain(`${gallery}\nOther caption`);
    await settleDropIndicator();
    await act(async () => unmount());
  });

  it.each(['paste', 'drop'])('uploads a single image through Redux on %s', async (method) => {
    let finish;
    createAttachment.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    const { unmount } = await openEditor();
    fireEvent.click(screen.getByText('Source'));
    setSource('Before');
    fireEvent.click(screen.getByText('Visual'));
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    const file = new File(['image'], 'photo[1].png', { type: 'image/png' });
    const coords = vi.spyOn(ProseMirrorView.prototype, 'posAtCoords').mockReturnValue({ pos: 1 });
    fireEvent[method](visual, {
      clipboardData: {
        files: [file],
        getData: (type) => (type === 'text/html' ? '<img src="file:///photo.png">' : ''),
      },
      dataTransfer: { files: [file], types: ['Files'], getData: () => '' },
    });
    coords.mockRestore();
    await waitFor(() =>
      expect(createAttachment).toHaveBeenCalledWith(
        expect.objectContaining({ file, name: file.name }),
        expect.objectContaining({ onProgress: expect.any(Function) }),
      ),
    );
    expect(screen.getByRole('status')).toHaveTextContent('Uploading image…');
    expect(screen.getByText('Source')).toBeDisabled();
    const id = '11111111-2222-3333-4444-555555555555';
    await act(async () => finish({ attachments: { id, fileName: file.name, mediaType: 'image' } }));
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(visual.querySelector('[data-article-media="image"]')).not.toBeNull();
    expect(visual.querySelector('[data-article-media="gallery"]')).toBeNull();
    fireEvent.click(screen.getByText('Source'));
    expect(sourceView().state.doc.toString()).toContain(
      `![photo\\[1\\].png](${attachmentPreviewUrl(id, 'image')})`,
    );
    expect(sourceView().state.doc.toString()).toContain('Before');
    await settleDropIndicator();
    await act(async () => unmount());
  });

  it.each(['paste', 'drop'])(
    'groups images on %s in file order at the mapped position',
    async (method) => {
      const uploads = new Map();
      createAttachment.mockImplementation(
        ({ file }) => new Promise((resolve) => uploads.set(file.name, resolve)),
      );
      const { unmount } = await openEditor();
      fireEvent.click(screen.getByText('Source'));
      setSource('Before after');
      fireEvent.click(screen.getByText('Visual'));
      const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
      await act(async () => {
        visual.focus();
        window.getSelection().collapse(visual.querySelector('p').firstChild, 7);
        fireEvent(document, new Event('selectionchange'));
      });
      const files = [
        new File(['image'], 'first.png', { type: 'image/png' }),
        new File(['text'], 'text.txt', { type: 'text/plain' }),
        new File(['image'], 'second.png', { type: 'image/png' }),
      ];
      const coords = vi.spyOn(ProseMirrorView.prototype, 'posAtCoords').mockReturnValue({ pos: 8 });
      fireEvent[method](visual, {
        clipboardData: { files, getData: () => '' },
        dataTransfer: { files, types: ['Files'], getData: () => '' },
      });
      coords.mockRestore();
      await waitFor(() => expect(uploads.size).toBe(2));
      await act(async () => {
        const text = visual.querySelector('p').firstChild;
        text.textContent = 'Edited ' + text.textContent;
      });
      const firstId = '11111111-2222-3333-4444-555555555555';
      const secondId = '77777777-7777-4777-8777-777777777777';
      await act(async () =>
        uploads.get('second.png')({ attachments: { id: secondId, fileName: 'second.png' } }),
      );
      expect(screen.getByRole('status')).toBeInTheDocument();
      await act(async () =>
        uploads.get('first.png')({ attachments: { id: firstId, fileName: 'first.png' } }),
      );
      await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
      expect(visual.querySelectorAll('[data-article-media="gallery"]')).toHaveLength(1);
      fireEvent.click(screen.getByText('Source'));
      const source = sourceView().state.doc.toString();
      expect(source).toContain(
        `Edited Before \n\n<Gallery>\n![first.png](${attachmentPreviewUrl(firstId, 'image')})\n\n![second.png](${attachmentPreviewUrl(secondId, 'image')})\n</Gallery>\n\nafter`,
      );
      await settleDropIndicator();
      await act(async () => unmount());
    },
  );

  it.each([false, true])(
    'clears the placeholder after upload failures (all failed: %s)',
    async (allFailed) => {
      const uploads = new Map();
      createAttachment.mockImplementation(
        ({ file }) => new Promise((resolve, reject) => uploads.set(file.name, { resolve, reject })),
      );
      const { unmount } = await openEditor();
      fireEvent.click(screen.getByText('Source'));
      setSource('Before');
      fireEvent.click(screen.getByText('Visual'));
      const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
      const files = ['first.png', 'second.png'].map(
        (name) => new File(['image'], name, { type: 'image/png' }),
      );
      fireEvent.paste(visual, { clipboardData: { files, getData: () => '' } });
      await waitFor(() => expect(uploads.size).toBe(2));
      await act(async () => uploads.get('second.png').reject(new Error('Network error')));
      expect(screen.getByRole('status')).toBeInTheDocument();
      expect(screen.getByText('Network error')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
      await act(async () => {
        if (allFailed) {
          uploads.get('first.png').reject(new Error('First upload failed'));
        } else {
          uploads.get('first.png').resolve({
            attachments: { id: '11111111-2222-3333-4444-555555555555', fileName: 'first.png' },
          });
        }
      });
      await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
      expect(screen.getByText('Source')).toBeEnabled();
      expect(visual.querySelectorAll('[data-article-media="gallery"]')).toHaveLength(
        allFailed ? 0 : 1,
      );
      fireEvent.click(screen.getByText('Source'));
      expect(sourceView().state.doc.toString()).toContain('Before');
      expect(sourceView().state.doc.toString()).not.toContain('second.png');
      await act(async () => unmount());
    },
  );

  it('aborts an upload without inserting an image', async () => {
    let signal;
    let failUpload;
    createAttachment.mockImplementation((params, options) => {
      signal = options.signal;
      return new Promise((resolve, reject) => (failUpload = reject));
    });
    const { unmount } = await openEditor();
    fireEvent.click(screen.getByText('Source'));
    setSource('Before');
    fireEvent.click(screen.getByText('Visual'));
    fireEvent.paste(screen.getByRole('textbox', { name: 'Visual Markdown' }), {
      clipboardData: {
        files: [new File(['image'], 'photo.png', { type: 'image/png' })],
        getData: () => '',
      },
    });
    await waitFor(() => expect(signal).toBeDefined());
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByTitle('Abort'));
    confirm.mockRestore();
    expect(signal.aborted).toBe(true);
    await act(async () => failUpload(new Error('Request aborted')));
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    fireEvent.click(screen.getByText('Source'));
    expect(sourceView().state.doc.toString()).toBe('Before\n');
    await act(async () => unmount());
  });

  it('disables block handles without removing the slash menu or toolbars', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const crepe = new CrepeBuilder({ root, defaultValue: '# Heading\n\nText' });
    addArticleFeatures(crepe, () => {});
    await crepe.create();
    await waitFor(() => expect(root.querySelector('.milkdown-block-handle')).not.toBeNull());
    const originalElementFromPoint = document.elementFromPoint;
    try {
      await act(async () => {
        crepe.editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          const filterNodes = ctx.get(blockConfig.key).filterNodes;
          expect(filterNodes(view.state.doc.resolve(0), view.state.doc.firstChild)).toBe(false);
          vi.spyOn(view, 'posAtCoords').mockReturnValue({ pos: 1, inside: 0 });
          document.elementFromPoint = () => view.dom.firstChild;
          fireEvent.pointerMove(view.dom, { clientX: 0, clientY: 0 });
        });
      });
      expect(root.querySelector('.milkdown-block-handle')).toHaveAttribute('data-show', 'false');
      await waitFor(() => expect(root.querySelector('.milkdown-slash-menu')).not.toBeNull());
      expect(root.querySelector('.milkdown-top-bar')).not.toBeNull();
      expect(root.querySelector('.milkdown-toolbar')).not.toBeNull();
      // Confirm that the simulated pointer movement would show an enabled handle.
      await act(async () => {
        crepe.editor.action((ctx) => {
          ctx.update(blockConfig.key, (options) => ({ ...options, filterNodes: () => true }));
          fireEvent.pointerMove(ctx.get(editorViewCtx).dom, { clientX: 0, clientY: 0 });
        });
      });
      await waitFor(() =>
        expect(root.querySelector('.milkdown-block-handle')).toHaveAttribute('data-show', 'true'),
      );
    } finally {
      Object.assign(document, { elementFromPoint: originalElementFromPoint });
      await crepe.destroy();
      root.remove();
    }
  });

  it('shows the title and text placeholders and starts an empty article with the title', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const crepe = new CrepeBuilder({ root, defaultValue: '' });
    addArticleFeatures(crepe, () => {});
    await crepe.create();
    try {
      const empty = root.querySelector('.ProseMirror > p.article-empty');
      expect(empty).toHaveAttribute('data-placeholder', 'Article title');
      expect(empty).toHaveAttribute('data-text', 'Write your article…');

      await act(async () => {
        crepe.editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          view.someProp('handleTextInput', (handle) => handle(view, 1, 1, 'T'));
        });
      });
      expect(root.querySelector('.ProseMirror > h1')).toHaveTextContent('T');
      expect(root.querySelector('.article-empty')).toBeNull();
      expect(crepe.getMarkdown()).toBe('# T\n');

      await act(async () => {
        crepe.editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          const { state } = view;
          view.dispatch(
            state.tr.insert(state.doc.content.size, state.schema.nodes.paragraph.create()),
          );
        });
      });
      expect(root.querySelector('.ProseMirror > p')).toHaveAttribute(
        'data-placeholder',
        'Write your article…',
      );
    } finally {
      await crepe.destroy();
      root.remove();
    }
  });

  it('round-trips explicit breaks and empty paragraphs without interpreting other HTML or code', async () => {
    const { unmount } = await openEditor();
    fireEvent.click(screen.getByText('Source'));
    const tags = ['<br>', '<br/>', '<br />', '<BR>', '<Br  />'];
    setSource(
      tags.map((tag) => `First${tag}Second`).join('\n\n') +
        '\n\n<br />\n\n<br>\n\nLast\n\n<br>\nLeading\n\nBefore\n<br>\nAfter' +
        '\n\n<Gallery>\n</Gallery>\nCaption<br>line' +
        '\n\n| Cell |\n| --- |\n| First<br>Second |' +
        '\n\n`<br>`\n\n```html\n<br>\n```\n\n\\<br>\n\n&lt;br&gt;' +
        '\n\n<br onclick="alert(1)">\n\n<br class="example" />\n\n<script>alert(1)</script>',
    );
    fireEvent.click(screen.getByText('Visual'));
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    expect(visual.querySelectorAll('br[data-type="html"]')).toHaveLength(9);
    expect([...visual.querySelectorAll('p')].filter((p) => p.textContent === '')).toHaveLength(2);
    expect(visual.querySelector('pre code')).toHaveTextContent('<br>');
    expect(visual).toHaveTextContent('<br onclick="alert(1)">');
    expect(visual).toHaveTextContent('<br class="example" />');
    expect(visual.querySelector('script, [onclick], br.example')).toBeNull();
    await act(async () => {
      visual.querySelector('p').firstChild.textContent = 'Changed';
    });
    fireEvent.click(screen.getByText('Source'));
    const output = sourceView().state.doc.toString();
    expect(output).toContain('Changed<br>Second');
    expect(output).toContain('<br />\n\n<br />\n\nLast');
    expect(output).toContain('Caption<br>line');
    expect(output).toContain('<br onclick="alert(1)">');
    const reading = document.createElement('div');
    reading.innerHTML = renderToStaticMarkup(renderArticleBody(output));
    expect(reading.querySelectorAll('br')).toHaveLength(11);
    expect(reading.querySelector('script, [onclick], br.example')).toBeNull();
    fireEvent.click(screen.getByText('Visual'));
    expect(visual.querySelectorAll('br[data-type="html"]')).toHaveLength(9);
    expect([...visual.querySelectorAll('p')].filter((p) => p.textContent === '')).toHaveLength(2);
    await act(async () => unmount());
  });

  it('round-trips the sample, visual edits and custom media source edits', async () => {
    const { unmount } = await openEditor();
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    expect(visual.querySelector('h1')).toHaveTextContent('Тестовая статья');
    expect(visual.querySelector('table')).not.toBeNull();
    expect(visual.querySelector('blockquote')).not.toBeNull();
    await waitFor(() => expect(visual.querySelectorAll('img')).toHaveLength(3));
    expect(visual.querySelectorAll('iframe')).toHaveLength(1);

    fireEvent.click(screen.getByText('Source'));
    const first = sourceView().state.doc.toString();
    const mediaSources = (source) =>
      parseArticleObjects(source)
        .filter(({ type }) => type !== 'image')
        .map((object) => source.slice(object.from, object.caption?.to ?? object.to));
    expect(mediaSources(first)).toEqual(mediaSources(sampleMarkdown));
    expect(first).toContain('![Картинка]');
    expect(first).toContain('Подпись с *курсивом* и @david.');
    expect(first).toContain('const answer = 42;');
    setSource(first.replace('Тестовая статья', 'Изменённая статья'));
    fireEvent.click(screen.getByText('Visual'));
    expect(visual.querySelector('h1')).toHaveTextContent('Изменённая статья');

    await act(async () => {
      visual.querySelector('h1').firstChild.insertData(0, 'Новый ');
    });
    fireEvent.click(screen.getAllByText('Edit Markdown')[1]);
    fireEvent.change(screen.getByRole('textbox', { name: 'Media Markdown' }), {
      target: { value: '<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>' },
    });
    await act(async () => {
      screen.getByRole('textbox', { name: 'Video caption' }).querySelector('strong').textContent =
        'ролик';
    });
    await act(async () => {
      screen.getByRole('textbox', { name: 'Image caption' }).querySelector('em').textContent =
        'наклоном';
    });
    await act(async () => {
      screen.getByRole('textbox', { name: 'Gallery caption' }).querySelector('strong').textContent =
        'текст';
    });
    fireEvent.click(screen.getByText('Source'));
    expect(sourceView().state.doc.toString()).toContain('# Новый Изменённая статья');
    expect(sourceView().state.doc.toString()).toContain(
      '<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\nПодпись под **ролик**.\nВторая строка подписи.',
    );
    expect(sourceView().state.doc.toString()).toContain('Подпись с *наклоном* и @david.');
    expect(sourceView().state.doc.toString()).toContain('Общая **текст** галереи.');
    fireEvent.click(screen.getByText('Visual'));
    fireEvent.click(screen.getByText('Source'));
    expect(sourceView().state.doc.toString()).toContain('Подпись под **ролик**.');
    await act(async () => unmount());
  });

  it('keeps code literal, preserves empty and adjacent media blocks, and does not render unsafe HTML or external images', async () => {
    const { unmount } = await openEditor();
    fireEvent.click(screen.getByText('Source'));
    const source = `# Title

\`\`\`md
<Gallery>
![alt](https://outside.example/image.png)
</Gallery>
\`\`\`

<Gallery>
</Gallery>
<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>
caption

![outside](https://outside.example/image.png)
outside caption

inline ![external](https://outside.example/inline.png)

<script>alert(1)</script>

[unsafe](javascript:alert%281%29)
`;
    setSource(source);
    fireEvent.click(screen.getByText('Visual'));
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    expect(visual.querySelector('pre')).toHaveTextContent('<Gallery>');
    expect(visual.querySelectorAll('script')).toHaveLength(0);
    await waitFor(() => expect(visual.querySelectorAll('img[src]')).toHaveLength(0));
    expect(visual.querySelector('a[href^="javascript:"]')).toBeNull();
    fireEvent.click(screen.getByText('Source'));
    const output = sourceView().state.doc.toString();
    expect(output).toContain('<Gallery>\n</Gallery>');
    expect(output).toContain('<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\ncaption');
    expect(output).toContain('<script>alert(1)</script>');
    expect(output).toContain('outside caption');
    expect(output).toContain('inline ![external](https://outside.example/inline.png)');
    await act(async () => unmount());
  });

  it('retains document-wide reference definitions used inside custom media', async () => {
    const { unmount } = await openEditor();
    fireEvent.click(screen.getByText('Source'));
    const url = attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image');
    setSource(
      `<Gallery>\n![image][photo]\ncaption [link][site]\n</Gallery>\nCommon **caption** [link][site]\n\n[photo]: ${url}\n[site]: https://freefeed.net`,
    );
    fireEvent.click(screen.getByText('Visual'));
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    await waitFor(() => expect(visual.querySelectorAll('img[data-attachment-id]')).toHaveLength(1));
    const caption = screen.getByRole('textbox', { name: 'Gallery caption' });
    expect(caption.querySelector('a')).toHaveAttribute('href', 'https://freefeed.net');
    await act(async () => {
      caption.querySelector('strong').textContent = 'description';
    });
    fireEvent.click(screen.getByText('Source'));
    const output = sourceView().state.doc.toString();
    expect(output).toContain('![image][photo]\ncaption [link][site]');
    expect(output).toContain(`[photo]: ${url}`);
    expect(output).toContain('[site]: https://freefeed.net');
    expect(output).toContain('Common **description** [link](https://freefeed.net)');
    fireEvent.click(screen.getByText('Visual'));
    await waitFor(() => expect(visual.querySelectorAll('img[data-attachment-id]')).toHaveLength(1));
    await act(async () => unmount());
  });

  it('adds and removes captions in place without duplicating media or losing following formatting', async () => {
    const { unmount } = await openEditor();
    fireEvent.click(screen.getByText('Source'));
    const image = `![image](${attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image')})`;
    setSource(
      `${image}\n\n<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\n\n<Gallery>\n</Gallery>\n\n**After** _media_.`,
    );
    fireEvent.click(screen.getByText('Visual'));
    for (const [name, text] of [
      ['Image caption', 'Image text'],
      ['Video caption', 'Video text'],
      ['Gallery caption', 'Gallery text'],
    ]) {
      const caption = screen.getByRole('textbox', { name });
      expect(caption).toHaveTextContent('');
      expect(caption).toHaveAttribute('data-placeholder', 'Add a caption…');
      // ProseMirror must reconcile each caption before the next DOM edit.
      // eslint-disable-next-line no-await-in-loop
      await act(async () => {
        caption.textContent = text;
      });
    }
    fireEvent.click(screen.getByText('Source'));
    const output = sourceView().state.doc.toString();
    expect(output).toContain(`${image}\nImage text`);
    expect(output).toContain('</Embed>\nVideo text');
    expect(output).toContain('</Gallery>\nGallery text');
    expect(output).toContain('**After** _media_.');
    expect(parseArticleObjects(output).map(({ type }) => type)).toEqual([
      'image',
      'embed',
      'gallery',
    ]);
    fireEvent.click(screen.getByText('Visual'));
    await act(async () => {
      screen.getByRole('textbox', { name: 'Gallery caption' }).replaceChildren();
    });
    fireEvent.click(screen.getByText('Source'));
    expect(sourceView().state.doc.toString()).not.toContain('Gallery text');
    expect(sourceView().state.doc.toString()).toContain('</Gallery>\n\n**After** _media_.');
    await act(async () => unmount());
  });

  it('formats text and inserts an embed from the Crepe top bar', async () => {
    const { unmount } = await openEditor();
    fireEvent.click(screen.getByText('Source'));
    setSource('Text\n\nMiddle\n\nEnd');
    fireEvent.click(screen.getByText('Visual'));
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    await act(async () => {
      visual.focus();
      window.getSelection().selectAllChildren(visual.querySelector('p'));
      fireEvent(document, new Event('selectionchange'));
    });
    const topBar = within(document.querySelector('.milkdown-top-bar'));
    const boldButton = topBar.getByRole('button', { name: 'Bold', exact: true });
    expect(boldButton).toHaveAttribute('title', 'Bold (Ctrl+B)');
    expect(topBar.getByRole('button', { name: 'Bullet list', exact: true })).toHaveAttribute(
      'title',
      'Bulleted list (Ctrl+Alt+8; Alt+Shift+↑/↓ to move)',
    );
    expect(topBar.getByRole('button', { name: 'Ordered list', exact: true })).toHaveAttribute(
      'title',
      'Numbered list (Ctrl+Alt+7; Alt+Shift+↑/↓ to move)',
    );
    expect(topBar.getByRole('button', { name: 'Image', exact: true })).toHaveAttribute(
      'title',
      'Upload an image (Ctrl+Alt+P)',
    );
    expect(topBar.getByRole('button', { name: 'Gallery', exact: true })).toHaveAttribute(
      'title',
      'Upload a gallery of images (Ctrl+Alt+G)',
    );
    expect(topBar.getByRole('button', { name: 'Embed', exact: true })).toHaveAttribute(
      'title',
      'Embed a YouTube video (Ctrl+Alt+Y)',
    );
    expect(topBar.getByRole('button', { name: 'Verse', exact: true })).toHaveAttribute(
      'title',
      'Insert a verse block (Ctrl+Alt+V)',
    );
    expect(topBar.queryByRole('button', { name: 'Footnote', exact: true })).toBeNull();
    const sourceButton = topBar.getByRole('button', { name: 'Source', exact: true });
    expect(sourceButton).toHaveAttribute('title', 'Switch to Markdown source (Ctrl+Alt+M)');
    const helpLink = topBar.getByRole('link', { name: 'Syntax help' });
    expect(helpLink).toHaveAttribute('title', 'Syntax help (F1)');
    const imageButton = topBar.getByRole('button', { name: 'Image', exact: true });
    expect(imageButton.previousElementSibling).toHaveTextContent('Insert:');
    const mediaBreak = imageButton.previousElementSibling.previousElementSibling;
    expect(mediaBreak).toHaveClass('article-media-break');
    const rightSlot = helpLink.parentElement;
    expect(rightSlot).toHaveClass('article-right-slot');
    expect(sourceButton.parentElement).toBe(rightSlot);
    expect(helpLink.nextElementSibling).toBe(sourceButton);
    expect(mediaBreak.compareDocumentPosition(rightSlot)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await act(async () => fireEvent.pointerDown(boldButton));
    expect(visual.querySelector('strong')).toHaveTextContent('Text');
    expect(imageButton.previousElementSibling).toHaveTextContent('Insert:');

    await act(async () => {
      visual.focus();
      const last = visual.lastChild;
      window.getSelection().collapse(last, last.childNodes.length);
      fireEvent(document, new Event('selectionchange'));
    });
    const openDialog = () =>
      act(async () =>
        fireEvent.click(topBar.getByRole('button', { name: 'Embed', exact: true }), { detail: 0 }),
      );
    await openDialog();
    const dialog = screen.getByRole('dialog', { name: 'Embed a YouTube video' });
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveTextContent('Only YouTube links are supported');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })));
    expect(dialog).not.toHaveAttribute('open');
    expect(visual.querySelector('[data-article-media]')).toBeNull();

    await openDialog();
    fireEvent.change(screen.getByLabelText('YouTube video URL'), {
      target: { value: 'https://outside.example/image.png' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Insert', exact: true }));
    expect(screen.getByRole('alert')).toHaveTextContent('YouTube');
    expect(dialog).toHaveAttribute('open');
    fireEvent.change(screen.getByLabelText('YouTube video URL'), {
      target: { value: 'https://youtu.be/dQw4w9WgXcQ' },
    });
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Insert', exact: true })),
    );
    expect(dialog).not.toHaveAttribute('open');
    expect(visual.querySelector('[data-article-media="embed"]')).not.toBeNull();
    await act(async () => {
      screen.getByRole('textbox', { name: 'Video caption' }).textContent = 'Video caption';
    });
    fireEvent.click(screen.getByText('Source'));
    const output = sourceView().state.doc.toString();
    expect(output).toContain('**Text**');
    expect(output).toContain('<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\nVideo caption');
    expect(createAttachment).not.toHaveBeenCalled();
    await act(async () => unmount());
  });

  describe('uploading from the Crepe top bar', () => {
    const ids = ['11111111-2222-3333-4444-555555555555', '77777777-7777-4777-8777-777777777777'];

    async function setup(label, names, markdown = 'Before after') {
      const uploads = new Map();
      createAttachment.mockImplementation(
        ({ file }) => new Promise((resolve) => uploads.set(file.name, resolve)),
      );
      const result = await openEditor();
      await act(async () => fireEvent.click(screen.getByText('Source')));
      setSource(markdown);
      await act(async () => fireEvent.click(screen.getByText('Visual')));
      const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
      return { ...result, uploads, visual, label, names };
    }

    async function choose({ label, names, visual }) {
      const mediaCount = visual.querySelectorAll('[data-article-media]').length;
      const input = document.querySelector('input[type="file"]');
      const click = vi.spyOn(input, 'click');
      await act(async () =>
        fireEvent.click(screen.getByRole('button', { name: label, exact: true }), { detail: 0 }),
      );
      expect(click).toHaveBeenCalledTimes(1);
      expect(input).toHaveAttribute('accept', 'image/*');
      expect(input).toHaveStyle({ display: 'none' });
      expect(input.multiple).toBe(label === 'Gallery');
      const files = names.map((name) => new File(['image'], name, { type: 'image/png' }));
      await act(async () => fireEvent.change(input, { target: { files } }));
      await waitFor(() => expect(createAttachment).toHaveBeenCalledTimes(names.length));
      expect(screen.getByRole('status')).toHaveTextContent('Uploading image…');
      expect(screen.getByText('Source')).toBeDisabled();
      expect(visual.querySelectorAll('[data-article-media]')).toHaveLength(mediaCount);
      return input;
    }

    const finishAll = (uploads, names) =>
      act(async () =>
        names.forEach((name, index) =>
          uploads.get(name)({ attachments: { id: ids[index], fileName: name } }),
        ),
      );

    it('inserts an image at the mapped cursor position and ignores a cancelled picker', async () => {
      const state = await setup('Image', ['photo.png']);
      const { visual, uploads } = state;
      await act(async () => {
        visual.focus();
        window.getSelection().collapse(visual.querySelector('p').firstChild, 7);
        fireEvent(document, new Event('selectionchange'));
      });
      const input = document.querySelector('input[type="file"]');
      await act(async () => fireEvent.change(input, { target: { files: [] } }));
      expect(screen.queryByRole('status')).toBeNull();
      await choose(state);
      await act(async () => {
        const text = visual.querySelector('p').firstChild;
        text.textContent = 'Edited ' + text.textContent;
      });
      await finishAll(uploads, ['photo.png']);
      await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
      expect(screen.getByText('Source')).toBeEnabled();
      expect(visual.querySelectorAll('[data-article-media="image"]')).toHaveLength(1);
      expect(visual.querySelector('[data-article-media="gallery"]')).toBeNull();
      fireEvent.click(screen.getByText('Source'));
      expect(sourceView().state.doc.toString()).toContain(
        `Edited Before \n\n![photo.png](${attachmentPreviewUrl(ids[0], 'image')})\n\nafter`,
      );
      await act(async () => state.unmount());
    });

    it.each([[['first.png', 'second.png']], [['only.png']]])(
      'always inserts a gallery from the Gallery button (%j)',
      async (names) => {
        const state = await setup('Gallery', names);
        await choose(state);
        await finishAll(state.uploads, names);
        await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
        expect(state.visual.querySelectorAll('[data-article-media="gallery"]')).toHaveLength(1);
        expect(state.visual.querySelector('[data-article-media="image"]')).toBeNull();
        fireEvent.click(screen.getByText('Source'));
        const images = names
          .map((name, index) => `![${name}](${attachmentPreviewUrl(ids[index], 'image')})`)
          .join('\n\n');
        expect(sourceView().state.doc.toString()).toContain(`<Gallery>\n${images}\n</Gallery>`);
        await act(async () => state.unmount());
      },
    );

    it('resets the input and inserts nothing when every upload fails', async () => {
      let fail;
      const state = await setup('Gallery', ['photo.png']);
      createAttachment.mockImplementation(() => new Promise((resolve, reject) => (fail = reject)));
      const input = await choose(state);
      expect(input.value).toBe('');
      await act(async () => fail(new Error('Network error')));
      await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
      expect(state.visual.querySelector('[data-article-media]')).toBeNull();
      expect(screen.getByText('Source')).toBeEnabled();
      await act(async () => state.unmount());
    });

    it('inserts after the media block when the cursor is inside its caption', async () => {
      const url = attachmentPreviewUrl('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', 'image');
      const state = await setup('Image', ['photo.png'], `![Old](${url})\nCaption text\n\nAfter`);
      const { visual, uploads } = state;
      await act(async () => {
        visual.focus();
        const caption = screen.getByRole('textbox', { name: 'Image caption' });
        window.getSelection().collapse(caption.firstChild, 3);
        fireEvent(document, new Event('selectionchange'));
      });
      await choose(state);
      await finishAll(uploads, ['photo.png']);
      await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
      expect(visual.querySelectorAll('[data-article-media="image"]')).toHaveLength(2);
      fireEvent.click(screen.getByText('Source'));
      expect(sourceView().state.doc.toString()).toContain(
        `![Old](${url})\nCaption text\n\n![photo.png](${attachmentPreviewUrl(ids[0], 'image')})\n\nAfter`,
      );
      await act(async () => state.unmount());
    });
  });

  it('reports Markdown changes made in the visual and source modes', async () => {
    const onChange = vi.fn();
    const { unmount } = await openEditor({ value: 'Text', onChange });
    expect(onChange).not.toHaveBeenCalled();
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    await act(async () => {
      visual.querySelector('p').firstChild.textContent = 'Visual edit';
    });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('Visual edit\n'));
    fireEvent.click(screen.getByText('Source'));
    expect(onChange).toHaveBeenCalledTimes(1);
    setSource('Source edit');
    expect(onChange).toHaveBeenLastCalledWith('Source edit');
    fireEvent.click(screen.getByText('Visual'));
    await waitFor(() => expect(visual).toHaveTextContent('Source edit'));
    await act(async () => unmount());
  });

  it('keeps the caret at matching text when switching modes with repeated formatted paragraphs', async () => {
    const repeated = 'Repeated **b\uE000old** and *it\uE000alic* text.';
    const plain = 'Repeated b\uE000old and it\uE000alic text.';
    const initial = `${['# Title', repeated, 'Middle.', repeated].join('\n\n')}\n`;
    const onChange = vi.fn();
    const { unmount } = await openEditor({ value: initial, onChange });
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    const paras = () => [...visual.querySelectorAll('p')].filter((p) => p.textContent === plain);
    const clickMode = (name) =>
      act(async () => {
        fireEvent.click(screen.getByRole('button', { name, exact: true }));
      });

    visual.focus();
    await act(async () => {
      window.getSelection().collapse(paras()[1].querySelector('em').firstChild, 3);
      fireEvent(document, new Event('selectionchange'));
    });

    await clickMode('Source');
    const source = sourceView();
    const text = source.state.doc.toString();
    expect(source.contentDOM).toHaveFocus();
    expect(text).toBe(initial);
    expect(onChange).not.toHaveBeenCalled();
    expect(source.state.selection.main.head).toBe(
      text.lastIndexOf(repeated) + 'Repeated **b\uE000old** and *it\uE000'.length,
    );

    const edited = text.replace('# Title', '# Updated\n\nInserted **lead**.');
    const anchor = edited.lastIndexOf(repeated) + 'Repeated **b\uE000'.length;
    setSource(edited);
    act(() => source.dispatch({ selection: { anchor } }));

    await clickMode('Visual');
    await waitFor(() => expect(visual).toHaveFocus());
    const sel = window.getSelection();
    expect(sel.isCollapsed).toBe(true);
    expect(sel.anchorNode).toBe(paras()[1].querySelector('strong').firstChild);
    expect(sel.anchorOffset).toBe(2);
    expect([...visual.querySelectorAll('h1, p')].map((el) => el.textContent)).toEqual([
      'Updated',
      'Inserted lead.',
      plain,
      'Middle.',
      plain,
    ]);
    expect(onChange).toHaveBeenLastCalledWith(edited);
    expect(onChange.mock.calls.every(([md]) => md === edited)).toBe(true);
    await act(async () => unmount());
  });

  it('keeps the caret in the widest table cell when switching to Source', async () => {
    const cell = 'widest cell';
    const { unmount } = await openEditor({
      value: `| A | B |\n| --- | --- |\n| ${cell} | x |\n`,
    });
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    visual.focus();
    await act(async () => {
      window.getSelection().collapse(visual.querySelector('td p').firstChild, 6);
      fireEvent(document, new Event('selectionchange'));
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Source', exact: true }));
    });
    const source = sourceView();
    const text = source.state.doc.toString();
    expect(source.contentDOM).toHaveFocus();
    expect(source.state.selection.main.head).toBe(text.indexOf(cell) + 'widest'.length);
    await act(async () => unmount());
  });

  it('reports the upload state', async () => {
    let finish;
    createAttachment.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    const onUploadingChange = vi.fn();
    const { unmount } = await openEditor({ value: 'Text', onUploadingChange });
    expect(onUploadingChange).toHaveBeenLastCalledWith(false);
    const file = new File(['image'], 'photo.png', { type: 'image/png' });
    fireEvent.paste(screen.getByRole('textbox', { name: 'Visual Markdown' }), {
      clipboardData: { files: [file], getData: () => '' },
    });
    await waitFor(() => expect(onUploadingChange).toHaveBeenLastCalledWith(true));
    const id = '11111111-2222-3333-4444-555555555555';
    await act(async () => finish({ attachments: { id, fileName: file.name, mediaType: 'image' } }));
    await waitFor(() => expect(onUploadingChange).toHaveBeenLastCalledWith(false));
    await act(async () => unmount());
  });

  it('supports uploading images and embedding videos from the source mode toolbar', async () => {
    const id = '11111111-2222-3333-4444-555555555555';
    createAttachment.mockResolvedValue({
      attachments: { id, fileName: 'photo.png', mediaType: 'image' },
    });
    const onChange = vi.fn();
    const { unmount } = await openEditor({ value: '# Title', onChange });
    fireEvent.click(screen.getByRole('button', { name: 'Source', exact: true }));
    expect(screen.getByRole('button', { name: 'Visual', exact: true })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Syntax help' })).toBeInTheDocument();

    const fileInput = screen.getByLabelText('Choose images');
    const click = vi.spyOn(fileInput, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: 'Image', exact: true }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(fileInput.multiple).toBe(false);
    const file = new File(['image'], 'photo.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        expect.stringMatching(new RegExp(`!\\[photo\\.png\\]\\([^)]*${id}[^)]*\\)`)),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Embed', exact: true }));
    const dialog = screen.getByRole('dialog', { name: 'Embed a YouTube video' });
    expect(dialog).toHaveAttribute('open');
    fireEvent.change(screen.getByLabelText('YouTube video URL'), {
      target: { value: 'https://youtu.be/dQw4w9WgXcQ' },
    });
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Insert', exact: true })),
    );
    expect(dialog).not.toHaveAttribute('open');
    expect(onChange).toHaveBeenLastCalledWith(
      expect.stringContaining('<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>'),
    );

    await act(async () => unmount());
  });

  describe('verse blocks', () => {
    const placeCursor = async (node, offset) => {
      await act(async () => {
        window.getSelection().collapse(node, offset);
        fireEvent(document, new Event('selectionchange'));
      });
    };

    it('round-trips indentation, internal and trailing spaces, tabs, stanza breaks, inline formatting, and block prefixes', async () => {
      const verseMarkdown = [
        '<Verse>',
        'First  line  with *italic* and **bold**',
        '  Two spaces',
        '    Four spaces',
        'Trailing spaces  ',
        'Trailing tab\t',
        'Trailing *italic*  ',
        'Trailing **bold**\t',
        '',
        '  - dash prefix',
        '    1. numbered prefix',
        '> quote prefix',
        '# heading prefix',
        '</Verse>',
        '',
        'After',
        '',
      ].join('\n');
      const { unmount } = await openEditor({ value: verseMarkdown });
      const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
      const verseEl = visual.querySelector('[data-article-verse]');
      expect(verseEl).toBeInTheDocument();
      expect(verseEl.querySelector('em')).toHaveTextContent('italic');
      expect(verseEl.querySelector('strong')).toHaveTextContent('bold');

      fireEvent.click(screen.getByRole('button', { name: 'Source', exact: true }));
      expect(sourceView().state.doc.toString()).toBe(verseMarkdown);
      await act(async () => unmount());
    });

    it('inserts line breaks with Enter and exits with double Enter or Ctrl+Enter', async () => {
      const updates = vi.spyOn(ProseMirrorView.prototype, 'updateState');
      try {
        const { unmount } = await openEditor({ value: '<Verse>\nLine one\n</Verse>\n' });
        const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
        const verseEl = visual.querySelector('[data-article-verse]');
        visual.focus();
        await placeCursor(verseEl.firstChild, 'Line one'.length);

        await act(async () => {
          fireEvent.keyDown(visual, { key: 'Enter' });
        });
        expect(
          visual.querySelectorAll('[data-article-verse] br[data-type="hardbreak"]'),
        ).toHaveLength(1);
        expect(visual.querySelector('[data-article-verse] span[data-is-inline="true"]')).toBeNull();

        await act(async () => {
          fireEvent.keyDown(visual, { key: 'Enter' });
        });
        expect(
          visual.querySelectorAll('[data-article-verse] br[data-type="hardbreak"]'),
        ).toHaveLength(0);
        const view = updates.mock.contexts.at(-1);
        await act(async () => {
          view.dispatch(view.state.tr.insertText('After'));
        });

        fireEvent.click(screen.getByRole('button', { name: 'Source', exact: true }));
        expect(sourceView().state.doc.toString()).toBe('<Verse>\nLine one\n</Verse>\n\nAfter\n');

        fireEvent.click(screen.getByRole('button', { name: 'Visual', exact: true }));
        const nextVerse = visual.querySelector('[data-article-verse]');
        visual.focus();
        await placeCursor(nextVerse.firstChild, 'Line one'.length);
        await act(async () => {
          fireEvent.keyDown(visual, { key: 'Enter', ctrlKey: true });
        });
        const paragraphs = visual.querySelectorAll('p');
        expect(paragraphs).toHaveLength(2);
        expect(paragraphs[0]).toHaveTextContent('');
        expect(paragraphs[1]).toHaveTextContent('After');
        await act(async () => unmount());
      } finally {
        updates.mockRestore();
      }
    });

    it('preserves multiline indented plain text when pasted into a verse block', async () => {
      const { unmount } = await openEditor({ value: '<Verse>\nStart\n</Verse>\n' });
      const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
      const verseEl = visual.querySelector('[data-article-verse]');
      visual.focus();
      await placeCursor(verseEl.firstChild, 'Start'.length);

      await act(async () => {
        fireEvent.paste(visual, {
          clipboardData: {
            files: [],
            getData: (type) => (type === 'text/plain' ? '\n  Line two\r\n    Line three' : ''),
          },
        });
      });

      expect(visual.querySelectorAll('[data-article-verse]')).toHaveLength(1);
      expect(visual.querySelectorAll('[data-article-verse] br')).toHaveLength(2);
      expect(visual.querySelector('[data-article-verse] span[data-is-inline="true"]')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Source', exact: true }));
      expect(sourceView().state.doc.toString()).toBe(
        '<Verse>\nStart\n  Line two\n    Line three\n</Verse>\n',
      );
      await act(async () => unmount());
    });

    it.each(['# ', '- ', '> '])(
      'keeps block prefix %j literal inside a verse block',
      async (prefix) => {
        const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
        try {
          const { unmount } = await openEditor({ value: '<Verse>\n\n</Verse>\n' });
          const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
          const verseEl = visual.querySelector('[data-article-verse]');
          visual.focus();
          await placeCursor(verseEl, 0);
          const view = someProp.mock.contexts.at(-1);
          const typeChar = async (char) => {
            await act(async () => {
              const { from, to } = view.state.selection;
              if (!view.someProp('handleTextInput', (handle) => handle(view, from, to, char))) {
                view.dispatch(view.state.tr.insertText(char, from, to));
              }
            });
          };
          for (const char of prefix) {
            // eslint-disable-next-line no-await-in-loop
            await typeChar(char);
          }

          expect(visual.querySelectorAll('[data-article-verse]')).toHaveLength(1);
          expect(visual.querySelector('h1, h2, ul, ol, blockquote, pre, hr')).toBeNull();
          expect(visual.querySelector('[data-article-verse]').textContent).toBe(prefix);
          await act(async () => unmount());
        } finally {
          someProp.mockRestore();
        }
      },
    );

    it('inserts and toggles verse blocks from the Verse button in visual and source modes', async () => {
      const { unmount } = await openEditor({ value: '# Title\n\nSome text\n' });
      const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
      const verseButton = screen.getByTitle('Insert a verse block (Ctrl+Alt+V)');

      visual.focus();
      await placeCursor(visual.querySelector('p').firstChild, 4);
      await act(async () => {
        fireEvent.pointerDown(verseButton);
      });
      expect(visual.querySelector('[data-article-verse]')).toHaveTextContent('Some text');

      // Toggling again converts the verse back to a paragraph.
      await act(async () => {
        fireEvent.pointerDown(verseButton);
      });
      expect(visual.querySelector('[data-article-verse]')).toBeNull();
      expect(visual.querySelector('p')).toHaveTextContent('Some text');

      // From a heading, inserts a new empty verse block after it.
      await placeCursor(visual.querySelector('h1').firstChild, 2);
      await act(async () => {
        fireEvent.pointerDown(verseButton);
      });
      expect(visual.querySelector('[data-article-verse]')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Source', exact: true }));
      setSource('Intro');
      const view = sourceView();
      act(() => view.dispatch({ selection: { anchor: view.state.doc.length } }));
      fireEvent.click(screen.getByRole('button', { name: 'Verse', exact: true }));
      expect(view.state.doc.toString()).toBe('Intro\n\n<Verse>\n\n</Verse>');
      expect(view.state.selection.main.anchor).toBe('Intro\n\n<Verse>\n'.length);
      await act(async () => unmount());
    });

    it('wraps selected source lines in a verse block from the shortcut and Verse button', async () => {
      const { unmount } = await openEditor({ value: '# Title\n\nLine one\nLine two\n' });
      fireEvent.click(screen.getByRole('button', { name: 'Source', exact: true }));
      const source = sourceView();
      const selected = 'Line one\nLine two';
      const input = `Intro\n\n${selected}\n\nAfter\n`;
      const from = input.indexOf(selected);
      const expected = `Intro\n\n<Verse>\n${selected}\n</Verse>\n\nAfter\n`;
      const caret = from + '<Verse>\n'.length + selected.length;
      const selectLines = async () => {
        setSource(input);
        await act(async () => {
          source.dispatch({ selection: { anchor: from, head: from + selected.length } });
        });
      };
      const expectWrapped = () => {
        expect(source.state.doc.toString()).toBe(expected);
        expect(source.state.selection.main.empty).toBe(true);
        expect(source.state.selection.main.anchor).toBe(caret);
        expect(source.state.doc.lineAt(caret).text).toBe('Line two');
      };

      await selectLines();
      await act(async () => {
        fireEvent.keyDown(source.contentDOM, {
          key: 'v',
          code: 'KeyV',
          ctrlKey: true,
          altKey: true,
        });
      });
      expectWrapped();

      await selectLines();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Verse', exact: true }));
      });
      expectWrapped();
      await act(async () => unmount());
    });

    it('converts selected paragraphs into one verse, preserves selection, and undoes/redoes', async () => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      try {
        const { unmount } = await openEditor({
          value: 'First **line**\n\nSecond line\n\n<br>\n\nThird line\n',
        });
        const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
        visual.focus();
        await placeCursor(visual.querySelector('p').firstChild, 0);
        const view = someProp.mock.contexts.findLast((context) => context.dom === visual);
        const findPos = (text, offset = 0) => {
          let found = -1;
          view.state.doc.descendants((node, pos) => {
            const index = node.isText ? node.text.indexOf(text) : -1;
            if (found === -1 && index !== -1) found = pos + index + offset;
            return found === -1;
          });
          return found;
        };
        await act(async () => {
          view.dispatch(
            view.state.tr.setSelection(
              TextSelection.create(view.state.doc, findPos('Third line', 5), findPos('First', 2)),
            ),
          );
        });
        expect(view.state.selection.anchor).toBeGreaterThan(view.state.selection.head);

        await act(async () => {
          fireEvent.pointerDown(screen.getByTitle('Insert a verse block (Ctrl+Alt+V)'));
        });
        const verse = visual.querySelector('[data-article-verse]');
        expect(visual.querySelectorAll('[data-article-verse]')).toHaveLength(1);
        expect(verse).toHaveTextContent('First lineSecond lineThird line');
        expect(verse.querySelector('strong')).toHaveTextContent('line');
        expect(verse.querySelectorAll('br[data-type="hardbreak"]')).toHaveLength(3);
        const selection = view.state.selection;
        expect(selection.anchor).toBeGreaterThan(selection.head);
        expect(selection.$anchor.parent.type.name).toBe('article_verse');
        expect(selection.$head.parent.type.name).toBe('article_verse');
        expect(view.state.doc.textBetween(selection.from, selection.to)).toBe(
          'rst line\nSecond line\n\nThird',
        );

        await act(async () => {
          fireEvent.keyDown(visual, { key: 'z', code: 'KeyZ', ctrlKey: true });
        });
        expect(visual.querySelector('[data-article-verse]')).toBeNull();
        expect([...visual.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
          'First line',
          'Second line',
          '',
          'Third line',
        ]);
        await act(async () => {
          fireEvent.keyDown(visual, {
            key: 'z',
            code: 'KeyZ',
            ctrlKey: true,
            shiftKey: true,
          });
        });
        expect(visual.querySelectorAll('[data-article-verse]')).toHaveLength(1);
        expect(visual.querySelector('[data-article-verse] strong')).toHaveTextContent('line');
        fireEvent.click(screen.getByRole('button', { name: 'Source', exact: true }));
        expect(sourceView().state.doc.toString()).toBe(
          '<Verse>\nFirst **line**\nSecond line\n\nThird line\n</Verse>\n',
        );
        await act(async () => unmount());
      } finally {
        someProp.mockRestore();
      }
    });

    it('moves ArrowUp off blank lines between stanzas and extends selection with Shift+ArrowUp', async () => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      try {
        const verseMarkdown = '<Verse>\nStanza one\n\n\nStanza two\n</Verse>\n';
        const { unmount } = await openEditor({ value: verseMarkdown });
        const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
        const verseEl = visual.querySelector('[data-article-verse]');
        visual.focus();
        await placeCursor(verseEl.firstChild, 0);
        const view = someProp.mock.contexts.at(-1);

        const verseStart = view.state.selection.$head.start();
        const lineOneStart = verseStart;
        const firstBlankPos = verseStart + 'Stanza one'.length + 1;
        const secondBlankPos = firstBlankPos + 1;
        const stanzaTwoStart = secondBlankPos + 1;

        const setSelection = async (anchor, head = anchor) => {
          await act(async () => {
            view.dispatch(
              view.state.tr.setSelection(
                view.state.selection.constructor.create(view.state.doc, anchor, head),
              ),
            );
          });
        };

        // Stepping ArrowUp across two consecutive blank lines moves one line at a time.
        await setSelection(secondBlankPos);
        await act(async () => {
          fireEvent.keyDown(visual, { key: 'ArrowUp' });
        });
        expect(view.state.selection.from).toBe(firstBlankPos);
        expect(view.state.selection.to).toBe(firstBlankPos);

        await act(async () => {
          fireEvent.keyDown(visual, { key: 'ArrowUp' });
        });
        expect(view.state.selection.from).toBe(lineOneStart);
        expect(view.state.selection.to).toBe(lineOneStart);

        // Plain ArrowUp with a non-empty range leaves navigation to native behavior.
        await setSelection(stanzaTwoStart, firstBlankPos);
        let arrowUpNotPrevented;
        await act(async () => {
          arrowUpNotPrevented = fireEvent.keyDown(visual, { key: 'ArrowUp' });
        });
        expect(arrowUpNotPrevented).toBe(true);
        expect(view.state.selection.anchor).toBe(stanzaTwoStart);
        expect(view.state.selection.head).toBe(firstBlankPos);

        // Shift+ArrowUp from a blank line extends the selection to the previous line start.
        await act(async () => {
          fireEvent.keyDown(visual, { key: 'ArrowUp', shiftKey: true });
        });
        expect(view.state.selection.anchor).toBe(stanzaTwoStart);
        expect(view.state.selection.head).toBe(lineOneStart);

        // Also handles ArrowUp from a trailing blank line at the end of a verse block.
        const endPos = view.state.selection.$head.end();
        await setSelection(endPos);
        await act(async () => {
          fireEvent.keyDown(visual, { key: 'Enter' });
        });
        const trailingBlankPos = view.state.selection.$head.pos;
        await act(async () => {
          fireEvent.keyDown(visual, { key: 'ArrowUp' });
        });
        expect(view.state.selection.from).toBe(stanzaTwoStart);
        expect(view.state.selection.to).toBe(stanzaTwoStart);
        expect(trailingBlankPos).toBeGreaterThan(stanzaTwoStart);

        await act(async () => unmount());
      } finally {
        someProp.mockRestore();
      }
    });
  });

  describe('Delete and Backspace at block start', () => {
    it.each([
      ['bullet list item', '* abcd\n', 'ul', 'ul p', 'p'],
      ['ordered list item', '1. abcd\n', 'ol', 'ol p', 'p'],
      ['H1 heading', '# abcd\n', 'h1', 'h1', 'p'],
      ['H3 heading', '### abcd\n', 'h3', 'h3', 'h2'],
    ])(
      'keeps the %s on plain Delete at the start and exits or downgrades on Backspace',
      async (_, markdown, blockSelector, textSelector, afterSelector) => {
        const { unmount } = await openEditor({ value: markdown });
        const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
        const target = visual.querySelector(textSelector);
        expect(target).toHaveTextContent('abcd');

        visual.focus();
        await act(async () => {
          window.getSelection().collapse(target.firstChild, 0);
          fireEvent(document, new Event('selectionchange'));
        });

        // jsdom lacks native contentEditable deletion: plain Delete falls through
        // unprevented without lifting the list item or downgrading the heading.
        let deleteNotPrevented;
        await act(async () => {
          deleteNotPrevented = fireEvent.keyDown(visual, { key: 'Delete' });
        });
        expect(deleteNotPrevented).toBe(true);
        expect(visual.querySelector(blockSelector)).not.toBeNull();
        expect(visual.querySelector(textSelector)).toHaveTextContent('abcd');

        let backspaceNotPrevented;
        await act(async () => {
          backspaceNotPrevented = fireEvent.keyDown(visual, { key: 'Backspace' });
        });
        expect(backspaceNotPrevented).toBe(false);
        expect(visual.querySelector(blockSelector)).toBeNull();
        expect(visual.querySelector(afterSelector)).toHaveTextContent('abcd');
        await act(async () => unmount());
      },
    );

    const collapseStart = (node) =>
      act(async () => {
        window.getSelection().collapse(node, 0);
        fireEvent(document, new Event('selectionchange'));
      });
    const shape = (el) =>
      [...el.children].map((c) => (c.tagName === 'BLOCKQUOTE' ? shape(c) : c.textContent));

    it('lifts an empty first quote paragraph created by Enter at the start', async () => {
      const { unmount } = await openEditor({ value: '> Quote text\n' });
      const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
      const quote = visual.querySelector('blockquote');
      visual.focus();
      await collapseStart(quote.querySelector('p').firstChild);
      await act(async () => {
        fireEvent.keyDown(visual, { key: 'Enter' });
      });
      const splitQuote = visual.querySelector('blockquote');
      expect(shape(splitQuote)).toEqual(['', 'Quote text']);

      await collapseStart(splitQuote.querySelector('p'));
      let notPrevented;
      await act(async () => {
        notPrevented = fireEvent.keyDown(visual, { key: 'Backspace' });
      });
      expect(notPrevented).toBe(false);
      const liftedQuote = visual.querySelector('blockquote');
      expect(liftedQuote.previousElementSibling?.tagName).toBe('P');
      expect(liftedQuote.previousElementSibling).toHaveTextContent('');
      expect(shape(liftedQuote)).toEqual(['Quote text']);
      await act(async () => unmount());
    });

    it('lifts a populated nested quote paragraph one level while retaining neighbors', async () => {
      const markdown = [
        '> Outer before',
        '>',
        '> > Inner before',
        '> >',
        '> > Target line',
        '> >',
        '> > Inner after',
        '>',
        '> Outer after',
        '',
      ].join('\n');
      const { unmount } = await openEditor({ value: markdown });
      const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
      const paragraphs = [...visual.querySelectorAll('p')];
      const target = paragraphs.find((p) => p.textContent === 'Target line');
      visual.focus();
      await collapseStart(target.firstChild);

      let notPrevented;
      await act(async () => {
        notPrevented = fireEvent.keyDown(visual, { key: 'Backspace' });
      });
      expect(notPrevented).toBe(false);
      expect(shape(visual.querySelector('blockquote'))).toEqual([
        'Outer before',
        ['Inner before'],
        'Target line',
        ['Inner after'],
        'Outer after',
      ]);
      await act(async () => unmount());
    });
  });

  describe('keyboard shortcuts', () => {
    const ctrlAlt = { ctrlKey: true, altKey: true };
    const findPos = (doc, text, offset = 0) => {
      let found = -1;
      doc.descendants((n, p) => {
        const i = n.isText ? n.text.indexOf(text) : -1;
        if (found === -1 && i !== -1) found = p + i + offset;
        return found === -1;
      });
      return found;
    };
    const setSel = (view, a, b = a) =>
      act(async () =>
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, a, b))),
      );
    const openVisual = async (value, someProp) => {
      const result = await openEditor({ value });
      const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
      visual.focus();
      await act(async () => {
        window.getSelection().collapse(visual.querySelector('p').firstChild, 0);
        fireEvent(document, new Event('selectionchange'));
      });
      return {
        ...result,
        visual,
        view: someProp.mock.contexts.findLast((context) => context.dom === visual),
      };
    };
    const texts = (list) => [...list.children].map((li) => li.querySelector('p').textContent);
    const key = (el, k, code, mods = {}) =>
      act(async () => fireEvent.keyDown(el, { key: k, code, ...mods }));

    it('handles visual and source shortcuts with Cyrillic fallback and ignores AltGraph', async () => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      const open = vi.spyOn(window, 'open').mockImplementation(() => null);
      try {
        const { unmount, visual, view } = await openVisual('# Title\n\nAlpha\n', someProp);
        const input = screen.getByLabelText('Choose images');
        const click = vi.spyOn(input, 'click').mockImplementation(() => {});
        const checkMedia = async (el, n) => {
          await key(el, 'p', 'KeyP', ctrlAlt);
          expect([click.mock.calls.length, input.multiple]).toEqual([n, false]);
          await key(el, 'g', 'KeyG', ctrlAlt);
          expect([click.mock.calls.length, input.multiple]).toEqual([n + 1, true]);
          await key(el, 'y', 'KeyY', ctrlAlt);
          expect(screen.getByRole('dialog', { name: 'Embed a YouTube video' })).toHaveAttribute(
            'open',
          );
          await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })));
        };
        const alphaStart = findPos(view.state.doc, 'Alpha');
        await setSel(view, alphaStart, alphaStart + 5);
        await key(visual, 'и', 'KeyB', { ctrlKey: true });
        expect(visual.querySelector('strong')).toHaveTextContent('Alpha');
        const altGraph = { ...ctrlAlt, modifierAltGraph: true };
        await key(visual, 'v', 'KeyV', altGraph);
        await key(visual, 'p', 'KeyP', altGraph);
        expect(visual.querySelector('[data-article-verse]')).toBeNull();
        expect(click).not.toHaveBeenCalled();
        await key(visual, 'м', 'KeyV', ctrlAlt);
        expect(visual.querySelector('[data-article-verse]')).toHaveTextContent('Alpha');
        await key(visual, 'v', 'KeyV', ctrlAlt);
        expect(visual.querySelector('[data-article-verse]')).toBeNull();
        await key(visual, 'л', 'KeyK', { ctrlKey: true });
        expect(document.querySelector('.milkdown-link-edit')).toHaveAttribute('data-show', 'true');
        await setSel(view, alphaStart + 5);
        await key(visual, 'r', 'KeyR', ctrlAlt);
        expect(visual.querySelector('hr')).not.toBeNull();
        await key(visual, 'j', 'KeyJ', ctrlAlt);
        expect(visual.querySelector('table')).not.toBeNull();
        await checkMedia(visual, 1);
        await key(visual, 'F1', 'F1');
        expect(open).toHaveBeenCalledWith('/articles/help', '_blank', 'noopener');
        await key(visual, 'ь', 'KeyM', ctrlAlt);
        const source = sourceView();
        const visualBtn = screen.getByRole('button', { name: 'Visual', exact: true });
        expect(visualBtn).toHaveAttribute('title', 'Switch to visual editor (Ctrl+Alt+M)');
        const before = source.state.doc.toString();
        source.contentDOM.focus();
        act(() => source.dispatch({ selection: { anchor: before.length } }));
        await key(source.contentDOM, 'v', 'KeyV', altGraph);
        await key(source.contentDOM, 'm', 'KeyM', altGraph);
        expect(source.state.doc.toString()).toBe(before);
        await key(source.contentDOM, 'м', 'KeyV', ctrlAlt);
        expect(source.state.doc.toString()).toContain('<Verse>\n\n</Verse>');
        await checkMedia(source.contentDOM, 3);
        await key(visualBtn, 'ь', 'KeyM', ctrlAlt);
        expect(visual).toBeVisible();
        await act(async () => unmount());
      } finally {
        open.mockRestore();
        someProp.mockRestore();
      }
    });

    it('reorders nested list items with Alt+Shift+ArrowUp/Down, boundaries, and undo', async () => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      try {
        const { unmount, visual, view } = await openVisual(
          '- First\n  - Sub one\n  - Sub two\n- Second\n- Third\n',
          someProp,
        );
        const move = (dir, extra = {}) =>
          key(visual, dir, dir, { altKey: true, shiftKey: true, ...extra });
        // Milkdown's listItemBlockView schedules a rAF restore of the mount-time selection
        // for the same doc; set selection and dispatch the next edit/key in one act so it
        // cannot overwrite the caret in between.
        const select = (a, b = a) =>
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, a, b)));
        const moveFrom = (dir, a, b = a) =>
          act(() => {
            select(a, b);
            fireEvent.keyDown(visual, { key: dir, code: dir, altKey: true, shiftKey: true });
          });
        const undo = () => key(visual, 'z', 'KeyZ', { ctrlKey: true });
        const caret = (t, off) => {
          const { $from } = view.state.selection;
          expect([$from.parent.textContent, $from.parentOffset]).toEqual([t, off]);
        };

        act(() => {
          select(findPos(view.state.doc, 'Sub two', 4));
          view.dispatch(view.state.tr.insertText('!'));
        });
        await move('ArrowUp');
        expect(texts(visual.querySelector('ul ul'))).toEqual(['Sub !two', 'Sub one']);
        caret('Sub !two', 5);
        await move('ArrowUp'); // nested boundary
        expect(texts(visual.querySelector('ul ul'))).toEqual(['Sub !two', 'Sub one']);
        await undo();
        expect(texts(visual.querySelector('ul ul'))).toEqual(['Sub one', 'Sub !two']);
        caret('Sub !two', 5);

        moveFrom('ArrowDown', findPos(view.state.doc, 'First', 3));
        expect(texts(visual.querySelector('ul'))).toEqual(['Second', 'First', 'Third']);
        const movedSub = visual.querySelector('ul').children[1].querySelector('ul');
        expect(texts(movedSub)).toEqual(['Sub one', 'Sub !two']);
        caret('First', 3);
        await undo();
        await move('ArrowUp'); // top boundary
        await move('ArrowDown', { modifierAltGraph: true });
        moveFrom('ArrowDown', findPos(view.state.doc, 'Third', 2)); // bottom boundary
        moveFrom(
          'ArrowUp',
          findPos(view.state.doc, 'Second', 1),
          findPos(view.state.doc, 'Third', 1),
        ); // cross-item selection
        expect(texts(visual.querySelector('ul'))).toEqual(['First', 'Second', 'Third']);
        await act(async () => unmount());
      } finally {
        someProp.mockRestore();
      }
    });

    it('toggles lists across multiple selected paragraphs with Ctrl+Alt+7 and Ctrl+Alt+8', async () => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      try {
        const { unmount, visual, view } = await openVisual('Alpha\n\nBeta\n\nGamma\n', someProp);
        const paragraphs = () =>
          [...visual.querySelectorAll('p')].map((p) => p.textContent).filter(Boolean);
        const selectAll = () =>
          setSel(view, findPos(view.state.doc, 'Alpha'), findPos(view.state.doc, 'Gamma', 5));

        await selectAll();
        await key(visual, '7', 'Digit7', ctrlAlt);
        expect(texts(visual.querySelector('ol'))).toEqual(['Alpha', 'Beta', 'Gamma']);
        expect(visual.querySelector('ul')).toBeNull();
        await key(visual, '7', 'Digit7', ctrlAlt);
        expect(visual.querySelector('ol')).toBeNull();
        expect(paragraphs()).toEqual(['Alpha', 'Beta', 'Gamma']);

        await selectAll();
        await key(visual, '8', 'Digit8', ctrlAlt);
        expect(texts(visual.querySelector('ul'))).toEqual(['Alpha', 'Beta', 'Gamma']);
        expect(visual.querySelector('ol')).toBeNull();
        await act(async () => unmount());
      } finally {
        someProp.mockRestore();
      }
    });

    it('reorders ordered list items with Alt+Shift+ArrowDown and updates labels', async () => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      try {
        const { unmount, visual, view } = await openVisual('1. One\n2. Two\n3. Three\n', someProp);
        const ordered = () => [
          texts(visual.querySelector('ol')),
          [...visual.querySelectorAll('ol .label')].map((el) => el.textContent.trim()),
        ];
        act(() => {
          const pos = findPos(view.state.doc, 'Two', 2);
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
          fireEvent.keyDown(visual, {
            key: 'ArrowDown',
            code: 'ArrowDown',
            altKey: true,
            shiftKey: true,
          });
        });
        expect(ordered()).toEqual([
          ['One', 'Three', 'Two'],
          ['1.', '2.', '3.'],
        ]);
        expect([
          view.state.selection.$from.parent.textContent,
          view.state.selection.$from.parentOffset,
        ]).toEqual(['Two', 2]);
        await key(visual, 'z', 'KeyZ', { ctrlKey: true });
        expect(ordered()).toEqual([
          ['One', 'Two', 'Three'],
          ['1.', '2.', '3.'],
        ]);
        expect([
          view.state.selection.$from.parent.textContent,
          view.state.selection.$from.parentOffset,
        ]).toEqual(['Two', 2]);
        await act(async () => unmount());
      } finally {
        someProp.mockRestore();
      }
    });

    it('opens the link editor for a collapsed caret in a formatted link', async () => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      try {
        const { unmount, visual, view } = await openVisual(
          '[one **two** three](https://example.com)\n',
          someProp,
        );
        const linkEdit = () => document.querySelector('.milkdown-link-edit');
        const linkInput = () => linkEdit().querySelector('input');
        const linkHrefs = () => {
          const hrefs = [];
          view.state.doc.descendants((node) => {
            const link = node.isText && node.marks.find((mark) => mark.type.name === 'link');
            if (link) hrefs.push(link.attrs.href);
          });
          return hrefs;
        };
        const caretInLink = () => setSel(view, findPos(view.state.doc, 'two', 1));

        await caretInLink();
        await key(visual, 'k', 'KeyK', { ctrlKey: true });
        expect(linkEdit()).toHaveAttribute('data-show', 'true');
        await waitFor(() => expect(linkInput()).toHaveValue('https://example.com'));

        const updated = 'https://updated.example';
        await act(async () => {
          fireEvent.input(linkInput(), { target: { value: updated } });
          fireEvent.keyDown(linkInput(), { key: 'Enter' });
        });
        expect(linkHrefs()).toEqual([updated, updated, updated]);
        expect(linkEdit()).toHaveAttribute('data-show', 'false');

        await caretInLink();
        await act(async () => {
          fireEvent.pointerDown(
            within(document.querySelector('.milkdown-top-bar')).getByRole('button', {
              name: 'Link',
              exact: true,
            }),
          );
        });
        expect(linkEdit()).toHaveAttribute('data-show', 'true');
        await waitFor(() => expect(linkInput()).toHaveValue(updated));
        await act(async () => unmount());
      } finally {
        someProp.mockRestore();
      }
    });

    it('toggles a blockquote with Ctrl+Shift+B without nesting', async () => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      const quoteKey = (el, k) =>
        act(async () => {
          const event = new KeyboardEvent('keydown', {
            key: k,
            code: 'KeyB',
            ctrlKey: true,
            shiftKey: true,
            bubbles: true,
            cancelable: true,
          });
          Object.defineProperty(event, 'keyCode', { value: 66 });
          el.dispatchEvent(event);
        });
      try {
        const { unmount, visual, view } = await openVisual('Alpha\n', someProp);
        await setSel(view, findPos(view.state.doc, 'Alpha', 2));
        await quoteKey(visual, 'B');
        expect(visual.querySelectorAll('blockquote')).toHaveLength(1);
        expect(visual.querySelector('blockquote')).toHaveTextContent('Alpha');
        expect(visual.querySelector('blockquote blockquote')).toBeNull();

        await quoteKey(visual, 'B');
        expect(visual.querySelector('blockquote')).toBeNull();
        expect(visual.querySelector('p')).toHaveTextContent('Alpha');

        await quoteKey(visual, 'И');
        expect(visual.querySelectorAll('blockquote')).toHaveLength(1);
        await quoteKey(visual, 'И');
        expect(visual.querySelector('blockquote')).toBeNull();
        await act(async () => unmount());

        const quoted = await openVisual('> Quoted\n', someProp);
        await setSel(quoted.view, findPos(quoted.view.state.doc, 'Quoted', 2));
        await quoteKey(quoted.visual, 'B');
        expect(quoted.visual.querySelector('blockquote blockquote')).toBeNull();
        expect(quoted.visual.querySelector('blockquote')).toBeNull();
        expect(quoted.visual.querySelector('p')).toHaveTextContent('Quoted');
        await act(async () => quoted.unmount());
      } finally {
        someProp.mockRestore();
      }
    });

    it('toggles a paragraph to a code block and back with Ctrl+Alt+C', async () => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      try {
        const { unmount, visual, view } = await openVisual('Alpha\n\nAfter\n', someProp);
        await setSel(view, findPos(view.state.doc, 'Alpha', 2));
        await key(visual, 'c', 'KeyC', ctrlAlt);
        expect(visual.querySelector('pre').textContent).toBe('Alpha');
        await key(visual, 'c', 'KeyC', ctrlAlt);
        expect(visual.querySelector('pre')).toBeNull();
        expect([...visual.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
          'Alpha',
          'After',
        ]);
        await act(async () => unmount());
      } finally {
        someProp.mockRestore();
      }
    });

    it('toggles a code block back to paragraphs from the top bar and undoes', async () => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      try {
        const { unmount, visual, view } = await openVisual(
          'Intro\n\n```\nabcdef\nx\n```\n\nOutro\n',
          someProp,
        );
        await setSel(view, findPos(view.state.doc, 'x', 1), findPos(view.state.doc, 'abcdef', 5));
        await act(async () =>
          fireEvent.pointerDown(screen.getByRole('button', { name: 'Code block', exact: true })),
        );
        expect(visual.querySelector('pre')).toBeNull();
        expect([...visual.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
          'Intro',
          'abcdef',
          'x',
          'Outro',
        ]);
        const { $anchor, $head } = view.state.selection;
        expect([$anchor.parent.textContent, $anchor.parentOffset]).toEqual(['x', 1]);
        expect([$head.parent.textContent, $head.parentOffset]).toEqual(['abcdef', 5]);
        await key(visual, 'z', 'KeyZ', { ctrlKey: true });
        expect(visual.querySelector('pre').textContent.trim()).toBe('abcdef\nx');
        expect([...visual.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
          'Intro',
          'Outro',
        ]);
        await act(async () => unmount());
      } finally {
        someProp.mockRestore();
      }
    });

    it('toggles code blocks back to paragraphs from the top bar across blocks and partial selections', async () => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      const clickCodeBlock = () =>
        act(async () =>
          fireEvent.pointerDown(screen.getByRole('button', { name: 'Code block', exact: true })),
        );
      const paragraphs = (visual) => [...visual.querySelectorAll('p')].map((p) => p.textContent);
      try {
        const roundTrip = await openVisual('First\n\nSecond\n\nAfter\n', someProp);
        await setSel(
          roundTrip.view,
          findPos(roundTrip.view.state.doc, 'First'),
          findPos(roundTrip.view.state.doc, 'Second'),
        );
        await clickCodeBlock();
        expect(roundTrip.visual.querySelectorAll('pre')).toHaveLength(2);
        await clickCodeBlock();
        expect(roundTrip.visual.querySelector('pre')).toBeNull();
        expect(paragraphs(roundTrip.visual)).toEqual(['First', 'Second', 'After']);
        await act(async () => roundTrip.unmount());

        const first = await openVisual('First\n\nSecond\n\nAfter\n', someProp);
        await setSel(
          first.view,
          findPos(first.view.state.doc, 'First'),
          findPos(first.view.state.doc, 'Second', 6),
        );
        await clickCodeBlock();
        expect(first.visual.querySelectorAll('pre')).toHaveLength(2);
        await clickCodeBlock();
        expect(first.visual.querySelector('pre')).toBeNull();
        expect(paragraphs(first.visual)).toEqual(['First', 'Second', 'After']);
        await act(async () => first.unmount());

        const second = await openVisual('```\nabc\n```\n\nAfter\n', someProp);
        await setSel(
          second.view,
          findPos(second.view.state.doc, 'abc'),
          findPos(second.view.state.doc, 'After'),
        );
        await clickCodeBlock();
        expect(second.visual.querySelector('pre')).toBeNull();
        expect(paragraphs(second.visual)).toEqual(['abc', 'After']);
        await act(async () => second.unmount());
      } finally {
        someProp.mockRestore();
      }
    });

    it('keeps the caret below a pinned top bar when moving the selection', async () => {
      const someProp = vi.spyOn(ProseMirrorView.prototype, 'someProp');
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
      let coords;
      let barRect;
      let unmount;
      try {
        const opened = await openVisual('Alpha\n\nBeta\n\nGamma\n', someProp);
        ({ unmount } = opened);
        const { view } = opened;
        const topBar = document.querySelector('.milkdown-top-bar');
        expect(topBar).not.toBeNull();
        barRect = vi
          .spyOn(topBar, 'getBoundingClientRect')
          .mockReturnValue(new DOMRect(0, 0, 0, 72));
        coords = vi
          .spyOn(view, 'coordsAtPos')
          .mockReturnValue({ top: 40, bottom: 56, left: 0, right: 0 });

        await setSel(view, findPos(view.state.doc, 'Beta'));
        expect(scrollBy).toHaveBeenCalledWith(0, -40);

        scrollBy.mockClear();
        coords.mockReturnValue({ top: 120, bottom: 136, left: 0, right: 0 });
        await setSel(view, findPos(view.state.doc, 'Gamma'));
        expect(scrollBy).not.toHaveBeenCalled();

        barRect.mockReturnValue(new DOMRect(0, 60, 0, 72));
        coords.mockReturnValue({ top: 40, bottom: 56, left: 0, right: 0 });
        await setSel(view, findPos(view.state.doc, 'Alpha'));
        expect(scrollBy).not.toHaveBeenCalled();
      } finally {
        coords?.mockRestore();
        barRect?.mockRestore();
        scrollBy.mockRestore();
        if (unmount) {
          await act(async () => unmount());
        }
        someProp.mockRestore();
      }
    });
  });
});
