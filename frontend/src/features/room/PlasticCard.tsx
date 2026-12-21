import { useEffect, useState } from 'react';
import { Layers, Plus, Minus, Trash2, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatFeetInches } from '../../lib/feetInches';
import { FeetInchesInput } from '../../components/FeetInchesInput';

// PLASTIC SHEETING USED IN THIS ROOM
//
// Containment, floor protection, zip walls: the tech logs each size of sheet that went up,
// length x width and how many of that size, and the room shows the square footage. Rows
// live in resto_room_plastic (one per size), and the Measurement Sheet lists them under
// the room with a job total, so the plastic is on paper for the estimator.

interface Sheet { id: string; length_ft: number; width_ft: number; qty: number }

const sf = (s: { length_ft: number; width_ft: number; qty: number }) => Number(s.length_ft) * Number(s.width_ft) * Number(s.qty);
const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });

export function PlasticCard({ roomId, orgId }: { roomId: string; orgId: string }) {
  const [rows, setRows] = useState<Sheet[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<Sheet | 'new' | null>(null);

  async function load() {
    const { data } = await supabase.from('resto_room_plastic').select('id, length_ft, width_ft, qty')
      .eq('room_id', roomId).order('created_at');
    setRows(((data as Sheet[]) ?? []).map(r => ({ ...r, length_ft: Number(r.length_ft), width_ft: Number(r.width_ft) })));
    setLoaded(true);
  }
  useEffect(() => { void load(); }, [roomId]);

  const total = rows.reduce((t, r) => t + sf(r), 0);
  const sheets = rows.reduce((t, r) => t + r.qty, 0);

  if (!loaded) return null;

  return (
    <div className="bg-white rounded-2xl p-3.5 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0"><Layers size={14} /></span>
          <span className="text-[11px] font-bold uppercase tracking-wide text-gray-400">Plastic Sheeting</span>
          {rows.length > 0 && (
            <span className="text-[13px] font-bold text-navy truncate">{fmt(total)} SF · {sheets} sheet{sheets === 1 ? '' : 's'}</span>
          )}
        </div>
        <button onClick={() => setEditing('new')}
                className="shrink-0 h-8 px-2.5 rounded-lg bg-sky-soft text-sky-deep text-[12px] font-semibold flex items-center gap-1">
          <Plus size={13} /> Add Plastic
        </button>
      </div>

      {rows.length > 0 && (
        <div className="mt-2.5 space-y-1.5">
          {rows.map(r => (
            <button key={r.id} onClick={() => setEditing(r)}
                    className="w-full flex items-center gap-2 rounded-xl bg-amber-50/70 px-3 py-2 text-left active:scale-[.99] transition">
              <span className="flex-1 min-w-0 text-[13px] font-semibold text-navy">
                {formatFeetInches(r.length_ft)} x {formatFeetInches(r.width_ft)}
                {r.qty > 1 && <span className="text-gray-500 font-medium"> · {r.qty} sheets</span>}
              </span>
              <span className="text-[13px] font-bold text-amber-700 shrink-0">{fmt(sf(r))} SF</span>
            </button>
          ))}
        </div>
      )}

      {editing && (
        <PlasticSheet initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (v) => {
            if (editing === 'new') {
              const { error } = await supabase.from('resto_room_plastic').insert({ org_id: orgId, room_id: roomId, ...v });
              if (error) throw error;
            } else {
              const { error } = await supabase.from('resto_room_plastic').update(v).eq('id', editing.id);
              if (error) throw error;
            }
            await load();
          }}
          onDelete={editing === 'new' ? undefined : async () => {
            const { error } = await supabase.from('resto_room_plastic').delete().eq('id', editing.id);
            if (error) throw error;
            await load();
          }} />
      )}
    </div>
  );
}

function PlasticSheet({ initial, onClose, onSave, onDelete }: {
  initial: Sheet | null;
  onClose: () => void;
  onSave: (v: { length_ft: number; width_ft: number; qty: number }) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [length, setLength] = useState<number | null>(initial?.length_ft ?? null);
  const [width, setWidth] = useState<number | null>(initial?.width_ft ?? null);
  const [qty, setQty] = useState(initial?.qty ?? 1);
  const [busy, setBusy] = useState(false);
  const ok = !!length && length > 0 && !!width && width > 0 && qty > 0;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); onClose(); }
    catch (e: any) { alert('Could not save: ' + (e?.message ?? 'unknown error')); }
    finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-navy/40" onClick={() => { if (!busy) onClose(); }} />
      <div className="relative w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-xl p-4"
           style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 1rem)' }}>
        <div className="flex items-center justify-between mb-3">
          <div className="font-display font-bold text-lg text-navy">{initial ? 'Edit Plastic' : 'Add Plastic'}</div>
          <button onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center"><X size={17} /></button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-gray-400 mb-1">Length</div>
            <FeetInchesInput initialFt={length} onChange={setLength} autoFocus={!initial} compact />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-gray-400 mb-1">Width</div>
            <FeetInchesInput initialFt={width} onChange={setWidth} compact />
          </div>
        </div>

        <div className="mt-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-gray-400 mb-1">Sheets This Size</div>
          <div className="flex items-center gap-2">
            <button onClick={() => setQty(q => Math.max(1, q - 1))} aria-label="One less"
                    className="w-11 h-11 rounded-xl bg-gray-100 text-navy flex items-center justify-center"><Minus size={18} /></button>
            <input type="number" inputMode="numeric" min={1} value={qty}
                   onChange={e => setQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                   className="w-20 h-11 text-center border border-gray-200 rounded-xl text-[16px] font-bold focus:outline-none focus:border-sky" />
            <button onClick={() => setQty(q => q + 1)} aria-label="One more"
                    className="w-11 h-11 rounded-xl bg-gray-100 text-navy flex items-center justify-center"><Plus size={18} /></button>
            <span className="ml-auto text-right">
              <span className="block text-[11px] text-gray-400">Square Feet</span>
              <span className="block text-[18px] font-bold text-amber-700">{ok ? fmt((length as number) * (width as number) * qty) : '-'}</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 mt-4">
          {onDelete ? (
            <button onClick={() => { if (confirm('Delete this plastic entry?')) void run(onDelete); }} disabled={busy}
                    className="py-3 rounded-xl text-sm font-semibold text-red-600 bg-red-50 flex items-center justify-center gap-1.5 disabled:opacity-50">
              <Trash2 size={15} /> Delete
            </button>
          ) : (
            <button onClick={onClose} disabled={busy} className="btn-soft py-3 justify-center text-sm disabled:opacity-50">Cancel</button>
          )}
          <button onClick={() => void run(() => onSave({ length_ft: length as number, width_ft: width as number, qty }))}
                  disabled={!ok || busy} className="btn-primary py-3 justify-center text-sm disabled:opacity-50">
            {busy ? 'Saving...' : initial ? 'Save' : 'Add'}
          </button>
        </div>
      </div>
    </div>
  );
}
