import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, GripVertical, Loader2, FileText, Images, StickyNote, DoorClosed, EyeOff, Eye, Check, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { BUCKET } from '../../lib/storage';
import { useHoldReorder } from '../../lib/holdReorder';

// PHOTOS & NOTES PREVIEW (and editor)
//
// Before the homeowner pack is built, the tech sees it laid out the way the PDF will be,
// room by room, and can change it:
//   ORDER    hold a room header or a photo and drag it. Saves on drop.
//   HEADER   switch off what prints at the top (homeowner name, address, date of loss,
//            intro text) and under each photo (room name, date).
//   ROOMS    tap a room header: rename it, or leave the whole room out of the pack.
//   PHOTOS   tap a photo: edit its caption, or leave it out of the pack.
//   NOTES    tap a note: edit it, or leave it out of the pack.
//   SECTIONS named photo groups that belong to no room (Exterior, Equipment, Receipts),
//            made on the job page (pages/PhotoSection.tsx) or here. They print after the
//            rooms, each under its own name. Tap a section's header to rename it or leave
//            it out; add photos to it right here. Never in the carrier report.
//
// "Leave out" never deletes anything. The item stays on the job and in the carrier report;
// it is only skipped in this homeowner pack, and it stays here, dimmed, so it can be put
// back. The PDF (resto-client-pack.js) reads the same columns and the same order rules:
//   rooms:  structure order, then resto_rooms.sort_order
//   photos: resto_media.sort_order, then oldest first for photos never moved

interface StructureRow { id: string; name: string }
interface RoomRow { id: string; name: string; sort_order: number; structure_id: string; hide_in_pack: boolean }
interface PhotoRow { id: string; room_id: string | null; section_id: string | null; storage_path: string; caption: string | null; captured_at: string | null; sort_order: number | null; hide_in_pack: boolean }
interface SectionRow { id: string; name: string; sort_order: number; hide_in_pack: boolean }
interface NoteRow { id: string; room_id: string; body: string; created_at: string; hide_in_pack: boolean }
type PackOptions = Partial<Record<'hide_name' | 'hide_address' | 'hide_date_of_loss' | 'hide_intro' | 'hide_photo_room' | 'hide_photo_date', boolean>>;
interface ClaimHead { org_id: string; policyholder_name: string | null; address: string | null; date_of_loss: string | null; client_pack_options: PackOptions | null }

const OPTION_PILLS: { key: keyof PackOptions; label: string }[] = [
  { key: 'hide_name', label: 'Homeowner Name' },
  { key: 'hide_address', label: 'Address' },
  { key: 'hide_date_of_loss', label: 'Date Of Loss' },
  { key: 'hide_intro', label: 'Intro Text' },
  { key: 'hide_photo_room', label: 'Room On Photos' },
  { key: 'hide_photo_date', label: 'Date On Photos' }
];

const EXTRA = 'extra';

type Editing =
  | { kind: 'room'; room: RoomRow }
  | { kind: 'photo'; photo: PhotoRow }
  | { kind: 'note'; note: NoteRow }
  | { kind: 'section'; section: SectionRow }
  | null;

