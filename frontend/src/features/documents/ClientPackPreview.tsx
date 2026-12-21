import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, GripVertical, Loader2, FileText, Images, StickyNote, DoorClosed } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { BUCKET } from '../../lib/storage';
import { useHoldReorder } from '../../lib/holdReorder';

// PHOTOS & NOTES PREVIEW
//
// Before the homeowner pack is built, the tech sees it laid out the way the PDF will be:
// room by room, each room's photos, then its notes. Here they can:
//   - hold a room's header and drag it to change the room order, and
//   - hold a photo and drag it to change its place inside its room.
// Every move saves as it is dropped, so the order is still there next time.
//
// The order rules are the SAME ones the PDF uses (resto-client-pack.js on the server):
//   rooms:  structure order, then resto_rooms.sort_order (also what the structure page sets)
//   photos: resto_media.sort_order, then oldest first for photos never moved
// so what is on this screen is what prints.

interface StructureRow { id: string; name: string }
interface RoomRow { id: string; name: string; sort_order: number; structure_id: string }
interface PhotoRow { id: string; room_id: string | null; storage_path: string; caption: string | null; captured_at: string | null; sort_order: number | null }
interface NoteRow { id: string; room_id: string; body: string; created_at: string }

export function ClientPackPreview({ claimId, onClose, onGenerate }: {
  claimId: string;
  onClose: () => void;
  onGenerate: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [structures, setStructures] = useState<StructureRow[]>([]);
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [photos, setPhotos] = useState<PhotoRow[]>([]);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(0);

  useEffect(() => {
    (async () => {
      try {
        const { data: st } = await supabase.from('resto_structures').select('id, name').eq('claim_id', claimId).order('sort_order');
        const sts = (st as StructureRow[]) ?? [];
        const sIds = sts.map(s => s.id);
        const { data: rm } = sIds.length
          ? await supabase.from('resto_rooms').select('id, name, sort_order, structure_id').in('structure_id', sIds).order('sort_order')
          : { data: [] };
        const rms = (rm as RoomRow[]) ?? [];
        const { data: ph, error: pErr } = await supabase.from('resto_media')
          .select('id, room_id, storage_path, caption, captured_at, sort_order')
          .eq('claim_id', claimId).eq('type', 'photo')
          .order('sort_order', { ascending: true, nullsFirst: false })
          .order('captured_at', { ascending: true })
          .order('created_at', { ascending: true });
        if (pErr) throw pErr;
        const phs = (ph as PhotoRow[]) ?? [];
        const { data: nt } = rms.length
          ? await supabase.from('resto_notes').select('id, room_id, body, created_at').in('room_id', rms.map(r => r.id)).order('created_at')
          : { data: [] };
        setStructures(sts); setRooms(rms); setPhotos(phs);
        setNotes(((nt as NoteRow[]) ?? []).filter(n => (n.body || '').trim()));
        setLoading(false);

        // Thumbnails: signed in batches of 100, one request each instead of one per photo.
        const map: Record<string, string> = {};
        for (let i = 0; i < phs.length; i += 100) {
          const chunk = phs.slice(i, i + 100);
          const { data } = await supabase.storage.from(BUCKET).createSignedUrls(chunk.map(p => p.storage_path), 3600);
          (data ?? []).forEach((d, j) => { if (d?.signedUrl) map[chunk[j].id] = d.signedUrl; });
          setUrls({ ...map });
        }
      } catch (e: any) {
        setError(e?.message ?? 'Could not load the preview.');
        setLoading(false);
      }
    })();
  }, [claimId]);

  // ----- saving order -----
  async function track<T>(p: PromiseLike<T>): Promise<T> {
    setSaving(n => n + 1);
    try { return await p; } finally { setSaving(n => n - 1); }
  }

  async function saveRoomOrder(structureId: string, finalIds: string[], before: string[]) {
    const changed = finalIds.map((id, i) => ({ id, i })).filter(({ id, i }) => rooms.find(r => r.id === id)?.sort_order !== i);
    try {
      const res = await track(Promise.all(changed.map(({ id, i }) => supabase.from('resto_rooms').update({ sort_order: i }).eq('id', id))));
      const bad = res.find(r => r.error); if (bad?.error) throw bad.error;
      setRooms(rs => rs.map(r => (r.structure_id === structureId ? { ...r, sort_order: finalIds.indexOf(r.id) } : r)));
    } catch (e: any) {
      reorderRooms(structureId, before);
      alert('Could not save the room order: ' + (e?.message ?? 'unknown error'));
    }
  }

  async function savePhotoOrder(roomId: string, finalIds: string[], before: string[]) {
    const changed = finalIds.map((id, i) => ({ id, i })).filter(({ id, i }) => photos.find(p => p.id === id)?.sort_order !== i);
    try {
      const res = await track(Promise.all(changed.map(({ id, i }) => supabase.from('resto_media').update({ sort_order: i }).eq('id', id))));
      const bad = res.find(r => r.error); if (bad?.error) throw bad.error;
      setPhotos(ps => ps.map(p => (p.room_id === roomId ? { ...p, sort_order: finalIds.indexOf(p.id) } : p)));
    } catch (e: any) {
      reorderPhotos(roomId, before);
      alert('Could not save the photo order: ' + (e?.message ?? 'unknown error'));
    }
  }

  // Live reorder while dragging: rewrite the list in the new id order.
  function reorderRooms(structureId: string, ids: string[]) {
    setRooms(rs => {
      const mine = ids.map(id => rs.find(r => r.id === id)!).filter(Boolean);
      return [...rs.filter(r => r.structure_id !== structureId), ...mine];
    });
  }
  function reorderPhotos(roomId: string, ids: string[]) {
    setPhotos(ps => {
      const mine = ids.map(id => ps.find(p => p.id === id)!).filter(Boolean);
      return [...ps.filter(p => p.room_id !== roomId), ...mine];
    });
  }

  const totalInPack = rooms.filter(r => photos.some(p => p.room_id === r.id) || notes.some(n => n.room_id === r.id)).length;
  const loose = photos.filter(p => !p.room_id || !rooms.some(r => r.id === p.room_id));

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-[#F4F7FB] flex flex-col">
      <div className="safe-top bg-white border-b border-gray-100 px-4 pt-3 pb-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold text-navy text-[15px]">Photos & Notes Preview</div>
          <div className="text-[11px] text-gray-400">
            {saving > 0 ? 'Saving order...' : 'Hold a room or photo and drag it to change the order.'}
          </div>
        </div>
        <button onClick={onClose} aria-label="Close"
                className="w-9 h-9 rounded-xl bg-gray-100 flex items-center justify-center shrink-0"><X size={18} /></button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto p-4 space-y-4">
          {loading && (
            <div className="flex items-center gap-2 text-gray-400 text-sm"><Loader2 size={16} className="animate-spin" /> Loading the pack...</div>
          )}
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{error}</p>}

          {!loading && !error && (
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-sky-soft rounded-2xl px-3 py-2 text-center">
                <div className="text-[16px] font-bold text-sky-deep leading-tight">{totalInPack}</div>
                <div className="text-[10px] font-semibold text-sky-deep/70">Rooms In Pack</div>
              </div>
              <div className="bg-aqua-soft rounded-2xl px-3 py-2 text-center">
                <div className="text-[16px] font-bold text-aqua-deep leading-tight">{photos.length}</div>
                <div className="text-[10px] font-semibold text-aqua-deep/70">Photos</div>
              </div>
              <div className="bg-amber-50 rounded-2xl px-3 py-2 text-center">
                <div className="text-[16px] font-bold text-amber-700 leading-tight">{notes.length}</div>
                <div className="text-[10px] font-semibold text-amber-700/70">Notes</div>
              </div>
            </div>
          )}

          {!loading && !error && structures.map(s => (
            <StructureBlock key={s.id} structure={s} showName={structures.length > 1}
              rooms={rooms.filter(r => r.structure_id === s.id)}
              photos={photos} notes={notes} urls={urls}
              onRoomsChange={ids => reorderRooms(s.id, ids)}
              onRoomsCommit={(ids, before) => void saveRoomOrder(s.id, ids, before)}
              onPhotosChange={reorderPhotos}
              onPhotosCommit={(rid, ids, before) => void savePhotoOrder(rid, ids, before)} />
          ))}

          {!loading && loose.length > 0 && (
            <div className="bg-white rounded-2xl shadow-soft p-3">
              <div className="font-bold text-[14px] text-navy mb-2">Other Photos</div>
              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 gap-1.5">
                {loose.map(p => (
                  <div key={p.id} className="aspect-square rounded-lg overflow-hidden bg-gray-100">
                    {urls[p.id] && <img src={urls[p.id]} alt="" loading="lazy" className="w-full h-full object-cover" />}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border-t border-gray-100 px-4 pt-3 pb-3 safe-bottom">
        <div className="max-w-5xl mx-auto grid grid-cols-2 gap-2">
          <button onClick={onClose} className="btn-soft py-3 justify-center text-sm">Close</button>
          <button onClick={onGenerate} disabled={loading || saving > 0 || !!error}
                  className="btn-primary py-3 justify-center text-sm disabled:opacity-50">
            <FileText size={16} /> {saving > 0 ? 'Saving...' : 'Generate PDF'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function StructureBlock({ structure, showName, rooms, photos, notes, urls, onRoomsChange, onRoomsCommit, onPhotosChange, onPhotosCommit }: {
  structure: StructureRow; showName: boolean; rooms: RoomRow[]; photos: PhotoRow[]; notes: NoteRow[]; urls: Record<string, string>;
  onRoomsChange: (ids: string[]) => void;
  onRoomsCommit: (ids: string[], before: string[]) => void;
  onPhotosChange: (roomId: string, ids: string[]) => void;
  onPhotosCommit: (roomId: string, ids: string[], before: string[]) => void;
}) {
  const r = useHoldReorder({
    group: `rooms:${structure.id}`, ids: rooms.map(x => x.id),
    onChange: onRoomsChange, onCommit: onRoomsCommit, disabled: rooms.length < 2
  });
  const ghostRoom = r.ghost ? rooms.find(x => x.id === r.ghost!.id) : null;

  return (
    <div className="space-y-3">
      {showName && <div className="text-[12px] font-bold text-gray-400 uppercase tracking-wider px-1">{structure.name}</div>}
      {rooms.map(room => {
        const rp = photos.filter(p => p.room_id === room.id);
        const rn = notes.filter(n => n.room_id === room.id);
        const empty = !rp.length && !rn.length;
        const dragging = r.ghost?.id === room.id;
        return (
          <div key={room.id} {...r.target(room.id)}
               className={`bg-white rounded-2xl shadow-soft overflow-hidden transition ${dragging ? 'opacity-30 ring-2 ring-sky/40' : ''}`}>
            <div {...r.handle(room.id)}
                 className={`flex items-center gap-2.5 px-3 py-2.5 ${rooms.length > 1 ? 'cursor-grab' : ''} ${empty ? '' : 'border-b border-gray-50'}`}>
              {rooms.length > 1 && <GripVertical size={16} className="text-gray-300 shrink-0" />}
              <span className="flex-1 min-w-0 font-bold text-[14px] text-navy truncate">{room.name}</span>
              {empty ? (
                <span className="text-[11px] font-semibold text-gray-400 shrink-0">Not In Pack</span>
              ) : (
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className="chip bg-sky-soft text-sky-deep text-[11px]"><Images size={11} /> {rp.length}</span>
                  {rn.length > 0 && <span className="chip bg-amber-50 text-amber-700 text-[11px]"><StickyNote size={11} /> {rn.length}</span>}
                </span>
              )}
            </div>
            {!empty && <RoomBody room={room} photos={rp} notes={rn} urls={urls} onChange={onPhotosChange} onCommit={onPhotosCommit} />}
          </div>
        );
      })}

      {r.ghost && ghostRoom && createPortal(
        <div className="fixed z-[95] pointer-events-none" style={{ left: r.ghost.x - r.ghost.offX, top: r.ghost.y - r.ghost.offY, width: r.ghost.w }}>
          <div className="bg-white rounded-2xl shadow-xl ring-2 ring-sky px-3 py-2.5 flex items-center gap-2.5 rotate-[1deg]">
            <DoorClosed size={16} className="text-sky-deep" />
            <span className="font-bold text-[14px] text-navy truncate">{ghostRoom.name}</span>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function RoomBody({ room, photos, notes, urls, onChange, onCommit }: {
  room: RoomRow; photos: PhotoRow[]; notes: NoteRow[]; urls: Record<string, string>;
  onChange: (roomId: string, ids: string[]) => void;
  onCommit: (roomId: string, ids: string[], before: string[]) => void;
}) {
  const h = useHoldReorder({
    group: `photos:${room.id}`, ids: photos.map(p => p.id),
    onChange: ids => onChange(room.id, ids),
    onCommit: (ids, before) => onCommit(room.id, ids, before),
    disabled: photos.length < 2
  });
  const ghostUrl = h.ghost ? urls[h.ghost.id] : null;

  return (
    <div className="p-3 space-y-3">
      {photos.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 gap-1.5">
          {photos.map((p, i) => (
            <div key={p.id} {...h.target(p.id)} {...h.handle(p.id)}
                 className={`relative aspect-square rounded-lg overflow-hidden bg-gray-100 ${h.ghost?.id === p.id ? 'opacity-30 ring-2 ring-sky/40' : ''}`}>
              {urls[p.id]
                ? <img src={urls[p.id]} alt="" loading="lazy" draggable={false} className="w-full h-full object-cover pointer-events-none" />
                : <span className="w-full h-full flex items-center justify-center"><Loader2 size={14} className="animate-spin text-gray-300" /></span>}
              <span className="absolute top-1 left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-navy/70 text-white text-[10px] font-bold flex items-center justify-center">{i + 1}</span>
              {p.caption && (
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent text-white text-[10px] font-semibold px-1.5 pt-3 pb-1 truncate">{p.caption}</span>
              )}
            </div>
          ))}
        </div>
      )}

      {notes.length > 0 && (
        <div className="bg-amber-50/60 rounded-xl p-2.5 space-y-1.5">
          {notes.map(n => (
            <div key={n.id} className="text-[12px] text-gray-700 leading-snug">
              <span className="text-[10px] font-semibold text-amber-700 mr-1.5">{new Date(n.created_at).toLocaleDateString()}</span>
              {n.body}
            </div>
          ))}
        </div>
      )}

      {h.ghost && createPortal(
        <div className="fixed z-[95] pointer-events-none" style={{ left: h.ghost.x - h.ghost.offX, top: h.ghost.y - h.ghost.offY, width: h.ghost.w, height: h.ghost.h }}>
          <div className="w-full h-full rounded-lg overflow-hidden shadow-xl ring-2 ring-sky scale-110 rotate-[2deg] bg-gray-100">
            {ghostUrl && <img src={ghostUrl} alt="" className="w-full h-full object-cover" />}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
