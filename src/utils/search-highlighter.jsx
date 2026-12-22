const hlClass = 'search-highlight';

export function highlightString(text, terms) {
  if (terms.length === 0 || text === '') {
    return [text];
  }

  const result = [];
  while (text !== '') {
    let match = '',
      minPos = 0;
    terms.forEach((re) => {
      const m = re.exec(text);
      if (m && (match === '' || m.index < minPos)) {
        minPos = m.index + (m[1] || '').length;
        match = m[2];
      }
    });

    if (match !== '') {
      result.push(text.slice(0, Math.max(0, minPos)));
      result.push(
        <span key={`hl-${result.length}`} className={hlClass} role="mark">
          {match}
        </span>,
      );
      text = text.slice(Math.max(0, minPos + match.length));
    } else {
      result.push(text);
      break;
    }
  }
  return result;
}

export function highlightRanges(text, ranges) {
  if (!text || !ranges || ranges.length === 0) {
    return text;
  }

  const result = [];
  let pos = 0;
  for (const [start, end] of ranges) {
    const s = Math.max(pos, start);
    const e = Math.min(text.length, end);
    if (s >= e) {
      continue;
    }
    if (s > pos) {
      result.push(text.slice(pos, s));
    }
    result.push(
      <span key={`hl-${result.length}`} className={hlClass} role="mark">
        {text.slice(s, e)}
      </span>,
    );
    pos = e;
  }

  if (result.length === 0) {
    return text;
  }
  if (pos < text.length) {
    result.push(text.slice(pos));
  }
  return result;
}

export function shiftAndClampRanges(ranges, offset, maxLength) {
  if (!ranges || ranges.length === 0 || maxLength <= 0) {
    return [];
  }

  const result = [];
  for (const [start, end] of ranges) {
    const s = Math.max(0, start - offset);
    const e = Math.min(maxLength, end - offset);
    if (s < e) {
      result.push([s, e]);
    }
  }
  return result;
}

export function intersectRanges(ranges, start, end) {
  return shiftAndClampRanges(ranges, start, end - start);
}

const wsRe = /\s/;

export function remapRangesAfterWhitespaceCollapse(trimmedText, ranges) {
  if (!trimmedText || !ranges || ranges.length === 0) {
    return [];
  }

  const len = trimmedText.length;
  const result = [];
  let inIdx = 0;
  let outIdx = 0;
  let inWhitespace = false;

  const advanceTo = (pos, isEnd) => {
    while (inIdx < pos) {
      if (wsRe.test(trimmedText[inIdx])) {
        if (!inWhitespace) {
          inWhitespace = true;
          outIdx += 1;
        }
      } else {
        inWhitespace = false;
        outIdx += 1;
      }
      inIdx += 1;
    }
    // For a range start inside a whitespace run, point at the collapsed space start.
    if (!isEnd && inWhitespace && inIdx < len && wsRe.test(trimmedText[inIdx])) {
      return outIdx - 1;
    }
    return outIdx;
  };

  for (const [rawStart, rawEnd] of ranges) {
    const start = Math.max(0, rawStart);
    const end = Math.min(len, rawEnd);
    if (start >= end) {
      continue;
    }
    const outStart = advanceTo(start, false);
    const outEnd = advanceTo(end, true);
    if (outStart >= outEnd) {
      continue;
    }
    const last = result.at(-1);
    if (last && outStart <= last[1]) {
      last[1] = Math.max(last[1], outEnd);
    } else {
      result.push([outStart, outEnd]);
    }
  }

  return result;
}
