import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface CalligraphyLoaderProps {
  visible: boolean;
  onComplete: () => void;
}

interface ControlPoint {
  x: number;
  y: number;
  p: number; // brush pressure 0.1 .. 1.2
  dry?: number; // 0 .. 1 dry-brush tendency
}

interface BrushStrokeSpec {
  id: string;
  letter: 'C' | 'y' | 'R' | 'A';
  startMs: number;
  durationMs: number;
  baseRadius: number;
  tone: 'white' | 'lavender' | 'sakura';
  splatterAtEnd?: boolean;
  points: ControlPoint[];
}

interface SampledPoint {
  x: number;
  y: number;
  p: number;
  dry: number;
  angle: number;
  t: number; // 0..1 along stroke
}

interface Bristle {
  ox: number; // -1..1 normalized offset
  oy: number;
  radiusScale: number;
  inkCapacity: number; // lower values dry out earlier for kasure texture
  jitterSeed: number;
}

const LOGICAL_WIDTH = 860;
const LOGICAL_HEIGHT = 300;

/**
 * Multi-stroke shodo calligraphy sequence for "CyRA" with explicit brush pressure
 * and dry-brush (kasure) profiles modeled after traditional sumi-e lettering.
 */
const BRUSH_STROKES: BrushStrokeSpec[] = [
  // 1. "C" — heavy reverse-entry top hook, thick outer spine, tapering dry sweep
  {
    id: 'C-hook',
    letter: 'C',
    startMs: 420,
    durationMs: 210,
    baseRadius: 15,
    tone: 'sakura',
    points: [
      { x: 204, y: 60, p: 0.45, dry: 0.1 },
      { x: 222, y: 74, p: 0.98, dry: 0.05 },
      { x: 214, y: 95, p: 0.62, dry: 0.25 },
      { x: 204, y: 108, p: 0.18, dry: 0.75 },
    ],
  },
  {
    id: 'C-body',
    letter: 'C',
    startMs: 590,
    durationMs: 680,
    baseRadius: 18,
    tone: 'white',
    splatterAtEnd: true,
    points: [
      { x: 214, y: 72, p: 0.85, dry: 0.0 },
      { x: 162, y: 54, p: 0.92, dry: 0.02 },
      { x: 106, y: 82, p: 1.08, dry: 0.04 },
      { x: 82, y: 144, p: 1.12, dry: 0.06 },
      { x: 104, y: 204, p: 0.96, dry: 0.14 },
      { x: 168, y: 218, p: 0.72, dry: 0.34 },
      { x: 226, y: 192, p: 0.32, dry: 0.78 },
    ],
  },

  // 2. "y" — energetic downward press + sweeping descender flick (harai)
  {
    id: 'y-left',
    letter: 'y',
    startMs: 1380,
    durationMs: 360,
    baseRadius: 15,
    tone: 'lavender',
    points: [
      { x: 248, y: 108, p: 0.95, dry: 0.02 },
      { x: 268, y: 140, p: 0.88, dry: 0.06 },
      { x: 290, y: 168, p: 0.76, dry: 0.18 },
      { x: 310, y: 188, p: 0.34, dry: 0.55 },
    ],
  },
  {
    id: 'y-desc',
    letter: 'y',
    startMs: 1760,
    durationMs: 560,
    baseRadius: 16,
    tone: 'white',
    splatterAtEnd: true,
    points: [
      { x: 364, y: 100, p: 1.02, dry: 0.0 },
      { x: 348, y: 140, p: 0.94, dry: 0.04 },
      { x: 322, y: 184, p: 0.82, dry: 0.15 },
      { x: 288, y: 224, p: 0.56, dry: 0.42 },
      { x: 244, y: 256, p: 0.18, dry: 0.88 },
    ],
  },

  // 3. "R" — strong vertical pillar + bold upper loop + sweeping katana leg
  {
    id: 'R-spine',
    letter: 'R',
    startMs: 2440,
    durationMs: 420,
    baseRadius: 17,
    tone: 'white',
    points: [
      { x: 422, y: 50, p: 1.05, dry: 0.0 },
      { x: 416, y: 104, p: 0.94, dry: 0.04 },
      { x: 414, y: 158, p: 0.9, dry: 0.1 },
      { x: 418, y: 212, p: 0.78, dry: 0.38 },
    ],
  },
  {
    id: 'R-bowl',
    letter: 'R',
    startMs: 2890,
    durationMs: 520,
    baseRadius: 16,
    tone: 'lavender',
    points: [
      { x: 404, y: 62, p: 0.86, dry: 0.02 },
      { x: 468, y: 46, p: 0.96, dry: 0.04 },
      { x: 528, y: 72, p: 1.1, dry: 0.06 },
      { x: 516, y: 112, p: 0.9, dry: 0.15 },
      { x: 462, y: 136, p: 0.68, dry: 0.25 },
      { x: 416, y: 132, p: 0.42, dry: 0.48 },
    ],
  },
  {
    id: 'R-leg',
    letter: 'R',
    startMs: 3440,
    durationMs: 420,
    baseRadius: 17,
    tone: 'sakura',
    splatterAtEnd: true,
    points: [
      { x: 446, y: 132, p: 0.95, dry: 0.02 },
      { x: 482, y: 158, p: 1.04, dry: 0.08 },
      { x: 518, y: 186, p: 0.82, dry: 0.32 },
      { x: 560, y: 210, p: 0.22, dry: 0.86 },
    ],
  },

  // 4. "A" — left diagonal brace, dominant right pillar, sharp horizontal slash
  {
    id: 'A-left',
    letter: 'A',
    startMs: 3980,
    durationMs: 440,
    baseRadius: 16,
    tone: 'lavender',
    points: [
      { x: 642, y: 50, p: 0.92, dry: 0.02 },
      { x: 618, y: 106, p: 0.88, dry: 0.08 },
      { x: 594, y: 158, p: 0.78, dry: 0.22 },
      { x: 572, y: 212, p: 0.34, dry: 0.72 },
    ],
  },
  {
    id: 'A-right',
    letter: 'A',
    startMs: 4450,
    durationMs: 460,
    baseRadius: 18,
    tone: 'white',
    splatterAtEnd: true,
    points: [
      { x: 636, y: 50, p: 1.06, dry: 0.0 },
      { x: 662, y: 108, p: 1.02, dry: 0.04 },
      { x: 690, y: 164, p: 0.95, dry: 0.14 },
      { x: 724, y: 216, p: 0.42, dry: 0.65 },
    ],
  },
  {
    id: 'A-bar',
    letter: 'A',
    startMs: 4940,
    durationMs: 320,
    baseRadius: 14,
    tone: 'sakura',
    splatterAtEnd: true,
    points: [
      { x: 576, y: 148, p: 0.88, dry: 0.04 },
      { x: 634, y: 138, p: 0.94, dry: 0.1 },
      { x: 686, y: 134, p: 0.62, dry: 0.36 },
      { x: 734, y: 140, p: 0.2, dry: 0.88 },
    ],
  },
];

function seededNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function createBristles(count: number): Bristle[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = seededNoise(i + 1) * Math.PI * 2;
    const dist = Math.sqrt(seededNoise(i + 101));
    return {
      ox: Math.cos(angle) * dist,
      oy: Math.sin(angle) * dist * 0.62,
      radiusScale: 0.22 + seededNoise(i + 211) * 0.34,
      inkCapacity: 0.28 + seededNoise(i + 307) * 0.72,
      jitterSeed: i * 17.31,
    };
  });
}

const BRISTLES = createBristles(34);

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function sampleStroke(spec: BrushStrokeSpec): SampledPoint[] {
  const pts = spec.points;
  const padded = [pts[0], ...pts, pts[pts.length - 1]];
  const raw: Array<{ x: number; y: number; p: number; dry: number }> = [];

  const subStepsPerSeg = 36;
  for (let i = 1; i < padded.length - 2; i++) {
    const a = padded[i - 1];
    const b = padded[i];
    const c = padded[i + 1];
    const d = padded[i + 2];
    for (let s = 0; s < subStepsPerSeg; s++) {
      const u = s / subStepsPerSeg;
      raw.push({
        x: catmullRom(a.x, b.x, c.x, d.x, u),
        y: catmullRom(a.y, b.y, c.y, d.y, u),
        p: Math.max(0.14, catmullRom(a.p, b.p, c.p, d.p, u)),
        dry: Math.max(0, Math.min(1, catmullRom(a.dry ?? 0, b.dry ?? 0, c.dry ?? 0, d.dry ?? 0, u))),
      });
    }
  }
  const last = pts[pts.length - 1];
  raw.push({ x: last.x, y: last.y, p: last.p, dry: last.dry ?? 0.6 });

  // Resample roughly uniformly by arc length (~2px step) for smooth bristle density
  const out: SampledPoint[] = [];
  for (let i = 0; i < raw.length; i++) {
    const cur = raw[i];
    const prev = raw[Math.max(0, i - 1)];
    const next = raw[Math.min(raw.length - 1, i + 1)];
    const angle = Math.atan2(next.y - prev.y, next.x - prev.x);

    if (out.length === 0) {
      out.push({ ...cur, angle, t: 0 });
      continue;
    }

    const lastOut = out[out.length - 1];
    const dist = Math.hypot(cur.x - lastOut.x, cur.y - lastOut.y);
    if (dist >= 1.9 || i === raw.length - 1) {
      out.push({ ...cur, angle, t: i / (raw.length - 1) });
    }
  }

  return out;
}

