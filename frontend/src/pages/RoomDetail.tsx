import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Camera, Plus, X, Microscope, TriangleAlert, Image as ImageIcon, StickyNote, Trash2, Pencil, Download } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useOrg } from '../context/OrgContext';
import { SubHeader } from '../components/SubHeader';
import { uploadMedia, signedUrl, getPositionIfEnabled, removeRoomMedia } from '../lib/storage';
import { ContentsTab } from '../features/contents/ContentsTab';
import { SketchesTab } from '../features/sketch/SketchesTab';
import { RoomSizeCard } from '../features/sketch/RoomSizeCard';
import { PlasticCard } from '../features/room/PlasticCard';
import type { Note, Room } from '../types/models';
import { NoteSheet } from '../components/NoteSheet';
import { FieldCamera } from '../components/FieldCamera';
import { canSaveToCameraRoll, saveToCameraRoll, isDesktopPointer } from '../lib/cameraRoll';

type Tab = 'photos' | 'notes' | 'contents' | 'sketches';

interface MediaRow { id: string; storage_path: string; type: string; caption: string | null; }
interface MoldScan {
  id: string; media_id: string; verdict: string; confidence: number | null;
  indicators: string[]; recommend_lab_sampling: boolean; summary: string | null;
}

// One photo's progress through the upload, so the UI can show each tile filling in instead
// of a single "Uploading..." with no end in sight. 'error' keeps a failed photo visible so
// the tech knows it did not save, rather than it silently vanishing.
interface Pending { key: string; name: string; preview: string; status: 'uploading' | 'error'; }

