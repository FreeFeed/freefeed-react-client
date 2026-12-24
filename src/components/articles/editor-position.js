import { editorViewCtx, parserCtx, serializerCtx } from '@milkdown/kit/core';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function makeMarker(a, b = '') {
  let marker = '\uE000\uE001';
  while (a.includes(marker) || b.includes(marker)) marker = `\uE000${marker}`;
  return marker;
}

function mapLineCol(serialized, markdown, index) {
  if (markdown.startsWith(serialized.slice(0, index))) return index;
  // Serializer may reformat lines (e.g. table padding); align by line and clamp column.
  let sStart = 0;
  let mStart = 0;
  let sNl;
  let mNl = markdown.indexOf('\n');
  while ((sNl = serialized.indexOf('\n', sStart)) !== -1 && sNl < index) {
    sStart = sNl + 1;
    if (mNl === -1) continue;
    mStart = mNl + 1;
    mNl = markdown.indexOf('\n', mStart);
  }
  return mStart + Math.min(index - sStart, (mNl === -1 ? markdown.length : mNl) - mStart);
}

export function toSourcePosition(ctx, markdown, pos) {
  let docSize = 0;
  try {
    const { state } = ctx.get(editorViewCtx);
    docSize = state.doc.content.size;
    const clamped = clamp(pos, 0, docSize);
    if (clamped === 0 || clamped === docSize) return clamped === 0 ? 0 : markdown.length;
    const marker = makeMarker(markdown, state.doc.textContent);
    const serialized = ctx.get(serializerCtx)(state.tr.insertText(marker, clamped).doc);
    const index = serialized.indexOf(marker);
    if (index !== -1) return mapLineCol(serialized, markdown, index);
  } catch {
    // Fall back to proportional mapping when probing fails.
  }
  return docSize > 0 ? Math.round((clamp(pos, 0, docSize) / docSize) * markdown.length) : 0;
}

export function toVisualPosition(ctx, markdown, offset) {
  const clamped = clamp(offset, 0, markdown.length);
  let doc = null;
  try {
    doc = ctx.get(editorViewCtx).state.doc;
    if (clamped === 0 || clamped === markdown.length) return clamped === 0 ? 0 : doc.content.size;
    const marker = makeMarker(markdown);
    const marked = `${markdown.slice(0, clamped)}${marker}${markdown.slice(clamped)}`;
    const parsed = ctx.get(parserCtx)(marked);
    let markerPos = null;
    parsed.descendants((node, nodePos) => {
      if (markerPos !== null || !node.isText) return markerPos === null;
      const index = node.text.indexOf(marker);
      if (index !== -1) markerPos = nodePos + index;
      return markerPos === null;
    });
    const pos = markerPos ?? doc.content.findDiffStart(parsed.content);
    if (pos !== null) return clamp(pos, 0, doc.content.size);
  } catch {
    if (!doc) return 0;
  }
  return markdown.length > 0 ? Math.round((clamped / markdown.length) * doc.content.size) : 0;
}
