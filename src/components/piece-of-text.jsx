import { useCallback, useMemo, useState } from 'react';

import {
  READMORE_STYLE_COMFORT,
  READMORE_STYLE_COMPACT,
} from '../utils/frontend-preferences-options';
import {
  remapRangesAfterWhitespaceCollapse,
  shiftAndClampRanges,
} from '../utils/search-highlighter';

import Linkify from './linkify';
import { ButtonLink } from './button-link';

// Texts longer than thresholdTextLength should be cut to shortenedTextLength
const thresholdTextLength = 800;
const shortenedTextLength = 600;

// Texts with less than thresholdLineBreaks should not be collapsed
const thresholdTextLines = 5;

// Suffix to add to the shortened text
const suffix = '...';

// Compute cut index for shortening text without cutting words
const getShortenCutIndex = (text, maxLength) => {
  // Calculate max length taking into account the suffix
  const maxTextLength = maxLength - suffix.length;

  // Find the last space before maxTextLength
  const lastSpacePosition = text.lastIndexOf(' ', maxTextLength + 1);

  // Handle the case with a very long first word (i.e., no spaces before maxTextLength)
  return Math.max(0, lastSpacePosition > -1 ? lastSpacePosition : maxTextLength);
};

const getTextData = (text, highlightRanges, isExpanded, expandText) => {
  const trimOffset = text.length - text.trimStart().length;
  const trimmedText = text.trim();
  const baseRanges = shiftAndClampRanges(highlightRanges, trimOffset, trimmedText.length);

  if (isExpanded) {
    return { content: trimmedText, tail: null, ranges: baseRanges };
  }

  const normalizedText = trimmedText.replace(/\s+/g, ' ');

  if (
    normalizedText.length <= thresholdTextLength &&
    text.split(/\n/).length < thresholdTextLines
  ) {
    // The text is short and has less than threshold newlines
    return { content: trimmedText, tail: null, ranges: baseRanges };
  }

  const collapsedRanges = remapRangesAfterWhitespaceCollapse(trimmedText, baseRanges);

  if (normalizedText.length <= thresholdTextLength) {
    // The text is short but has some newlines
    return {
      content: (
        <span key="text" dir="auto">
          {normalizedText}
        </span>
      ),
      tail: [
        ' ',
        <ButtonLink key="read-more" className="read-more" onClick={expandText}>
          Expand
        </ButtonLink>,
      ],
      ranges: collapsedRanges,
    };
  }

  // The text is long
  const cutIndex = getShortenCutIndex(normalizedText, shortenedTextLength);
  const shortenedText = normalizedText.slice(0, cutIndex) + suffix;

  return {
    content: (
      <span key="text" dir="auto">
        {shortenedText}
      </span>
    ),
    tail: [
      ' ',
      <ButtonLink key="read-more" className="read-more" onClick={expandText}>
        Read more
      </ButtonLink>,
    ],
    ranges: shiftAndClampRanges(collapsedRanges, 0, cutIndex),
  };
};

export default function PieceOfText({
  text = '',
  isExpanded: passedIsExpanded = false,
  readMoreStyle,
  userHover,
  arrowHover,
  arrowClick,
  highlightRanges,
}) {
  const [isExpanded, setIsExpanded] = useState(
    () => passedIsExpanded || readMoreStyle === READMORE_STYLE_COMFORT,
  );

  const expandText = useCallback(() => setIsExpanded(true), []);

  const { content, tail, ranges } = useMemo(
    () => getTextData(text, highlightRanges, isExpanded, expandText),
    [expandText, highlightRanges, isExpanded, text],
  );

  const noBreaks =
    readMoreStyle === READMORE_STYLE_COMPACT &&
    // If tail is present, it includes an Expand/Read more button, so we
    // shouldn't show line breaks.
    tail !== null;

  return (
    <Linkify
      className={noBreaks && 'text-no-breaks'}
      userHover={userHover}
      arrowHover={arrowHover}
      arrowClick={arrowClick}
      highlightRanges={ranges}
      tail={tail}
    >
      {content}
    </Linkify>
  );
}