const PRECOMPUTED_STROKES = BRUSH_STROKES.map((spec) => ({
  spec,
  samples: sampleStroke(spec),
}));

function getToneRgb(tone: BrushStrokeSpec['tone']): [number, number, number] {
  // Rich Sumi Black ink variants (#000000 / #0D0D12) for authentic shodo contrast on Pale Sky
  if (tone === 'sakura') {
    return [0, 0, 0];
  }
  if (tone === 'lavender') {
    return [13, 13, 18];
  }
  return [5, 5, 8];
}

function drawWashiBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number) {
  // Pale Sky (#E1F2FB) icy calligraphy paper base
  ctx.fillStyle = '#E1F2FB';
  ctx.fillRect(0, 0, width, height);

  // Subtle cool sky-wash depth
  const g1 = ctx.createRadialGradient(width * 0.5, height * 0.48, 24, width * 0.5, height * 0.48, width * 0.58);
  g1.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
  g1.addColorStop(0.55, 'rgba(199, 228, 244, 0.35)');
  g1.addColorStop(1, 'rgba(225, 242, 251, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, width, height);

  // Fine organic washi paper fiber grain
  ctx.save();
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 240; i++) {
    const fx = seededNoise(i * 3.1) * width;
    const fy = seededNoise(i * 7.7) * height;
    const len = 8 + seededNoise(i * 11.3) * 26;
    const ang = seededNoise(i * 19.9) * Math.PI;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255, 255, 255, 0.45)' : 'rgba(13, 13, 18, 0.03)';
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.restore();
}

