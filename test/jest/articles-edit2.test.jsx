/* global vi, describe, it, expect, beforeEach, beforeAll, afterAll */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EditorView } from 'codemirror';
import { CrepeBuilder } from '@milkdown/crepe/builder';
import { editorViewCtx } from '@milkdown/kit/core';
import { blockConfig } from '@milkdown/kit/plugin/block';

import { ExperimentalEditor, sampleMarkdown } from '../../src/components/articles/edit2';
import { renderArticleBody } from '../../src/components/articles/body';
import { parseArticleObjects } from '../../src/components/articles/markdown-objects';
import { attachmentPreviewUrl, getAttachmentsInfo } from '../../src/services/api';
import { StateProvider } from './state-provider';
import { addArticleFeatures } from '../../src/components/articles/crepe-features';

vi.mock('../../src/services/api', async (importOriginal) => ({
  ...(await importOriginal()),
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

async function openEditor() {
  let result;
  await act(async () => {
    result = render(
      <StateProvider state={{ showHDRImages: false }}>
        <ExperimentalEditor />
      </StateProvider>,
    );
  });
  await waitFor(() => expect(screen.getByText('Source')).toBeEnabled());
  expect(screen.queryByRole('alert')).toBeNull();
  return result;
}

function sourceView() {
  return EditorView.findFromDOM(screen.getByRole('textbox', { name: 'Markdown source' }));
}

function setSource(source) {
  const view = sourceView();
  act(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source } }));
}

describe('Experimental Markdown editor', () => {
  beforeEach(() => {
    getAttachmentsInfo.mockImplementation(async (ids) => ({
      json: async () => ({
        attachments: ids.map((id) => ({ id, mediaType: 'image', width: 1200, height: 900 })),
        idsNotFound: [],
      }),
    }));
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
      expect(root.querySelector('.milkdown-slash-menu')).not.toBeNull();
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
    reading.innerHTML = renderArticleBody(output);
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

  it('formats text and inserts our media nodes from the Crepe top bar', async () => {
    const { unmount } = await openEditor();
    fireEvent.click(screen.getByText('Source'));
    setSource('Text');
    fireEvent.click(screen.getByText('Visual'));
    const visual = screen.getByRole('textbox', { name: 'Visual Markdown' });
    await act(async () => {
      visual.focus();
      window.getSelection().selectAllChildren(visual.querySelector('p'));
      fireEvent(document, new Event('selectionchange'));
    });
    await act(async () =>
      fireEvent.pointerDown(screen.getByRole('button', { name: 'bold', exact: true })),
    );
    expect(visual.querySelector('strong')).toHaveTextContent('Text');

    const image = attachmentPreviewUrl('11111111-2222-3333-4444-555555555555', 'image');
    const secondImage = attachmentPreviewUrl('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', 'image');
    for (const [label, urls, type] of [
      ['Image', image, 'image'],
      ['Embed', 'https://youtu.be/dQw4w9WgXcQ', 'embed'],
      ['Gallery', `${image}\n${secondImage}`, 'gallery'],
    ]) {
      // eslint-disable-next-line no-await-in-loop
      await act(async () => {
        visual.focus();
        if (type === 'gallery') {
          const caption = screen.getByRole('textbox', { name: 'Video caption' });
          window.getSelection().collapse(caption.firstChild, 6);
        } else {
          const last = visual.lastChild;
          window.getSelection().collapse(last, last.childNodes.length);
        }
        fireEvent(document, new Event('selectionchange'));
      });
      // eslint-disable-next-line no-await-in-loop
      await act(async () =>
        fireEvent.click(screen.getByRole('button', { name: label, exact: true }), { detail: 0 }),
      );
      fireEvent.change(screen.getByLabelText(/Media URL|FreeFeed attachment URLs/), {
        target: { value: 'https://outside.example/image.png' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Insert', exact: true }));
      expect(screen.getByRole('alert')).toHaveTextContent(
        label === 'Embed' ? 'YouTube' : 'FreeFeed',
      );
      fireEvent.change(screen.getByLabelText(/Media URL|FreeFeed attachment URLs/), {
        target: { value: urls },
      });
      // eslint-disable-next-line no-await-in-loop
      await act(async () =>
        fireEvent.click(screen.getByRole('button', { name: 'Insert', exact: true })),
      );
      expect(screen.queryByRole('form', { name: 'Insert media' })).toBeNull();
      expect(visual.querySelector(`[data-article-media="${type}"]`)).not.toBeNull();
      if (type === 'embed') {
        // eslint-disable-next-line no-await-in-loop
        await act(async () => {
          screen.getByRole('textbox', { name: 'Video caption' }).textContent = 'Video caption';
        });
      }
    }
    fireEvent.click(screen.getByText('Source'));
    const output = sourceView().state.doc.toString();
    expect(output).toContain('**Text**');
    expect(output).toContain('<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>\nVideo caption');
    expect(parseArticleObjects(output).map(({ type }) => type)).toEqual([
      'image',
      'embed',
      'gallery',
      'image',
      'image',
    ]);
    fireEvent.click(screen.getByText('Visual'));
    expect(visual.querySelectorAll('[data-article-media]')).toHaveLength(3);
    await act(async () => unmount());
  });
});
