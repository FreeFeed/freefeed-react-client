import { renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { useSpeed } from '../../src/components/uploader/use-speed';
import { createAttachment } from '../../src/services/api';

afterEach(() => vi.restoreAllMocks());

it('keeps the previous speed until the clock advances', () => {
  const now = vi.spyOn(performance, 'now').mockReturnValue(0);
  const { result, rerender } = renderHook(useSpeed, { initialProps: 0 });

  rerender(0);
  expect(result.current).toBe(0);
  rerender(100);
  expect(result.current).toBe(0);

  now.mockReturnValue(1000);
  rerender(200);
  expect(result.current).toBe(200);
  rerender(300);
  expect(result.current).toBe(200);
});

it('reports upload progress only when the total is known and positive', async () => {
  vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(function () {
    this.upload.dispatchEvent(new ProgressEvent('progress', { loaded: 10 }));
    this.upload.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true }));
    this.upload.dispatchEvent(
      new ProgressEvent('progress', { lengthComputable: true, loaded: 10, total: 20 }),
    );
    this.dispatchEvent(new Event('error'));
  });
  const onProgress = vi.fn();
  const file = new File(['data'], 'file.txt');

  await expect(createAttachment({ file, name: file.name }, { onProgress })).rejects.toEqual({
    err: 'Network error',
  });
  expect(onProgress.mock.calls).toEqual([[0.5]]);
});
