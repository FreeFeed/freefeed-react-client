/* global vi, it, expect */
import { renderHook } from '@testing-library/react';
import { useSpeed } from '../../src/components/uploader/use-speed';

it('keeps a finite upload speed when renders share a timestamp', () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
  try {
    const { result, rerender } = renderHook((bytes) => useSpeed(bytes), { initialProps: 0 });
    expect(result.current).toBe(0);
    rerender(100);
    expect(result.current).toBe(0);
    clock.mockReturnValue(2000);
    rerender(200);
    expect(result.current).toBe(200);
    rerender(300);
    expect(result.current).toBe(200);
    clock.mockReturnValue(3000);
    rerender(400);
    expect(result.current).toBe(200);
  } finally {
    clock.mockRestore();
  }
});
