import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, RefreshCw, X, TriangleAlert } from 'lucide-react';

// DESKTOP CAMERA
//
// On a phone, "Take photo" opens the native camera. On a desktop or laptop the browser
// ignores that and shows a file picker, so this screen gives the desktop a real camera: the
// webcam, live, with a shutter. Each shot is a JPEG File, the same thing the phone camera
// produces, so it goes through the exact same upload path.
//
// `multiple` keeps the camera open and stacks shots in a strip until Done. Without it (the
// meter photo) the first shot is returned straight away.
export function WebcamCapture({ multiple = false, onDone, onClose }: {
  multiple?: boolean;
  onDone: (files: File[]) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceIdx, setDeviceIdx] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shots, setShots] = useState<{ file: File; url: string }[]>([]);
  const [flash, setFlash] = useState(false);

  function stop() {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  }

  // Start (or switch) the camera. Prefers a rear camera where one exists, then whichever the
  // tech flips to.
  useEffect(() => {
    let cancelled = false;
    async function start() {
      setReady(false); setError(null);
      if (!navigator.mediaDevices?.getUserMedia) { setError('This browser cannot open a camera. Use Upload instead.'); return; }
      stop();
      const id = devices[deviceIdx]?.deviceId;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: id
            ? { deviceId: { exact: id }, width: { ideal: 1920 }, height: { ideal: 1080 } }
            : { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false
        });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => {}); }
        setReady(true);
        // Labels are only readable after permission is granted, so list cameras now.
        if (!devices.length) {
          const all = await navigator.mediaDevices.enumerateDevices();
          if (!cancelled) setDevices(all.filter(d => d.kind === 'videoinput'));
        }
      } catch (e: any) {
        if (cancelled) return;
        const name = e?.name || '';
        setError(name === 'NotAllowedError'
          ? 'Camera access was blocked. Allow the camera in your browser\u2019s address bar, then try again.'
          : name === 'NotFoundError' || name === 'OverconstrainedError'
            ? 'No camera was found on this computer. Use Upload to add photos instead.'
            : 'The camera could not start. It may be in use by another app.');
      }
    }
    void start();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceIdx]);

  // Release the camera and the preview URLs when the screen closes.
  useEffect(() => () => { stop(); }, []);
  useEffect(() => () => { shots.forEach(s => URL.revokeObjectURL(s.url)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function close() { stop(); shots.forEach(s => URL.revokeObjectURL(s.url)); onClose(); }

  function finish(list: { file: File; url: string }[]) {
    stop();
    list.forEach(s => URL.revokeObjectURL(s.url));
    onDone(list.map(s => s.file));
  }

  async function snap() {
    const v = videoRef.current;
    if (!v || !ready || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>(res => c.toBlob(res, 'image/jpeg', 0.92));
    if (!blob) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = new File([blob], `photo-${stamp}.jpg`, { type: 'image/jpeg' });
    setFlash(true); setTimeout(() => setFlash(false), 120);
    const shot = { file, url: URL.createObjectURL(blob) };
    if (!multiple) { finish([shot]); return; }
    setShots(s => [...s, shot]);
  }

  function removeShot(i: number) {
    setShots(s => { URL.revokeObjectURL(s[i].url); return s.filter((_, j) => j !== i); });
  }

  // Space or Enter takes the picture, Escape closes. Desktop users expect a key.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if ((e.key === ' ' || e.key === 'Enter') && ready) { e.preventDefault(); void snap(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return createPortal(
    <div className="fixed inset-0 z-[90] bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-navy rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[94vh]">
        <div className="flex items-center justify-between px-4 py-3 text-white">
          <div className="font-bold text-[15px]">Take Photo</div>
          <div className="flex items-center gap-2">
            {devices.length > 1 && (
              <button onClick={() => setDeviceIdx(i => (i + 1) % devices.length)} title="Switch camera"
                      className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-1.5 text-[13px] font-semibold">
                <RefreshCw size={15} /> Switch Camera
              </button>
            )}
            <button onClick={close} aria-label="Close"
                    className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"><X size={18} /></button>
          </div>
        </div>

        <div className="relative bg-black aspect-video">
          <video ref={videoRef} playsInline muted className="w-full h-full object-contain" />
          {flash && <div className="absolute inset-0 bg-white/70" />}
          {!ready && !error && (
            <div className="absolute inset-0 flex items-center justify-center text-white/70 text-sm gap-2">
              <span className="w-4 h-4 rounded-full border-2 border-white/70 border-t-transparent animate-spin" /> Starting camera...
            </div>
          )}
          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center">
              <TriangleAlert size={26} className="text-amber-400" />
              <p className="text-white/85 text-sm max-w-sm">{error}</p>
            </div>
          )}
        </div>

        {multiple && shots.length > 0 && (
          <div className="flex gap-2 px-4 pt-3 overflow-x-auto">
            {shots.map((s, i) => (
              <div key={s.url} className="relative shrink-0">
                <img src={s.url} className="w-16 h-16 object-cover rounded-lg ring-1 ring-white/20" />
                <button onClick={() => removeShot(i)} aria-label="Remove photo"
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black text-white flex items-center justify-center ring-1 ring-white/40">
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 p-4">
          <button onClick={() => void snap()} disabled={!ready}
                  className="btn-primary py-3 justify-center disabled:opacity-50">
            <Camera size={18} /> Take Picture
          </button>
          {multiple ? (
            <button onClick={() => finish(shots)} disabled={!shots.length}
                    className="btn-soft py-3 justify-center disabled:opacity-50">
              <Check size={18} /> {shots.length ? `Add ${shots.length} Photo${shots.length === 1 ? '' : 's'}` : 'Add Photos'}
            </button>
          ) : (
            <button onClick={close} className="btn-soft py-3 justify-center">Cancel</button>
          )}
        </div>
        <p className="text-center text-[11px] text-white/45 pb-3 -mt-1">Press Space to take a picture.</p>
      </div>
    </div>,
    document.body
  );
}
