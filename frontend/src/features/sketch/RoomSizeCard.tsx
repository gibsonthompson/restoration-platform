import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ruler, Pencil, PenTool, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatFeetInches } from '../../lib/feetInches';
import { FeetInchesInput } from '../../components/FeetInchesInput';
import { RoomSizeSheet } from './RoomSizeSheet';
import { normalizeScene, roomDimensions, roomBBoxFt, roomOutlinePoly, uid, UNITS_PER_FT, SCENE_SIZE, type Scene, type Pt } from './sketchModel';
import { outlineBBox, isAxisRect, scaleScene } from '../floorplan/FloorPlanEditor';

// ROOM SIZE, RIGHT ON THE ROOM PAGE
//
// The numbers a tech actually needs (floor SF, wall SF, perimeter, ceiling) used to live
// only inside the sketch editor. This card shows them at the top of the room and lets the
// size be typed here.
//
// ONE SOURCE OF TRUTH. Typing a size here does not store a separate pair of numbers. It
// writes the room's sketch, the same outline the editor and the floor plan draw, and the
// measurement sheet, report and Xactimate export read. No sketch yet: it creates one as a
// rectangle. A rectangle: it is resized, with everything inside it moved along (same rule
// as the floor plan). Any other shape: it sends them to the sketch, because forcing an
// L-shaped room into a width and length would change walls nobody measured.
//
// Ceiling height writes resto_rooms.height_ft, the single column every document and the
// sketch editor already read. It is the same number, reachable from one more place.

interface SketchRow { id: string; canvas_json: any }

