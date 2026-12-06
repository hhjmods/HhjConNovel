import { storyGuide } from './story-slot-mode.js?v=20261206-1';
import { edgeScrollDelta } from './story/story-dnd-geometry.js?v=20260914-1';

// A mouse gesture stays in this tab. Other input and collection sorting keep native DnD.
function sourceFor(target) {
  const card = target.closest('#conGrid:not(.collection-order-editing) .con-card:not(.missing)');
  if (card) return { node: card, kind: 'library' };
  const button = target.closest('.story-create-drag-source[data-create-text]:not(:disabled)');
  if (button) return { node: button, kind: 'create' };
  if (target.closest('.story-tools, .story-con-after-break-control')) return null;
  const node = target.closest('#storyList .story-con, #storyList .story-drag-handle');
  return node ? { node, kind: 'move' } : null;
}

function selectSource(drag, commands) {
  if (drag.kind === 'create') return;
  const library = drag.kind === 'library';
  const row = library ? drag.node : drag.node.closest('.story-item');
  const key = library ? 'conId' : 'storyId';
  const selected = row.classList.contains('selected');
  const rows = selected ? [...row.parentElement.querySelectorAll(':scope > .selected')] : [row];
  drag.ids = rows.map(item => item.dataset[key]).filter(Boolean);
  if (!selected) {
    const select = library ? commands.setSelection : commands.setStorySelection;
    select(drag.ids, row.dataset[key]);
  }
}

export function installStoryMouseDrag(list, commands) {
  let drag = null;
  let pendingRender = null;
  let suppressClick = false;
  const body = document.body;
  const badge = document.createElement('div');
  badge.className = 'story-mouse-badge';
  badge.setAttribute('aria-hidden', 'true');

  function highlight(node) {
    if (node === drag.highlight) return;
    drag.highlight?.classList.remove('drop-target', 'collection-drop-blocked');
    drag.highlight = node;
    node?.classList.add(node.matches('.collection-folder-row') ? 'collection-drop-blocked' : 'drop-target');
  }

  function destination(x, y) {
    const target = document.elementFromPoint(x, y);
    if (list.contains(target)) {
      highlight(null);
      const row = target.closest('.story-item');
      if (drag.kind === 'move' && row && drag.ids.includes(row.dataset.storyId)) {
        storyGuide.hide();
        return null;
      }
      storyGuide.show({ target, clientX: x, clientY: y });
      return { beforeId: list.dataset.storyDropBeforeId || null };
    }
    storyGuide.hide();
    const group = drag.kind === 'library'
      ? target?.closest('#collectionList .collection-row, #collectionList .collection-folder-row, .collection-tab')
      : null;
    highlight(group);
    return group?.dataset.collectionId ? { collectionId: group.dataset.collectionId } : null;
  }

  function frame() {
    const { x, y } = drag;
    // Refresh the boundary once per frame, including while the list scrolls under the pointer.
    if (drag.dirty) {
      drag.dirty = false;
      const allowed = !!destination(x, y);
      body.classList.toggle('story-mouse-blocked', !allowed);
      badge.style.transform = `translate(${x + 12}px, ${y + 14}px)`;
    }
    const scroller = drag.highlight?.closest('#collectionList') || list;
    const delta = edgeScrollDelta(x, y, scroller.getBoundingClientRect());
    if (delta) scroller.scrollTop += delta;
    if (document.scrollingElement.scrollHeight > innerHeight && (y < 24 || y > innerHeight - 24)) {
      window.scrollBy(0, y < 24 ? -12 : 12);
    }
    drag.frame = requestAnimationFrame(frame);
  }

  function finish() {
    if (!drag) return;
    const { node, pointerId, active } = drag;
    node.classList.remove('story-mouse-source');
    if (active) {
      cancelAnimationFrame(drag.frame);
      highlight(null);
      storyGuide.finish();
      badge.remove();
      body.classList.remove('story-mouse-drag', 'story-mouse-blocked');
    }
    drag = null;
    if (body.hasPointerCapture(pointerId)) body.releasePointerCapture(pointerId);
    if (pendingRender) {
      const render = pendingRender;
      pendingRender = null;
      render();
    }
  }

  document.addEventListener('pointerdown', event => {
    finish();
    suppressClick = false;
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const source = sourceFor(event.target);
    if (!source) return;
    drag = { ...source, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    source.node.classList.add('story-mouse-source');
  }, true);

  // Cancel before native drag listeners can arm a second session for this press.
  window.addEventListener('dragstart', event => {
    if (!drag || !drag.node.contains(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  document.addEventListener('pointermove', event => {
    if (drag?.pointerId !== event.pointerId) return;
    if (!(event.buttons & 1)) return finish();
    const { clientX: x, clientY: y } = event;
    if (!drag.active) {
      if (Math.hypot(drag.x - x, drag.y - y) < 5) return;
      if (!drag.node.isConnected) return finish();
      body.setPointerCapture(event.pointerId);
      drag.active = true;
      suppressClick = true;
      selectSource(drag, commands);
      storyGuide.start({ target: drag.node });
      body.classList.add('story-mouse-drag');
      badge.textContent = drag.kind === 'create' ? drag.node.textContent
        : drag.kind === 'library' ? `콘 ${drag.ids.length}개` : `블록 ${drag.ids.length}개`;
      body.append(badge);
      drag.frame = requestAnimationFrame(frame);
    }
    drag.x = x;
    drag.y = y;
    drag.dirty = true;
  }, true);

  document.addEventListener('scroll', () => { if (drag) drag.dirty = true; }, true);
  document.addEventListener('pointerup', async event => {
    if (drag?.pointerId !== event.pointerId) return;
    const { kind, ids, node } = drag;
    const dest = drag.active && event.button === 0 && destination(event.clientX, event.clientY);
    finish();
    if (!dest) return;
    try {
      if (dest.collectionId) await commands.addIdsToCollection(dest.collectionId, ids);
      else if (kind === 'library') await commands.addConBlocks(ids, dest.beforeId);
      else if (kind === 'move') await commands.moveStoryItemsBefore(ids, dest.beforeId);
      else await commands.insertStoryTextBlock(node.dataset.createText, dest.beforeId);
    } catch (error) {
      console.error(error);
      commands.showToast('드래그한 항목을 저장하지 못했습니다.', 3000);
    }
  }, true);

  // A release back on the source must not also click the toolbar or select a card.
  for (const type of ['click', 'dblclick']) {
    document.addEventListener(type, event => {
      if (!suppressClick || !event.detail) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  }
  for (const type of ['pointercancel', 'lostpointercapture']) {
    document.addEventListener(type, event => {
      if (drag?.pointerId === event.pointerId) finish();
    }, true);
  }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') finish();
  }, true);
  window.addEventListener('blur', finish);
  window.addEventListener('pagehide', finish);
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); });

  return render => {
    if (!drag) return false;
    pendingRender = render;
    return true;
  };
}
