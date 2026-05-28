/**
 * useFrameAnimation.ts
 * 
 * Custom React hook that manages the entire frame animation lifecycle:
 * 1. Canvas rendering via requestAnimationFrame
 * 2. Autoplay intro animation with easing
 * 3. Manual scroll scrubbing after autoplay
 * 4. Scroll lock during autoplay
 * 
 * All animation logic is encapsulated here for clean separation of concerns.
 */

import { useRef, useEffect, useCallback, useState } from 'react';
import { TOTAL_FRAMES } from '../utils/frameLoader';

// Easing function: ease-in-out cubic for cinematic feel
function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface UseFrameAnimationOptions {
  frames: HTMLImageElement[];
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  autoplayDuration?: number; // milliseconds, default 8000 (8s)
  onAutoplayComplete?: () => void;
}

interface UseFrameAnimationReturn {
  currentFrame: number;
  isAutoplaying: boolean;
  progress: number; // 0 to 1
  skipIntro: () => void;
  replayIntro: () => void;
}

export function useFrameAnimation({
  frames,
  canvasRef,
  autoplayDuration = 8000,
  onAutoplayComplete,
}: UseFrameAnimationOptions): UseFrameAnimationReturn {
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isAutoplaying, setIsAutoplaying] = useState(true);
  const [progress, setProgress] = useState(0);

  // Refs for mutable state that shouldn't trigger re-renders
  const frameRef = useRef(0);
  const autoplayRef = useRef(true);
  const autoplayStartRef = useRef<number | null>(null);
  const autoplayRafRef = useRef<number | null>(null);
  const scrollProgressRef = useRef(0);
  const targetFrameRef = useRef(0);
  const renderRafRef = useRef<number | null>(null);

  /**
   * Draw a specific frame onto the canvas with cover-fit scaling.
   * Centers the image and fills the canvas viewport completely.
   */
  const drawFrame = useCallback(
    (frameIndex: number) => {
      const canvas = canvasRef.current;
      if (!canvas || !frames.length) return;

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const img = frames[Math.min(frameIndex, frames.length - 1)];
      if (!img || !img.naturalWidth) return;

      const cw = canvas.width;
      const ch = canvas.height;
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;

      // Cover-fit: scale image to fill canvas while preserving aspect ratio
      const scale = Math.max(cw / iw, ch / ih);
      const sw = iw * scale;
      const sh = ih * scale;
      const sx = (cw - sw) / 2;
      const sy = (ch - sh) / 2;

      ctx.drawImage(img, sx, sy, sw, sh);
    },
    [frames, canvasRef]
  );

  /**
   * Resize canvas to match window dimensions (device pixel ratio aware).
   */
  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2); // Cap at 2x for performance
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;

    // Redraw current frame after resize
    drawFrame(frameRef.current);
  }, [canvasRef, drawFrame]);

  /**
   * Autoplay animation loop using requestAnimationFrame.
   * Eases through all frames over the configured duration.
   */
  const runAutoplay = useCallback(() => {
    const animate = (timestamp: number) => {
      if (!autoplayRef.current) return;

      if (autoplayStartRef.current === null) {
        autoplayStartRef.current = timestamp;
      }

      const elapsed = timestamp - autoplayStartRef.current;
      const rawProgress = Math.min(elapsed / autoplayDuration, 1);
      const easedProgress = easeInOutCubic(rawProgress);

      const frameIndex = Math.round(easedProgress * (TOTAL_FRAMES - 1));
      frameRef.current = frameIndex;
      setCurrentFrame(frameIndex);
      setProgress(easedProgress);
      drawFrame(frameIndex);

      if (rawProgress < 1) {
        autoplayRafRef.current = requestAnimationFrame(animate);
      } else {
        // Autoplay complete
        autoplayRef.current = false;
        setIsAutoplaying(false);
        scrollProgressRef.current = 1;
        targetFrameRef.current = TOTAL_FRAMES - 1;
        onAutoplayComplete?.();
      }
    };

    autoplayRafRef.current = requestAnimationFrame(animate);
  }, [autoplayDuration, drawFrame, onAutoplayComplete]);

  /**
   * Skip intro: immediately jump to last frame.
   */
  const skipIntro = useCallback(() => {
    if (autoplayRafRef.current) {
      cancelAnimationFrame(autoplayRafRef.current);
    }
    autoplayRef.current = false;
    frameRef.current = TOTAL_FRAMES - 1;
    scrollProgressRef.current = 1;
    targetFrameRef.current = TOTAL_FRAMES - 1;
    setCurrentFrame(TOTAL_FRAMES - 1);
    setProgress(1);
    setIsAutoplaying(false);
    drawFrame(TOTAL_FRAMES - 1);
    onAutoplayComplete?.();
  }, [drawFrame, onAutoplayComplete]);

  /**
   * Replay intro: reset to frame 0 and start autoplay again.
   */
  const replayIntro = useCallback(() => {
    if (autoplayRafRef.current) {
      cancelAnimationFrame(autoplayRafRef.current);
    }
    if (renderRafRef.current) {
      cancelAnimationFrame(renderRafRef.current);
    }

    frameRef.current = 0;
    scrollProgressRef.current = 0;
    targetFrameRef.current = 0;
    autoplayStartRef.current = null;
    autoplayRef.current = true;
    setCurrentFrame(0);
    setProgress(0);
    setIsAutoplaying(true);
    drawFrame(0);

    // Block scrolling again
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';

    runAutoplay();
  }, [drawFrame, runAutoplay]);

  /**
   * Smooth render loop: lerps current displayed frame toward target.
   * This creates the buttery-smooth scrubbing effect.
   */
  const startRenderLoop = useCallback(() => {
    const render = () => {
      if (autoplayRef.current) {
        renderRafRef.current = requestAnimationFrame(render);
        return;
      }

      const current = frameRef.current;
      const target = targetFrameRef.current;
      const diff = target - current;

      // Lerp toward target (smooth interpolation)
      if (Math.abs(diff) > 0.5) {
        const newFrame = current + diff * 0.12;
        const clamped = Math.max(0, Math.min(TOTAL_FRAMES - 1, Math.round(newFrame)));
        if (clamped !== frameRef.current) {
          frameRef.current = clamped;
          setCurrentFrame(clamped);
          setProgress(clamped / (TOTAL_FRAMES - 1));
          drawFrame(clamped);
        }
      }

      renderRafRef.current = requestAnimationFrame(render);
    };

    renderRafRef.current = requestAnimationFrame(render);
  }, [drawFrame]);

  /**
   * Scroll handler: maps wheel/touch delta to frame scrubbing.
   */
  useEffect(() => {
    if (isAutoplaying) return;

    const SCROLL_SENSITIVITY = 0.0027; // How fast scrolling advances frames

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY * SCROLL_SENSITIVITY;
      scrollProgressRef.current = Math.max(0, Math.min(1, scrollProgressRef.current + delta));
      targetFrameRef.current = Math.round(scrollProgressRef.current * (TOTAL_FRAMES - 1));
    };

    // Touch handling for mobile
    let touchStartY = 0;
    const handleTouchStart = (e: TouchEvent) => {
      touchStartY = e.touches[0].clientY;
    };
    const handleTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      const delta = (touchStartY - e.touches[0].clientY) * 0.0045;
      touchStartY = e.touches[0].clientY;
      scrollProgressRef.current = Math.max(0, Math.min(1, scrollProgressRef.current + delta));
      targetFrameRef.current = Math.round(scrollProgressRef.current * (TOTAL_FRAMES - 1));
    };

    // Keyboard support
    const handleKeyDown = (e: KeyboardEvent) => {
      const STEP = 0.03;
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        const increment = e.key === 'PageDown' ? STEP * 3 : STEP;
        scrollProgressRef.current = Math.min(1, scrollProgressRef.current + increment);
        targetFrameRef.current = Math.round(scrollProgressRef.current * (TOTAL_FRAMES - 1));
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        const decrement = e.key === 'PageUp' ? STEP * 3 : STEP;
        scrollProgressRef.current = Math.max(0, scrollProgressRef.current - decrement);
        targetFrameRef.current = Math.round(scrollProgressRef.current * (TOTAL_FRAMES - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        scrollProgressRef.current = 0;
        targetFrameRef.current = 0;
      } else if (e.key === 'End') {
        e.preventDefault();
        scrollProgressRef.current = 1;
        targetFrameRef.current = TOTAL_FRAMES - 1;
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAutoplaying]);

  /**
   * Initialize: resize canvas, start autoplay, begin render loop.
   */
  useEffect(() => {
    if (!frames.length) return;

    resizeCanvas();
    drawFrame(0);

    // Throttled resize handler
    let resizeTimeout: ReturnType<typeof setTimeout>;
    const handleResize = () => {
      clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(resizeCanvas, 100);
    };

    window.addEventListener('resize', handleResize);

    // Lock scrolling during autoplay
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';

    // Start autoplay
    runAutoplay();

    // Start render loop (for post-autoplay scrubbing)
    startRenderLoop();

    return () => {
      window.removeEventListener('resize', handleResize);
      clearTimeout(resizeTimeout);
      if (autoplayRafRef.current) cancelAnimationFrame(autoplayRafRef.current);
      if (renderRafRef.current) cancelAnimationFrame(renderRafRef.current);
      // Restore scrolling
      document.body.style.overflow = '';
      document.body.style.touchAction = '';
    };
  }, [frames, resizeCanvas, drawFrame, runAutoplay, startRenderLoop]);

  /**
   * Unlock scrolling when autoplay completes.
   */
  useEffect(() => {
    if (!isAutoplaying) {
      document.body.style.overflow = 'hidden'; // Keep hidden since we handle scroll via wheel events
      document.body.style.touchAction = 'none';
    }
  }, [isAutoplaying]);

  return {
    currentFrame,
    isAutoplaying,
    progress,
    skipIntro,
    replayIntro,
  };
}
