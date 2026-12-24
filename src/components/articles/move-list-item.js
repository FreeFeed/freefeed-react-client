import { closeHistory } from '@milkdown/kit/prose/history';
import { NodeSelection } from '@milkdown/kit/prose/state';
import { StepMap } from '@milkdown/kit/prose/transform';

function findListItem(selection) {
  if (selection instanceof NodeSelection && selection.node.type.name === 'list_item') {
    const { $from } = selection;
    return {
      listDepth: $from.depth,
      index: $from.index($from.depth),
      itemPos: selection.from,
      itemNode: selection.node,
    };
  }

  const { $from, $to } = selection;
  for (let depth = $from.depth; depth >= 1; depth--) {
    const node = $from.node(depth);
    if (node.type.name !== 'list_item') continue;
    if ($to.pos > $from.end(depth)) return null;
    return {
      listDepth: depth - 1,
      index: $from.index(depth - 1),
      itemPos: $from.before(depth),
      itemNode: node,
    };
  }
  return null;
}

export function moveListItem(view, direction) {
  if (!view?.state || view.editable === false || (direction !== -1 && direction !== 1)) {
    return false;
  }

  const { state } = view;
  const { selection } = state;
  const found = findListItem(selection);
  if (!found) return false;

  const { listDepth, index, itemPos, itemNode } = found;
  const parent = selection.$from.node(listDepth);
  const targetIndex = index + direction;
  if (targetIndex < 0 || targetIndex >= parent.childCount) return false;

  const targetNode = parent.child(targetIndex);
  if (targetNode.type !== itemNode.type) return false;

  const rangeFrom = direction < 0 ? itemPos - targetNode.nodeSize : itemPos;
  const rangeTo =
    direction < 0 ? itemPos + itemNode.nodeSize : itemPos + itemNode.nodeSize + targetNode.nodeSize;
  const content = direction < 0 ? [itemNode, targetNode] : [targetNode, itemNode];
  const delta = direction * targetNode.nodeSize;

  // Close the preceding history group separately so the move stays generic for syncListOrderPlugin.
  view.dispatch(closeHistory(state.tr));
  const tr = view.state.tr.replaceWith(rangeFrom, rangeTo, content);
  tr.setSelection(selection.map(tr.doc, StepMap.offset(delta))).scrollIntoView();
  view.dispatch(tr);
  return true;
}
