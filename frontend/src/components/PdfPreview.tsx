import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

// Renders a PDF to canvas pages, fit to the container width but CAPPED so a page never
// blows up on a wide screen. On a phone the container is narrow, so pages fill it exactly
// as before. On desktop the container is wide, and without a cap each page rendered at the
// full container width and read as hugely zoomed in; the cap holds a page near its natural
// on-screen size (a US Letter page is about 816px at 100%) and centers it. Reliable on
// mobile (unlike an <iframe>, which iOS renders blank/partial) and never needs horizontal
// scrolling: each page scales to the width and you scroll vertically.
//
// ONLY THE PAGES NEAR THE SCREEN ARE DRAWN. Every page used to be drawn up front. A photo
// pack for a big job is 60+ pages of photos, and 60 full-width canvases on a phone is
// hundreds of MB, which made the phone kill the page before it ever showed. Now each page
// gets an empty slot of the right size, a page is drawn when it scrolls near the screen,
// and pages far away are cleared again, so memory stays flat however long the PDF is.
const MAX_PAGE_WIDTH = 820;
const DRAW_MARGIN = '1200px 0px';   // start drawing a little before a page comes into view
const KEEP_PAGES = 6;               // pages kept drawn around the screen; the rest are cleared

export function PdfPreview({ url }: { url: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [pageCount, setPageCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let observer: IntersectionObserver | null = null;
    let pdf: any = null;
    (async () => {
      setStatus('loading');
      const container = ref.current;
      if (container) container.innerHTML = '';
      try {
        pdf = await pdfjsLib.getDocument({ url }).promise;
        if (cancelled || !container) return;
        const cw = container.clientWidth || 360;
        const targetW = Math.min(cw, MAX_PAGE_WIDTH);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        // Each page's own size. Reports are all letter, but the Photos & Notes pack sizes
        // every page to the photos on it, so pages differ in height. Reading the sizes does
        // not draw anything, so it stays cheap even for a long pack.
        const sizes: { w: number; h: number }[] = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const pg = await pdf.getPage(i);
          if (cancelled) return;
          const v = pg.getViewport({ scale: 1 });
          sizes.push({ w: v.width, h: v.height });
        }

        const slots: HTMLDivElement[] = [];
        const drawn = new Map<number, HTMLCanvasElement>();
        const drawing = new Set<number>();

        for (let i = 1; i <= pdf.numPages; i++) {
          const slot = document.createElement('div');
          slot.dataset.page = String(i);
          slot.style.width = targetW + 'px';
          slot.style.maxWidth = '100%';
          slot.style.aspectRatio = `${sizes[i - 1].w} / ${sizes[i - 1].h}`;
          slot.style.minHeight = '0';
          slot.style.marginBottom = '10px';
          slot.style.borderRadius = '6px';
          slot.style.boxShadow = '0 1px 8px rgba(14,42,77,0.12)';
          slot.style.background = '#fff';
          slot.style.overflow = 'hidden';
          container.appendChild(slot);
          slots.push(slot);
        }
        setPageCount(pdf.numPages);
        setStatus('ready');

        async function draw(n: number) {
          if (drawn.has(n) || drawing.has(n) || cancelled) return;
          drawing.add(n);
          try {
            const page = await pdf.getPage(n);
            if (cancelled) return;
            const pv = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: (targetW / pv.width) * dpr });
            const canvas = document.createElement('canvas');
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
            const ctx = canvas.getContext('2d');
            if (ctx) await page.render({ canvasContext: ctx, viewport }).promise;
            if (cancelled) return;
            const slot = slots[n - 1];
            slot.innerHTML = '';
            slot.appendChild(canvas);
            drawn.set(n, canvas);
            // Clear pages far from this one so only a handful are ever held in memory.
            for (const [m, c] of drawn) {
              if (Math.abs(m - n) > KEEP_PAGES) {
                c.width = 0; c.height = 0;   // hands the canvas memory back right away
                slots[m - 1].innerHTML = '';
                drawn.delete(m);
              }
            }
          } catch { /* leave the slot blank; the download still has the page */ }
          finally { drawing.delete(n); }
        }

        observer = new IntersectionObserver(entries => {
          for (const e of entries) {
            if (e.isIntersecting) void draw(Number((e.target as HTMLElement).dataset.page));
          }
        }, { rootMargin: DRAW_MARGIN });
        slots.forEach(s => observer!.observe(s));
      } catch {
        if (!cancelled) setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
      observer?.disconnect();
      try { pdf?.destroy?.(); } catch { /* already gone */ }
    };
  }, [url]);

  return (
    <div className="w-full">
      {status === 'loading' && <div className="text-center text-gray-400 text-sm py-12">Rendering preview…</div>}
      {status === 'error' && <div className="text-center text-gray-400 text-sm py-12 px-6">Couldn't render the preview here. Use Open or Download below to view the full report.</div>}
      {status === 'ready' && pageCount > 1 && <div className="text-center text-[11px] text-gray-400 pb-2">{pageCount} pages</div>}
      <div ref={ref} className="w-full flex flex-col items-center" />
    </div>
  );
}