export function RoomSizeCard({ roomId, orgId, structureId, heightFt, onOpenSketch, onCeilingSaved }: {
  roomId: string;
  orgId: string;
  structureId?: string;
  heightFt: number | null | undefined;
  onOpenSketch: () => void;
  onCeilingSaved: (ft: number) => void;
}) {
  const [sketch, setSketch] = useState<SketchRow | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [defaultCeiling, setDefaultCeiling] = useState<number | null>(null);
  const [sizeOpen, setSizeOpen] = useState(false);
  const [ceilOpen, setCeilOpen] = useState(false);
  const [ceilDraft, setCeilDraft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  // The room's sketch is its LATEST one, the same rule the floor plan uses.
  async function load() {
    const { data } = await supabase.from('resto_sketches').select('id, canvas_json')
      .eq('room_id', roomId).order('created_at', { ascending: false }).limit(1);
    setSketch(((data as SketchRow[]) ?? [])[0] ?? null);
    setLoaded(true);
  }
  useEffect(() => { void load(); }, [roomId]);

  // The structure's fallback ceiling, used only when this room has none of its own.
  useEffect(() => {
    if (!structureId) return;
    supabase.from('resto_structures').select('default_ceiling_height_ft').eq('id', structureId).maybeSingle()
      .then(({ data }) => { const v = Number((data as any)?.default_ceiling_height_ft); setDefaultCeiling(v > 0 ? v : null); });
  }, [structureId]);

  const scene: Scene = normalizeScene(sketch?.canvas_json ?? null);
  const ceiling = Number(heightFt) > 0 ? Number(heightFt) : defaultCeiling;
  const outline = roomOutlinePoly(scene);
  const d = roomDimensions(scene, ceiling);
  const bb = roomBBoxFt(scene);
  const hasOutline = !!outline && d.F > 0;
  const isRect = !!outline && isAxisRect(outline.points);

  function editSize() {
    if (hasOutline && !isRect) {
      alert('This room is not a rectangle, so it cannot be set to one width and length without changing walls that were drawn. Opening the sketch, where each wall can be typed.');
      onOpenSketch();
      return;
    }
    setSizeOpen(true);
  }

  async function applySize(widthFt: number, lengthFt: number) {
    const W = widthFt * UNITS_PER_FT, H = lengthFt * UNITS_PER_FT;
    let next: Scene;
    if (!hasOutline) {
      const x0 = (SCENE_SIZE - W) / 2, y0 = (SCENE_SIZE - H) / 2;
      const pts: Pt[] = [[x0, y0], [x0 + W, y0], [x0 + W, y0 + H], [x0, y0 + H]];
      next = { ...scene, walls: [...(scene.walls ?? []), { id: uid(), points: pts }] };
    } else {
      const box = outlineBBox(scene);
      if (!box || box.w < 1 || box.h < 1) return;
      next = scaleScene(scene, box.x0, box.y0, W / box.w, H / box.h);
    }
    setBusy(true);
    try {
      if (sketch?.id) {
        const { error } = await supabase.from('resto_sketches').update({ canvas_json: next as any }).eq('id', sketch.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('resto_sketches')
          .insert({ org_id: orgId, room_id: roomId, type: 'moisture_map', canvas_json: next as any });
        if (error) throw error;
      }
      // Keep the room's own width / length in step with the sketch, as the editor does.
      const nb = roomBBoxFt(next);
      const { error: rErr } = await supabase.from('resto_rooms')
        .update({ width_ft: nb.widthFt || widthFt, length_ft: nb.lengthFt || lengthFt }).eq('id', roomId);
      if (rErr) throw rErr;
      setSizeOpen(false);
      await load();
    } catch (e: any) {
      alert('Could not save the room size: ' + (e?.message ?? 'unknown error'));
    } finally { setBusy(false); }
  }

  async function saveCeiling() {
    if (!ceilDraft || ceilDraft <= 0) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('resto_rooms').update({ height_ft: ceilDraft }).eq('id', roomId);
      if (error) throw error;
      onCeilingSaved(ceilDraft);
      setCeilOpen(false);
    } catch (e: any) {
      alert('Could not save the ceiling height: ' + (e?.message ?? 'unknown error'));
    } finally { setBusy(false); }
  }

  if (!loaded) return null;

  const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });

  return (
    <div className="bg-white rounded-2xl p-3.5 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-aqua-soft text-aqua-deep flex items-center justify-center shrink-0"><Ruler size={14} /></span>
          <span className="text-[11px] font-bold uppercase tracking-wide text-gray-400">Room Size</span>
          {hasOutline && bb.widthFt > 0 && (
            <span className="text-[13px] font-bold text-navy truncate">{formatFeetInches(bb.widthFt)} x {formatFeetInches(bb.lengthFt)}</span>
          )}
        </div>
        {hasOutline && (
          <button onClick={editSize} className="shrink-0 h-8 px-2.5 rounded-lg bg-sky-soft text-sky-deep text-[12px] font-semibold flex items-center gap-1">
            <Pencil size={13} /> Edit Size
          </button>
        )}
      </div>

      {hasOutline ? (
        <>
          <div className="grid grid-cols-4 gap-1.5 mt-2.5">
            <div className="rounded-xl bg-sky-soft px-2 py-1.5 text-center">
              <div className="text-[14px] font-bold text-sky-deep leading-tight">{fmt(d.F)}</div>
              <div className="text-[10px] font-semibold text-sky-deep/70">Floor SF</div>
            </div>
            <div className="rounded-xl bg-aqua-soft px-2 py-1.5 text-center">
              <div className="text-[14px] font-bold text-aqua-deep leading-tight">{fmt(d.grossWallSF)}</div>
              <div className="text-[10px] font-semibold text-aqua-deep/70">Wall SF</div>
            </div>
            <div className="rounded-xl bg-amber-50 px-2 py-1.5 text-center">
              <div className="text-[14px] font-bold text-amber-700 leading-tight">{fmt(d.PF)}</div>
              <div className="text-[10px] font-semibold text-amber-700/70">Perimeter LF</div>
            </div>
            <button onClick={() => { setCeilDraft(ceiling); setCeilOpen(true); }}
                    className={`rounded-xl px-2 py-1.5 text-center active:scale-95 transition ${d.assumedCeiling ? 'bg-red-50 ring-1 ring-red-200' : 'bg-gray-100'}`}>
              <div className={`text-[14px] font-bold leading-tight ${d.assumedCeiling ? 'text-red-600' : 'text-navy'}`}>{formatFeetInches(d.SH)}</div>
              <div className={`text-[10px] font-semibold ${d.assumedCeiling ? 'text-red-600/80' : 'text-gray-500'}`}>{d.assumedCeiling ? 'Set Ceiling' : 'Ceiling'}</div>
            </button>
          </div>
          {d.openings.length > 0 && (
            <p className="text-[11px] text-gray-400 mt-2">Wall SF is the full wall, as on the report. With {d.openings.length} opening{d.openings.length === 1 ? '' : 's'} taken out it is {fmt(d.W)} SF.</p>
          )}
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2 mt-2.5">
          <button onClick={() => setSizeOpen(true)} className="btn-primary py-2.5 text-[13px] justify-center">
            <Ruler size={15} /> Enter Size
          </button>
          <button onClick={onOpenSketch} className="btn-soft py-2.5 text-[13px] justify-center">
            <PenTool size={15} /> Draw It
          </button>
        </div>
      )}

      {sizeOpen && createPortal(
        <RoomSizeSheet
          title="Room Size"
          subtitle={hasOutline ? 'Type the new width and length. Everything already in the room moves with it.' : 'Type the two measurements and the room draws itself in its sketch. You can still drag the corners after.'}
          initialWidthFt={hasOutline ? bb.widthFt : null}
          initialLengthFt={hasOutline ? bb.lengthFt : null}
          onCancel={() => { if (!busy) setSizeOpen(false); }}
          onCreate={(w, l) => void applySize(w, l)} />,
        document.body
      )}

      {ceilOpen && createPortal(
        <div className="fixed inset-0 z-[75] flex items-start justify-center px-6" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 12vh)' }}>
          <div className="absolute inset-0 bg-navy/40" onClick={() => { if (!busy) setCeilOpen(false); }} />
          <div className="relative w-full max-w-sm bg-white rounded-2xl shadow-xl p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-display font-bold text-lg text-navy">Ceiling Height</div>
                <p className="text-[12px] text-gray-500 mt-0.5">Wall area is the perimeter times this, so it is on every drywall, paint and insulation line.</p>
              </div>
              <button onClick={() => setCeilOpen(false)} className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center shrink-0"><X size={17} /></button>
            </div>
            <div className="mt-3"><FeetInchesInput initialFt={ceiling} onChange={setCeilDraft} autoFocus /></div>
            <div className="flex gap-2 mt-4">
              <button onClick={() => setCeilOpen(false)} disabled={busy}
                className="flex-1 border border-gray-200 rounded-xl py-3 font-semibold text-gray-600 active:bg-gray-50 disabled:opacity-50">Cancel</button>
              <button onClick={() => void saveCeiling()} disabled={busy || !ceilDraft || ceilDraft <= 0}
                className="btn-primary flex-1 py-3 justify-center disabled:opacity-50">{busy ? 'Saving...' : 'Save'}</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
