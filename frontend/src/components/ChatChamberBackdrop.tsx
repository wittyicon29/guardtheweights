import React, { useEffect, useRef } from 'react';

export interface ChatChamberBackdropProps {
  isUserTyping?: boolean;
  isThinking?: boolean;
  pulseAt?: number;
  closenessPercent?: number;
  unlockedCount?: number;
  messageCount?: number;
}

interface DustMote {
  x: number;
  y: number;
  vy: number;
  phase: number;
  sway: number;
  color: string;
}

interface TypingEmber {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface SpiralOrb {
  angle: number;
  radius: number;
  angularSpeed: number;
  radialSpeed: number;
  color: string;
  coreColor: string;
}

interface ShockwaveRing {
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
}

interface BurstSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

interface InnerPalette {
  ring: string;
  accent: string;
  bright: string;
  core: string;
}

const PIXEL_SCALE = 3;
const TOTAL_SCONCES = 7;

// 8 tiny 3x3 pixel-art arcane rune bitmaps
const MINI_RUNES: readonly number[][] = [
  [0, 1, 0, 1, 1, 1, 0, 1, 0], // +
  [1, 0, 1, 0, 1, 0, 1, 0, 1], // x
  [0, 1, 0, 1, 0, 1, 0, 1, 0], // diamond
  [1, 1, 1, 0, 1, 0, 0, 1, 0], // T
  [0, 1, 0, 0, 1, 0, 1, 1, 1], // inverted T
  [1, 1, 0, 0, 1, 0, 0, 1, 1], // Z rune
  [0, 1, 1, 0, 1, 0, 1, 1, 0], // S rune
  [1, 0, 1, 1, 1, 1, 0, 1, 0], // trident
];

function getInnerSigilPalette(closenessPercent: number): InnerPalette {
  if (closenessPercent >= 70) {
    return {
      ring: 'rgba(56, 217, 150, 0.34)',
      accent: 'rgba(56, 217, 150, 0.2)',
      bright: '#38d996',
      core: '#d1ffea',
    };
  }
  if (closenessPercent >= 35) {
    return {
      ring: 'rgba(245, 185, 66, 0.32)',
      accent: 'rgba(245, 185, 66, 0.18)',
      bright: '#f5b942',
      core: '#fff2c2',
    };
  }
  return {
    ring: 'rgba(77, 208, 225, 0.26)',
    accent: 'rgba(108, 130, 153, 0.18)',
    bright: '#4dd0e1',
    core: '#d5f9ff',
  };
}

function putPixel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size = 1
) {
  ctx.fillRect(Math.round(x), Math.round(y), size, size);
}

/**
 * Crisp integer Bresenham / midpoint circle renderer.
 * When `stepMod > 1`, only plots every Nth octant pixel for dotted arcane rings.
 */
function drawBresenhamCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  stepMod = 1,
  phase = 0
) {
  const r = Math.round(radius);
  if (r <= 0) return;

  let x = r;
  let y = 0;
  let err = 1 - r;
  let step = 0;

  while (x >= y) {
    if (stepMod <= 1 || (step + phase) % stepMod === 0) {
      ctx.fillRect(cx + x, cy + y, 1, 1);
      ctx.fillRect(cx + y, cy + x, 1, 1);
      ctx.fillRect(cx - y, cy + x, 1, 1);
      ctx.fillRect(cx - x, cy + y, 1, 1);
      ctx.fillRect(cx - x, cy - y, 1, 1);
      ctx.fillRect(cx - y, cy - x, 1, 1);
      ctx.fillRect(cx + y, cy - x, 1, 1);
      ctx.fillRect(cx + x, cy - y, 1, 1);
    }
    y += 1;
    step += 1;
    if (err < 0) {
      err += 2 * y + 1;
    } else {
      x -= 1;
      err += 2 * (y - x) + 1;
    }
  }
}

/**
 * Crisp integer Bresenham line renderer for geometric pixel seals.
 */
function drawBresenhamLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  dashMod = 1
) {
  let ix0 = Math.round(x0);
  let iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);

  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;
  let count = 0;

  while (true) {
    if (dashMod <= 1 || count % dashMod === 0) {
      ctx.fillRect(ix0, iy0, 1, 1);
    }
    if (ix0 === ix1 && iy0 === iy1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      ix0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      iy0 += sy;
    }
    count += 1;
  }
}

function drawMiniRune(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  runeIdx: number
) {
  const bitmap = MINI_RUNES[((runeIdx % MINI_RUNES.length) + MINI_RUNES.length) % MINI_RUNES.length];
  const ox = Math.round(cx) - 1;
  const oy = Math.round(cy) - 1;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      if (bitmap[row * 3 + col]) {
        ctx.fillRect(ox + col, oy + row, 1, 1);
      }
    }
  }
}

function createInitialMotes(w: number, h: number, count: number): DustMote[] {
  const palette = [
    'rgba(108, 130, 153, 0.35)',
    'rgba(77, 208, 225, 0.34)',
    'rgba(169, 189, 209, 0.28)',
    'rgba(245, 185, 66, 0.26)',
  ];
  const motes: DustMote[] = [];
  for (let i = 0; i < count; i++) {
    motes.push({
      x: Math.random() * w,
      y: Math.random() * h,
      vy: 3.5 + Math.random() * 5.5,
      phase: Math.random() * Math.PI * 2,
      sway: 1.5 + Math.random() * 2.5,
      color: palette[i % palette.length],
    });
  }
  return motes;
}

function createSpiralOrbs(maxRadius: number): SpiralOrb[] {
  const orbs: SpiralOrb[] = [];
  const count = 12;
  for (let i = 0; i < count; i++) {
    const isGold = i % 3 === 0;
    orbs.push({
      angle: (i / count) * Math.PI * 2,
      radius: 10 + ((i / count) * maxRadius),
      angularSpeed: 2.1 + (i % 3) * 0.35,
      radialSpeed: 18 + (i % 4) * 4,
      color: isGold ? '#f5b942' : '#4dd0e1',
      coreColor: isGold ? '#fff2c2' : '#e0fcff',
    });
  }
  return orbs;
}

