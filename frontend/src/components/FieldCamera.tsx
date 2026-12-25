import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, RefreshCw, Zap, ZapOff, Trash2, Check, Camera, TriangleAlert } from 'lucide-react';

// FIELD CAMERA: shoot a whole room without ever leaving it.
//
// The phone's own camera (<input capture>) takes ONE photo, then drops the tech back on the
// page, so a 30-photo room is 30 round trips. This is ScopeBook's own camera, full screen,
// staying open:
//   - the room name is across the top the whole time, so there is no doubt where photos go
//   - tap the shutter as fast as you like; each shot lands in the strip at the bottom
//   - tap a shot in the strip to look at it big or delete it
//   - Done hands every shot back at once, to the same upload the page already uses
//
// The picture comes from the camera's highest-resolution mode the browser will give
// (ImageCapture.takePhoto where the phone supports it, otherwise the largest video frame).
// If the camera cannot be opened (permission refused, no camera), it says so and offers the
// phone's own camera instead, so the tech is never stuck.

export function FieldCamera({ title, subtitle, onDone, onClose, onUseNative }: {
  title: string;
  subtitle?: string;
  onDone: (files: File[]) => void;
  onClose: () => void;
  onUseNative?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [torchOk, setTorchOk] = useState(false);
  const [torch, setTorch] = useState(false);
  const [shots, setShots] = useState<{ file: File; url: string }[]>([]);
  const [flash, setFlash] = useState(false);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<number | null>(null);
  const shotsRef = useRef(shots);
  shotsRef.current = shots;

  function stop() {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setReady(false); setError(null); setTorch(false);
      if (!navigator.mediaDevices?.getUserMedia) { setError('This browser cannot open the camera here.'); return; }
      stop();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: facing }, width: { ideal: 4032 }, height: { ideal: 3024 } }
        });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) { v.srcObject = stream; await v.play().catch(() => {}); }
        const track = stream.getVideoTracks()[0];
        const caps: any = track?.getCapabilities ? track.getCapabilities() : {};
        setTorchOk(!!caps?.torch);
        setReady(true);
      } catch (e: any) {
        if (cancelled) return;
        setError(e?.name === 'NotAllowedError'
          ? 'Camera access is turned off for ScopeBook. Allow the camera in your browser or phone settings, or use the phone camera below.'
          : 'The camera could not start. It may be in use by another app.');
      }
    })();
    return () => { cancelled = true; };
  }, [facing]);

  // Release the camera and every preview when the screen closes.
  useEffect(() => () => { stop(); shotsRef.current.forEach(s => URL.revokeObjectURL(s.url)); }, []);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try { await track.applyConstraints({ advanced: [{ torch: !torch } as any] }); setTorch(t => !t); } catch { setTorchOk(false); }
  }

  async function grab(): Promise<Blob | null> {
    const track = streamRef.current?.getVideoTracks()[0];
    const IC = (window as any).ImageCapture;
    if (track && IC) {
      try { return await new IC(track).takePhoto(); } catch { /* fall back to the video frame */ }
    }
    const v = videoRef.current;
    if (!v || !v.videoWidth) return null;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    return await new Promise<Blob | null>(res => c.toBlob(res, 'image/jpeg', 0.92));
  }

  async function shoot() {
    if (!ready || busy) return;
    setBusy(true);
    setFlash(true); setTimeout(() => setFlash(false), 110);
    try { navigator.vibrate?.(10); } catch { /* not supported */ }
    try {
      const blob = await grab();
      if (!blob) return;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = new File([blob], `photo-${stamp}.jpg`, { type: blob.type || 'image/jpeg' });
      setShots(s => [...s, { file, url: URL.createObjectURL(blob) }]);
    } finally { setBusy(false); }
  }

  function removeShot(i: number) {
    setShots(s => { URL.revokeObjectURL(s[i].url); return s.filter((_, j) => j !== i); });
    setView(null);
  }

  function done() {
    stop();
    const files = shots.map(s => s.file);
    shots.forEach(s => URL.revokeObjectURL(s.url));
    onDone(files);
  }

  function close() {
    if (shots.length && !confirm(`Discard ${shots.length} photo${shots.length === 1 ? '' : 's'}? They have not been added yet.`)) return;
    stop();
    shots.forEach(s => URL.revokeObjectURL(s.url));
    onClose();
  }

  // Space or Enter shoots on a computer; Escape closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (view != null) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); void shoot(); }
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => { stripRef.current?.scrollTo({ left: 99999, behavior: 'smooth' }); }, [shots.length]);

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black flex flex-col select-none" style={{ WebkitUserSelect: 'none' }}>
      {/* where these photos are going */}
      <div className="absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 px-3"
           style={{ paddingTop: 'calc(env(safe-area-inset-top) + 0.6rem)' }}>
        <button onClick={close} aria-label="Close"
                className="w-10 h-10 rounded-full bg-black/45 text-white flex items-center justify-center backdrop-blur"><X size={20} /></button>
        <div className="flex-1 min-w-0 text-center">
          <div className="inline-block max-w-full bg-black/55 backdrop-blur rounded-2xl px-3.5 py-1.5">
            <div className="text-white font-bold text-[15px] leading-tight truncate">{title}</div>
            <div className="text-white/70 text-[11px] leading-tight truncate">
              {shots.length ? `${shots.length} photo${shots.length === 1 ? '' : 's'} taken` : subtitle || 'Tap the shutter as many times as you need'}
            </div>
          </div>
        </div>
        {torchOk ? (
          <button onClick={() => void toggleTorch()} aria-label="Light"
                  className={`w-10 h-10 rounded-full flex items-center justify-center backdrop-blur ${torch ? 'bg-amber-400 text-black' : 'bg-black/45 text-white'}`}>
            {torch ? <Zap size={18} /> : <ZapOff size={18} />}
          </button>
        ) : <span className="w-10 h-10" />}
      </div>

      {/* viewfinder */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden">
        <video ref={videoRef} playsInline muted className="w-full h-full object-contain" />
        {flash && <div className="absolute inset-0 bg-white/80" />}
        {!ready && !error && (
          <div className="absolute inset-0 flex items-center justify-center text-white/70 text-sm gap-2">
            <span className="w-4 h-4 rounded-full border-2 border-white/70 border-t-transparent animate-spin" /> Starting camera...
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center">
            <TriangleAlert size={28} className="text-amber-400" />
            <p className="text-white/85 text-sm max-w-xs">{error}</p>
            {onUseNative && (
              <button onClick={() => { stop(); onUseNative(); }} className="btn-primary py-2.5 px-4 text-sm">
                <Camera size={16} /> Use Phone Camera
              </button>
            )}
          </div>
        )}
      </div>

      {/* strip of shots taken so far */}
      <div ref={stripRef} className="flex gap-1.5 px-3 pt-2 overflow-x-auto h-[60px] shrink-0">
        {shots.map((s, i) => (
          <button key={s.url} onClick={() => setView(i)} className="relative shrink-0">
            <img src={s.url} alt="" className="w-12 h-12 rounded-lg object-cover ring-1 ring-white/25" />
            <span className="absolute -top-1 -left-1 min-w-[16px] h-4 px-1 rounded-full bg-white text-black text-[9px] font-bold flex items-center justify-center">{i + 1}</span>
          </button>
        ))}
      </div>

      {/* controls */}
      <div className="shrink-0 grid grid-cols-3 items-center px-6 pt-2"
           style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 0.9rem)' }}>
        <div className="flex justify-start">
          <button onClick={() => setFacing(f => (f === 'environment' ? 'user' : 'environment'))} aria-label="Switch camera"
                  className="w-12 h-12 rounded-full bg-white/12 text-white flex items-center justify-center"><RefreshCw size={20} /></button>
        </div>
        <div className="flex justify-center">
          <button onClick={() => void shoot()} disabled={!ready} aria-label="Take photo"
                  className="w-[74px] h-[74px] rounded-full border-[5px] border-white flex items-center justify-center active:scale-95 transition disabled:opacity-40">
            <span className={`w-[58px] h-[58px] rounded-full ${busy ? 'bg-white/60' : 'bg-white'}`} />
          </button>
        </div>
        <div className="flex justify-end">
          <button onClick={done} disabled={!shots.length}
                  className="h-12 min-w-[76px] px-3.5 rounded-full bg-sky-deep text-white font-bold text-[14px] flex items-center justify-center gap-1.5 disabled:opacity-30">
            <Check size={17} /> {shots.length ? `Add ${shots.length}` : 'Done'}
          </button>
        </div>
      </div>

      {/* look at one shot big, keep or delete it */}
      {view != null && shots[view] && (
        <div className="absolute inset-0 z-20 bg-black flex flex-col">
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <img src={shots[view].url} alt="" className="max-w-full max-h-full object-contain" />
          </div>
          <div className="grid grid-cols-2 gap-2 px-4 pt-3" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 1rem)' }}>
            <button onClick={() => removeShot(view)} className="py-3 rounded-xl bg-red-500/90 text-white font-bold text-sm flex items-center justify-center gap-1.5">
              <Trash2 size={16} /> Delete
            </button>
            <button onClick={() => setView(null)} className="py-3 rounded-xl bg-white text-black font-bold text-sm">Keep</button>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