export function ClientPackPreview({ claimId, onClose, onGenerate }: {
  claimId: string;
  onClose: () => void;
  onGenerate: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [claim, setClaim] = useState<ClaimHead | null>(null);
  const [structures, setStructures] = useState<StructureRow[]>([]);
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [photos, setPhotos] = useState<PhotoRow[]>([]);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [addingSection, setAddingSection] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(0);
  const [editing, setEditing] = useState<Editing>(null);

  useEffect(() => {
    (async () => {
      try {
        const { data: cl, error: cErr } = await supabase.from('resto_claims')
          .select('org_id, policyholder_name, address, date_of_loss, client_pack_options').eq('id', claimId).single();
        if (cErr) throw cErr;
        const { data: st } = await supabase.from('resto_structures').select('id, name').eq('claim_id', claimId).order('sort_order');
        const sts = (st as StructureRow[]) ?? [];
        const sIds = sts.map(s => s.id);
        const { data: rm } = sIds.length
          ? await supabase.from('resto_rooms').select('id, name, sort_order, structure_id, hide_in_pack').in('structure_id', sIds).order('sort_order')
          : { data: [] };
        const rms = (rm as RoomRow[]) ?? [];
        const { data: ph, error: pErr } = await supabase.from('resto_media')
          .select('id, room_id, section_id, storage_path, caption, captured_at, sort_order, hide_in_pack')
          .eq('claim_id', claimId).eq('type', 'photo')
          .order('sort_order', { ascending: true, nullsFirst: false })
          .order('captured_at', { ascending: true })
          .order('created_at', { ascending: true });
        if (pErr) throw pErr;
        const phs = (ph as PhotoRow[]) ?? [];
        const { data: nt } = rms.length
          ? await supabase.from('resto_notes').select('id, room_id, body, created_at, hide_in_pack').in('room_id', rms.map(r => r.id)).order('created_at')
          : { data: [] };
        const { data: sc } = await supabase.from('resto_photo_sections').select('id, name, sort_order, hide_in_pack')
          .eq('claim_id', claimId).order('sort_order').order('created_at');
        setSections((sc as SectionRow[]) ?? []);
        setClaim(cl as ClaimHead);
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

  async function track<T>(p: PromiseLike<T>): Promise<T> {
    setSaving(n => n + 1);
    try { return await p; } finally { setSaving(n => n - 1); }
  }

  // ----- header switches -----
  async function toggleOption(key: keyof PackOptions) {
    if (!claim) return;
    const prev = claim.client_pack_options ?? {};
    const next = { ...prev, [key]: !prev[key] };
    setClaim({ ...claim, client_pack_options: next });
    const { error: e } = await track(supabase.from('resto_claims').update({ client_pack_options: next }).eq('id', claimId));
    if (e) { setClaim(c => (c ? { ...c, client_pack_options: prev } : c)); alert('Could not save that change: ' + e.message); }
  }

  // ----- order -----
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
  // The extras group is every photo with no room (or a room that no longer exists).
  // Group keys: a room id, 'sec:<section id>', or EXTRA for photos with neither.
  const inGroup = (p: PhotoRow, key: string) =>
    key.startsWith('sec:') ? p.section_id === key.slice(4)
    : key === EXTRA ? (!p.section_id && (!p.room_id || !rooms.some(r => r.id === p.room_id)))
    : p.room_id === key;

  async function savePhotoOrder(roomId: string, finalIds: string[], before: string[]) {
    const changed = finalIds.map((id, i) => ({ id, i })).filter(({ id, i }) => photos.find(p => p.id === id)?.sort_order !== i);
    try {
      const res = await track(Promise.all(changed.map(({ id, i }) => supabase.from('resto_media').update({ sort_order: i }).eq('id', id))));
      const bad = res.find(r => r.error); if (bad?.error) throw bad.error;
      setPhotos(ps => ps.map(p => (inGroup(p, roomId) ? { ...p, sort_order: finalIds.indexOf(p.id) } : p)));
    } catch (e: any) {
      reorderPhotos(roomId, before);
      alert('Could not save the photo order: ' + (e?.message ?? 'unknown error'));
    }
  }
  function reorderRooms(structureId: string, ids: string[]) {
    setRooms(rs => {
      const mine = ids.map(id => rs.find(r => r.id === id)!).filter(Boolean);
      return [...rs.filter(r => r.structure_id !== structureId), ...mine];
    });
  }
  function reorderPhotos(roomId: string, ids: string[]) {
    setPhotos(ps => {
      const mine = ids.map(id => ps.find(p => p.id === id)!).filter(Boolean);
      return [...ps.filter(p => !inGroup(p, roomId)), ...mine];
    });
  }

  // ----- additional photos -----
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  async function addPhotos(key: string, files: File[]) {
    if (!files.length || !claim) return;
    const sectionId = key.startsWith('sec:') ? key.slice(4) : null;
    const extras = photos.filter(p => inGroup(p, key));
    let nextSort = extras.reduce((m, p) => Math.max(m, p.sort_order ?? -1), extras.length - 1) + 1;
    const failed: string[] = [];
    setUploading({ done: 0, total: files.length });
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      try {
        const ext = (f.name.split('.').pop() || 'jpg').toLowerCase();
        const path = `${claim.org_id}/${claimId}/${sectionId ? `sections/${sectionId}` : 'extra'}/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
        if (upErr) throw upErr;
        const { data: row, error: insErr } = await supabase.from('resto_media').insert({
          org_id: claim.org_id, claim_id: claimId, room_id: null, section_id: sectionId, type: 'photo',
          storage_path: path, captured_at: new Date().toISOString(), sort_order: nextSort++
        }).select('id, room_id, section_id, storage_path, caption, captured_at, sort_order, hide_in_pack').single();
        if (insErr || !row) { await supabase.storage.from(BUCKET).remove([path]); throw insErr ?? new Error('not saved'); }
        setPhotos(ps => [...ps, row as PhotoRow]);
        const { data: su } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
        if (su?.signedUrl) setUrls(u => ({ ...u, [(row as PhotoRow).id]: su.signedUrl }));
      } catch (e: any) {
        failed.push(`${f.name}: ${e?.message ?? 'unknown error'}`);
      }
      setUploading({ done: i + 1, total: files.length });
    }
    setUploading(null);
    if (failed.length) alert(`${failed.length} photo${failed.length === 1 ? '' : 's'} could not be added:\n` + failed.join('\n'));
  }
  async function createSection(name: string) {
    if (!claim) return;
    const { data, error: e } = await track(supabase.from('resto_photo_sections').insert({
      org_id: claim.org_id, claim_id: claimId, name, sort_order: sections.length
    }).select('id, name, sort_order, hide_in_pack').single());
    if (e || !data) { alert('Could not add the section: ' + (e?.message ?? 'unknown error')); return; }
    setSections(ss => [...ss, data as SectionRow]);
  }
  async function saveSection(id: string, patch: { name: string; hide_in_pack: boolean }) {
    const { error: e } = await track(supabase.from('resto_photo_sections').update(patch).eq('id', id));
    if (e) throw e;
    setSections(ss => ss.map(x => (x.id === id ? { ...x, ...patch } : x)));
  }
  async function deleteExtra(p: PhotoRow) {
    const { error: e } = await track(supabase.from('resto_media').delete().eq('id', p.id));
    if (e) throw e;
    await supabase.storage.from(BUCKET).remove([p.storage_path]);
    setPhotos(ps => ps.filter(x => x.id !== p.id));
  }

  // ----- edits from the sheets -----
  async function saveRoom(id: string, patch: { name: string; hide_in_pack: boolean }) {
    const { error: e } = await track(supabase.from('resto_rooms').update(patch).eq('id', id));
    if (e) throw e;
    setRooms(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)));
  }
  async function savePhoto(id: string, patch: { caption: string | null; hide_in_pack: boolean }) {
    const { error: e } = await track(supabase.from('resto_media').update(patch).eq('id', id));
    if (e) throw e;
    setPhotos(ps => ps.map(p => (p.id === id ? { ...p, ...patch } : p)));
  }
  async function saveNote(id: string, patch: { body: string; hide_in_pack: boolean }) {
    const { error: e } = await track(supabase.from('resto_notes').update(patch).eq('id', id));
    if (e) throw e;
    setNotes(ns => ns.map(n => (n.id === id ? { ...n, ...patch } : n)));
  }

  const opt = claim?.client_pack_options ?? {};
  const shownRooms = rooms.filter(r => !r.hide_in_pack);
  const shownPhotos = photos.filter(p => !p.hide_in_pack && !rooms.find(r => r.id === p.room_id)?.hide_in_pack
    && !sections.find(x => x.id === p.section_id)?.hide_in_pack);
  const shownNotes = notes.filter(n => !n.hide_in_pack && !rooms.find(r => r.id === n.room_id)?.hide_in_pack);
  const roomsInPack = shownRooms.filter(r => shownPhotos.some(p => p.room_id === r.id) || shownNotes.some(n => n.room_id === r.id)).length;
  const loose = photos.filter(p => inGroup(p, EXTRA));

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-[#F4F7FB] flex flex-col">
      <div className="safe-top bg-white border-b border-gray-100 px-4 pt-3 pb-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold text-navy text-[15px]">Photos & Notes Preview</div>
          <div className="text-[11px] text-gray-400">
            {saving > 0 ? 'Saving...' : 'Tap anything to edit or leave it out. Hold and drag to reorder.'}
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

          {!loading && !error && claim && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-sky-soft rounded-2xl px-3 py-2 text-center">
                  <div className="text-[16px] font-bold text-sky-deep leading-tight">{roomsInPack}</div>
                  <div className="text-[10px] font-semibold text-sky-deep/70">Rooms In Pack</div>
                </div>
                <div className="bg-aqua-soft rounded-2xl px-3 py-2 text-center">
                  <div className="text-[16px] font-bold text-aqua-deep leading-tight">{shownPhotos.length}<span className="text-[11px] font-semibold opacity-60">/{photos.length}</span></div>
                  <div className="text-[10px] font-semibold text-aqua-deep/70">Photos</div>
                </div>
                <div className="bg-amber-50 rounded-2xl px-3 py-2 text-center">
                  <div className="text-[16px] font-bold text-amber-700 leading-tight">{shownNotes.length}<span className="text-[11px] font-semibold opacity-60">/{notes.length}</span></div>
                  <div className="text-[10px] font-semibold text-amber-700/70">Notes</div>
                </div>
              </div>

              {/* What prints at the top and under every photo. */}
              <div className="bg-white rounded-2xl shadow-soft p-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-gray-400 mb-2">Shows In The Pack</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {OPTION_PILLS.map(o => {
                    const on = !opt[o.key];
                    return (
                      <button key={o.key} onClick={() => void toggleOption(o.key)}
                        className={`flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-[12px] font-semibold transition active:scale-[.97] ${on ? 'bg-sky-soft text-sky-deep' : 'bg-gray-100 text-gray-400 line-through'}`}>
                        {on ? <Check size={13} className="shrink-0" /> : <EyeOff size={13} className="shrink-0" />}
                        <span className="truncate">{o.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2.5 rounded-xl bg-gray-50 px-3 py-2">
                  <div className="text-[14px] font-bold text-navy">{(!opt.hide_name && claim.policyholder_name) || 'Your property'}</div>
                  {claim.address && !opt.hide_address && <div className="text-[12px] text-gray-500">{claim.address}</div>}
                  {claim.date_of_loss && !opt.hide_date_of_loss && <div className="text-[12px] text-gray-500">Date of loss: {new Date(claim.date_of_loss + (claim.date_of_loss.length === 10 ? 'T12:00:00' : '')).toLocaleDateString()}</div>}
                  {!opt.hide_intro && <div className="text-[11px] text-gray-400 mt-1">Includes the short note explaining what the pack is for.</div>}
                </div>
              </div>
            </>
          )}

          {!loading && !error && structures.map(s => (
            <StructureBlock key={s.id} structure={s} showName={structures.length > 1}
              rooms={rooms.filter(r => r.structure_id === s.id)}
              photos={photos} notes={notes} urls={urls} opt={opt}
              onRoomsChange={ids => reorderRooms(s.id, ids)}
              onRoomsCommit={(ids, before) => void saveRoomOrder(s.id, ids, before)}
              onPhotosChange={reorderPhotos}
              onPhotosCommit={(rid, ids, before) => void savePhotoOrder(rid, ids, before)}
              onEdit={setEditing} />
          ))}

          {/* After the rooms: the named photo sections, in order, then any photo with no
              room and no section. Same order as the PDF. */}
          {!loading && !error && sections.map(sec => {
            const key = 'sec:' + sec.id;
            return (
              <ExtrasBlock key={sec.id} title={sec.name} hidden={sec.hide_in_pack}
                photos={photos.filter(p => inGroup(p, key))} urls={urls} uploading={uploading}
                group={key}
                onTitleTap={() => setEditing({ kind: 'section', section: sec })}
                onAdd={files => void addPhotos(key, files)}
                onChange={ids => reorderPhotos(key, ids)}
                onCommit={(ids, before) => void savePhotoOrder(key, ids, before)}
                onEdit={setEditing} />
            );
          })}
          {!loading && !error && loose.length > 0 && (
            <ExtrasBlock title="Additional Photos" hidden={false} photos={loose} urls={urls} uploading={uploading}
              group={EXTRA}
              onAdd={files => void addPhotos(EXTRA, files)}
              onChange={ids => reorderPhotos(EXTRA, ids)}
              onCommit={(ids, before) => void savePhotoOrder(EXTRA, ids, before)}
              onEdit={setEditing} />
          )}
          {!loading && !error && (
            <button onClick={() => setAddingSection(true)}
                    className="w-full rounded-2xl border-2 border-dashed border-sky/40 text-sky-deep py-3 text-[13px] font-bold flex items-center justify-center gap-1.5 active:scale-[.99] transition">
              <Plus size={15} /> Add Photo Section
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border-t border-gray-100 px-4 pt-3 pb-3 safe-bottom">
        <div className="max-w-5xl mx-auto grid grid-cols-2 gap-2">
          <button onClick={onClose} className="btn-soft py-3 justify-center text-sm">Close</button>
          <button onClick={onGenerate} disabled={loading || saving > 0 || !!uploading || !!error}
                  className="btn-primary py-3 justify-center text-sm disabled:opacity-50">
            <FileText size={16} /> {uploading ? 'Uploading...' : saving > 0 ? 'Saving...' : 'Generate PDF'}
          </button>
        </div>
      </div>

      {editing?.kind === 'room' && (
        <EditSheet title="Room" initialText={editing.room.name} multiline={false}
          initialHidden={editing.room.hide_in_pack} placeholder="Room name"
          hiddenNote="The whole room, its photos and its notes are left out of this pack. Nothing is deleted."
          onClose={() => setEditing(null)}
          onSave={async (text, hidden) => { await saveRoom(editing.room.id, { name: text.trim() || editing.room.name, hide_in_pack: hidden }); }} />
      )}
      {editing?.kind === 'photo' && (
        <EditSheet title="Photo" initialText={editing.photo.caption ?? ''} multiline={false}
          initialHidden={editing.photo.hide_in_pack} placeholder="Caption (optional)" image={urls[editing.photo.id]}
          hiddenNote={!editing.photo.room_id ? 'Left out of this pack. It stays in its section so you can put it back.' : 'Left out of this pack only. It stays on the job and in the carrier report.'}
          onDelete={!editing.photo.room_id ? async () => { await deleteExtra(editing.photo); } : undefined}
          onClose={() => setEditing(null)}
          onSave={async (text, hidden) => { await savePhoto(editing.photo.id, { caption: text.trim() || null, hide_in_pack: hidden }); }} />
      )}
      {editing?.kind === 'section' && (
        <EditSheet title="Section" initialText={editing.section.name} multiline={false}
          initialHidden={editing.section.hide_in_pack} placeholder="Section name"
          hiddenNote="The whole section and its photos are left out of this pack. Nothing is deleted."
          onClose={() => setEditing(null)}
          onSave={async (text, hidden) => { await saveSection(editing.section.id, { name: text.trim() || editing.section.name, hide_in_pack: hidden }); }} />
      )}
      {addingSection && (
        <EditSheet title="New Photo Section" initialText="" multiline={false} initialHidden={false} hideToggle
          placeholder="Section name, like Exterior or Equipment" hiddenNote=""
          onClose={() => setAddingSection(false)}
          onSave={async (text) => { const v = text.trim(); if (v) await createSection(v); }} />
      )}
      {editing?.kind === 'note' && (
        <EditSheet title="Note" initialText={editing.note.body} multiline
          initialHidden={editing.note.hide_in_pack} placeholder="Note"
          hiddenNote="Left out of this pack only. It stays on the job and in the carrier report."
          onClose={() => setEditing(null)}
          onSave={async (text, hidden) => { await saveNote(editing.note.id, { body: text.trim() || editing.note.body, hide_in_pack: hidden }); }} />
      )}
    </div>,
    document.body
  );
}

function StructureBlock({ structure, showName, rooms, photos, notes, urls, opt, onRoomsChange, onRoomsCommit, onPhotosChange, onPhotosCommit, onEdit }: {
  structure: StructureRow; showName: boolean; rooms: RoomRow[]; photos: PhotoRow[]; notes: NoteRow[]; urls: Record<string, string>; opt: PackOptions;
  onRoomsChange: (ids: string[]) => void;
  onRoomsCommit: (ids: string[], before: string[]) => void;
  onPhotosChange: (roomId: string, ids: string[]) => void;
  onPhotosCommit: (roomId: string, ids: string[], before: string[]) => void;
  onEdit: (e: Editing) => void;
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
        const shownP = rp.filter(p => !p.hide_in_pack).length;
        const shownN = rn.filter(n => !n.hide_in_pack).length;
        const empty = !rp.length && !rn.length;
        const dragging = r.ghost?.id === room.id;
        return (
          <div key={room.id} {...r.target(room.id)}
               className={`bg-white rounded-2xl shadow-soft overflow-hidden transition ${dragging ? 'opacity-30 ring-2 ring-sky/40' : ''}`}>
            <div {...r.handle(room.id)} onClick={() => { if (!r.consumeDrag()) onEdit({ kind: 'room', room }); }}
                 className={`flex items-center gap-2.5 px-3 py-2.5 cursor-pointer ${empty || room.hide_in_pack ? '' : 'border-b border-gray-50'} ${room.hide_in_pack ? 'opacity-50' : ''}`}>
              {rooms.length > 1 && <GripVertical size={16} className="text-gray-300 shrink-0" />}
              <span className={`flex-1 min-w-0 font-bold text-[14px] text-navy truncate ${room.hide_in_pack ? 'line-through' : ''}`}>{room.name}</span>
              {room.hide_in_pack ? (
                <span className="chip bg-gray-100 text-gray-500 text-[11px] shrink-0"><EyeOff size={11} /> Left Out</span>
              ) : empty || (!shownP && !shownN) ? (
                <span className="text-[11px] font-semibold text-gray-400 shrink-0">Nothing To Print</span>
              ) : (
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className="chip bg-sky-soft text-sky-deep text-[11px]"><Images size={11} /> {shownP}</span>
                  {shownN > 0 && <span className="chip bg-amber-50 text-amber-700 text-[11px]"><StickyNote size={11} /> {shownN}</span>}
                </span>
              )}
            </div>
            {!empty && !room.hide_in_pack && (
              <RoomBody room={room} photos={rp} notes={rn} urls={urls} opt={opt}
                onChange={onPhotosChange} onCommit={onPhotosCommit} onEdit={onEdit} />
            )}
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

function RoomBody({ room, photos, notes, urls, opt, onChange, onCommit, onEdit }: {
  room: RoomRow; photos: PhotoRow[]; notes: NoteRow[]; urls: Record<string, string>; opt: PackOptions;
  onChange: (roomId: string, ids: string[]) => void;
  onCommit: (roomId: string, ids: string[], before: string[]) => void;
  onEdit: (e: Editing) => void;
}) {
  const h = useHoldReorder({
    group: `photos:${room.id}`, ids: photos.map(p => p.id),
    onChange: ids => onChange(room.id, ids),
    onCommit: (ids, before) => onCommit(room.id, ids, before),
    disabled: photos.length < 2
  });
  const ghostUrl = h.ghost ? urls[h.ghost.id] : null;
  let n = 0;   // print position: hidden photos do not take a number

  return (
    <div className="p-3 space-y-3">
      {photos.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 gap-1.5">
          {photos.map(p => {
            const num = p.hide_in_pack ? null : ++n;
            const label = [opt.hide_photo_room ? null : room.name, opt.hide_photo_date || !p.captured_at ? null : new Date(p.captured_at).toLocaleDateString()].filter(Boolean).join(' \u00b7 ');
            return (
              <div key={p.id} {...h.target(p.id)} {...h.handle(p.id)}
                   onClick={() => { if (!h.consumeDrag()) onEdit({ kind: 'photo', photo: p }); }}
                   className={`relative aspect-square rounded-lg overflow-hidden bg-gray-100 cursor-pointer ${h.ghost?.id === p.id ? 'opacity-30 ring-2 ring-sky/40' : ''}`}>
                {urls[p.id]
                  ? <img src={urls[p.id]} alt="" loading="lazy" draggable={false} className={`w-full h-full object-cover pointer-events-none ${p.hide_in_pack ? 'opacity-35 grayscale' : ''}`} />
                  : <span className="w-full h-full flex items-center justify-center"><Loader2 size={14} className="animate-spin text-gray-300" /></span>}
                {num != null
                  ? <span className="absolute top-1 left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-navy/70 text-white text-[10px] font-bold flex items-center justify-center">{num}</span>
                  : <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 text-gray-600"><EyeOff size={18} /><span className="text-[10px] font-bold">Left Out</span></span>}
                {num != null && (p.caption || label) && (
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent text-white px-1.5 pt-3 pb-1">
                    {label && <span className="block text-[9px] font-bold truncate opacity-90">{label}</span>}
                    {p.caption && <span className="block text-[10px] font-semibold truncate">{p.caption}</span>}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {notes.length > 0 && (
        <div className="space-y-1.5">
          {notes.map(nt => (
            <button key={nt.id} onClick={() => onEdit({ kind: 'note', note: nt })}
                    className={`w-full text-left rounded-xl px-2.5 py-2 text-[12px] leading-snug transition active:scale-[.99] ${nt.hide_in_pack ? 'bg-gray-50 text-gray-400' : 'bg-amber-50/70 text-gray-700'}`}>
              <span className="flex items-center gap-1.5 mb-0.5">
                <span className={`text-[10px] font-semibold ${nt.hide_in_pack ? 'text-gray-400' : 'text-amber-700'}`}>{new Date(nt.created_at).toLocaleDateString()}</span>
                {nt.hide_in_pack && <span className="chip bg-gray-100 text-gray-500 text-[10px] !py-0.5"><EyeOff size={10} /> Left Out</span>}
              </span>
              <span className={nt.hide_in_pack ? 'line-through' : ''}>{nt.body}</span>
            </button>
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

// One sheet for a room, a photo or a note: the text, an In Pack / Left Out switch, Save.
function EditSheet({ title, initialText, initialHidden, multiline, placeholder, hiddenNote, image, onClose, onSave, onDelete, hideToggle }: {
  title: string; initialText: string; initialHidden: boolean; multiline: boolean; placeholder: string; hiddenNote: string;
  hideToggle?: boolean;
  image?: string;
  onDelete?: () => Promise<void>;
  onClose: () => void;
  onSave: (text: string, hidden: boolean) => Promise<void>;
}) {
  const [text, setText] = useState(initialText);
  const [hidden, setHidden] = useState(initialHidden);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try { await onSave(text, hidden); onClose(); }
    catch (e: any) { alert('Could not save: ' + (e?.message ?? 'unknown error')); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!onDelete || !confirm('Delete this photo? It was added only for this pack, and this cannot be undone.')) return;
    setBusy(true);
    try { await onDelete(); onClose(); }
    catch (e: any) { alert('Could not delete: ' + (e?.message ?? 'unknown error')); }
    finally { setBusy(false); }
  }

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-navy/40" onClick={() => { if (!busy) onClose(); }} />
      <div className="relative w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-xl p-4 max-h-[90vh] overflow-y-auto"
           style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 1rem)' }}>
        <div className="flex items-center justify-between mb-3">
          <div className="font-display font-bold text-lg text-navy">{hideToggle ? title : `Edit ${title}`}</div>
          <button onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center"><X size={17} /></button>
        </div>

        {image && <img src={image} alt="" className={`w-full max-h-64 object-contain rounded-xl bg-gray-100 mb-3 ${hidden ? 'opacity-40 grayscale' : ''}`} />}

        {!hideToggle && <div className="grid grid-cols-2 gap-1.5 mb-3">
          <button onClick={() => setHidden(false)}
            className={`rounded-xl py-2.5 text-[13px] font-bold flex items-center justify-center gap-1.5 transition ${!hidden ? 'bg-sky-deep text-white' : 'bg-gray-100 text-gray-500'}`}>
            <Eye size={15} /> In The Pack
          </button>
          <button onClick={() => setHidden(true)}
            className={`rounded-xl py-2.5 text-[13px] font-bold flex items-center justify-center gap-1.5 transition ${hidden ? 'bg-navy text-white' : 'bg-gray-100 text-gray-500'}`}>
            <EyeOff size={15} /> Leave It Out
          </button>
        </div>}
        {hidden && <p className="text-[11px] text-gray-500 mb-3 -mt-1">{hiddenNote}</p>}

        {multiline ? (
          <textarea value={text} onChange={e => setText(e.target.value)} rows={5} placeholder={placeholder}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-[16px] focus:outline-none focus:border-sky resize-none" />
        ) : (
          <input value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} autoFocus={hideToggle}
            onKeyDown={e => { if (e.key === 'Enter') void save(); }}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-[16px] focus:outline-none focus:border-sky" />
        )}

        <div className="grid grid-cols-2 gap-2 mt-4">
          <button onClick={onClose} disabled={busy} className="btn-soft py-3 justify-center text-sm disabled:opacity-50">Cancel</button>
          <button onClick={() => void save()} disabled={busy} className="btn-primary py-3 justify-center text-sm disabled:opacity-50">
            {busy ? 'Saving...' : 'Save'}
          </button>
        </div>
        {onDelete && (
          <button onClick={() => void remove()} disabled={busy}
                  className="w-full mt-2 py-2.5 rounded-xl text-[13px] font-semibold text-red-600 bg-red-50 flex items-center justify-center gap-1.5 disabled:opacity-50">
            <Trash2 size={14} /> Delete Photo
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}

// ADDITIONAL PHOTOS: always the last section of the pack. Photos added here belong to no
// room. Same tap-to-edit and hold-to-reorder as a room's photos.
function ExtrasBlock({ title, hidden, group, onTitleTap, photos, urls, uploading, onAdd, onChange, onCommit, onEdit }: {
  title: string; hidden: boolean; group: string; onTitleTap?: () => void;
  photos: PhotoRow[]; urls: Record<string, string>; uploading: { done: number; total: number } | null;
  onAdd: (files: File[]) => void;
  onChange: (ids: string[]) => void;
  onCommit: (ids: string[], before: string[]) => void;
  onEdit: (e: Editing) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const h = useHoldReorder({ group: 'photos:' + group, ids: photos.map(p => p.id), onChange, onCommit, disabled: photos.length < 2 });
  const ghostUrl = h.ghost ? urls[h.ghost.id] : null;
  const shown = photos.filter(p => !p.hide_in_pack).length;
  let n = 0;

  return (
    <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
      <div onClick={onTitleTap}
           className={`flex items-center gap-2.5 px-3 py-2.5 ${hidden ? 'opacity-50' : 'border-b border-gray-50'} ${onTitleTap ? 'cursor-pointer' : ''}`}>
        <span className="w-7 h-7 rounded-lg bg-aqua-soft text-aqua-deep flex items-center justify-center shrink-0"><Images size={14} /></span>
        <span className="flex-1 min-w-0">
          <span className={`block font-bold text-[14px] text-navy truncate ${hidden ? 'line-through' : ''}`}>{title}</span>
          <span className="block text-[11px] text-gray-400">Photo section, prints after the rooms</span>
        </span>
        {hidden
          ? <span className="chip bg-gray-100 text-gray-500 text-[11px] shrink-0"><EyeOff size={11} /> Left Out</span>
          : shown > 0 && <span className="chip bg-sky-soft text-sky-deep text-[11px] shrink-0"><Images size={11} /> {shown}</span>}
      </div>
      {!hidden && <div className="p-3 space-y-3">
        {photos.length > 0 && (
          <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 gap-1.5">
            {photos.map(p => {
              const num = p.hide_in_pack ? null : ++n;
              return (
                <div key={p.id} {...h.target(p.id)} {...h.handle(p.id)}
                     onClick={() => { if (!h.consumeDrag()) onEdit({ kind: 'photo', photo: p }); }}
                     className={`relative aspect-square rounded-lg overflow-hidden bg-gray-100 cursor-pointer ${h.ghost?.id === p.id ? 'opacity-30 ring-2 ring-sky/40' : ''}`}>
                  {urls[p.id]
                    ? <img src={urls[p.id]} alt="" loading="lazy" draggable={false} className={`w-full h-full object-cover pointer-events-none ${p.hide_in_pack ? 'opacity-35 grayscale' : ''}`} />
                    : <span className="w-full h-full flex items-center justify-center"><Loader2 size={14} className="animate-spin text-gray-300" /></span>}
                  {num != null
                    ? <span className="absolute top-1 left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-navy/70 text-white text-[10px] font-bold flex items-center justify-center">{num}</span>
                    : <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 text-gray-600"><EyeOff size={18} /><span className="text-[10px] font-bold">Left Out</span></span>}
                  {num != null && p.caption && (
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent text-white text-[10px] font-semibold px-1.5 pt-3 pb-1 truncate">{p.caption}</span>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <input ref={input} type="file" accept="image/*" multiple className="hidden"
               onChange={e => { const f = Array.from(e.target.files ?? []); e.target.value = ''; onAdd(f); }} />
        <button onClick={() => input.current?.click()} disabled={!!uploading}
                className="btn-soft w-full py-2.5 justify-center text-[13px] disabled:opacity-60">
          {uploading
            ? <><Loader2 size={15} className="animate-spin" /> Adding {uploading.done + 1 > uploading.total ? uploading.total : uploading.done + 1} of {uploading.total}...</>
            : <><Plus size={15} /> Add Photos</>}
        </button>
      </div>}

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