// A weak-signal upload can hang forever on the network. Cap each file so a stall REPORTS
// itself instead of parking the whole batch on one await (which is what left it stuck on
// "Uploading..." until the app was backgrounded and remounted).
const UPLOAD_TIMEOUT_MS = 45000;
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label} timed out. Check your signal and try again.`)), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

// ROOM SIZE AND CEILING HEIGHT live in ONE place each: the outline in the room's sketch, and
// the ceiling in resto_rooms.height_ft. The Room Size card on this page reads and writes
// exactly those (see RoomSizeCard), so this page, the sketch editor and the floor plan are
// three doors into the same numbers, never three copies that can disagree.

// PER-SURFACE SCOPE. Which surfaces of THIS room are part of the loss. The room is the
// natural home for it: it is the one screen a tech opens for every room, and the affected
// flag (whole-room in or out) is refined here to the surface level. Each toggle writes one
// resto_rooms boolean, and every document reads them: the measurement sheet and the report
// mark an off surface "not in scope" and drop it from the totals, and the Xactimate export
// omits its line items. The geometry is never touched, so an off surface is still drawn and
// measured, just not billed. Default is all four on (fully in scope).
const SURFACES: { col: 'include_floor' | 'include_walls' | 'include_ceiling' | 'include_baseboard'; label: string }[] = [
  { col: 'include_floor', label: 'Floor' },
  { col: 'include_walls', label: 'Walls' },
  { col: 'include_ceiling', label: 'Ceiling' },
  { col: 'include_baseboard', label: 'Baseboard' }
];

// Verdict visual language for the mold screening result.
const VERDICT: Record<string, { label: string; cls: string; dot: string }> = {
  mold_likely:   { label: 'Mold likely',   cls: 'bg-red-100 text-red-700',    dot: 'bg-red-500' },
  mold_possible: { label: 'Mold possible', cls: 'bg-amber-100 text-amber-700', dot: 'bg-amber-500' },
  mold_unlikely: { label: 'Mold unlikely', cls: 'bg-green-100 text-green-700', dot: 'bg-green-500' },
  inconclusive:  { label: 'Inconclusive',  cls: 'bg-gray-100 text-gray-600',  dot: 'bg-gray-400' }
};
const verdictMeta = (v?: string) => VERDICT[v ?? 'inconclusive'] ?? VERDICT.inconclusive;

// Join a short list into prose without an em-dash: "floor", "floor and walls",
// "floor, walls and ceiling".
function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

// Room workspace: four collections. Photos support a manual AI mold scan.
export default function RoomDetail() {
  const { claimId, structureId, roomId } = useParams();
  const { activeOrg } = useOrg();
  const nav = useNavigate();
  const location = useLocation();
  const [room, setRoom] = useState<Room | null>(null);
  const [tab, setTab] = useState<Tab>('photos');
  const [notes, setNotes] = useState<Note[]>([]);
  const [noteEdit, setNoteEdit] = useState<{ id?: string; body: string } | null>(null);
  const [media, setMedia] = useState<MediaRow[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [scans, setScans] = useState<Record<string, MoldScan>>({});
  const [viewer, setViewer] = useState<MediaRow | null>(null);
  const [caption, setCaption] = useState('');
  const [scanning, setScanning] = useState(false);
  // Per-file upload progress. `pending` drives the tiles that fill in as each photo lands.
  const [pending, setPending] = useState<Pending[]>([]);
  const [uploadTotal, setUploadTotal] = useState(0);
  const [uploadDone, setUploadDone] = useState(0);
  const [savingScope, setSavingScope] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);
  // Photos taken with the in-app camera on a phone, waiting to be saved to the camera roll.
  // The browser only allows that through the share sheet inside a tap, so they collect here
  // and one button saves the whole batch.
  const [rollQueue, setRollQueue] = useState<File[]>([]);
  const [savingRoll, setSavingRoll] = useState(false);
  const [webcamOpen, setWebcamOpen] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  const uploading = pending.length > 0;

  async function loadNotes() {
    if (!roomId) return;
    const { data } = await supabase.from('resto_notes').select('*')
      .eq('room_id', roomId).order('created_at', { ascending: false });
    setNotes((data as Note[]) ?? []);
  }

  async function loadMedia() {
    if (!roomId) return;
    const { data } = await supabase.from('resto_media').select('id, storage_path, type, caption')
      .eq('room_id', roomId).order('created_at', { ascending: false });
    const rows = (data as MediaRow[]) ?? [];
    setMedia(rows);
    // Resolve signed URLs for the private bucket.
    const entries = await Promise.all(rows.map(async r => [r.id, await signedUrl(r.storage_path)] as const));
    setUrls(Object.fromEntries(entries.filter(([, u]) => u)) as Record<string, string>);
    // Latest mold scan per media.
    const ids = rows.map(r => r.id);
    if (ids.length) {
      const { data: srows } = await supabase.from('resto_mold_scans').select('*')
        .in('media_id', ids).order('created_at', { ascending: false });
      const latest: Record<string, MoldScan> = {};
      ((srows as MoldScan[]) ?? []).forEach(s => { if (!latest[s.media_id]) latest[s.media_id] = s; });
      setScans(latest);
    } else {
      setScans({});
    }
  }

  async function loadRoom() {
    if (!roomId) return;
    const { data } = await supabase.from('resto_rooms').select('*').eq('id', roomId).single();
    setRoom(data as Room);
  }

  useEffect(() => {
    void loadRoom();
    void loadNotes();
    void loadMedia();
  }, [roomId, structureId]);

  // Arriving from Add Room: the room already exists as "Room N", so open the name box with
  // that text selected. Typing replaces it; Cancel keeps the default. The flag is cleared
  // so Back / refresh does not pop it open again.
  useEffect(() => {
    if (!room || !(location.state as any)?.rename) return;
    setNameDraft(room.name);
    setRenaming(true);
    nav(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.id]);

  // Flip one surface in or out of scope. Optimistic so the tap is instant, but the
  // Supabase error is READ and surfaced, and the toggle reverts if the write failed:
  // a checklist that lies about what it saved is worse than no checklist.
  async function toggleSurface(col: typeof SURFACES[number]['col']) {
    if (!room || savingScope) return;
    const prev = room[col] !== false;
    const next = !prev;
    setRoom(r => (r ? { ...r, [col]: next } : r));
    setSavingScope(true);
    try {
      const { error } = await supabase.from('resto_rooms').update({ [col]: next }).eq('id', room.id);
      if (error) {
        setRoom(r => (r ? { ...r, [col]: prev } : r));   // revert; nothing was saved
        alert('Could not update the scope: ' + error.message);
      }
    } catch (e: any) {
      setRoom(r => (r ? { ...r, [col]: prev } : r));
      alert('Could not update the scope: ' + (e?.message ?? 'unknown error'));
    } finally {
      setSavingScope(false);
    }
  }

  // Rename the room. Optimistic, and reverts on a failed write. Every screen (this header,
  // the report, the Xactimate export) reads resto_rooms.name live, and the floor plan stores
  // room ids not names, so nothing else has to change when the name does.
  async function saveName() {
    if (!room) return;
    const next = nameDraft.trim();
    if (!next || next === room.name) { setRenaming(false); return; }
    const prev = room.name;
    setRoom(r => (r ? { ...r, name: next } : r));
    setSavingName(true);
    try {
      const { error } = await supabase.from('resto_rooms').update({ name: next }).eq('id', room.id);
      if (error) { setRoom(r => (r ? { ...r, name: prev } : r)); alert('Could not rename the room: ' + error.message); return; }
      setRenaming(false);
    } catch (e: any) {
      setRoom(r => (r ? { ...r, name: prev } : r));
      alert('Could not rename the room: ' + (e?.message ?? 'unknown error'));
    } finally {
      setSavingName(false);
    }
  }

  // Delete the whole room and everything under it. Order matters:
  //   1. Strip this room's block from the structure floor plan FIRST. It is a JSON blob,
  //      not a foreign key, so nothing else removes it, and doing it first means a failure
  //      here leaves the room fully intact and the delete can be retried.
  //   2. Delete the resto_rooms row. The database cascades the sketches, notes, contents,
  //      media rows and mold scans (migration 20260715_room_delete_cascade.sql).
  //   3. Remove the room's photo and video FILES from the bucket. Best effort: the room is
  //      already gone and an orphaned file is harmless, so a storage hiccup must not strand
  //      the tech looking at a room that no longer exists.
  async function deleteRoom() {
    if (!room || !activeOrg || !claimId || !roomId || deleting) return;
    setDeleting(true);
    try {
      if (structureId) {
        const { data: fp } = await supabase.from('resto_structure_floorplans')
          .select('layout_json').eq('structure_id', structureId).maybeSingle();
        const layout = (fp as any)?.layout_json;
        const blocks = layout?.blocks;
        if (Array.isArray(blocks)) {
          const next = blocks.filter((b: any) => b.roomId !== roomId);
          if (next.length !== blocks.length) {
            const { error } = await supabase.from('resto_structure_floorplans')
              .update({ layout_json: { ...layout, blocks: next }, updated_at: new Date().toISOString() })
              .eq('structure_id', structureId);
            if (error) throw new Error('Could not update the floor plan: ' + error.message);
          }
        }
      }

      const { error } = await supabase.from('resto_rooms').delete().eq('id', roomId);
      if (error) throw new Error('Could not delete the room: ' + error.message);

      try { await removeRoomMedia(activeOrg.id, claimId, roomId); } catch { /* orphaned files are harmless */ }

      nav(`/claims/${claimId}/structures/${structureId}`);
    } catch (e: any) {
      alert(e?.message ?? 'Could not delete the room.');
      setDeleting(false);   // stay on the confirm so it can be tried again
    }
  }

  // Upload photos ONE AT A TIME, but show the work as it happens:
  //   - each picked file gets a tile immediately, from a local preview, marked uploading,
  //   - it uploads and inserts, then its tile is removed and the real photo is reloaded,
  //   - a per-file TIMEOUT means a stalled upload fails loudly instead of hanging the batch,
  //   - one failed photo does not abort the rest; it stays visible as an error tile.
  // This is the fix for "stuck on Uploading forever": there is now a real end to every file,
  // and progress the tech can see, so nothing silently parks.
  async function onPickFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const files = Array.from(input.files ?? []);
    input.value = '';   // reset now so the same file can be picked again later
    await uploadFiles(files);
  }

  // The in-app camera on a phone. Same upload, plus the shot is queued for the camera roll,
  // because a photo taken inside a web app is not kept in Photos on its own.
  async function onCameraFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length && canSaveToCameraRoll(files)) setRollQueue(q => [...q, ...files]);
    await uploadFiles(files);
  }

  // "Take photo" opens ScopeBook's own camera on every device: it stays open for as many
  // shots as the room needs instead of returning to this page after each one. If the camera
  // cannot open, it offers the phone's own camera (cameraRef) instead.
  function takePhoto() {
    setWebcamOpen(true);
  }

  // Shots from the in-app camera: queued for the camera roll on a phone (a web app cannot
  // write to Photos on its own), then uploaded to this room like any other photo.
  function onFieldShots(files: File[]) {
    setWebcamOpen(false);
    if (files.length && !isDesktopPointer() && canSaveToCameraRoll(files)) setRollQueue(q => [...q, ...files]);
    void uploadFiles(files);
  }

  async function saveRoll() {
    if (!rollQueue.length || savingRoll) return;
    setSavingRoll(true);
    try {
      const r = await saveToCameraRoll(rollQueue);
      if (r === 'saved') setRollQueue([]);
    } catch (e: any) {
      alert('Could not open the save sheet: ' + (e?.message ?? 'unknown error'));
    } finally {
      setSavingRoll(false);
    }
  }

  async function uploadFiles(files: File[]) {
    if (!files.length || !activeOrg || !claimId || !roomId) return;

    // Seed a tile per file up front so the grid fills instantly with what is coming.
    const items: { key: string; name: string; preview: string; file: File }[] = files.map(file => ({
      key: crypto.randomUUID(), name: file.name, preview: URL.createObjectURL(file), file
    }));
    const tiles: Pending[] = items.map(it => ({ key: it.key, name: it.name, preview: it.preview, status: 'uploading' }));
    setPending(p => [...tiles, ...p]);
    setUploadTotal(t => t + files.length);

    const pos = await getPositionIfEnabled(activeOrg.id);
    let anyOk = false;

    for (const it of items) {
      try {
        const path = await withTimeout(
          uploadMedia(it.file, { orgId: activeOrg.id, claimId, roomId }),
          UPLOAD_TIMEOUT_MS, 'Upload'
        );
        const { error } = await supabase.from('resto_media').insert({
          org_id: activeOrg.id, claim_id: claimId, room_id: roomId,
          type: it.file.type.startsWith('video') ? 'video' : 'photo',
          storage_path: path, captured_at: new Date().toISOString(),
          lat: pos?.lat ?? null, lng: pos?.lng ?? null
        });
        if (error) throw error;
        anyOk = true;
        // Done: drop this tile, free its preview, count it.
        URL.revokeObjectURL(it.preview);
        setPending(p => p.filter(x => x.key !== it.key));
        setUploadDone(d => d + 1);
      } catch (err: any) {
        // Keep the tile, flip it to error, so the tech sees which one did not save.
        setPending(p => p.map(x => x.key === it.key ? { ...x, status: 'error' } : x));
        setUploadDone(d => d + 1);
      }
    }

    // Pull in whatever actually saved. Errored tiles remain until dismissed.
    if (anyOk) await loadMedia();

    // If nothing is left uploading, reset the counters for the next batch.
    setPending(p => {
      if (p.some(x => x.status === 'uploading')) return p;
      setUploadTotal(0); setUploadDone(0);
      return p;
    });
  }

  function dismissError(key: string) {
    setPending(p => {
      const hit = p.find(x => x.key === key);
      if (hit) URL.revokeObjectURL(hit.preview);
      const next = p.filter(x => x.key !== key);
      if (!next.some(x => x.status === 'uploading')) { setUploadTotal(0); setUploadDone(0); }
      return next;
    });
  }

  // Keep the viewer's editable note in sync with whichever photo is open.
  useEffect(() => { setCaption(viewer?.caption ?? ''); }, [viewer]);

  async function saveCaption() {
    if (!viewer) return;
    const c = caption.trim();
    if ((viewer.caption ?? '') === c) return;
    await supabase.from('resto_media').update({ caption: c || null }).eq('id', viewer.id);
    setMedia(ms => ms.map(m => (m.id === viewer.id ? { ...m, caption: c || null } : m)));
    setViewer(v => (v ? { ...v, caption: c || null } : v));
  }

  async function saveNote(body: string) {
    if (!activeOrg || !roomId || !noteEdit) return;
    if (noteEdit.id) await supabase.from('resto_notes').update({ body }).eq('id', noteEdit.id);
    else await supabase.from('resto_notes').insert({ org_id: activeOrg.id, claim_id: claimId, room_id: roomId, body });
    setNoteEdit(null);
    void loadNotes();
  }
  async function deleteNote() {
    if (noteEdit?.id) await supabase.from('resto_notes').delete().eq('id', noteEdit.id);
    setNoteEdit(null);
    void loadNotes();
  }

  async function scanForMold(mediaId: string) {
    const api = import.meta.env.VITE_API_URL;
    if (!api) { alert('Mold scanner is not configured (missing VITE_API_URL).'); return; }
    if (!claimId) return;
    setScanning(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${api}/api/resto/mold-scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
        body: JSON.stringify({ claimId, mediaId })
      });
      const json = await res.json();
      if (!res.ok) { alert('Scan failed: ' + (json.error || res.status)); return; }
      setScans(p => ({ ...p, [mediaId]: json.scan as MoldScan }));
    } catch (e: any) {
      alert('Scan failed: ' + (e?.message ?? 'network error'));
    } finally {
      setScanning(false);
    }
  }

  if (!room) return <div className="p-4 text-gray-400">Loading...</div>;

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'photos', label: 'Photos', badge: media.length || undefined },
    { id: 'notes', label: 'Notes', badge: notes.length || undefined },
    { id: 'contents', label: 'Contents' },
    { id: 'sketches', label: 'Sketches' }
  ];

  const viewerScan = viewer ? scans[viewer.id] : undefined;

  // Surface scope only matters on an affected room. A context-only space (affected =
  // false) has nothing in scope by definition, so the checklist would be four dead
  // toggles; hide it and say why. The affected flag itself is set on the floor plan.
  const affected = room.affected !== false;
  const outOfScope = SURFACES.filter(s => room[s.col] === false).map(s => s.label.toLowerCase());
  const scopeHint = outOfScope.length === 0
    ? 'The whole room is part of the loss. Turn a surface off if it was not affected, for example an unaffected floor under wet walls.'
    : `${joinList(outOfScope).charAt(0).toUpperCase() + joinList(outOfScope).slice(1)} ${outOfScope.length === 1 ? 'is' : 'are'} marked not in scope. Still shown on the documents for reference, but left out of the measurement totals and the estimate.`;

  const errorCount = pending.filter(p => p.status === 'error').length;
  const stillUploading = pending.filter(p => p.status === 'uploading').length;

  return (
    <div>
      <SubHeader title={room.name} />

      {/* Room name, editable. Tap to rename. */}
      <div className="px-4 pt-3">
        <button onClick={() => { setNameDraft(room.name); setRenaming(true); }}
          className="w-full flex items-center justify-between gap-3 bg-white rounded-2xl p-3.5 shadow-soft active:bg-gray-50 text-left">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wide text-gray-400">Room name</div>
            <div className="text-[15px] font-bold text-navy truncate">{room.name}</div>
          </div>
          <span className="shrink-0 w-9 h-9 rounded-xl bg-sky-soft text-sky-deep flex items-center justify-center"><Pencil size={16} /></span>
        </button>
      </div>

      {/* Size of the room, read from and written to its sketch. */}
      {activeOrg && roomId && (
        <div className="px-4 pt-3">
          <RoomSizeCard key={tab === 'sketches' ? 'sk' : 'main'}
            roomId={roomId} orgId={activeOrg.id} structureId={structureId}
            heightFt={room.height_ft}
            onOpenSketch={() => setTab('sketches')}
            onCeilingSaved={ft => setRoom(r => (r ? { ...r, height_ft: ft } : r))} />
        </div>
      )}

      {/* Plastic sheeting put up in this room, by sheet size. On the Measurement Sheet. */}
      {activeOrg && roomId && (
        <div className="px-4 pt-3">
          <PlasticCard roomId={roomId} orgId={activeOrg.id} />
        </div>
      )}

      {/* Which surfaces of this room are part of the loss. Reflected on every document. */}
      {affected && (
        <div className="px-4 pt-3">
          <div className="bg-white rounded-2xl p-3.5 shadow-soft">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-gray-400">Surfaces in scope</span>
              {savingScope && <span className="text-[11px] text-sky-deep font-semibold">Saving...</span>}
            </div>
            <div className="grid grid-cols-4 gap-1.5 mt-2">
              {SURFACES.map(s => {
                const on = room[s.col] !== false;
                return (
                  <button key={s.col} onClick={() => toggleSurface(s.col)} disabled={savingScope}
                    aria-pressed={on}
                    className={`py-2 rounded-xl text-[12px] font-semibold transition disabled:opacity-60 ${on ? 'bg-sky-soft text-sky-deep ring-1 ring-sky/30' : 'bg-gray-100 text-gray-400'}`}>
                    <span className={on ? '' : 'line-through'}>{s.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-gray-400 mt-2 leading-snug">{scopeHint}</p>
          </div>
        </div>
      )}

      <div className="px-4 pt-3">
        <div className="flex gap-1 bg-white rounded-2xl p-1.5 shadow-soft">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex-1 py-2 rounded-xl text-[13px] font-semibold transition ${tab === t.id ? 'bg-gradient-to-br from-sky to-sky-deep text-white shadow-sky' : 'text-gray-500'}`}>
              {t.label}{t.badge ? <span className={`ml-1 text-[10px] rounded-full px-1.5 ${tab === t.id ? 'bg-white/25' : 'bg-gray-200 text-gray-600'}`}>{t.badge}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div className="p-4">
        {tab === 'photos' && (
          <div>
            <input ref={cameraRef} type="file" accept="image/*,video/*" capture="environment"
                   multiple className="hidden" onChange={onCameraFiles} />
            <input ref={libraryRef} type="file" accept="image/*,video/*"
                   multiple className="hidden" onChange={onPickFiles} />
            <div className="grid grid-cols-2 gap-2">
              <button onClick={takePhoto}
                      className="btn-primary py-3 justify-center">
                <Camera size={18} /> Take photo
              </button>
              <button onClick={() => libraryRef.current?.click()}
                      className="btn-soft py-3 justify-center">
                <ImageIcon size={18} /> Upload
              </button>
            </div>

            {/* Photos shot in the app, waiting to go into the phone's camera roll. One tap
                opens the share sheet with all of them; pick Save Images there. */}
            {rollQueue.length > 0 && (
              <div className="mt-3 flex items-center gap-2 bg-sky-soft rounded-2xl p-2 pl-3">
                <Download size={16} className="text-sky-deep shrink-0" />
                <span className="flex-1 min-w-0 text-[12px] font-semibold text-sky-deep leading-snug">
                  {rollQueue.length} new photo{rollQueue.length === 1 ? '' : 's'} not in your camera roll yet
                </span>
                <button onClick={() => void saveRoll()} disabled={savingRoll}
                        className="btn-primary py-2 px-3 text-[12px] shrink-0 disabled:opacity-60">
                  {savingRoll ? 'Opening...' : 'Save to Camera Roll'}
                </button>
                <button onClick={() => setRollQueue([])} aria-label="Dismiss"
                        className="w-8 h-8 rounded-lg text-sky-deep/60 flex items-center justify-center shrink-0">
                  <X size={16} />
                </button>
              </div>
            )}

            {/* Live progress: a real count while photos are landing, so nothing looks stuck. */}
            {stillUploading > 0 && (
              <div className="mt-3 flex items-center gap-2 px-1">
                <span className="w-4 h-4 rounded-full border-2 border-sky border-t-transparent animate-spin" />
                <span className="text-[12px] text-sky-deep font-semibold">
                  Uploading {Math.min(uploadDone + 1, uploadTotal)} of {uploadTotal}...
                </span>
              </div>
            )}
            {stillUploading === 0 && errorCount > 0 && (
              <div className="mt-3 flex items-center gap-2 px-1">
                <TriangleAlert size={15} className="text-red-500 shrink-0" />
                <span className="text-[12px] text-red-600 font-semibold">
                  {errorCount} photo{errorCount === 1 ? '' : 's'} did not upload. Tap it to dismiss, then try again.
                </span>
              </div>
            )}

            {media.length === 0 && pending.length === 0 && <p className="text-gray-400 text-sm mt-3 px-1">No photos yet.</p>}
            {media.length > 0 && <p className="text-[11px] text-gray-400 mt-3 px-1">Tap a photo to view it or scan for mold.</p>}

            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 mt-2">
              {/* In-flight and failed tiles come first, from the local preview, so the tech
                  watches each one resolve. A failed tile is tappable to dismiss. */}
              {pending.map(p => (
                <button key={p.key} onClick={() => p.status === 'error' && dismissError(p.key)}
                        className="relative aspect-square rounded-xl overflow-hidden bg-gray-100">
                  <img src={p.preview} className={`w-full h-full object-cover ${p.status === 'error' ? 'opacity-40' : 'opacity-70'}`} />
                  {p.status === 'uploading' ? (
                    <span className="absolute inset-0 flex items-center justify-center">
                      <span className="w-6 h-6 rounded-full border-2 border-white border-t-transparent animate-spin drop-shadow" />
                    </span>
                  ) : (
                    <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-red-900/20">
                      <TriangleAlert size={18} className="text-white drop-shadow" />
                      <span className="text-[10px] font-bold text-white drop-shadow">Failed, tap to clear</span>
                    </span>
                  )}
                </button>
              ))}
              {media.map(m => {
                const sc = scans[m.id];
                return (
                  <button key={m.id} onClick={() => setViewer(m)}
                          className="relative aspect-square bg-gray-100 rounded-xl overflow-hidden active:scale-[.98] transition">
                    {urls[m.id]
                      ? <img src={urls[m.id]} className="w-full h-full object-cover" />
                      : <div className="w-full h-full animate-pulse bg-gray-200" />}
                    {sc && (
                      <span className={`absolute top-1.5 right-1.5 w-3 h-3 rounded-full ring-2 ring-white ${verdictMeta(sc.verdict).dot}`} />
                    )}
                    {m.caption && (
                      <span className="absolute bottom-1.5 left-1.5 bg-black/50 rounded-md p-1 flex items-center justify-center">
                        <StickyNote size={11} className="text-white" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'notes' && (
          <div className="space-y-2">
            <button onClick={() => setNoteEdit({ body: '' })} className="btn-primary w-full py-3">
              <Plus size={16} /> Add note
            </button>
            {notes.length === 0 && <p className="text-gray-400 text-sm">There are no notes in this room.</p>}
            {notes.map(n => (
              <div key={n.id} onClick={() => setNoteEdit({ id: n.id, body: n.body })}
                className="card whitespace-pre-wrap text-sm active:scale-[.99] transition cursor-pointer">{n.body}</div>
            ))}
          </div>
        )}
        {noteEdit && (
          <NoteSheet title={noteEdit.id ? 'Edit note' : 'New note'} initial={noteEdit.body}
            placeholder="Measurements, scope, observations…"
            onSave={saveNote} onDelete={noteEdit.id ? deleteNote : undefined} onClose={() => setNoteEdit(null)} />
        )}

        {tab === 'contents' && activeOrg && claimId && roomId && (
          <ContentsTab roomId={roomId} claimId={claimId} orgId={activeOrg.id} />
        )}

        {tab === 'sketches' && activeOrg && claimId && roomId && (
          <SketchesTab roomId={roomId} roomName={room?.name} claimId={claimId} orgId={activeOrg.id} structureId={structureId} />
        )}
      </div>

      {/* Remove the whole room and everything in it. Kept quiet at the very bottom, behind
          a confirm, because it is irreversible. */}
      <div className="px-4 pb-10 pt-1">
        <button onClick={() => setConfirmDelete(true)}
          className="w-full py-3 rounded-xl font-semibold text-red-600 border border-red-200 active:bg-red-50 flex items-center justify-center gap-2">
          <Trash2 size={16} /> Delete this room
        </button>
      </div>

      {webcamOpen && (
        <FieldCamera title={room?.name || 'Room'} subtitle="Photos go to this room"
          onClose={() => setWebcamOpen(false)}
          onDone={onFieldShots}
          onUseNative={() => { setWebcamOpen(false); cameraRef.current?.click(); }} />
      )}

      {/* Photo viewer + mold scan */}
      {viewer && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-3"
             onClick={() => setViewer(null)}>
          <div className="bg-white rounded-3xl w-full max-w-md max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="relative">
              {urls[viewer.id] && <img src={urls[viewer.id]} className="w-full max-h-[52vh] object-contain bg-gray-900 rounded-t-3xl" />}
              <button onClick={() => setViewer(null)}
                      className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/45 text-white flex items-center justify-center">
                <X size={18} />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wide text-gray-400">Note</span>
                <textarea value={caption} onChange={e => setCaption(e.target.value)} onBlur={saveCaption}
                          placeholder="Add a note about this photo (prints under it in the report)" rows={2}
                          className="w-full mt-1 border border-gray-200 rounded-xl px-3 py-2.5 text-[16px] resize-none focus:outline-none focus:border-sky" />
              </div>
              {viewerScan ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${verdictMeta(viewerScan.verdict).cls}`}>
                      {verdictMeta(viewerScan.verdict).label}
                    </span>
                    <span className="text-xs font-semibold text-gray-400">{viewerScan.confidence ?? 0}% confidence</span>
                  </div>
                  {viewerScan.summary && <p className="text-sm text-gray-600">{viewerScan.summary}</p>}
                  {viewerScan.indicators?.length > 0 && (
                    <ul className="text-[13px] text-gray-500 space-y-1">
                      {viewerScan.indicators.map((ind, i) => (
                        <li key={i} className="flex gap-2"><span className="text-gray-300">•</span>{ind}</li>
                      ))}
                    </ul>
                  )}
                  {viewerScan.recommend_lab_sampling && (
                    <div className="flex gap-2 items-start bg-amber-50 text-amber-800 rounded-xl p-3 text-[13px]">
                      <TriangleAlert size={16} className="shrink-0 mt-0.5" />
                      <span>Confirm with lab or air sampling. This is a visual screening, not a lab diagnosis.</span>
                    </div>
                  )}
                  <button onClick={() => scanForMold(viewer.id)} disabled={scanning}
                          className="btn-soft w-full py-2.5 text-sm disabled:opacity-50">
                    <Microscope size={16} /> {scanning ? 'Scanning...' : 'Scan again'}
                  </button>
                </div>
              ) : (
                <>
                  <button onClick={() => scanForMold(viewer.id)} disabled={scanning}
                          className="btn-primary w-full py-3 disabled:opacity-50">
                    <Microscope size={18} /> {scanning ? 'Scanning...' : 'Scan for mold'}
                  </button>
                  <p className="text-[11px] text-gray-400 text-center">AI visual screening. Not a lab diagnosis.</p>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Rename the room. */}
      {renaming && (
        <div className="fixed inset-0 z-[75] flex items-start justify-center px-6" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 12vh)' }}>
          <div className="absolute inset-0 bg-navy/40" onClick={() => { if (!savingName) setRenaming(false); }} />
          <div className="relative w-full max-w-sm bg-white rounded-2xl shadow-xl p-4">
            <div className="font-display font-bold text-lg text-navy">Rename room</div>
            <input value={nameDraft} onChange={e => setNameDraft(e.target.value)} autoFocus
              onFocus={e => e.currentTarget.select()}
              placeholder="Room name"
              onKeyDown={e => { if (e.key === 'Enter') saveName(); }}
              className="w-full border border-gray-200 rounded-xl px-3.5 py-3 mt-3 text-[16px] focus:outline-none focus:border-sky" />
            <div className="flex gap-2 mt-4">
              <button onClick={() => setRenaming(false)} disabled={savingName}
                className="flex-1 border border-gray-200 rounded-xl py-3 font-semibold text-gray-600 active:bg-gray-50 disabled:opacity-50">Cancel</button>
              <button onClick={saveName} disabled={savingName || !nameDraft.trim()}
                className="btn-primary flex-1 py-3 justify-center disabled:opacity-50">{savingName ? 'Saving...' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Deleting a room takes its photos, notes, contents and moisture maps with it. Ask. */}
      {confirmDelete && (
        <div className="fixed inset-0 z-[75] flex items-start justify-center px-6" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 12vh)' }}>
          <div className="absolute inset-0 bg-navy/40" onClick={() => { if (!deleting) setConfirmDelete(false); }} />
          <div className="relative w-full max-w-sm bg-white rounded-2xl shadow-xl p-4">
            <div className="font-display font-bold text-lg text-navy">Delete {room.name}?</div>
            <p className="text-xs text-gray-500 mt-1 leading-relaxed">
              This permanently removes the room and everything in it: its photos, notes, contents and moisture maps. It cannot be undone.
            </p>
            <button onClick={deleteRoom} disabled={deleting}
              className="w-full py-3 mt-4 rounded-xl font-semibold text-white bg-red-600 active:bg-red-700 disabled:opacity-50 flex items-center justify-center gap-2">
              <Trash2 size={16} /> {deleting ? 'Deleting...' : `Delete ${room.name}`}
            </button>
            <button onClick={() => setConfirmDelete(false)} disabled={deleting}
              className="w-full py-3 mt-2 rounded-xl font-semibold text-gray-600 active:bg-gray-50 disabled:opacity-50">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}