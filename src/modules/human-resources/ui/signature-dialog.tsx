"use client";

import { Eraser } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SlideOver } from "@/components/app/slide-over";
import { Button } from "@/components/ui/button";

const W = 600;
const H = 220;

/** A canvas to sign with mouse, pen or finger; hands back a transparent-background PNG data URL. */
function Pad({ onSave, onCancel }: { onSave: (dataUrl: string) => void; onCancel: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(true);

  // Sharp on high-density screens: the bitmap is scaled by the device pixel ratio.
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111";
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = point(e);
    last.current = p;
    const ctx = e.currentTarget.getContext("2d");
    if (ctx) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.2, 0, Math.PI * 2);
      ctx.fillStyle = "#111";
      ctx.fill();
    }
    setEmpty(false);
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };

  const onUp = () => {
    drawing.current = false;
    last.current = null;
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    setEmpty(true);
  };

  return (
    <div className="space-y-4">
      <canvas
        ref={canvasRef}
        aria-label="Recuadro de firma"
        className="aspect-[600/220] w-full cursor-crosshair touch-none rounded-lg border-2 border-dashed bg-white"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={onUp}
        onPointerCancel={onUp}
      />
      <div className="flex flex-wrap justify-between gap-2">
        <Button type="button" variant="ghost" className="h-11 gap-1.5 px-4 md:h-10" onClick={clear}>
          <Eraser aria-hidden /> Limpiar
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-11 px-4 md:h-10" onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            type="button"
            className="h-11 px-4 md:h-10"
            disabled={empty}
            onClick={() => {
              const canvas = canvasRef.current;
              if (canvas && !empty) onSave(canvas.toDataURL("image/png"));
            }}
          >
            Guardar firma
          </Button>
        </div>
      </div>
    </div>
  );
}

/** The signature pad in a sheet. It mounts only while open, so every opening starts with a clean canvas. */
export function SignatureDialog({ open, onOpenChange, onSave, title }: { open: boolean; onOpenChange: (open: boolean) => void; onSave: (dataUrl: string) => void; title: string }) {
  return (
    <SlideOver open={open} onOpenChange={onOpenChange} title={title} description="Firma dentro del recuadro con el mouse, el lápiz o el dedo." wide>
      <Pad
        onSave={(dataUrl) => {
          onSave(dataUrl);
          onOpenChange(false);
        }}
        onCancel={() => onOpenChange(false)}
      />
    </SlideOver>
  );
}