function stampPhysicalBrush(
  inkCtx: CanvasRenderingContext2D,
  bleedCtx: CanvasRenderingContext2D,
  sample: SampledPoint,
  spec: BrushStrokeSpec,
  stepIndex: number
) {
  const radius = spec.baseRadius * sample.p;
  const brushTilt = 0.66; // ~38 deg traditional shodo grip angle
  const cosA = Math.cos(sample.angle * 0.25 + brushTilt);
  const sinA = Math.sin(sample.angle * 0.25 + brushTilt);

  const [r, g, b] = getToneRgb(spec.tone);

  // 1. Subtle wet sumi ink bleed (nijimi) into pale sky paper around higher-pressure sections
  if (stepIndex % 2 === 0 && sample.p > 0.45) {
    bleedCtx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.045 * sample.p})`;
    bleedCtx.beginPath();
    bleedCtx.arc(sample.x, sample.y, radius * 1.26, 0, Math.PI * 2);
    bleedCtx.fill();
  }

  // 2. Entry dab (shihitsu) ink pooling at start of stroke
  if (stepIndex === 0) {
    inkCtx.save();
    inkCtx.translate(sample.x, sample.y);
    inkCtx.rotate(brushTilt);
    inkCtx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.72)`;
    inkCtx.beginPath();
    inkCtx.ellipse(0, 0, radius * 0.92, radius * 0.52, 0, 0, Math.PI * 2);
    inkCtx.fill();
    inkCtx.restore();
  }

  // 3. Multi-bristle stamp with dry-brush (kasure) hair separation
  for (let i = 0; i < BRISTLES.length; i++) {
    const br = BRISTLES[i];
    const bristleDryThreshold = sample.dry * 0.92 + Math.max(0, sample.t - 0.55) * 0.35;
    if (br.inkCapacity < bristleDryThreshold) {
      // Hair ran dry here — leaves natural paper streak
      continue;
    }

    const noise = (seededNoise(stepIndex * 0.37 + br.jitterSeed) - 0.5) * 1.8;
    const lx = br.ox * radius + noise;
    const ly = br.oy * radius + noise * 0.7;

    const px = sample.x + lx * cosA - ly * sinA;
    const py = sample.y + lx * sinA + ly * cosA;
    const brRadius = Math.max(0.75, radius * br.radiusScale * (1 - sample.dry * 0.35));

    // Inner bristles lay down dense sumi black pigment; outer bristles feather softly
    const alpha = Math.min(0.68, (0.32 + 0.36 * sample.p) * (1 - sample.dry * 0.42));
    inkCtx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
    inkCtx.beginPath();
    inkCtx.arc(px, py, brRadius, 0, Math.PI * 2);
    inkCtx.fill();
  }

  // 4. Micro ink splatters (shibuki) at energetic stroke endings
  if (spec.splatterAtEnd && sample.t > 0.96 && stepIndex % 3 === 0) {
    for (let k = 0; k < 3; k++) {
      const spread = 8 + seededNoise(stepIndex + k * 23) * 26;
      const dev = (seededNoise(stepIndex + k * 41) - 0.5) * 0.9;
      const sx = sample.x + Math.cos(sample.angle + dev) * spread;
      const sy = sample.y + Math.sin(sample.angle + dev) * spread;
      const sr = 0.8 + seededNoise(stepIndex + k * 59) * 1.9;
      inkCtx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.7)`;
      inkCtx.beginPath();
      inkCtx.arc(sx, sy, sr, 0, Math.PI * 2);
      inkCtx.fill();
    }
  }
}

const DISSOLVE_PETALS = Array.from({ length: 20 }, (_, i) => ({
  id: i,
  angle: (i / 20) * Math.PI * 2,
  distance: 150 + (i % 5) * 85,
  size: 10 + (i % 3) * 5,
  rotate: i * 42,
}));

export function CalligraphyLoader({ visible, onComplete }: CalligraphyLoaderProps) {
  const reducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dissolving, setDissolving] = useState(false);
  const [paperReady, setPaperReady] = useState(false);
  const [sealVisible, setSealVisible] = useState(false);

  useEffect(() => {
    if (!visible) {
      setDissolving(false);
      setPaperReady(false);
      setSealVisible(false);
      return;
    }

    const displayCanvas = canvasRef.current;
    if (!displayCanvas) return;
    const displayCtx = displayCanvas.getContext('2d');
    if (!displayCtx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    displayCanvas.width = LOGICAL_WIDTH * dpr;
    displayCanvas.height = LOGICAL_HEIGHT * dpr;

    // Offscreen canvases for ink accumulation & soft paper bleed
    const paperCanvas = document.createElement('canvas');
    paperCanvas.width = LOGICAL_WIDTH * dpr;
    paperCanvas.height = LOGICAL_HEIGHT * dpr;
    const paperCtx = paperCanvas.getContext('2d')!;
    paperCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawWashiBackdrop(paperCtx, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const bleedCanvas = document.createElement('canvas');
    bleedCanvas.width = LOGICAL_WIDTH * dpr;
    bleedCanvas.height = LOGICAL_HEIGHT * dpr;
    const bleedCtx = bleedCanvas.getContext('2d')!;
    bleedCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const inkCanvas = document.createElement('canvas');
    inkCanvas.width = LOGICAL_WIDTH * dpr;
    inkCanvas.height = LOGICAL_HEIGHT * dpr;
    const inkCtx = inkCanvas.getContext('2d')!;
    inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Reduced motion: render finished authentic brush artwork immediately and fade smoothly
    if (reducedMotion) {
      for (const { spec, samples } of PRECOMPUTED_STROKES) {
        for (let i = 0; i < samples.length; i++) {
          stampPhysicalBrush(inkCtx, bleedCtx, samples[i], spec, i);
        }
      }
      displayCtx.setTransform(1, 0, 0, 1, 0, 0);
      displayCtx.drawImage(paperCanvas, 0, 0);
      displayCtx.save();
      displayCtx.globalAlpha = 0.45;
      displayCtx.drawImage(bleedCanvas, 0, 0);
      displayCtx.restore();
      displayCtx.drawImage(inkCanvas, 0, 0);
      setPaperReady(true);
      setSealVisible(true);

      const t = window.setTimeout(onComplete, 700);
      return () => window.clearTimeout(t);
    }

    const drawnCounts = PRECOMPUTED_STROKES.map(() => 0);
    let animId = 0;
    const startTime = performance.now();
    let paperTriggered = false;
    let sealTriggered = false;
    let dissolveTriggered = false;
    let completed = false;

    const renderFrame = (now: number) => {
      const elapsed = now - startTime;

      if (!paperTriggered && elapsed > 80) {
        paperTriggered = true;
        setPaperReady(true);
      }

      let activeBrushTip: SampledPoint | null = null;

      // Advance stroke-by-stroke brush deposition
      for (let sIdx = 0; sIdx < PRECOMPUTED_STROKES.length; sIdx++) {
        const { spec, samples } = PRECOMPUTED_STROKES[sIdx];
        if (elapsed < spec.startMs) continue;

        const progress = Math.min(1, (elapsed - spec.startMs) / spec.durationMs);
        // Subtle deceleration at stroke end mimics physical brush lift
        const eased = 1 - Math.pow(1 - progress, 1.45);
        const targetCount = Math.floor(eased * samples.length);

        while (drawnCounts[sIdx] < targetCount) {
          const i = drawnCounts[sIdx];
          stampPhysicalBrush(inkCtx, bleedCtx, samples[i], spec, i);
          drawnCounts[sIdx] += 1;
        }

        if (progress > 0 && progress < 1 && targetCount > 0) {
          activeBrushTip = samples[Math.min(samples.length - 1, targetCount - 1)];
        }
      }

      if (!sealTriggered && elapsed >= 5320) {
        sealTriggered = true;
        setSealVisible(true);
      }

      if (!dissolveTriggered && elapsed >= 5950) {
        dissolveTriggered = true;
        setDissolving(true);
      }

      if (!completed && elapsed >= 6850) {
        completed = true;
        onComplete();
        return;
      }

      // Composite layers onto display canvas
      displayCtx.setTransform(1, 0, 0, 1, 0, 0);
      displayCtx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);

      // Smooth fade-in of pale sky (#E1F2FB) washi paper texture
      const paperAlpha = Math.min(1, elapsed / 420);
      displayCtx.fillStyle = '#E1F2FB';
      displayCtx.fillRect(0, 0, displayCanvas.width, displayCanvas.height);
      displayCtx.save();
      displayCtx.globalAlpha = paperAlpha;
      displayCtx.drawImage(paperCanvas, 0, 0);
      displayCtx.restore();

      // Subtle paper ink-bleed (nijimi) settling softly after 5.3s
      const settleFactor = elapsed > 5300 ? Math.min(0.62, 0.35 + ((elapsed - 5300) / 900) * 0.27) : 0.35;
      displayCtx.save();
      displayCtx.globalAlpha = settleFactor;
      displayCtx.filter = 'blur(3.5px)';
      displayCtx.drawImage(bleedCanvas, 0, 0);
      displayCtx.restore();

      // Accumulated physical sumi-e ink strokes
      displayCtx.drawImage(inkCanvas, 0, 0);

      // Moving physical brush nib silhouette while actively painting
      if (activeBrushTip) {
        displayCtx.save();
        displayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        displayCtx.translate(activeBrushTip.x, activeBrushTip.y);
        displayCtx.rotate(0.62);
        const nibGrad = displayCtx.createRadialGradient(0, 0, 1, 0, 0, 18 * activeBrushTip.p);
        nibGrad.addColorStop(0, 'rgba(13, 13, 18, 0.34)');
        nibGrad.addColorStop(0.55, 'rgba(13, 13, 18, 0.12)');
        nibGrad.addColorStop(1, 'rgba(225, 242, 251, 0)');
        displayCtx.fillStyle = nibGrad;
        displayCtx.beginPath();
        displayCtx.ellipse(0, 0, 16 * activeBrushTip.p, 9 * activeBrushTip.p, 0, 0, Math.PI * 2);
        displayCtx.fill();
        displayCtx.restore();
      }

      animId = window.requestAnimationFrame(renderFrame);
    };

    animId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(animId);
  }, [visible, reducedMotion, onComplete]);

  const handleSkip = () => {
    setDissolving(true);
    window.setTimeout(onComplete, reducedMotion ? 80 : 480);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="dialog"
          aria-label="CyRA CTF 1.0 Calligraphy Intro"
          initial={{ opacity: 1 }}
          animate={{
            opacity: dissolving ? 0 : 1,
            filter: dissolving ? 'blur(14px)' : 'blur(0px)',
            scale: dissolving ? 1.035 : 1,
          }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0.25 : 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#E1F2FB] text-[#0D0D12]"
        >
          {/* Traditional subtle washi border frame */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: paperReady ? (dissolving ? 0 : 0.42) : 0 }}
            transition={{ duration: 0.7 }}
            className="pointer-events-none absolute inset-4 rounded-2xl border border-[#5B3DF5]/20 sm:inset-8"
          />

          <div className="relative z-10 flex w-full max-w-4xl flex-col items-center px-4 sm:px-8">
            {/* Physical Brush Simulation Canvas */}
            <div className="relative w-full">
              <canvas
                ref={canvasRef}
                aria-label="CyRA Japanese brush calligraphy"
                className="mx-auto block h-auto w-full max-w-4xl rounded-xl"
              />

              {/* Traditional Raspberry Hanko Seal Stamp */}
              <motion.div
                initial={{ opacity: 0, scale: 1.35 }}
                animate={
                  sealVisible
                    ? { opacity: dissolving ? 0 : 0.95, scale: 1 }
                    : { opacity: 0, scale: 1.35 }
                }
                transition={{ duration: 0.32, ease: 'easeOut' }}
                className="pointer-events-none absolute bottom-3 right-6 hidden h-11 w-11 items-center justify-center rounded border-2 border-[#C80858]/80 bg-[#C80858]/10 font-calligraphy text-lg text-[#C80858] shadow-sm sm:flex"
              >
                桜
              </motion.div>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{
                opacity: sealVisible ? (dissolving ? 0 : 1) : 0,
                y: sealVisible ? 0 : 6,
              }}
              transition={{ duration: 0.55 }}
              className="mt-4 flex flex-col items-center gap-1.5 text-center"
            >
              <span className="font-orbitron text-xs font-bold uppercase tracking-[0.34em] text-[#0D0D12] sm:text-sm">
                CyRA CTF 1.0 · January 2027
              </span>
              <p className="font-jp text-xs font-medium tracking-[0.18em] text-[#C80858]">
                桜の戦場が待っている — The Battlefield of Sakura Awaits
              </p>
            </motion.div>
          </div>

          {/* Raspberry & Sakura Petal Dissolve Transition */}
          {dissolving && !reducedMotion && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
              {DISSOLVE_PETALS.map((petal) => {
                const tx = Math.cos(petal.angle) * petal.distance * 1.85;
                const ty = Math.sin(petal.angle) * petal.distance * 1.35;
                return (
                  <motion.span
                    key={petal.id}
                    initial={{ x: 0, y: 0, scale: 0.4, opacity: 0.92, rotate: petal.rotate }}
                    animate={{ x: tx, y: ty, scale: 1.35, opacity: 0, rotate: petal.rotate + 150 }}
                    transition={{ duration: 0.85, ease: 'easeOut' }}
                    style={{ width: petal.size, height: petal.size * 1.35 }}
                    className={`absolute rounded-tl-full rounded-tr-full rounded-bl-full ${
                      petal.id % 2 === 0
                        ? 'bg-gradient-to-br from-[#C80858] to-[#FF75AE]'
                        : 'bg-gradient-to-br from-[#E83A80] to-[#FFA6CA]'
                    }`}
                  />
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={handleSkip}
            className="absolute bottom-6 right-6 z-20 rounded-full border border-[#C80858]/40 bg-white/85 px-4 py-1.5 font-orbitron text-[11px] font-bold uppercase tracking-widest text-[#0D0D12] shadow-sm transition hover:border-[#C80858] hover:bg-[#C80858] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C80858] sm:bottom-8 sm:right-8"
          >
            Skip Intro
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
