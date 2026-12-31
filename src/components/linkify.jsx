import cn from 'classnames';
import { cloneElement, isValidElement, useMemo, useRef } from 'react';

import { parseText } from '../utils/parse-text';

import { SPOILER_END, SPOILER_START } from '../utils/spoiler-tokens';
import ErrorBoundary from './error-boundary';
import { tokenToElement } from './linkify-elements';
import Spoiler from './spoiler';
import UserName from './user-name';
import { MediaLinksProvider } from './media-links/provider';

export default function Linkify({
  children,
  className,
  userHover,
  arrowHover,
  arrowClick,
  highlightRanges = [],
  tail = null,
}) {
  const attachmentsRef = useRef([]);

  const formatted = useMemo(
    () =>
      // attachmentsRef.current.length = 0;
      processStrings(children, parseString, ['a', 'button', UserName], {
        userHover,
        arrowHover,
        arrowClick,
        attachmentsRef,
        highlightRanges,
      }),
    [arrowClick, arrowHover, children, highlightRanges, userHover],
  );

  return (
    <span className={cn('Linkify', className)} dir="auto" role="region">
      <ErrorBoundary>
        <MediaLinksProvider>
          {formatted}
          {tail}
        </MediaLinksProvider>
      </ErrorBoundary>
    </span>
  );
}

/**
 * Recursive process text content of React children
 *
 * @param {import('react').Children | import('react').ReactNode} children
 * @param {(text: string, params: object) => string} processor
 * @param {string[]} excludeTags
 * @param {object} params
 * @param {number} [index] - Array index used as fallback key when cloning elements without a key
 * @returns {import('react').ReactNode[]}
 */
function processStrings(children, processor, excludeTags = [], params = {}, index) {
  if (typeof children === 'string') {
    return processor(children, params);
  } else if (isValidElement(children) && !excludeTags.includes(children.type)) {
    const props = children.key == null && index !== undefined ? { key: `linkify-${index}` } : {};
    return cloneElement(
      children,
      props,
      processStrings(children.props.children, processor, excludeTags, params),
    );
  } else if (Array.isArray(children)) {
    return children.map((ch, i) => processStrings(ch, processor, excludeTags, params, i));
  }
  return children;
}

const EMPTY_RANGES = [];

function parseString(text, params) {
  if (text === '') {
    return [];
  }

  const tokens = parseText(text);
  const ranges = params.highlightRanges;
  let rangeIdx = 0;
  const spoilerContent = [];
  const resultContent = [];
  let result = resultContent;

  for (const [index, token] of tokens.entries()) {
    let localRanges = EMPTY_RANGES;
    if (ranges.length > 0) {
      const tokenStart = token.offset;
      const tokenEnd = tokenStart + token.text.length;
      while (rangeIdx < ranges.length && ranges[rangeIdx][1] <= tokenStart) {
        rangeIdx++;
      }
      for (let i = rangeIdx; i < ranges.length && ranges[i][0] < tokenEnd; i++) {
        const s = Math.max(0, ranges[i][0] - tokenStart);
        const e = Math.min(token.text.length, ranges[i][1] - tokenStart);
        if (s < e) {
          if (localRanges === EMPTY_RANGES) {
            localRanges = [];
          }
          localRanges.push([s, e]);
        }
      }
    }

    const element = tokenToElement(token, index, text, params, localRanges);
    if (token.type === SPOILER_START) {
      result.push(element);
      result = spoilerContent;
    } else if (token.type === SPOILER_END) {
      const content = [...spoilerContent];
      spoilerContent.length = 0;
      result = resultContent;

      result.push(<Spoiler key={index}>{content}</Spoiler>);
      result.push(element);
    } else {
      result.push(element);
    }
  }
  return resultContent;
}
