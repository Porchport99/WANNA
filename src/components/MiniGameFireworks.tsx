import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import { playFireworkPop } from '../utils/miniGameAudio';

export interface MiniGameFireworksRef {
  triggerBurst: (x?: number, y?: number, colorPalette?: string[]) => void;
  triggerVictory: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  alpha: number;
  decay: number;
  size: number;
  sparkle: boolean;
}

const DEFAULT_PALETTES = [
  ['#f5d96a', '#fbbf24', '#fde047', '#ffffff'], // Golden Spark
  ['#38bdf8', '#06b6d4', '#67e8f9', '#ffffff'], // Cyan Sky
  ['#34d399', '#10b981', '#6ee7b7', '#fde047'], // Emerald Light
  ['#f43f5e', '#fb7185', '#fda4af', '#fde047'], // Rose Festive
  ['#a855f7', '#c084fc', '#e879f9', '#ffffff'], // Violet Dream
];

const MiniGameFireworks = forwardRef<MiniGameFireworksRef, { className?: string }>(function MiniGameFireworks(
  { className = 'pointer-events-none fixed inset-0 z-[350]' },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const animationFrameRef = useRef<number | null>(null);

  const addBurst = (x: number, y: number, palette?: string[], count = 35) => {
    const colors = palette ?? DEFAULT_PALETTES[Math.floor(Math.random() * DEFAULT_PALETTES.length)];
    playFireworkPop();

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const speed = Math.random() * 5.5 + 2.0;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.2,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1.0,
        decay: Math.random() * 0.022 + 0.015,
        size: Math.random() * 3.5 + 2.0,
        sparkle: Math.random() < 0.4,
      });
    }
  };

  useImperativeHandle(ref, () => ({
    triggerBurst: (x, y, palette) => {
      const canvas = canvasRef.current;
      const targetX = x ?? (canvas ? canvas.width / 2 : window.innerWidth / 2);
      const targetY = y ?? (canvas ? canvas.height * 0.45 : window.innerHeight * 0.45);
      addBurst(targetX, targetY, palette, 42);
    },
    triggerVictory: () => {
      const canvas = canvasRef.current;
      const w = canvas?.width || window.innerWidth;
      const h = canvas?.height || window.innerHeight;

      // Multi-burst celebration sequence
      [0, 200, 450, 700, 1000].forEach((delay, index) => {
        window.setTimeout(() => {
          const x = w * (0.2 + (index % 3) * 0.3 + (Math.random() - 0.5) * 0.15);
          const y = h * (0.25 + Math.random() * 0.35);
          addBurst(x, y, DEFAULT_PALETTES[index % DEFAULT_PALETTES.length], 48);
        }, delay);
      });
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleResize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    handleResize();
    window.addEventListener('resize', handleResize);

    const render = () => {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const particles = particlesRef.current;
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.09; // Gravity
          p.vx *= 0.97;
          p.alpha -= p.decay;

          if (p.alpha <= 0) {
            particles.splice(i, 1);
            continue;
          }

          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.fillStyle = p.color;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = p.sparkle ? 12 : 6;

          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (p.sparkle ? (Math.random() < 0.5 ? 1.4 : 0.8) : 1), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      animationFrameRef.current = window.requestAnimationFrame(render);
    };

    animationFrameRef.current = window.requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  return <canvas ref={canvasRef} className={className} />;
});

export default MiniGameFireworks;
