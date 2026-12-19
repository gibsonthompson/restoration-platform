import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Plus, Droplets, ChevronRight, DoorClosed, Map, GripVertical } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useOrg } from '../context/OrgContext';
import { SubHeader } from '../components/SubHeader';
import { signedUrl } from '../lib/storage';
import { FloorPlanEditor } from '../features/floorplan/FloorPlanEditor';
import type { Room, Structure } from '../types/models';


// CEILING HEIGHT IS NOT SET HERE.
//
// It is a MEASUREMENT, and it belongs where the tech is measuring: inside the sketch.
// Having it on the structure page, the room page and the sketch was three doors into one
// number, and three doors into one number is how the three of them end up disagreeing.
// The sketch editor writes resto_rooms.height_ft and that is the only source.

// HOLD TO REORDER
//
// Rooms are ordered by resto_rooms.sort_order, and that order is used everywhere: this list,
// the report, the measurement sheet, Hydro and the claim photos. So dragging a room here
// reorders it on every document too.
//
// On a phone the tech presses and HOLDS a room for a moment, it lifts, and they drag it to
// its new spot. A quick tap still opens the room, and a swipe still scrolls the page,
// because the drag only starts after the hold. With a mouse it starts as soon as the room is
// pulled a few pixels.
const HOLD_MS = 350;
const MOVE_CANCEL_PX = 8;

interface DragState {
  id: string; name: string;
  x: number; y: number;         // pointer position
  offX: number; offY: number;   // where on the card it was grabbed
  w: number; h: number;         // card size, so the lifted copy matches
}

