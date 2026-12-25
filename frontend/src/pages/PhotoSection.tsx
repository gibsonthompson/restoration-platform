import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Camera, Plus, X, Pencil, Trash2, Loader2, Image as ImageIcon } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { BUCKET } from '../lib/storage';
import { SubHeader } from '../components/SubHeader';
import { FieldCamera } from '../components/FieldCamera';

// PHOTO SECTION
//
// A named group of photos on a job that belongs to no room: "Exterior", "Equipment",
// "Receipts", "Before Photos". The tech names it, then adds photos to it.
//
// In the homeowner Photos & Notes pack every section prints after the rooms, under its own
// name, in the order the sections and photos are arranged in the pack preview. Sections are
// NOT in the carrier report, which is built room by room.
//
// Photos here are ordinary resto_media rows with room_id null and section_id set, so the
// job's all-photos screen shows them too. Deleting the section deletes its photos.

interface Section { id: string; org_id: string; claim_id: string; name: string }
interface Photo { id: string; storage_path: string; caption: string | null; captured_at: string | null; sort_order: number | null }

export default function PhotoSection() {
  const { claimId, sectionId } = useParams();
  const nav = useNavigate();
  const [section, setSection] = useState<Section | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [viewer, setViewer] = useState<Photo | null>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [webcam, setWebcam] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);

  async function load() {
    if (!sectionId) return;
    const { data: s } = await supabase.from('resto_photo_sections').select('id, org_id, claim_id, name').eq('id', sectionId).maybeSingle();
    setSection((s as Section) ?? null);
    const { data: ph } = await supabase.from('resto_media').select('id, storage_path, caption, captured_at, sort_order')
      .eq('section_id', sectionId)
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('captured_at', { ascending: true });
    const rows = (ph as Photo[]) ?? [];
    setPhotos(rows);
    setLoading(false);
    if (rows.length) {
      const { data } = await supabase.storage.from(BUCKET).createSignedUrls(rows.map(p => p.storage_path), 3600);
      const map: Record<string, string> = {};
      (data ?? []).forEach((d, i) => { if (d?.signedUrl) map[rows[i].id] = d.signedUrl; });
      setUrls(map);
    }
  }
  useEffect(() => { void load(); }, [sectionId]);

  async function upload(files: File[]) {
    if (!files.length || !section) return;
    let nextSort = photos.reduce((m, p) => Math.max(m, p.sort_order ?? -1), photos.length - 1) + 1;
    const failed: string[] = [];
    setUploading({ done: 0, total: files.length });
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      try {
        const ext = (f.name.split('.').pop() || 'jpg').toLowerCase();
        const path = `${section.org_id}/${section.claim_id}/sections/${section.id}/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
        if (upErr) throw upErr;
        const { data: row, error: insErr } = await supabase.from('resto_media').insert({
          org_id: section.org_id, claim_id: section.claim_id, room_id: null, section_id: section.id, type: 'photo',
          storage_path: path, captured_at: new Date().toISOString(), sort_order: nextSort++
        }).select('id, storage_path, caption, captured_at, sort_order').single();
        if (insErr || !row) { await supabase.storage.from(BUCKET).remove([path]); throw insErr ?? new Error('not saved'); }
        setPhotos(ps => [...ps, row as Photo]);
        const { data: su } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
        if (su?.signedUrl) setUrls(u => ({ ...u, [(row as Photo).id]: su.signedUrl }));
      } catch (e: any) {
        failed.push(`${f.name}: ${e?.message ?? 'unknown error'}`);
      }
      setUploading({ done: i + 1, total: files.length });
    }
    setUploading(null);
    if (failed.length) alert(`${failed.length} photo${failed.length === 1 ? '' : 's'} could not be added:\n` + failed.join('\n'));
  }

  // ScopeBook's own camera: stays open for as many shots as needed (see FieldCamera).
  function takePhoto() {
    setWebcam(true);
  }

  async function saveName() {
    const v = nameDraft.trim();
    if (!section || !v) { setRenaming(false); return; }
    const { error } = await supabase.from('resto_photo_sections').update({ name: v }).eq('id', section.id);
    if (error) { alert('Could not rename: ' + error.message); return; }
    setSection({ ...section, name: v });
    setRenaming(false);
  }

  async function deleteSection() {
    if (!section) return;
    if (!confirm(`Delete "${section.name}" and its ${photos.length} photo${photos.length === 1 ? '' : 's'}? This cannot be undone.`)) return;
    const paths = photos.map(p => p.storage_path);
    const { error } = await supabase.from('resto_photo_sections').delete().eq('id', section.id);
    if (error) { alert('Could not delete: ' + error.message); return; }
    if (paths.length) await supabase.storage.from(BUCKET).remove(paths);
    nav(`/claims/${claimId}`, { replace: true });
  }

  async function saveCaption() {
    if (!viewer) return;
    const c = captionDraft.trim() || null;
    const { error } = await supabase.from('resto_media').update({ caption: c }).eq('id', viewer.id);
    if (error) { alert('Could not save: ' + error.message); return; }
    setPhotos(ps => ps.map(p => (p.id === viewer.id ? { ...p, caption: c } : p)));
    setViewer(null);
  }

  async function deletePhoto() {
    if (!viewer || !confirm('Delete this photo? This cannot be undone.')) return;
    const { error } = await supabase.from('resto_media').delete().eq('id', viewer.id);
    if (error) { alert('Could not delete: ' + error.message); return; }
    await supabase.storage.from(BUCKET).remove([viewer.storage_path]);
    setPhotos(ps => ps.filter(p => p.id !== viewer.id));
    setViewer(null);
  }

  if (loading) return <div className="p-4 text-gray-400">Loading...</div>;
  if (!section) return <div className="p-4 text-gray-400">This section no longer exists.</div>;

  return (
    <div className="pb-28">
      <SubHeader title={section.name} subtitle={`${photos.length} photo${photos.length === 1 ? '' : 's'} · Photo Section`} />

      <div className="p-4 space-y-3">
        {/* Name: tap to change it. It prints as this section's heading in the pack. */}
        {renaming ? (
          <div className="card !p-3 flex items-center gap-2">
            <input value={nameDraft} onChange={e => setNameDraft(e.target.value)} autoFocus
                   onFocus={e => e.currentTarget.select()}
                   onKeyDown={e => { if (e.key === 'Enter') void saveName(); }}
                   className="flex-1 border border-gray-200 rounded-xl px-3 py-2.5 text-[16px] focus:outline-none focus:border-sky" />
            <button onClick={() => void saveName()} className="btn-primary py-2.5 px-4 text-sm">Save</button>
          </div>
        ) : (
          <button onClick={() => { setNameDraft(section.name); setRenaming(true); }}
                  className="card !p-3 w-full flex items-center gap-3 text-left active:scale-[.99] transition">
            <span className="w-9 h-9 rounded-xl bg-aqua-soft text-aqua-deep flex items-center justify-center shrink-0"><ImageIcon size={17} /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-400">Section Name</span>
              <span className="block font-bold text-[15px] text-navy truncate">{section.name}</span>
            </span>
            <Pencil size={15} className="text-gray-300 shrink-0" />
          </button>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button onClick={takePhoto} disabled={!!uploading} className="btn-primary py-3 justify-center disabled:opacity-60">
            <Camera size={18} /> Take Photo
          </button>
          <button onClick={() => pickRef.current?.click()} disabled={!!uploading} className="btn-soft py-3 justify-center disabled:opacity-60">
            <Plus size={18} /> Upload
          </button>
        </div>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" multiple className="hidden"
               onChange={e => { const f = Array.from(e.target.files ?? []); e.target.value = ''; void upload(f); }} />
        <input ref={pickRef} type="file" accept="image/*" multiple className="hidden"
               onChange={e => { const f = Array.from(e.target.files ?? []); e.target.value = ''; void upload(f); }} />

        {uploading && (
          <div className="flex items-center gap-2 text-sky-deep text-sm font-semibold px-1">
            <Loader2 size={15} className="animate-spin" /> Adding {Math.min(uploading.done + 1, uploading.total)} of {uploading.total}...
          </div>
        )}

        {photos.length === 0 && !uploading && (
          <p className="text-gray-400 text-sm px-1 leading-relaxed">
            No photos yet. These print in the homeowner Photos & Notes pack after the rooms, under "{section.name}".
          </p>
        )}

        {photos.length > 0 && (
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {photos.map(p => (
              <button key={p.id} onClick={() => { setViewer(p); setCaptionDraft(p.caption ?? ''); }}
                      className="relative aspect-square rounded-xl overflow-hidden bg-gray-100 active:scale-[.98] transition">
                {urls[p.id] ? <img src={urls[p.id]} alt="" loading="lazy" className="w-full h-full object-cover" />
                  : <span className="w-full h-full flex items-center justify-center"><Loader2 size={14} className="animate-spin text-gray-300" /></span>}
                {p.caption && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent text-white text-[10px] font-semibold px-1.5 pt-3 pb-1 truncate text-left">{p.caption}</span>}
              </button>
            ))}
          </div>
        )}

        <button onClick={() => void deleteSection()}
                className="w-full mt-4 py-2.5 rounded-xl text-[13px] font-semibold text-red-600 bg-red-50 flex items-center justify-center gap-1.5">
          <Trash2 size={14} /> Delete Section
        </button>
      </div>

      {viewer && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-navy/60" onClick={() => setViewer(null)} />
          <div className="relative w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-xl p-4 max-h-[92vh] overflow-y-auto"
               style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 1rem)' }}>
            <div className="flex items-center justify-between mb-3">
              <div className="font-display font-bold text-lg text-navy">Photo</div>
              <button onClick={() => setViewer(null)} aria-label="Close" className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center"><X size={17} /></button>
            </div>
            {urls[viewer.id] && <img src={urls[viewer.id]} alt="" className="w-full max-h-[50vh] object-contain rounded-xl bg-gray-100 mb-3" />}
            <input value={captionDraft} onChange={e => setCaptionDraft(e.target.value)} placeholder="Caption (optional)"
                   onKeyDown={e => { if (e.key === 'Enter') void saveCaption(); }}
                   className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-[16px] focus:outline-none focus:border-sky" />
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button onClick={() => void deletePhoto()} className="py-3 rounded-xl text-sm font-semibold text-red-600 bg-red-50 flex items-center justify-center gap-1.5">
                <Trash2 size={15} /> Delete
              </button>
              <button onClick={() => void saveCaption()} className="btn-primary py-3 justify-center text-sm">Save</button>
            </div>
          </div>
        </div>
      )}

      {webcam && (
        <FieldCamera title={section.name} subtitle="Photos go to this section"
          onClose={() => setWebcam(false)}
          onDone={files => { setWebcam(false); void upload(files); }}
          onUseNative={() => { setWebcam(false); cameraRef.current?.click(); }} />
      )}
    </div>
  );
}
