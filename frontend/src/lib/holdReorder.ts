import { useEffect, useRef, useState } from 'react';

// HOLD TO REORDER, as a reusable hook.
//
// Touch: press and HOLD an item for a moment, it lifts, drag it to its new spot. A quick
// tap still taps, and a swipe still scrolls, because the drag only starts after the hold.
// Mouse: the drag starts once the item is pulled a few pixels.
//
// Items are matched by data attributes, so the hit area (`target`) can be bigger than the
// handle (`handle`): a room is dragged by its header but can be dropped over its whole
// section. `group` keeps lists apart, so a photo can only move inside its own room.
const HOLD_MS = 350;
const MOVE_CANCEL_PX = 8;

export interface ReorderGhost { id: string; x: number; y: number; offX: number; offY: number; w: number; h: number }

export function useHoldReorder({ group, ids, onChange, onCommit, disabled }: {
  group: string;
  ids: string[];
  onChange: (next: string[]) => void;              // live, while dragging
  onCommit: (finalIds: string[], before: string[]) => void;  // once, on drop, if moved
  disabled?: boolean;
}) {
  const [ghost, setGhost] = useState<ReorderGhost | null>(null);
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const before = useRef<string[]>([]);
  const press = useRef<{ id: string; x: number; y: number; type: string; el: HTMLElement; timer: number | null } | null>(null);
  const justDragged = useRef(false);

  function begin(id: string, x: number, y: number, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    before.current = idsRef.current.slice();
    justDragged.current = true;
    try { navigator.vibrate?.(15); } catch { /* not supported */ }
    setGhost({ id, x, y, offX: x - r.left, offY: y - r.top, w: r.width, h: r.height });
  }

  function cancel() {
    if (press.current?.timer) window.clearTimeout(press.current.timer);
    press.current = null;
  }

  useEffect(() => {
    if (!ghost) return;
    const move = (x: number, y: number) => {
      setGhost(g => (g ? { ...g, x, y } : g));
      const hit = (document.elementFromPoint(x, y) as HTMLElement | null)
        ?.closest(`[data-reorder-group="${CSS.escape(group)}"]`) as HTMLElement | null;
      const overId = hit?.dataset.reorderId;
      if (!overId || overId === ghost.id) return;
      const list = idsRef.current;
      const from = list.indexOf(ghost.id), to = list.indexOf(overId);
      if (from < 0 || to < 0 || from === to) return;
      const next = list.slice();
      next.splice(from, 1);
      next.splice(to, 0, ghost.id);
      idsRef.current = next;
      onChange(next);
    };
    const onMove = (e: PointerEvent) => move(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => { e.preventDefault(); const t = e.touches[0]; if (t) move(t.clientX, t.clientY); };
    // pointerup and touchend both fire for one lift, so finish once. pointercancel is not
    // an end: iOS can send it mid-drag even though nothing is scrolling.
    let ended = false;
    const onUp = () => {
      if (ended) return; ended = true;
      setGhost(null); press.current = null;
      const finalIds = idsRef.current;
      if (finalIds.join() !== before.current.join()) onCommit(finalIds, before.current);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('touchend', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('touchend', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ghost?.id]);

  // Spread on the element the tech presses and holds.
  function handle(id: string) {
    return {
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
        justDragged.current = false;
        const el = (e.currentTarget.closest(`[data-reorder-id]`) as HTMLElement | null) ?? e.currentTarget;
        const p = { id, x: e.clientX, y: e.clientY, type: e.pointerType, el, timer: null as number | null };
        if (e.pointerType !== 'mouse') p.timer = window.setTimeout(() => { if (press.current === p) begin(id, p.x, p.y, el); }, HOLD_MS);
        press.current = p;
      },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        const p = press.current;
        if (!p || ghost) return;
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= MOVE_CANCEL_PX) return;
        if (p.type === 'mouse') { begin(p.id, p.x, p.y, p.el); return; }
        cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      style: { WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' } as React.CSSProperties
    };
  }

  // Spread on the element that counts as "over this item" while dragging.
  function target(id: string) {
    return { 'data-reorder-group': group, 'data-reorder-id': id };
  }

  // True right after a drag, so the tap that ends a drag does not also open the item.
  function consumeDrag(): boolean {
    if (justDragged.current) { justDragged.current = false; return true; }
    return false;
  }

  return { ghost, handle, target, consumeDrag };
}
