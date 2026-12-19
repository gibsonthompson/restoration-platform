import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, ShieldX, ChevronDown, ChevronRight, Check, AlertTriangle, X } from 'lucide-react';
import { type ReadinessResult, type CheckStatus } from '../lib/claimReadiness';

// Pre-submission "scrub-proof" readiness card. Presentational: the claim page
// computes the result as part of its single load and passes it in, so this card
// appears with the rest of the page instead of fetching on its own and popping
// in a beat later.
export function ClaimReadiness({ result }: { result: ReadinessResult }) {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);

  if (!result) return null;

  const theme = {
    ready: { bg: 'from-emerald-500 to-emerald-600', ring: 'text-emerald-500', Icon: ShieldCheck, label: 'Carrier-ready' },
    gaps: { bg: 'from-amber-500 to-amber-600', ring: 'text-amber-500', Icon: ShieldAlert, label: 'Minor gaps' },
    not_ready: { bg: 'from-red-500 to-red-600', ring: 'text-red-500', Icon: ShieldX, label: 'Not ready' }
  }[result.level];

  const StatusIcon = ({ s }: { s: CheckStatus }) =>
    s === 'pass' ? <Check size={15} className="text-emerald-500" /> :
    s === 'warn' ? <AlertTriangle size={15} className="text-amber-500" /> :
    <X size={15} className="text-red-500" />;

  const issues = result.checks.filter((c) => c.status !== 'pass');

  return (
    <div className="card !p-0 overflow-hidden">
      <button onClick={() => setOpen((v) => !v)} className="w-full flex items-center gap-3 p-3.5 text-left active:bg-gray-50 transition">
        <div className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${theme.bg} text-white flex flex-col items-center justify-center shrink-0`}>
          <span className="text-[15px] font-bold leading-none">{result.score}</span>
          <span className="text-[8px] opacity-80 leading-none mt-0.5">/100</span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-bold text-sm flex items-center gap-1.5"><theme.Icon size={15} className={theme.ring} /> Claim Readiness</div>
          <div className="text-[11px] text-gray-400 mt-0.5">
            {theme.label} · {result.passCount}/{result.total} checks pass{issues.length ? ` · ${issues.length} to fix` : ''}
          </div>
        </div>
        {open ? <ChevronDown size={18} className="text-gray-300 shrink-0" /> : <ChevronRight size={18} className="text-gray-300 shrink-0" />}
      </button>

      {open && (
        <div className="px-3.5 pb-3 border-t border-gray-100">
          {result.checks.map((c) => (
            <button key={c.id} onClick={() => c.to && nav(c.to)}
              className="w-full flex items-start gap-2.5 py-2.5 border-b border-gray-50 last:border-0 text-left active:bg-gray-50 transition">
              <span className="mt-0.5 shrink-0"><StatusIcon s={c.status} /></span>
              <div className="flex-1 min-w-0">
                <div className={`text-[13px] font-semibold ${c.status === 'fail' ? 'text-red-600' : c.status === 'warn' ? 'text-amber-700' : 'text-gray-700'}`}>{c.label}</div>
                <div className="text-[11px] text-gray-400 mt-0.5">{c.detail}</div>
              </div>
              {c.to && c.status !== 'pass' && <ChevronRight size={15} className="text-gray-300 shrink-0 mt-0.5" />}
            </button>
          ))}
          <p className="text-[10px] text-gray-400 pt-2 leading-snug">
            Predicts what an adjuster is likely to challenge. Fix the flagged items before you send the report.
          </p>
        </div>
      )}
    </div>
  );
}

// Compact version for the claim header: a small pill that sits in the chip row beside the
// loss type. Tapping it opens the same checklist in a sheet, so nothing is lost by shrinking
// the card, and each flagged item still jumps straight to where it gets fixed.
export function ClaimReadinessPill({ result }: { result: ReadinessResult }) {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  if (!result) return null;

  const tone = {
    ready: { cls: 'bg-emerald-500 text-white', Icon: ShieldCheck, label: 'Carrier-Ready', ring: 'text-emerald-500' },
    gaps: { cls: 'bg-amber-400 text-navy', Icon: ShieldAlert, label: 'Minor Gaps', ring: 'text-amber-500' },
    not_ready: { cls: 'bg-red-500 text-white', Icon: ShieldX, label: 'Not Ready', ring: 'text-red-500' }
  }[result.level];

  const StatusIcon = ({ s }: { s: CheckStatus }) =>
    s === 'pass' ? <Check size={15} className="text-emerald-500" /> :
    s === 'warn' ? <AlertTriangle size={15} className="text-amber-500" /> :
    <X size={15} className="text-red-500" />;

  const issues = result.checks.filter(c => c.status !== 'pass');

  return (
    <>
      <button onClick={() => setOpen(true)}
              className={`${tone.cls} text-[11px] font-bold px-2.5 py-1.5 rounded-full inline-flex items-center gap-1.5 active:scale-95 transition`}>
        <tone.Icon size={12} /> Ready {result.score}/100
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-navy/40" onClick={() => setOpen(false)} />
          <div className="relative w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-xl max-h-[85vh] flex flex-col">
            <div className="flex items-center gap-3 p-4 border-b border-gray-100">
              <div className={`w-11 h-11 rounded-2xl ${tone.cls} flex flex-col items-center justify-center shrink-0`}>
                <span className="text-[15px] font-bold leading-none">{result.score}</span>
                <span className="text-[8px] opacity-80 leading-none mt-0.5">/100</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-bold text-sm flex items-center gap-1.5 text-navy"><tone.Icon size={15} className={tone.ring} /> Claim Readiness</div>
                <div className="text-[11px] text-gray-400 mt-0.5">
                  {tone.label} · {result.passCount}/{result.total} checks pass{issues.length ? ` · ${issues.length} to fix` : ''}
                </div>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Close"
                      className="w-8 h-8 rounded-lg bg-gray-100 text-gray-500 flex items-center justify-center shrink-0"><X size={17} /></button>
            </div>
            <div className="overflow-y-auto px-4 pb-4" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 1rem)' }}>
              {result.checks.map(c => (
                <button key={c.id} onClick={() => { if (c.to) { setOpen(false); nav(c.to); } }}
                  className="w-full flex items-start gap-2.5 py-2.5 border-b border-gray-50 last:border-0 text-left active:bg-gray-50 transition">
                  <span className="mt-0.5 shrink-0"><StatusIcon s={c.status} /></span>
                  <div className="flex-1 min-w-0">
                    <div className={`text-[13px] font-semibold ${c.status === 'fail' ? 'text-red-600' : c.status === 'warn' ? 'text-amber-700' : 'text-gray-700'}`}>{c.label}</div>
                    <div className="text-[11px] text-gray-400 mt-0.5">{c.detail}</div>
                  </div>
                  {c.to && c.status !== 'pass' && <ChevronRight size={15} className="text-gray-300 shrink-0 mt-0.5" />}
                </button>
              ))}
              <p className="text-[10px] text-gray-400 pt-2 leading-snug">
                Predicts what an adjuster is likely to challenge. Fix the flagged items before you send the report.
              </p>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
