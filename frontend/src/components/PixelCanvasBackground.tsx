import React, { useEffect, useRef } from 'react';
import { soundFX } from '../utils/soundEffects';

interface PixelCanvasBackgroundProps {
  closenessPercent: number;
  unlockedCount: number;
}

interface Star {
  x: number;
  y: number;
  kind: 'dot' | 'cross';
  depth: number;
  phase: number;
  speed: number;
  color: string;
}

interface Firefly {
  x: number;
  y: number;
  vy: number;
  swayAmp: number;
  swaySpeed: number;
  phase: number;
  color: string;
  size: number;
}

interface InteractiveParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  size: number;
}

interface CrystalPalette {
  outer: string;
  mid: string;
  core: string;
  glow: string;
}

const PIXEL_SCALE = 4;
const SKY_BANDS = ['#070b11', '#0a111c', '#0d1624', '#101d2f', '#142336'];
const STAR_COLORS = ['#f2efe4', '#a9bdd1', '#6c8299', '#4dd0e1', '#f5b942'];
const FIREFLY_COLORS = ['#f5b942', '#4dd0e1', '#f2efe4', '#38d996'];

function getCrystalPalette(closenessPercent: number, unlockedCount: number): CrystalPalette {
  if (closenessPercent >= 75 || unlockedCount >= 5) {
    return {
      outer: '#1b8057',
      mid: '#38d996',
      core: '#d1ffea',
      glow: 'rgba(56, 217, 150, 0.16)',
    };
  }
  if (closenessPercent >= 40 || unlockedCount >= 2) {
    return {
      outer: '#a67214',
      mid: '#f5b942',
      core: '#fff2c2',
      glow: 'rgba(245, 185, 66, 0.16)',
    };
  }
  return {
    outer: '#1d7d8a',
    mid: '#4dd0e1',
    core: '#d5f9ff',
    glow: 'rgba(77, 208, 225, 0.15)',
  };
}

function generateRidge(width: number, baseHeight: number, amplitude: number, seed: number): number[] {
  const heights: number[] = new Array(width + 24);
  for (let x = 0; x < heights.length; x++) {
    const n1 = Math.sin((x + seed) * 0.022) * amplitude * 0.55;
    const n2 = Math.sin((x + seed * 1.7) * 0.058) * amplitude * 0.3;
    const n3 = Math.cos((x + seed * 0.4) * 0.11) * amplitude * 0.15;
    // Quantize to 2px steps for chunky 16-bit silhouette ledges
    const raw = baseHeight + n1 + n2 + n3;
    heights[x] = Math.round(raw / 2) * 2;
  }
  return heights;
}

