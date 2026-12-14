import { useEffect, useRef } from 'react';

interface Flake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  driftX: number;
  phase: number;
  opacity: number;
  kind: 'snow' | 'yellow' | 'purple';
}

export function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
    };
    resize();
    window.addEventListener('resize', resize);

    const flakes: Flake[] = Array.from({ length: 44 }, (_, idx) => {
      const kind: Flake['kind'] = idx % 9 === 0 ? 'yellow' : idx % 9 === 4 ? 'purple' : 'snow';
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: kind === 'snow' ? 1 + Math.random() * 2.1 : 1.2 + Math.random() * 1.6,
        speedY: 0.32 + Math.random() * 0.72,
        driftX: 0.2 + Math.random() * 0.4,
        phase: Math.random() * Math.PI * 2,
        opacity: kind === 'snow' ? 0.18 + Math.random() * 0.46 : 0.35 + Math.random() * 0.4,
        kind,
      };
    });

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.speedY;
        f.phase += 0.012;
        f.x += Math.sin(f.phase) * f.driftX;

        if (f.y > height + 5) {
          f.y = -5;
          f.x = Math.random() * width;
        }
        if (f.x > width + 5) f.x = -5;
        if (f.x < -5) f.x = width + 5;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        if (f.kind === 'yellow') {
          ctx.shadowBlur = 8;
          ctx.shadowColor = 'rgba(255, 232, 0, 0.75)';
          ctx.fillStyle = `rgba(255, 232, 0, ${f.opacity})`;
        } else if (f.kind === 'purple') {
          ctx.shadowBlur = 8;
          ctx.shadowColor = 'rgba(201, 91, 255, 0.8)';
          ctx.fillStyle = `rgba(201, 91, 255, ${f.opacity})`;
        } else {
          ctx.shadowBlur = 0;
          ctx.shadowColor = 'transparent';
          ctx.fillStyle = `rgba(250, 248, 255, ${f.opacity})`;
        }
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      animId = requestAnimationFrame(render);
    };
    render();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
      aria-hidden="true"
    />
  );
}
