/**
 * LandingPage.tsx
 * 
 * Cinematic scroll-driven animation landing page.
 * 
 * Flow:
 * 1. Loading screen → preloads all 300 frames
 * 2. Autoplay → cinematic ease through frames (8s)
 * 3. Auth overlay fades in → Login/Register CTA
 * 4. Manual scroll scrubbing → explore frames freely
 * 
 * Architecture:
 * - frameLoader: handles preloading & progress
 * - useFrameAnimation: manages canvas, autoplay, scrubbing
 * - LoadingScreen: branded preload UI
 * - AuthOverlay: glassmorphic login/register
 * - ScrollHUD: progress bar, skip/replay controls
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { preloadFrames, TOTAL_FRAMES } from './utils/frameLoader';
import { useFrameAnimation } from './hooks/useFrameAnimation';
import LoadingScreen from './components/LoadingScreen';
import AuthOverlay from './components/AuthOverlay';
import ScrollHUD from './components/ScrollHUD';
import './landing.css';

type LoadingState = 'loading' | 'ready' | 'playing';

export default function LandingPage() {
  // ─── State ──────────────────────────────────────────────────────────
  const [loadingState, setLoadingState] = useState<LoadingState>('loading');
  const [loadProgress, setLoadProgress] = useState(0);
  const [frames, setFrames] = useState<HTMLImageElement[]>([]);
  const [showAuth, setShowAuth] = useState(false);

  // ─── Refs ───────────────────────────────────────────────────────────
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // ─── Frame Animation Hook ──────────────────────────────────────────
  const {
    currentFrame,
    isAutoplaying,
    progress,
    skipIntro,
    replayIntro,
  } = useFrameAnimation({
    frames,
    canvasRef,
    autoplayDuration: 8000,
    onAutoplayComplete: () => {
      // Delay the auth overlay fade-in slightly for cinematic pacing
      setTimeout(() => setShowAuth(true), 400);
    },
  });

  // ─── Preload Frames on Mount ───────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const result = await preloadFrames((loaded, total) => {
          if (!cancelled) {
            setLoadProgress((loaded / total) * 100);
          }
        });

        if (!cancelled) {
          setFrames(result.frames);
          // Brief pause to let the progress bar reach 100% visually
          setTimeout(() => {
            setLoadingState('ready');
            // Short transition pause before starting playback
            setTimeout(() => {
              setLoadingState('playing');
            }, 300);
          }, 400);
        }
      } catch (err) {
        console.error('Frame preloading failed:', err);
        // Still attempt to proceed
        if (!cancelled) {
          setLoadingState('playing');
        }
      }
    };

    load();
    return () => { cancelled = true; };
  }, []);

  // ─── Handle Skip Intro ─────────────────────────────────────────────
  const handleSkipIntro = useCallback(() => {
    skipIntro();
    setTimeout(() => setShowAuth(true), 200);
  }, [skipIntro]);

  // ─── Handle Replay ─────────────────────────────────────────────────
  const handleReplayIntro = useCallback(() => {
    setShowAuth(false);
    replayIntro();
  }, [replayIntro]);

  // ─── Hide Auth when scrolling backward ─────────────────────────────
  useEffect(() => {
    if (!isAutoplaying && currentFrame < TOTAL_FRAMES - 20) {
      setShowAuth(false);
    } else if (!isAutoplaying && currentFrame >= TOTAL_FRAMES - 5) {
      setShowAuth(true);
    }
  }, [currentFrame, isAutoplaying]);

  // ─── Hide the HTML app-loader if still visible ─────────────────────
  useEffect(() => {
    const appLoader = document.getElementById('app-loader');
    if (appLoader) {
      appLoader.classList.add('hide');
      setTimeout(() => appLoader.remove(), 500);
    }
  }, []);

  // ─── Render ─────────────────────────────────────────────────────────
  const isLoading = loadingState === 'loading';

  return (
    <div className="landing-root">
      {/* Full-viewport canvas for frame rendering */}
      <canvas
        ref={canvasRef}
        className="landing-canvas"
      />

      {/* Film grain overlay for cinematic texture */}
      <div className="film-grain" />

      {/* Vignette overlay for depth */}
      <div className="vignette" />

      {/* Loading screen (frame preloader) */}
      <LoadingScreen
        progress={loadProgress}
        isVisible={isLoading}
      />

      {/* HUD: progress bar, skip/replay */}
      {!isLoading && (
        <ScrollHUD
          progress={progress}
          currentFrame={currentFrame}
          isAutoplaying={isAutoplaying}
          showAuthOverlay={showAuth}
          onSkipIntro={handleSkipIntro}
          onReplayIntro={handleReplayIntro}
        />
      )}

      {/* Auth overlay: Login / Register */}
      <AuthOverlay isVisible={showAuth} />
    </div>
  );
}