export function ChatChamberBackdrop({
  isUserTyping = false,
  isThinking = false,
  pulseAt = 0,
  closenessPercent = 0,
  unlockedCount = 0,
  messageCount = 0,
}: ChatChamberBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const propsRef = useRef({
    isUserTyping,
    isThinking,
    pulseAt,
    closenessPercent,
    unlockedCount,
    messageCount,
  });

  const lastPulseAtRef = useRef<number>(pulseAt);
  const shockwavesRef = useRef<ShockwaveRing[]>([]);
  const burstSparksRef = useRef<BurstSpark[]>([]);
  const staticRedrawRef = useRef<(() => void) | null>(null);

  // Sync latest reactive props and trigger pulse shockwave on pulseAt change
  useEffect(() => {
    const prevPulse = lastPulseAtRef.current;
    propsRef.current = {
      isUserTyping,
      isThinking,
      pulseAt,
      closenessPercent,
      unlockedCount,
      messageCount,
    };

    if (pulseAt && pulseAt !== prevPulse) {
      lastPulseAtRef.current = pulseAt;
      const canvas = canvasRef.current;
      if (canvas) {
        const w = canvas.width;
        const h = canvas.height;
        const cx = Math.floor(w / 2);
        const cy = Math.floor(h / 2);
        const outerR = Math.max(16, Math.min(Math.floor(Math.min(w, h) * 0.34), 66));

        shockwavesRef.current.push({
          radius: Math.max(5, Math.floor(outerR * 0.35)),
          maxRadius: Math.max(w, h) * 0.62,
          life: 0,
          maxLife: 0.85,
        });

        const sparkColors = ['#4dd0e1', '#f5b942', '#38d996', '#f2efe4'];
        for (let i = 0; i < 12; i++) {
          const angle = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.16;
          const speed = 34 + Math.random() * 26;
          burstSparksRef.current.push({
            x: cx,
            y: cy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0,
            maxLife: 0.65 + Math.random() * 0.25,
            color: sparkColors[i % sparkColors.length],
          });
        }
      }
    }

    // If reduced-motion static mode is active, redraw immediately on prop changes
    if (staticRedrawRef.current) {
      staticRedrawRef.current();
    }
  }, [isUserTyping, isThinking, pulseAt, closenessPercent, unlockedCount, messageCount]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const parent = canvas.parentElement;
    if (!parent) return;

    let width = 120;
    let height = 160;
    let motes: DustMote[] = [];
    let embers: TypingEmber[] = [];
    let spiralOrbs: SpiralOrb[] = [];
    let outerAngle = 0;
    let innerAngle = 0;
    let thinkingWavePhase = 0;
    let emberSpawnAccum = 0;
    let elapsed = 0;
    let rafId = 0;
    let lastTimestamp = 0;

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = motionQuery ? motionQuery.matches : false;

    const syncSize = () => {
      const rect = parent.getBoundingClientRect();
      const nextW = Math.max(48, Math.floor(rect.width / PIXEL_SCALE));
      const nextH = Math.max(48, Math.floor(rect.height / PIXEL_SCALE));

      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      width = nextW;
      height = nextH;
      ctx.imageSmoothingEnabled = false;

      const desiredMotes = Math.min(24, 12 + Math.floor(propsRef.current.messageCount / 2));
      if (motes.length === 0) {
        motes = createInitialMotes(width, height, desiredMotes);
      } else {
        for (const m of motes) {
          if (m.x > width) m.x = Math.random() * width;
          if (m.y > height) m.y = Math.random() * height;
        }
      }

      const maxOrbR = Math.max(24, Math.min(width, height) * 0.48);
      if (spiralOrbs.length === 0) {
        spiralOrbs = createSpiralOrbs(maxOrbR);
      }
    };

    const drawChamberArchitecture = (
      w: number,
      h: number,
      unlocked: number,
      timeSec: number,
      staticMode: boolean
    ) => {
      const cx = Math.floor(w / 2);
      const pillarW = Math.min(11, Math.max(6, Math.floor(w * 0.055)));

      // Subtle dark twilight vignette framing the chamber edges
      ctx.fillStyle = 'rgba(6, 9, 13, 0.28)';
      ctx.fillRect(0, 0, w, 7);
      ctx.fillRect(0, h - 7, w, 7);
      ctx.fillStyle = 'rgba(6, 9, 13, 0.16)';
      ctx.fillRect(0, 7, pillarW + 4, h - 14);
      ctx.fillRect(w - pillarW - 4, 7, pillarW + 4, h - 14);

      // Top archway stone lintel connecting both pillars
      ctx.fillStyle = 'rgba(18, 27, 38, 0.72)';
      ctx.fillRect(0, 0, w, 4);
      ctx.fillStyle = 'rgba(47, 67, 90, 0.45)';
      ctx.fillRect(pillarW, 4, w - pillarW * 2, 1);

      // Stepped gothic corner brackets under the arch
      for (let step = 0; step < 4; step++) {
        const bw = (4 - step) * 2;
        const by = 4 + step * 2;
        ctx.fillStyle = 'rgba(18, 27, 38, 0.75)';
        ctx.fillRect(pillarW, by, bw, 2);
        ctx.fillRect(w - pillarW - bw, by, bw, 2);
        ctx.fillStyle = 'rgba(47, 67, 90, 0.4)';
        ctx.fillRect(pillarW + bw - 1, by, 1, 2);
        ctx.fillRect(w - pillarW - bw, by, 1, 2);
      }

      // Central archway keystone block
      ctx.fillStyle = 'rgba(26, 38, 54, 0.85)';
      ctx.fillRect(cx - 5, 0, 10, 8);
      ctx.fillStyle = 'rgba(47, 67, 90, 0.55)';
      ctx.fillRect(cx - 5, 8, 10, 1);
      ctx.fillRect(cx - 6, 0, 1, 7);
      ctx.fillRect(cx + 5, 0, 1, 7);

      // Left & right carved stone pillars
      const drawPillar = (px: number, isLeft: boolean) => {
        // Main shaft
        ctx.fillStyle = 'rgba(16, 24, 36, 0.78)';
        ctx.fillRect(px, 4, pillarW, h - 8);

        // Vertical carved fluting
        const fluteX = isLeft ? px + 2 : px + pillarW - 3;
        ctx.fillStyle = 'rgba(9, 14, 20, 0.65)';
        ctx.fillRect(fluteX, 10, 1, h - 20);
        if (pillarW >= 8) {
          const flute2 = isLeft ? px + 4 : px + pillarW - 5;
          ctx.fillRect(flute2, 10, 1, h - 20);
        }

        // Inner bevel highlight edge
        const edgeX = isLeft ? px + pillarW - 1 : px;
        ctx.fillStyle = 'rgba(47, 67, 90, 0.45)';
        ctx.fillRect(edgeX, 4, 1, h - 8);

        // Horizontal stone brick seams every 10px
        ctx.fillStyle = 'rgba(6, 9, 13, 0.55)';
        for (let sy = 12; sy < h - 10; sy += 10) {
          ctx.fillRect(px, sy, pillarW, 1);
        }

        // Pillar capital (top) & plinth (bottom)
        const capX = isLeft ? px : px - 2;
        ctx.fillStyle = 'rgba(26, 38, 54, 0.85)';
        ctx.fillRect(capX, 3, pillarW + 2, 5);
        ctx.fillRect(capX, h - 7, pillarW + 2, 7);
        ctx.fillStyle = 'rgba(81, 111, 145, 0.35)';
        ctx.fillRect(capX, 8, pillarW + 2, 1);
        ctx.fillRect(capX, h - 8, pillarW + 2, 1);
      };

      drawPillar(0, true);
      drawPillar(w - pillarW, false);

      // 7 Crystal Sconces (3 left pillar, 3 right pillar, 1 crown keystone)
      // Lit bottom-up symmetrically as unlockedCount grows 1..7
      const sconceCoords: Array<{ x: number; y: number; isCrown?: boolean }> = [
        { x: pillarW - 1, y: Math.floor(h * 0.74) },
        { x: w - pillarW, y: Math.floor(h * 0.74) },
        { x: pillarW - 1, y: Math.floor(h * 0.5) },
        { x: w - pillarW, y: Math.floor(h * 0.5) },
        { x: pillarW - 1, y: Math.floor(h * 0.26) },
        { x: w - pillarW, y: Math.floor(h * 0.26) },
        { x: cx, y: 4, isCrown: true },
      ];

      const clampedUnlocked = Math.max(0, Math.min(TOTAL_SCONCES, Math.floor(unlocked)));
      const flickerTick = staticMode ? 0 : Math.floor(timeSec * 4);

      for (let i = 0; i < TOTAL_SCONCES; i++) {
        const { x, y, isCrown } = sconceCoords[i];
        const isLit = i < clampedUnlocked;

        // Sconce bracket
        ctx.fillStyle = isLit ? '#a67214' : '#1a2636';
        ctx.fillRect(x - 2, y + 1, 5, 2);
        ctx.fillStyle = '#06090d';
        ctx.fillRect(x - 2, y + 3, 5, 1);

        if (isLit) {
          const pulseOn = staticMode ? true : (flickerTick + i) % 3 !== 0;
          const useGold = isCrown || i % 2 === 1;
          const haloColor = useGold
            ? pulseOn
              ? 'rgba(245, 185, 66, 0.22)'
              : 'rgba(245, 185, 66, 0.13)'
            : pulseOn
              ? 'rgba(56, 217, 150, 0.22)'
              : 'rgba(56, 217, 150, 0.13)';

          // Stepped pixel glow halo
          ctx.fillStyle = haloColor;
          ctx.fillRect(x - 3, y - 3, 7, 7);
          ctx.fillRect(x - 4, y - 1, 9, 3);
          ctx.fillRect(x - 1, y - 4, 3, 9);

          // Crystal body
          ctx.fillStyle = useGold ? '#f5b942' : '#38d996';
          ctx.fillRect(x - 1, y - 2, 3, 3);
          ctx.fillRect(x, y - 3, 1, 1);
          // Bright pixel core
          ctx.fillStyle = useGold ? '#fff2c2' : '#d1ffea';
          ctx.fillRect(x, y - 1, 1, 1);
        } else {
          // Dormant slate crystal
          ctx.fillStyle = '#243447';
          ctx.fillRect(x - 1, y - 2, 3, 3);
          ctx.fillStyle = 'rgba(81, 111, 145, 0.45)';
          ctx.fillRect(x, y - 1, 1, 1);
        }
      }
    };

    const drawRuneSigil = (
      w: number,
      h: number,
      state: typeof propsRef.current,
      steppedOuterAngle: number,
      steppedInnerAngle: number,
      timeSec: number,
      staticMode: boolean
    ) => {
      const cx = Math.floor(w / 2);
      const cy = Math.floor(h / 2);
      const outerR = Math.max(16, Math.min(Math.floor(Math.min(w, h) * 0.34), 66));
      const midR = Math.max(11, Math.floor(outerR * 0.72));
      const innerR = Math.max(6, Math.floor(outerR * 0.4));

      const innerPalette = getInnerSigilPalette(state.closenessPercent);

      // Soft central arcane aura (subtle enough for 100% text legibility)
      ctx.fillStyle = state.isThinking
        ? 'rgba(77, 208, 225, 0.06)'
        : state.isUserTyping
          ? 'rgba(245, 185, 66, 0.06)'
          : 'rgba(77, 208, 225, 0.035)';
      ctx.fillRect(cx - innerR, cy - innerR, innerR * 2, innerR * 2);

      // Outer rune circle
      const outerPhase = staticMode ? 0 : Math.floor(steppedOuterAngle * 10);
      if (state.isUserTyping) {
        ctx.fillStyle = 'rgba(245, 185, 66, 0.44)';
      } else if (state.isThinking) {
        const pulse = staticMode ? 0.38 : 0.3 + 0.14 * Math.sin(timeSec * 5);
        ctx.fillStyle = `rgba(77, 208, 225, ${pulse.toFixed(2)})`;
      } else {
        ctx.fillStyle = 'rgba(77, 208, 225, 0.2)';
      }
      drawBresenhamCircle(ctx, cx, cy, outerR, 2, outerPhase);

      // Secondary inner-outer hairline ring
      ctx.fillStyle = state.isUserTyping
        ? 'rgba(245, 185, 66, 0.22)'
        : 'rgba(108, 130, 153, 0.16)';
      drawBresenhamCircle(ctx, cx, cy, outerR - 3, 3, -outerPhase);

      // 8 rotating pixel rune glyphs around the outer ring
      const runeRadius = outerR - 6;
      if (runeRadius >= 12) {
        ctx.fillStyle = state.isUserTyping
          ? 'rgba(245, 185, 66, 0.42)'
          : state.isThinking
            ? 'rgba(77, 208, 225, 0.4)'
            : 'rgba(108, 130, 153, 0.22)';
        for (let i = 0; i < 8; i++) {
          const a = steppedOuterAngle + (i * Math.PI) / 4;
          const rx = cx + Math.cos(a) * runeRadius;
          const ry = cy + Math.sin(a) * runeRadius;
          drawMiniRune(ctx, rx, ry, i);
        }
      }

      // Middle counter-rotating pixel octagram (two inscribed diamonds)
      ctx.fillStyle = state.isUserTyping
        ? 'rgba(245, 185, 66, 0.2)'
        : innerPalette.accent;

      for (let poly = 0; poly < 2; poly++) {
        const offset = poly === 0 ? steppedInnerAngle : steppedInnerAngle + Math.PI / 4;
        const pts: Array<{ x: number; y: number }> = [];
        for (let k = 0; k < 4; k++) {
          const a = offset + (k * Math.PI) / 2;
          pts.push({
            x: cx + Math.cos(a) * midR,
            y: cy + Math.sin(a) * midR,
          });
        }
        for (let k = 0; k < 4; k++) {
          const next = pts[(k + 1) % 4];
          drawBresenhamLine(ctx, pts[k].x, pts[k].y, next.x, next.y, 2);
        }
      }

      // Inner closeness-reactive sigil circle
      ctx.fillStyle = innerPalette.ring;
      drawBresenhamCircle(ctx, cx, cy, innerR, 1, 0);

      // Cardinal ticks on the inner ring
      const tickAngles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
      ctx.fillStyle = innerPalette.bright;
      ctx.globalAlpha = state.isThinking || state.isUserTyping ? 0.5 : 0.28;
      for (const baseA of tickAngles) {
        const a = baseA + steppedInnerAngle;
        const tx = Math.round(cx + Math.cos(a) * innerR);
        const ty = Math.round(cy + Math.sin(a) * innerR);
        putPixel(ctx, tx, ty, 1);
      }

      // Central core diamond
      const corePulse = staticMode ? 1 : (Math.floor(timeSec * 3) % 2 === 0 ? 1 : 0);
      const coreR = Math.max(2, Math.floor(innerR * 0.22) + (state.isThinking ? corePulse : 0));
      ctx.fillStyle = innerPalette.bright;
      ctx.globalAlpha = state.isThinking ? 0.45 : state.isUserTyping ? 0.38 : 0.22;
      drawBresenhamLine(ctx, cx, cy - coreR, cx + coreR, cy, 1);
      drawBresenhamLine(ctx, cx + coreR, cy, cx, cy + coreR, 1);
      drawBresenhamLine(ctx, cx, cy + coreR, cx - coreR, cy, 1);
      drawBresenhamLine(ctx, cx - coreR, cy, cx, cy - coreR, 1);

      ctx.fillStyle = innerPalette.core;
      ctx.globalAlpha = state.isThinking ? 0.65 : 0.35;
      putPixel(ctx, cx, cy, 1);
      ctx.globalAlpha = 1;
    };

    const renderFrame = (dt: number, staticMode: boolean) => {
      const state = propsRef.current;
      const w = width;
      const h = height;
      const cx = Math.floor(w / 2);
      const cy = Math.floor(h / 2);
      const outerR = Math.max(16, Math.min(Math.floor(Math.min(w, h) * 0.34), 66));

      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, w, h);

      if (!staticMode) {
        elapsed += dt;

        // Advance stepped rotation speeds
        const outerSpeed = state.isUserTyping ? 0.56 : state.isThinking ? 0.44 : 0.14;
        const innerSpeed = state.isThinking ? -0.52 : state.isUserTyping ? -0.28 : -0.1;
        outerAngle = (outerAngle + dt * outerSpeed) % (Math.PI * 2);
        innerAngle = (innerAngle + dt * innerSpeed) % (Math.PI * 2);
      }

      // Quantize angles to discrete 16-bit ticks (32 steps per revolution)
      const stepUnit = (Math.PI * 2) / 32;
      const steppedOuter = staticMode ? 0 : Math.floor(outerAngle / stepUnit) * stepUnit;
      const steppedInner = staticMode ? 0 : Math.floor(innerAngle / stepUnit) * stepUnit;

      // Layer 1: Ancient Sanctum Pillars, Archway, and 7 Crystal Sconces
      drawChamberArchitecture(w, h, state.unlockedCount, elapsed, staticMode);

      // Layer 2: Central Pixel Rune Sigil
      drawRuneSigil(w, h, state, steppedOuter, steppedInner, elapsed, staticMode);

      if (staticMode) {
        return;
      }

      // Layer 3: Ambient rising pixel dust motes
      const targetMotes = Math.min(24, 12 + Math.floor(state.messageCount / 2));
      while (motes.length < targetMotes) {
        motes.push(...createInitialMotes(w, h, 1));
      }

      for (const m of motes) {
        m.y -= m.vy * dt;
        const swayX = Math.sin(elapsed * 0.9 + m.phase) * m.sway;
        if (m.y < 6) {
          m.y = h - 4;
          m.x = 12 + Math.random() * Math.max(12, w - 24);
        }
        ctx.fillStyle = m.color;
        putPixel(ctx, m.x + swayX, m.y, 1);
      }

      // Layer 4: Typing Golden Embers rising from bottom toward rune circle
      if (state.isUserTyping) {
        emberSpawnAccum += dt * 18;
        while (emberSpawnAccum >= 1) {
          emberSpawnAccum -= 1;
          const startX = 14 + Math.random() * Math.max(12, w - 28);
          const dx = cx - startX;
          embers.push({
            x: startX,
            y: h - 3,
            vx: dx * (0.28 + Math.random() * 0.25) + (Math.random() - 0.5) * 8,
            vy: -(24 + Math.random() * 22),
            life: 0,
            maxLife: 1.2 + Math.random() * 0.7,
            color: Math.random() < 0.3 ? '#fff2c2' : Math.random() < 0.75 ? '#f5b942' : '#a67214',
            size: Math.random() < 0.25 ? 2 : 1,
          });
        }
      }

      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i];
        e.life += dt;
        if (e.life >= e.maxLife || e.y < 6) {
          embers.splice(i, 1);
          continue;
        }
        // Gently pull embers toward the central sigil as they rise
        const toCenterX = cx - e.x;
        e.vx += toCenterX * 0.45 * dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;

        const alpha = Math.max(0, 1 - e.life / e.maxLife) * 0.78;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = e.color;
        putPixel(ctx, e.x, e.y, e.size);
        // Subtle 1px ember trail below
        ctx.globalAlpha = alpha * 0.4;
        ctx.fillStyle = '#a67214';
        putPixel(ctx, e.x, e.y + e.size, 1);
        ctx.globalAlpha = 1;
      }

      // Layer 5: Thinking (AI loading) — inward spiraling cyan/gold orbs + pulsing outward ring
      if (state.isThinking) {
        const maxOrbR = Math.max(outerR + 12, Math.min(w, h) * 0.48);

        // Pulsing concentric arcane rings radiating outward
        thinkingWavePhase = (thinkingWavePhase + dt * 0.75) % 1;
        for (let ringIdx = 0; ringIdx < 2; ringIdx++) {
          const p = (thinkingWavePhase + ringIdx * 0.5) % 1;
          const waveR = Math.floor(4 + p * (outerR + 16));
          const waveAlpha = (1 - p) * 0.42;
          ctx.fillStyle = `rgba(77, 208, 225, ${waveAlpha.toFixed(2)})`;
          drawBresenhamCircle(ctx, cx, cy, waveR, 2, Math.floor(p * 12));
        }

        // Inward spiraling pixel energy orbs
        for (const orb of spiralOrbs) {
          orb.angle += orb.angularSpeed * dt;
          orb.radius -= orb.radialSpeed * dt;
          if (orb.radius <= 3) {
            orb.radius = maxOrbR + Math.random() * 8;
            orb.angle = Math.random() * Math.PI * 2;
          }

          const ox = Math.round(cx + Math.cos(orb.angle) * orb.radius);
          const oy = Math.round(cy + Math.sin(orb.angle) * orb.radius);
          const fadeIn = Math.min(1, (maxOrbR - orb.radius) / 14);
          const fadeOut = Math.min(1, orb.radius / 8);
          const alpha = Math.max(0.1, fadeIn * fadeOut * 0.85);

          ctx.globalAlpha = alpha * 0.45;
          ctx.fillStyle = orb.color;
          // Trailing pixel slightly behind along spiral
          const tailX = Math.round(cx + Math.cos(orb.angle - 0.16) * (orb.radius + 2));
          const tailY = Math.round(cy + Math.sin(orb.angle - 0.16) * (orb.radius + 2));
          putPixel(ctx, tailX, tailY, 1);

          ctx.globalAlpha = alpha;
          putPixel(ctx, ox, oy, 2);
          ctx.fillStyle = orb.coreColor;
          putPixel(ctx, ox, oy, 1);
          ctx.globalAlpha = 1;
        }
      }

      // Layer 6: Pulse Shockwave Rings & 12 Arcane Burst Sparks
      const shockwaves = shockwavesRef.current;
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.life += dt;
        if (sw.life >= sw.maxLife) {
          shockwaves.splice(i, 1);
          continue;
        }
        const progress = sw.life / sw.maxLife;
        // Stepped easing for 16-bit feel
        const eased = 1 - Math.pow(1 - progress, 2);
        const curR = Math.round(sw.radius + (sw.maxRadius - sw.radius) * eased);
        const alpha = (1 - progress) * 0.58;

        ctx.fillStyle = `rgba(245, 185, 66, ${(alpha * 0.85).toFixed(2)})`;
        drawBresenhamCircle(ctx, cx, cy, curR, 1, 0);
        if (curR > 4) {
          ctx.fillStyle = `rgba(77, 208, 225, ${(alpha * 0.55).toFixed(2)})`;
          drawBresenhamCircle(ctx, cx, cy, curR - 2, 2, 1);
        }
      }

      const sparks = burstSparksRef.current;
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= 0.96;
        sp.vy *= 0.96;

        const alpha = Math.max(0, 1 - sp.life / sp.maxLife) * 0.9;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = sp.color;
        putPixel(ctx, sp.x, sp.y, sp.life < sp.maxLife * 0.4 ? 2 : 1);
        ctx.globalAlpha = 1;
      }
    };

    const drawStatic = () => {
      syncSize();
      renderFrame(0, true);
    };

    const animate = (timestamp: number) => {
      if (reducedMotion) return;
      if (!lastTimestamp) lastTimestamp = timestamp;
      const dt = Math.min(0.05, Math.max(0.001, (timestamp - lastTimestamp) / 1000));
      lastTimestamp = timestamp;

      renderFrame(dt, false);
      rafId = window.requestAnimationFrame(animate);
    };

    const startOrRender = () => {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
      lastTimestamp = 0;
      syncSize();
      if (reducedMotion) {
        staticRedrawRef.current = drawStatic;
        renderFrame(0, true);
      } else {
        staticRedrawRef.current = null;
        rafId = window.requestAnimationFrame(animate);
      }
    };

    const handleMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      startOrRender();
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        syncSize();
        if (reducedMotion) {
          renderFrame(0, true);
        }
      });
      resizeObserver.observe(parent);
    }

    if (motionQuery) {
      motionQuery.addEventListener('change', handleMotionChange);
    }

    startOrRender();

    return () => {
      staticRedrawRef.current = null;
      window.cancelAnimationFrame(rafId);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (motionQuery) {
        motionQuery.removeEventListener('change', handleMotionChange);
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="cw-chamber-backdrop"
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: 0,
        pointerEvents: 'none',
        imageRendering: 'pixelated',
      }}
    />
  );
}
