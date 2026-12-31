import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  highlightRanges,
  shiftAndClampRanges,
  intersectRanges,
  remapRangesAfterWhitespaceCollapse,
} from '../../../src/utils/search-highlighter';

describe('search-highlighter range utils', () => {
  describe('highlightRanges', () => {
    it('returns original text when text or ranges are missing or empty', () => {
      expect(highlightRanges('', [[0, 1]])).toBe('');
      expect(highlightRanges('hello', null)).toBe('hello');
      expect(highlightRanges('hello')).toBe('hello');
      expect(highlightRanges('hello', [])).toBe('hello');
    });

    it('returns original text when all ranges are invalid, empty, or out of bounds', () => {
      expect(highlightRanges('hello', [[2, 2]])).toBe('hello');
      expect(highlightRanges('hello', [[4, 2]])).toBe('hello');
      expect(highlightRanges('hello', [[10, 20]])).toBe('hello');
      expect(highlightRanges('hello', [[-5, 0]])).toBe('hello');
    });

    it('renders highlighted spans with expected class and role', () => {
      const { container } = render(<>{highlightRanges('hello world', [[6, 11]])}</>);
      expect(container.textContent).toBe('hello world');

      const marks = screen.getAllByRole('mark');
      expect(marks).toHaveLength(1);
      expect(marks[0]).toHaveClass('search-highlight');
      expect(marks[0].textContent).toBe('world');
    });

    it('highlights multiple ranges including start and end boundaries', () => {
      const { container } = render(
        <>
          {highlightRanges('alpha beta gamma', [
            [0, 5],
            [11, 16],
          ])}
        </>,
      );
      expect(container.textContent).toBe('alpha beta gamma');
      expect(screen.getAllByRole('mark').map((el) => el.textContent)).toEqual(['alpha', 'gamma']);
    });

    it('clamps out-of-bounds ranges and does not duplicate overlapping ranges', () => {
      const { container } = render(
        <>
          {highlightRanges('abcdef', [
            [-2, 2],
            [1, 4],
            [5, 99],
          ])}
        </>,
      );
      expect(container.textContent).toBe('abcdef');
      expect(screen.getAllByRole('mark').map((el) => el.textContent)).toEqual(['ab', 'cd', 'f']);
    });

    it('handles UTF-16 offsets around emoji surrogate pairs', () => {
      const text = 'hi 🎉 ok';
      const { container } = render(
        <>
          {highlightRanges(text, [
            [3, 5],
            [6, 8],
          ])}
        </>,
      );
      expect(container.textContent).toBe(text);
      expect(screen.getAllByRole('mark').map((el) => el.textContent)).toEqual(['🎉', 'ok']);
    });
  });

  describe('shiftAndClampRanges', () => {
    it('returns empty array for empty/missing ranges or non-positive maxLength', () => {
      expect(shiftAndClampRanges(null, 0, 10)).toEqual([]);
      expect(shiftAndClampRanges([], 0, 10)).toEqual([]);
      expect(shiftAndClampRanges([[0, 5]], 0, 0)).toEqual([]);
      expect(shiftAndClampRanges([[0, 5]], 0, -3)).toEqual([]);
    });

    it('shifts, clamps, and drops non-overlapping or inverted ranges', () => {
      expect(
        shiftAndClampRanges(
          [
            [0, 3],
            [2, 7],
            [8, 12],
            [11, 20],
            [15, 25],
            [9, 9],
          ],
          5,
          8,
        ),
      ).toEqual([
        [0, 2],
        [3, 7],
        [6, 8],
      ]);
    });
  });

  describe('intersectRanges', () => {
    it('returns ranges intersected with [start, end) shifted to zero', () => {
      const ranges = [
        [0, 2],
        [2, 5],
        [5, 8],
        [8, 12],
      ];
      expect(intersectRanges(ranges, 3, 7)).toEqual([
        [0, 2],
        [2, 4],
      ]);
      expect(intersectRanges([[0, 10]], 3, 7)).toEqual([[0, 4]]);
    });

    it('returns empty array when slice is empty or misses all ranges', () => {
      expect(intersectRanges([[0, 10]], 5, 5)).toEqual([]);
      expect(intersectRanges([[0, 10]], 7, 3)).toEqual([]);
      expect(intersectRanges([[0, 3]], 5, 10)).toEqual([]);
    });
  });

  describe('remapRangesAfterWhitespaceCollapse', () => {
    it('returns empty array for empty text or missing/empty ranges', () => {
      expect(remapRangesAfterWhitespaceCollapse('', [[0, 1]])).toEqual([]);
      expect(remapRangesAfterWhitespaceCollapse('a b', null)).toEqual([]);
      expect(remapRangesAfterWhitespaceCollapse('a b', [])).toEqual([]);
    });

    it('maps ranges before, across, and after multiple spaces and newlines', () => {
      const text = 'foo   bar\n\nbaz';
      // collapsed: 'foo bar baz'
      expect(
        remapRangesAfterWhitespaceCollapse(text, [
          [0, 3], // 'foo'
          [6, 9], // 'bar'
          [11, 14], // 'baz'
        ]),
      ).toEqual([
        [0, 3],
        [4, 7],
        [8, 11],
      ]);

      // across collapsed whitespace: 'foo   bar' -> 'foo bar'
      expect(remapRangesAfterWhitespaceCollapse(text, [[0, 9]])).toEqual([[0, 7]]);
      // across '\n\n': 'bar\n\nbaz' -> 'bar baz'
      expect(remapRangesAfterWhitespaceCollapse(text, [[6, 14]])).toEqual([[4, 11]]);
    });

    it('maps ranges starting, ending, or contained inside collapsed whitespace', () => {
      const text = 'a   b';
      // collapsed: 'a b'
      expect(remapRangesAfterWhitespaceCollapse(text, [[1, 4]])).toEqual([[1, 2]]);
      expect(remapRangesAfterWhitespaceCollapse(text, [[2, 3]])).toEqual([[1, 2]]);
      expect(remapRangesAfterWhitespaceCollapse(text, [[0, 2]])).toEqual([[0, 2]]);
      expect(remapRangesAfterWhitespaceCollapse(text, [[2, 5]])).toEqual([[1, 3]]);
    });

    it('merges adjacent and whitespace-collapsed overlapping ranges', () => {
      expect(
        remapRangesAfterWhitespaceCollapse('abcd', [
          [0, 2],
          [2, 4],
        ]),
      ).toEqual([[0, 4]]);

      expect(
        remapRangesAfterWhitespaceCollapse('a   b', [
          [0, 2], // 'a ' -> [0, 2]
          [3, 5], // ' b' -> [1, 3]
        ]),
      ).toEqual([[0, 3]]);

      expect(
        remapRangesAfterWhitespaceCollapse('a   b', [
          [1, 2],
          [3, 4],
        ]),
      ).toEqual([[1, 2]]);
    });

    it('preserves UTF-16 offsets around emoji', () => {
      const text = 'hi  🎉\n\nok';
      // collapsed: 'hi 🎉 ok' (length 8)
      expect(
        remapRangesAfterWhitespaceCollapse(text, [
          [4, 6], // '🎉'
          [8, 10], // 'ok'
        ]),
      ).toEqual([
        [3, 5],
        [6, 8],
      ]);
    });
  });
});
