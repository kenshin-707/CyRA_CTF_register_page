import { useEffect, useRef } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion';
import type { ThemeMode } from '../hooks/useTheme';

interface Petal {
  x: number;
  y: number;
  size: number;
  depth: number; // 0.35 (far) .. 1.0 (near)
  speedY: number;
  speedX: number;
  rotation: number;
  rotationSpeed: number;
  flip: number;
  flipSpeed: number;
  swayPhase: number;
  swayFreq: number;
  swayAmp: number;
  opacity: number;
  tintIndex: number;
}

interface SakuraCanvasProps {
  theme: ThemeMode;
  intensity?: 'normal' | 'burst';
}

const DARK_TINTS = ['#FF9FCA', '#E11D6D', '#C80858', '#BCAEFF', '#FF6B9E'];
const LIGHT_TINTS = ['#F7A9C4', '#C80858', '#E11D6D', '#D9C8FF', '#F48FB1'];

export function SakuraCanvas({ theme, intensity = 'normal' }: SakuraCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (reducedMotion) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let animationFrameId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const baseDensity = width < 640 ? 22 : width < 1024 ? 36 : 54;
    const petalCount = intensity === 'burst' ? Math.round(baseDensity * 1.45) : baseDensity;

    const createPetal = (startAtTop = false): Petal => {
      const depth = 0.35 + Math.random() * 0.65;
      return {
        x: Math.random() * (width + 120) - 60,
        y: startAtTop ? -20 - Math.random() * 140 : Math.random() * height,
        size: (6 + Math.random() * 8) * (0.65 + depth * 0.6),
        depth,
        speedY: (0.45 + Math.random() * 0.95) * (0.6 + depth * 0.7),
        speedX: 0.25 + Math.random() * 0.55,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.025,
        flip: Math.random() * Math.PI * 2,
        flipSpeed: 0.015 + Math.random() * 0.03,
        swayPhase: Math.random() * Math.PI * 2,
        swayFreq: 0.008 + Math.random() * 0.014,
        swayAmp: 0.35 + Math.random() * 0.75,
        opacity: (0.3 + depth * 0.58) * (theme === 'light' ? 0.86 : 0.92),
        tintIndex: Math.floor(Math.random() * 5),
      };
    };

    const petals: Petal[] = Array.from({ length: petalCount }, () => createPetal(false));
    let time = 0;

    const drawPetal = (p: Petal, tints: string[]) => {
      const scaleY = 0.45 + 0.55 * Math.abs(Math.cos(p.flip));
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.scale(1, scaleY);
      ctx.globalAlpha = p.opacity;

      // Subtle glow for foreground petals
      if (p.depth > 0.78) {
        ctx.shadowColor = tints[p.tintIndex];
        ctx.shadowBlur = 8;
      }

      const s = p.size;
      ctx.beginPath();
      // Authentic notched sakura petal silhouette
      ctx.moveTo(0, s * 0.85);
      ctx.bezierCurveTo(-s * 0.78, s * 0.35, -s * 0.82, -s * 0.55, -s * 0.22, -s * 0.85);
      ctx.lineTo(0, -s * 0.58);
      ctx.lineTo(s * 0.22, -s * 0.85);
      ctx.bezierCurveTo(s * 0.82, -s * 0.55, s * 0.78, s * 0.35, 0, s * 0.85);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, -s, 0, s);
      grad.addColorStop(0, tints[p.tintIndex]);
      grad.addColorStop(1, theme === 'dark' ? 'rgba(245, 241, 255, 0.75)' : 'rgba(255, 255, 255, 0.88)');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    };

    const tick = () => {
      time += 1;
      ctx.clearRect(0, 0, width, height);

      const windGust = Math.sin(time * 0.006) * 0.55 + Math.cos(time * 0.0025) * 0.35;
      const tints = theme === 'dark' ? DARK_TINTS : LIGHT_TINTS;

      for (let i = 0; i < petals.length; i++) {
        const p = petals[i];
        const sway = Math.sin(time * p.swayFreq + p.swayPhase) * p.swayAmp;

        p.y += p.speedY;
        p.x += (p.speedX + windGust * p.depth + sway) * 0.9;
        p.rotation += p.rotationSpeed;
        p.flip += p.flipSpeed;

        if (p.y > height + 30 || p.x > width + 80 || p.x < -100) {
          petals[i] = createPetal(true);
        } else {
          drawPetal(p, tints);
        }
      }

      animationFrameId = window.requestAnimationFrame(tick);
    };

    animationFrameId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(animationFrameId);
    };
  }, [theme, intensity, reducedMotion]);

  if (reducedMotion) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10"
    />
  );
}
