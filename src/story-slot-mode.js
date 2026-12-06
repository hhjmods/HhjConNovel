import { nearestRectIndex, pointerIsAfterRect } from './story/story-dnd-geometry.js?v=20260914-1';

const storyList = document.getElementById('storyList');

export let storyGuide;

if (storyList) {
  let activeDragKind = null;
  let sourceRow = null;
  let movingStoryIds = new Set();
  let guide = null;
  let pointerX = null;
  let pointerY = null;

  function ensureGuide() {
    if (guide?.isConnected) return guide;
    guide = document.createElement('div');
    guide.className = 'story-drop-guide hidden';
    document.body.append(guide);
    return guide;
  }

  function isMovingRow(row) {
    return Boolean(row?.dataset?.storyId && movingStoryIds.has(row.dataset.storyId));
  }

  function previousStoryItem(node) {
    let current = node?.previousElementSibling || null;
    while (current) {
      if (current.classList.contains('story-item') && !isMovingRow(current)) return current;
      current = current.previousElementSibling;
    }
    return null;
  }

  function nextStoryItem(node) {
    let current = node?.nextElementSibling || null;
    while (current) {
      if (current.classList.contains('story-item') && !isMovingRow(current)) return current;
      current = current.nextElementSibling;
    }
    return null;
  }

  function dragKindFromTarget(target) {
    if (target?.closest?.('.story-create-drag-source')) return 'block';
    const storyItem = target?.closest?.('.story-item');
    if (storyItem?.classList.contains('story-con')) return 'con';
    if (storyItem?.classList.contains('story-text') || storyItem?.classList.contains('story-image-placeholder')) return 'block';
    if (target?.closest?.('.con-card')) return 'con';
    return null;
  }

  function captureMovingRows(row) {
    movingStoryIds = new Set();
    if (!row?.dataset.storyId) return;

    if (row.classList.contains('selected')) {
      storyList.querySelectorAll(':scope > .story-item.selected[data-story-id]').forEach(item => {
        movingStoryIds.add(item.dataset.storyId);
      });
      if (movingStoryIds.size) return;
    }

    movingStoryIds.add(row.dataset.storyId);
  }

  function logicalRows() {
    return [...storyList.querySelectorAll(':scope > .story-item')].filter(row => !isMovingRow(row));
  }

  function hideGuide() {
    delete storyList.dataset.storyDropBeforeId;
    if (!guide) return;
    guide.classList.add('hidden');
    guide.classList.remove('horizontal', 'vertical');
  }

  function clearLegacyHighlights() {
    storyList.querySelectorAll(':scope > .story-item.story-drag-target').forEach(row => row.classList.remove('story-drag-target'));
    storyList.querySelectorAll(':scope > .story-insert-slot.drop-target').forEach(slot => slot.classList.remove('drop-target'));
    storyList.querySelector(':scope > .story-tail-drop.drop-target')?.classList.remove('drop-target');
  }

  function showHorizontal(top) {
    const marker = ensureGuide();
    const rect = storyList.getBoundingClientRect();
    const visibleTop = Math.min(Math.max(top, rect.top + 3), rect.bottom - 3);
    marker.classList.remove('hidden', 'vertical');
    marker.classList.add('horizontal');
    marker.style.left = `${rect.left + 8}px`;
    marker.style.top = `${visibleTop - 3}px`;
    marker.style.width = `${Math.max(0, rect.width - 16)}px`;
    marker.style.height = '6px';
  }

  function showVerticalBefore(row) {
    const marker = ensureGuide();
    const rect = row.getBoundingClientRect();
    const listRect = storyList.getBoundingClientRect();
    const top = Math.max(rect.top, listRect.top);
    const bottom = Math.min(rect.bottom, listRect.bottom);
    if (bottom <= top) return hideGuide();
    marker.classList.remove('hidden', 'horizontal');
    marker.classList.add('vertical');
    marker.style.left = `${rect.left - 4}px`;
    marker.style.top = `${top}px`;
    marker.style.width = '8px';
    marker.style.height = `${bottom - top}px`;
  }

  function showVerticalAfter(row) {
    const marker = ensureGuide();
    const rect = row.getBoundingClientRect();
    const listRect = storyList.getBoundingClientRect();
    const top = Math.max(rect.top, listRect.top);
    const bottom = Math.min(rect.bottom, listRect.bottom);
    if (bottom <= top) return hideGuide();
    marker.classList.remove('hidden', 'horizontal');
    marker.classList.add('vertical');
    marker.style.left = `${rect.right - 4}px`;
    marker.style.top = `${top}px`;
    marker.style.width = '8px';
    marker.style.height = `${bottom - top}px`;
  }

  function nearestRow(clientX, clientY) {
    const rows = logicalRows();
    return rows[nearestRectIndex(rows.map(row => row.getBoundingClientRect()), clientX, clientY)] || null;
  }

  function isLowerTailPoint(clientY) {
    const last = logicalRows().at(-1);
    if (!last) return true;
    return clientY >= last.getBoundingClientRect().bottom;
  }

  function showBoundary(previous, next) {
    storyList.dataset.storyDropBeforeId = next?.dataset?.storyId || '';
    const previousIsCon = Boolean(previous?.classList.contains('story-con'));
    const nextIsCon = Boolean(next?.classList.contains('story-con'));

    if (previousIsCon && nextIsCon) {
      showVerticalBefore(next);
      return;
    }

    if (activeDragKind === 'con' && previousIsCon) {
      showVerticalAfter(previous);
      return;
    }

    if (activeDragKind === 'con' && nextIsCon) {
      showVerticalBefore(next);
      return;
    }

    if (next) {
      showHorizontal(next.getBoundingClientRect().top);
      return;
    }
    if (previous) {
      showHorizontal(previous.getBoundingClientRect().bottom);
      return;
    }
    hideGuide();
  }

  function showRowPointBoundary(row, clientX, clientY) {
    const axis = row.classList.contains('story-con') ? 'x' : 'y';
    if (pointerIsAfterRect(row.getBoundingClientRect(), axis, clientX, clientY)) {
      showBoundary(row, nextStoryItem(row));
    } else {
      showBoundary(previousStoryItem(row), row);
    }
  }

  function showBlankPointBoundary(event) {
    if (isLowerTailPoint(event.clientY)) {
      const rows = logicalRows();
      showBoundary(rows.at(-1) || null, null);
      return;
    }

    if (activeDragKind === 'con') {
      const sameLineCons = [...storyList.querySelectorAll(':scope > .story-con')]
        .filter(row => !isMovingRow(row))
        .filter(row => {
          const rect = row.getBoundingClientRect();
          return event.clientY >= rect.top - 4 && event.clientY <= rect.bottom + 4;
        });

      if (sameLineCons.length) {
        let nearest = sameLineCons[0];
        let distance = Infinity;
        for (const row of sameLineCons) {
          const rect = row.getBoundingClientRect();
          const center = rect.left + rect.width / 2;
          const current = Math.abs(event.clientX - center);
          if (current < distance) {
            distance = current;
            nearest = row;
          }
        }
        showRowPointBoundary(nearest, event.clientX, event.clientY);
        return;
      }
    }

    const row = nearestRow(event.clientX, event.clientY);
    if (!row) {
      hideGuide();
      return;
    }
    showRowPointBoundary(row, event.clientX, event.clientY);
  }

  function showGuideForEvent(event) {
    if (activeDragKind !== 'block' && activeDragKind !== 'con') return;
    pointerX = event.clientX;
    pointerY = event.clientY;

    const slot = event.target.closest('.story-insert-slot');
    if (slot) {
      showBoundary(previousStoryItem(slot), nextStoryItem(slot));
      return;
    }

    const tail = event.target.closest('.story-tail-drop');
    if (tail) {
      const rows = logicalRows();
      showBoundary(rows.at(-1) || null, null);
      return;
    }

    let row = event.target.closest('.story-item');
    if (isMovingRow(row)) {
      showBoundary(previousStoryItem(row), nextStoryItem(row));
      return;
    }

    if (!row && event.target === storyList) {
      showBlankPointBoundary(event);
      return;
    }

    if (!row) row = nearestRow(event.clientX, event.clientY);
    if (!row) {
      hideGuide();
      return;
    }

    showRowPointBoundary(row, event.clientX, event.clientY);
  }

  function startGuide(event) {
    const kind = dragKindFromTarget(event.target);
    if (!kind) return;
    if (activeDragKind) finishDrag();
    activeDragKind = kind;
    sourceRow = event.target?.closest?.('.story-item') || null;
    captureMovingRows(sourceRow);
    storyList.classList.add('story-guide-dragging');
    if (kind === 'con') storyList.classList.add('story-con-dragging');
    if (kind === 'block') {
      requestAnimationFrame(() => {
        if (activeDragKind === 'block') storyList.classList.add('story-block-dragging');
      });
    }
  }

  storyGuide = { start: startGuide, show: showGuideForEvent, hide: hideGuide, finish: finishDrag };
  document.addEventListener('dragstart', startGuide, true);

  document.addEventListener('dragover', event => {
    if (activeDragKind !== 'block' && activeDragKind !== 'con') return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (storyList.contains(event.target)) return;
    const rect = storyList.getBoundingClientRect();
    if (pointerX < rect.left || pointerX > rect.right || pointerY < rect.top || pointerY > rect.bottom) return;
    showBlankPointBoundary(event);
  }, true);

  storyList.addEventListener('scroll', () => {
    if (document.body.classList.contains('story-mouse-drag')) return;
    if ((activeDragKind === 'block' || activeDragKind === 'con') && pointerX != null && pointerY != null) {
      showBlankPointBoundary({ clientX: pointerX, clientY: pointerY });
    }
  });

  storyList.addEventListener('dragover', event => {
    if (activeDragKind !== 'block' && activeDragKind !== 'con') return;
    if (activeDragKind === 'block') storyList.classList.add('story-block-dragging');
    if (activeDragKind === 'con') storyList.classList.add('story-con-dragging');
    showGuideForEvent(event);
  }, true);

  storyList.addEventListener('dragover', () => {
    if (activeDragKind !== 'block' && activeDragKind !== 'con') return;
    clearLegacyHighlights();
  });

  function finishDrag() {
    hideGuide();
    clearLegacyHighlights();
    storyList.classList.remove('story-guide-dragging', 'story-block-dragging', 'story-con-dragging');
    activeDragKind = null;
    sourceRow = null;
    movingStoryIds = new Set();
    pointerX = null;
    pointerY = null;
  }

  document.addEventListener('dragend', finishDrag, true);
  // Native event dispatch can run microtasks before the target drop handler.
  document.addEventListener('drop', () => setTimeout(finishDrag, 0), true);
}