export default function StructureDetail() {
  const { claimId, structureId } = useParams();
  const nav = useNavigate();
  const { activeOrg } = useOrg();
  const [structure, setStructure] = useState<Structure | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [adding, setAdding] = useState(false);
  // Cover thumbnail per room: the FIRST photo of that room, the one that reached the upload
  // first, so the tile shows the room as the tech first saw it and never jumps around as
  // more photos are added.
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [showFloorPlan, setShowFloorPlan] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const roomsRef = useRef<Room[]>([]);
  const before = useRef<Room[]>([]);
  const press = useRef<{ id: string; x: number; y: number; type: string; el: HTMLElement; timer: number | null } | null>(null);
  const dragged = useRef(false);   // swallow the click that ends a drag
  useEffect(() => { roomsRef.current = rooms; }, [rooms]);

  async function load() {
    if (!structureId) return;
    const { data: s } = await supabase.from('resto_structures').select('*').eq('id', structureId).single();
    setStructure(s as Structure);
    const { data: r } = await supabase.from('resto_rooms').select('*')
      .eq('structure_id', structureId).order('sort_order');
    const list = (r as Room[]) ?? [];
    setRooms(list);
    void loadThumbs(list.map(x => x.id));
  }

  async function loadThumbs(ids: string[]) {
    if (!ids.length) { setThumbs({}); return; }
    // Oldest first: captured_at is stamped as each photo lands, in the order taken or picked,
    // so the first row per room is the first photo. created_at breaks any tie.
    const { data } = await supabase.from('resto_media').select('room_id, storage_path, captured_at, created_at')
      .in('room_id', ids).eq('type', 'photo')
      .order('captured_at', { ascending: true }).order('created_at', { ascending: true });
    const first: Record<string, string> = {};
    ((data as { room_id: string; storage_path: string }[]) ?? []).forEach(m => { if (!first[m.room_id]) first[m.room_id] = m.storage_path; });
    const entries = await Promise.all(Object.entries(first).map(async ([rid, path]) => [rid, await signedUrl(path)] as const));
    setThumbs(Object.fromEntries(entries.filter(([, u]) => u)) as Record<string, string>);
  }
  useEffect(() => { void load(); }, [structureId]);

  // One tap adds the room. It gets the next free "Room N" name and opens straight into the
  // room with the name box ready to type over, so naming it is the first thing the tech does
  // there, and skipping it still leaves a usable room.
  async function createRoom() {
    if (!activeOrg || !structureId || adding) return;
    setAdding(true);
    try {
      const taken = new Set(rooms.map(r => r.name.trim().toLowerCase()));
      let n = rooms.length + 1;
      while (taken.has(`room ${n}`)) n++;
      // After the last room, whatever numbers reordering or the floor plan left behind.
      const nextSort = rooms.reduce((m, r) => Math.max(m, r.sort_order ?? 0), -1) + 1;
      const { data, error } = await supabase.from('resto_rooms').insert({
        org_id: activeOrg.id, structure_id: structureId, name: `Room ${n}`, sort_order: nextSort
      }).select('id').single();
      if (error || !data) throw error ?? new Error('no room returned');
      nav(`/claims/${claimId}/structures/${structureId}/rooms/${(data as any).id}`, { state: { rename: true } });
    } catch (e: any) {
      alert('Could not add the room: ' + (e?.message ?? 'unknown error'));
      setAdding(false);
    }
  }

  // ----- drag to reorder -----
  function beginDrag(id: string, x: number, y: number, el: HTMLElement) {
    const rect = el.getBoundingClientRect();
    const room = roomsRef.current.find(r => r.id === id);
    if (!room) return;
    before.current = roomsRef.current;
    dragged.current = true;
    try { navigator.vibrate?.(15); } catch { /* not supported */ }
    setDrag({ id, name: room.name, x, y, offX: x - rect.left, offY: y - rect.top, w: rect.width, h: rect.height });
  }

  function onPointerDown(e: React.PointerEvent<HTMLElement>, id: string) {
    if (savingOrder || (e.pointerType === 'mouse' && e.button !== 0)) return;
    dragged.current = false;
    const el = e.currentTarget;
    const p = { id, x: e.clientX, y: e.clientY, type: e.pointerType, el, timer: null as number | null };
    if (e.pointerType !== 'mouse') {
      p.timer = window.setTimeout(() => { if (press.current === p) beginDrag(id, p.x, p.y, el); }, HOLD_MS);
    }
    press.current = p;
  }

  // Before the drag starts: a mouse that moves starts it; a finger that moves is a scroll,
  // so the hold is cancelled.
  function onPointerMove(e: React.PointerEvent<HTMLElement>) {
    const p = press.current;
    if (!p || drag) return;
    const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_CANCEL_PX;
    if (!moved) return;
    if (p.type === 'mouse') { beginDrag(p.id, p.x, p.y, p.el); return; }
    if (p.timer) window.clearTimeout(p.timer);
    press.current = null;
  }

  function cancelPress() {
    const p = press.current;
    if (p?.timer) window.clearTimeout(p.timer);
    press.current = null;
  }

  // While dragging, follow the pointer on the whole page, move the room into the slot under
  // it, and block the page from scrolling under the finger.
  useEffect(() => {
    if (!drag) return;
    const move = (x: number, y: number) => {
      setDrag(d => (d ? { ...d, x, y } : d));
      const hit = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest('[data-room-id]') as HTMLElement | null;
      const overId = hit?.dataset.roomId;
      if (!overId || overId === drag.id) return;
      setRooms(list => {
        const from = list.findIndex(r => r.id === drag.id);
        const to = list.findIndex(r => r.id === overId);
        if (from < 0 || to < 0 || from === to) return list;
        const next = list.slice();
        const [m] = next.splice(from, 1);
        next.splice(to, 0, m);
        return next;
      });
    };
    const onMove = (e: PointerEvent) => move(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => { e.preventDefault(); const t = e.touches[0]; if (t) move(t.clientX, t.clientY); };
    // pointerup and touchend both fire for one finger lift, so finish only once. pointercancel
    // is NOT an end: iOS can send it mid-drag even though the page is not scrolling.
    let ended = false;
    const onUp = () => { if (ended) return; ended = true; setDrag(null); press.current = null; void saveOrder(); };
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
  }, [drag?.id]);

  // Write the new order. Only rooms whose position changed are updated. If any write fails
  // the list snaps back to the saved order and says so, so it never shows an order that
  // the documents will not use.
  async function saveOrder() {
    const list = roomsRef.current;
    const changed = list.map((r, i) => ({ r, i })).filter(({ r, i }) => r.sort_order !== i);
    if (!changed.length) return;
    setSavingOrder(true);
    try {
      const results = await Promise.all(changed.map(({ r, i }) =>
        supabase.from('resto_rooms').update({ sort_order: i }).eq('id', r.id)));
      const bad = results.find(x => x.error);
      if (bad?.error) throw bad.error;
      setRooms(list.map((r, i) => ({ ...r, sort_order: i })));
    } catch (e: any) {
      setRooms(before.current);
      alert('Could not save the room order: ' + (e?.message ?? 'unknown error'));
    } finally {
      setSavingOrder(false);
    }
  }

  function openRoom(id: string) {
    if (dragged.current) { dragged.current = false; return; }
    nav(`/claims/${claimId}/structures/${structureId}/rooms/${id}`);
  }

  if (!structure) return <div className="p-4 text-gray-400">Loading...</div>;

  if (showFloorPlan) return (
    <FloorPlanEditor
      structureId={structureId!} structureName={structure.name}
      claimId={claimId!} orgId={activeOrg!.id}
      onClose={() => setShowFloorPlan(false)} />
  );

  return (
    <div>
      <SubHeader title={structure.name} subtitle="Rooms" />
      <div className="p-4 space-y-3">
        {/* Structure-level tools, compact and side by side so the rooms start higher up. */}
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setShowFloorPlan(true)}
                  className="bg-white rounded-2xl shadow-soft px-3 py-2.5 flex items-center gap-2.5 active:scale-[.98] transition text-left">
            <span className="w-8 h-8 rounded-lg bg-sky-soft text-sky-deep flex items-center justify-center shrink-0"><Map size={16} /></span>
            <span className="min-w-0">
              <span className="block font-bold text-[13px] leading-tight">Floor Plan</span>
              <span className="block text-[11px] text-gray-400 leading-tight truncate">Building layout</span>
            </span>
          </button>
          <Link to={`/claims/${claimId}/structures/${structureId}/hydro`}
                className="bg-white rounded-2xl shadow-soft px-3 py-2.5 flex items-center gap-2.5 active:scale-[.98] transition">
            <span className="w-8 h-8 rounded-lg bg-aqua-soft text-aqua-deep flex items-center justify-center shrink-0"><Droplets size={16} /></span>
            <span className="min-w-0">
              <span className="block font-bold text-[13px] leading-tight">Hydro Setup</span>
              <span className="block text-[11px] text-gray-400 leading-tight truncate">Chambers, readings</span>
            </span>
          </Link>
        </div>

        <button onClick={() => void createRoom()} disabled={adding} className="btn-primary w-full py-3 disabled:opacity-60">
          <Plus size={18} /> {adding ? 'Adding Room...' : 'Add Room'}
        </button>

        <div className="flex items-center justify-between px-1 pt-1">
          <span className="text-[12px] font-bold text-gray-400 uppercase tracking-wider">
            {rooms.length} {rooms.length === 1 ? 'Room' : 'Rooms'}
          </span>
          {rooms.length > 1 && (
            <span className="text-[11px] font-semibold text-gray-400">
              {savingOrder ? 'Saving Order...' : 'Hold A Room To Reorder'}
            </span>
          )}
        </div>

        {rooms.length === 0 && (
          <p className="text-gray-400 text-sm px-1">No rooms yet. Add the rooms you're documenting in this structure.</p>
        )}

        <div className="grid grid-cols-2 gap-3">
          {rooms.map((r, i) => {
            const isDragging = drag?.id === r.id;
            // An odd room out on the last row spans the full width, so no row has one alone.
            const lone = rooms.length % 2 === 1 && i === rooms.length - 1;
            return (
              <div key={r.id} data-room-id={r.id} role="link" tabIndex={0}
                   onClick={() => openRoom(r.id)}
                   onKeyDown={e => { if (e.key === 'Enter') openRoom(r.id); }}
                   onPointerDown={e => onPointerDown(e, r.id)}
                   onPointerMove={onPointerMove}
                   onPointerUp={cancelPress}
                   onPointerCancel={cancelPress}
                   onContextMenu={e => e.preventDefault()}
                   style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' } as React.CSSProperties}
                   className={`card !p-2.5 flex items-center gap-2.5 select-none cursor-pointer transition ${lone ? 'col-span-2' : ''}
                     ${isDragging ? 'opacity-30 ring-2 ring-sky/40 shadow-none' : 'active:scale-[.99]'}`}>
                {thumbs[r.id]
                  ? <img src={thumbs[r.id]} alt="" draggable={false} className="w-14 h-14 rounded-xl object-cover shrink-0 bg-gray-100 pointer-events-none" />
                  : <span className="w-14 h-14 rounded-xl bg-sky-soft text-sky-deep flex items-center justify-center shrink-0"><DoorClosed size={20} /></span>}
                <span className="flex-1 min-w-0 font-bold text-[14px] leading-tight line-clamp-2 break-words">{r.name}</span>
                {rooms.length > 1 && <GripVertical size={16} className="text-gray-300 shrink-0" />}
              </div>
            );
          })}
        </div>

        {/* The lifted room that follows the finger while dragging. */}
        {drag && createPortal(
          <div className="fixed z-[90] pointer-events-none"
               style={{ left: drag.x - drag.offX, top: drag.y - drag.offY, width: drag.w, height: drag.h }}>
            <div className="card !p-2.5 h-full flex items-center gap-2.5 shadow-xl ring-2 ring-sky scale-[1.04] rotate-[1.5deg]">
              {thumbs[drag.id]
                ? <img src={thumbs[drag.id]} alt="" className="w-14 h-14 rounded-xl object-cover shrink-0" />
                : <span className="w-14 h-14 rounded-xl bg-sky-soft text-sky-deep flex items-center justify-center shrink-0"><DoorClosed size={20} /></span>}
              <span className="flex-1 min-w-0 font-bold text-[14px] leading-tight line-clamp-2 text-navy">{drag.name}</span>
            </div>
          </div>,
          document.body
        )}
      </div>

    </div>
  );
}