export function PixelCanvasBackground({
  closenessPercent,
  unlockedCount,
}: PixelCanvasBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressRef = useRef({ closenessPercent, unlockedCount });

  useEffect(() => {
    progressRef.current = { closenessPercent, unlockedCount };
  }, [closenessPercent, unlockedCount]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animFrameId = 0;
    let width = Math.max(1, Math.ceil(window.innerWidth / PIXEL_SCALE));
    let height = Math.max(1, Math.ceil(window.innerHeight / PIXEL_SCALE));

    let stars: Star[] = [];
    let fireflies: Firefly[] = [];
    let particles: InteractiveParticle[] = [];
    let farRidge: number[] = [];
    let midRidge: number[] = [];

    const mouse = {
      normX: 0,
      normY: 0,
      smoothX: 0,
      smoothY: 0,
      lastTrailTime: 0,
    };

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const rebuildScene = () => {
      width = Math.max(1, Math.ceil(window.innerWidth / PIXEL_SCALE));
      height = Math.max(1, Math.ceil(window.innerHeight / PIXEL_SCALE));
      canvas.width = width;
      canvas.height = height;
      ctx.imageSmoothingEnabled = false;

      // Populate twinkling pixel stars across the upper 74% of the sky
      const starCount = Math.max(48, Math.min(130, Math.floor((width * height) / 720)));
      stars = Array.from({ length: starCount }, (_, idx) => {
        const isCross = idx % 7 === 0;
        return {
          x: Math.floor(Math.random() * (width + 12)) - 6,
          y: Math.floor(Math.random() * Math.floor(height * 0.72)),
          kind: isCross ? 'cross' : 'dot',
          depth: isCross ? 0.65 + Math.random() * 0.35 : 0.2 + Math.random() * 0.55,
          phase: Math.random() * Math.PI * 2,
          speed: 0.9 + Math.random() * 2.2,
          color: isCross
            ? idx % 14 === 0
              ? '#f5b942'
              : '#4dd0e1'
            : STAR_COLORS[idx % STAR_COLORS.length],
        };
      });

      // Populate drifting ambient pixel fireflies / arcane embers
      const fireflyCount = Math.max(22, Math.min(44, Math.floor(width / 10)));
      fireflies = Array.from({ length: fireflyCount }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vy: 0.08 + Math.random() * 0.14,
        swayAmp: 2 + Math.random() * 5,
        swaySpeed: 0.6 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        color: FIREFLY_COLORS[idx % FIREFLY_COLORS.length],
        size: idx % 5 === 0 ? 2 : 1,
      }));

      // Mountain ridge silhouettes
      farRidge = generateRidge(width, Math.floor(height * 0.72), Math.max(12, Math.floor(height * 0.12)), 19);
      midRidge = generateRidge(width, Math.floor(height * 0.81), Math.max(10, Math.floor(height * 0.09)), 73);
    };

    rebuildScene();

    const handleResize = () => {
      rebuildScene();
    };

    const handleMouseMove = (e: MouseEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      mouse.normX = nx;
      mouse.normY = ny;

      if (reducedMotion) return;

      const now = performance.now();
      if (now - mouse.lastTrailTime > 38 && particles.length < 140) {
        mouse.lastTrailTime = now;
        const gx = e.clientX / PIXEL_SCALE;
        const gy = e.clientY / PIXEL_SCALE;
        particles.push({
          x: gx + (Math.random() - 0.5) * 1.5,
          y: gy + (Math.random() - 0.5) * 1.5,
          vx: (Math.random() - 0.5) * 0.18,
          vy: -0.14 - Math.random() * 0.16,
          life: 1,
          maxLife: 28 + Math.floor(Math.random() * 18),
          color: Math.random() > 0.45 ? '#f5b942' : '#4dd0e1',
          gravity: 0,
          size: 1,
        });
      }
    };

    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const isInteractive = Boolean(
        target?.closest('button, input, select, textarea, a')
      );
      if (!isInteractive) {
        soundFX.playCanvasSpark();
      }
      if (reducedMotion) return;
      const gx = e.clientX / PIXEL_SCALE;
      const gy = e.clientY / PIXEL_SCALE;
      const burstCount = 10;
      const palette = getCrystalPalette(
        progressRef.current.closenessPercent,
        progressRef.current.unlockedCount
      );
      const burstColors = ['#f5b942', palette.mid, '#f2efe4', '#4dd0e1'];

      for (let i = 0; i < burstCount; i++) {
        if (particles.length >= 180) break;
        const angle = (Math.PI * 2 * i) / burstCount + (Math.random() - 0.5) * 0.35;
        const speed = 0.45 + Math.random() * 0.75;
        particles.push({
          x: gx,
          y: gy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.25,
          life: 1,
          maxLife: 24 + Math.floor(Math.random() * 16),
          color: burstColors[i % burstColors.length],
          gravity: 0.025,
          size: i % 3 === 0 ? 2 : 1,
        });
      }
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('click', handleClick, { passive: true });

    const drawDitheredSky = () => {
      const bandCount = SKY_BANDS.length;
      const bandHeight = Math.ceil(height / bandCount);

      for (let b = 0; b < bandCount; b++) {
        const yStart = b * bandHeight;
        ctx.fillStyle = SKY_BANDS[b];
        ctx.fillRect(0, yStart, width, bandHeight + 1);

        // Checkerboard pixel dithering transition into the next band
        if (b < bandCount - 1) {
          const nextColor = SKY_BANDS[b + 1];
          const seamY = (b + 1) * bandHeight;
          ctx.fillStyle = nextColor;
          for (let dy = -3; dy < 0; dy++) {
            const rowY = seamY + dy;
            if (rowY < 0 || rowY >= height) continue;
            const stride = dy === -3 ? 4 : 2;
            const offset = dy === -2 ? 1 : 0;
            for (let x = offset; x < width; x += stride) {
              if (dy === -3 && (x + rowY) % 4 !== 0) continue;
              ctx.fillRect(x, rowY, 1, 1);
            }
          }
        }
      }
    };

    const drawPixelMoon = (px: number, py: number) => {
      const mx = Math.floor(width * 0.14 + px * 1.2);
      const my = Math.floor(height * 0.16 + py * 0.8);
      if (mx < 4 || my < 4) return;

      // Soft stepped halo
      ctx.fillStyle = 'rgba(242, 239, 228, 0.07)';
      ctx.fillRect(mx - 4, my - 3, 10, 8);
      ctx.fillRect(mx - 3, my - 4, 8, 10);

      // Crescent moon pixels
      const moonPixels: Array<[number, number, string]> = [
        [1, 0, '#f2efe4'], [2, 0, '#f2efe4'], [3, 0, '#f5b942'],
        [0, 1, '#f2efe4'], [1, 1, '#f2efe4'],
        [0, 2, '#f2efe4'], [1, 2, '#d8d3c2'],
        [0, 3, '#f2efe4'], [1, 3, '#d8d3c2'],
        [0, 4, '#f2efe4'], [1, 4, '#f2efe4'],
        [1, 5, '#f2efe4'], [2, 5, '#f2efe4'], [3, 5, '#f5b942'],
      ];
      for (const [dx, dy, color] of moonPixels) {
        ctx.fillStyle = color;
        ctx.fillRect(mx + dx, my + dy, 1, 1);
      }
    };

    const drawStars = (timeSec: number, px: number, py: number) => {
      for (const star of stars) {
        const sx = Math.round(star.x + px * star.depth * 4.5);
        const sy = Math.round(star.y + py * star.depth * 2.5);
        if (sx < -2 || sx > width + 2 || sy < -2 || sy > height) continue;

        const twinkle = Math.sin(timeSec * star.speed + star.phase);
        if (star.kind === 'dot') {
          if (twinkle < -0.55) continue;
          ctx.fillStyle = twinkle > 0.45 ? '#f2efe4' : star.color;
          ctx.fillRect(sx, sy, 1, 1);
        } else {
          // 3x3 pixel cross twinkle
          ctx.fillStyle = '#f2efe4';
          ctx.fillRect(sx, sy, 1, 1);
          if (twinkle > 0.1) {
            ctx.fillStyle = star.color;
            ctx.fillRect(sx - 1, sy, 1, 1);
            ctx.fillRect(sx + 1, sy, 1, 1);
            ctx.fillRect(sx, sy - 1, 1, 1);
            ctx.fillRect(sx, sy + 1, 1, 1);
          }
        }
      }
    };

    const drawMountainLayer = (
      ridge: number[],
      parallaxOffset: number,
      fillColor: string,
      rimColor: string
    ) => {
      const shift = Math.round(parallaxOffset) + 12;
      ctx.fillStyle = fillColor;
      for (let x = 0; x < width; x++) {
        const idx = Math.max(0, Math.min(ridge.length - 1, x + shift));
        const y = ridge[idx];
        ctx.fillRect(x, y, 1, height - y);
      }
      ctx.fillStyle = rimColor;
      for (let x = 0; x < width; x++) {
        const idx = Math.max(0, Math.min(ridge.length - 1, x + shift));
        const y = ridge[idx];
        ctx.fillRect(x, y, 1, 1);
      }
    };

    const drawCrystalSpire = (timeSec: number, px: number) => {
      const { closenessPercent: closeness, unlockedCount: unlocked } = progressRef.current;
      const palette = getCrystalPalette(closeness, unlocked);

      const cx = Math.round(width * 0.5 + px * 2.5);
      const baseY = Math.floor(height * 0.88);
      const towerHeight = Math.max(30, Math.min(58, Math.floor(height * 0.34)));
      const topY = baseY - towerHeight;

      // Subtle vertical arcane beacon when progress rises
      const power = Math.min(1, closeness / 100 + unlocked * 0.14);
      if (power > 0.15) {
        const pulse = 0.65 + 0.35 * Math.sin(timeSec * 3);
        ctx.fillStyle = palette.glow;
        const beamW = power > 0.55 ? 4 : 2;
        ctx.fillRect(cx - Math.floor(beamW / 2), Math.max(0, topY - 46), beamW, 46);
        if (pulse > 0.8) {
          ctx.fillStyle = palette.mid;
          ctx.fillRect(cx, Math.max(0, topY - 28), 1, 18);
        }
      }

      // Tower stepped silhouette
      const baseHalfW = 10;
      const topHalfW = 4;
      for (let y = topY; y <= baseY; y++) {
        const t = (y - topY) / Math.max(1, towerHeight);
        const halfW = Math.round(topHalfW + (baseHalfW - topHalfW) * t);
        // Main stone body
        ctx.fillStyle = '#0e1723';
        ctx.fillRect(cx - halfW, y, halfW * 2 + 1, 1);
        // Left rim highlight
        ctx.fillStyle = '#1f324a';
        ctx.fillRect(cx - halfW, y, 1, 1);
        // Right deep shadow
        ctx.fillStyle = '#070c12';
        ctx.fillRect(cx + halfW, y, 1, 1);
      }

      // Stepped spire battlements / shoulders
      ctx.fillStyle = '#18283c';
      ctx.fillRect(cx - 6, topY + 2, 13, 2);
      ctx.fillRect(cx - 5, topY, 2, 2);
      ctx.fillRect(cx + 4, topY, 2, 2);

      // Flickering warm torchlight slit windows on the tower
      const torchFlicker = Math.sin(timeSec * 7.5) > -0.65;
      const winColor = torchFlicker ? '#f5b942' : '#a67214';
      ctx.fillStyle = winColor;
      ctx.fillRect(cx, topY + 8, 1, 3);
      ctx.fillRect(cx - 3, topY + 17, 1, 2);
      ctx.fillRect(cx + 3, topY + 17, 1, 2);
      ctx.fillRect(cx, topY + 25, 1, 3);

      // Hovering pixel crystal core above the spire
      const bob = reducedMotion ? 0 : Math.round(Math.sin(timeSec * 2.4) * 1.5);
      const crystalY = topY - 8 + bob;
      const auraStep = Math.floor((timeSec * 3) % 4);
      const auraRadius = auraStep === 1 || auraStep === 2 ? 7 : 6;

      // Pixel aura around crystal
      ctx.fillStyle = palette.glow;
      ctx.fillRect(cx - auraRadius, crystalY - 3, auraRadius * 2 + 1, 7);
      ctx.fillRect(cx - 4, crystalY - auraRadius + 1, 9, (auraRadius - 1) * 2 + 1);

      // Crystal diamond sprite (5x7 pixels)
      ctx.fillStyle = palette.outer;
      ctx.fillRect(cx, crystalY - 4, 1, 1);
      ctx.fillRect(cx - 1, crystalY - 3, 3, 1);
      ctx.fillRect(cx - 2, crystalY - 2, 5, 5);
      ctx.fillRect(cx - 1, crystalY + 3, 3, 1);
      ctx.fillRect(cx, crystalY + 4, 1, 1);

      ctx.fillStyle = palette.mid;
      ctx.fillRect(cx, crystalY - 3, 1, 7);
      ctx.fillRect(cx - 1, crystalY - 2, 3, 5);

      ctx.fillStyle = palette.core;
      ctx.fillRect(cx, crystalY - 1, 1, 3);
      if (auraStep % 2 === 0) {
        ctx.fillRect(cx - 1, crystalY, 1, 1);
      }
    };

    const updateAndDrawFireflies = (timeSec: number) => {
      for (const f of fireflies) {
        if (!reducedMotion) {
          f.y -= f.vy;
          if (f.y < -4) {
            f.y = height + 4;
            f.x = Math.random() * width;
          }
        }
        const fx = Math.round(f.x + Math.sin(timeSec * f.swaySpeed + f.phase) * f.swayAmp);
        const fy = Math.round(f.y);
        const blink = Math.sin(timeSec * 2.6 + f.phase);
        if (blink < -0.25) continue;

        ctx.fillStyle = f.color;
        ctx.fillRect(fx, fy, f.size, f.size);
        if (blink > 0.65) {
          ctx.fillStyle = 'rgba(242, 239, 228, 0.35)';
          ctx.fillRect(fx - 1, fy, 1, 1);
          ctx.fillRect(fx + f.size, fy, 1, 1);
        }
      }
    };

    const updateAndDrawParticles = () => {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.life -= 1 / p.maxLife;

        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }

        // Stepped alpha for crisp 16-bit fade-out
        const alpha = p.life > 0.65 ? 1 : p.life > 0.35 ? 0.65 : 0.32;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
        ctx.globalAlpha = 1;
      }
    };

    let lastFrameTime = 0;
    const render = (now: number) => {
      animFrameId = window.requestAnimationFrame(render);

      // Cap to ~45fps for crisp retro pacing & low CPU overhead
      if (now - lastFrameTime < 22) return;
      lastFrameTime = now;

      const timeSec = now * 0.001;

      // Smooth parallax easing
      mouse.smoothX += (mouse.normX - mouse.smoothX) * 0.06;
      mouse.smoothY += (mouse.normY - mouse.smoothY) * 0.06;

      ctx.imageSmoothingEnabled = false;

      drawDitheredSky();
      drawPixelMoon(mouse.smoothX, mouse.smoothY);
      drawStars(timeSec, mouse.smoothX, mouse.smoothY);
      drawMountainLayer(farRidge, mouse.smoothX * 3, '#0f1c2b', '#1b3048');
      drawCrystalSpire(timeSec, mouse.smoothX);
      drawMountainLayer(midRidge, mouse.smoothX * 6, '#0a131f', '#142336');

      // Deep foreground base ledge
      ctx.fillStyle = '#070c13';
      ctx.fillRect(0, height - 4, width, 4);

      updateAndDrawFireflies(timeSec);
      updateAndDrawParticles();
    };

    animFrameId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(animFrameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('click', handleClick);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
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
