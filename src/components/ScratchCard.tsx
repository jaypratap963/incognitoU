'use client';
import { useEffect, useRef, useState } from 'react';

/** Scratch-off overlay. The prize is already decided on the server; this only reveals it. Has a button fallback. */
export function ScratchCard({ onReveal, children }: { onReveal: () => void; children: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);
  const moves = useRef(0);
  const drawing = useRef(false);

  useEffect(() => {
    const c = canvas.current; if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = c.getBoundingClientRect();
    c.width = width * dpr; c.height = height * dpr;
    const ctx = c.getContext('2d')!; ctx.scale(dpr, dpr);
    const g = ctx.createLinearGradient(0, 0, width, height);
    g.addColorStop(0, '#6a2fc4'); g.addColorStop(1, '#a37df5');
    ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = '700 16px Inter Variable, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Scratch here', width / 2, height / 2 + 5);
  }, []);

  function reveal() { if (!done) { setDone(true); onReveal(); } }

  function erase(e: React.PointerEvent) {
    if (!drawing.current || done) return;
    const c = canvas.current!; const ctx = c.getContext('2d')!; const r = c.getBoundingClientRect();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); ctx.arc(e.clientX - r.left, e.clientY - r.top, 22, 0, Math.PI * 2); ctx.fill();
    if (++moves.current % 12 === 0) { // sample the canvas to estimate how much has been cleared
      const w = c.width, h = c.height; let clear = 0, total = 0;
      for (let y = 0; y < h; y += Math.ceil(h / 12)) for (let x = 0; x < w; x += Math.ceil(w / 24)) { total++; if (ctx.getImageData(x, y, 1, 1).data[3] === 0) clear++; }
      if (clear / total > 0.5) reveal();
    }
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-white">
      <div className="grid min-h-[132px] place-items-center p-4 text-center">{children}</div>
      {!done && (
        <>
          <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full touch-none cursor-pointer"
            onPointerDown={(e) => { drawing.current = true; (e.target as HTMLElement).setPointerCapture(e.pointerId); erase(e); }}
            onPointerMove={erase} onPointerUp={() => { drawing.current = false; }} onPointerCancel={() => { drawing.current = false; }} />
          <button className="absolute bottom-2 right-2 rounded-lg bg-white/90 px-3 py-1.5 text-xs font-bold text-iu-800 shadow" onClick={reveal}>Reveal</button>
        </>
      )}
    </div>
  );
}
