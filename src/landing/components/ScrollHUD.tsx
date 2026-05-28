/**
 * ScrollHUD.tsx
 * 
 * Heads-up display overlay with:
 * - Scroll progress indicator (vertical bar)
 * - Skip Intro button (during autoplay)
 * - Replay Animation button (after autoplay)
 * - Frame counter (dev-friendly, subtle)
 */

import React from 'react';
import { TOTAL_FRAMES } from '../utils/frameLoader';

interface ScrollHUDProps {
  progress: number; // 0 to 1
  currentFrame: number;
  isAutoplaying: boolean;
  showAuthOverlay: boolean;
  onSkipIntro: () => void;
  onReplayIntro: () => void;
}

export default function ScrollHUD({
  progress,
  currentFrame,
  isAutoplaying,
  showAuthOverlay,
  onSkipIntro,
  onReplayIntro,
}: ScrollHUDProps) {
  return (
    <>
      {/* Vertical progress bar — right edge */}
      <div className="fixed right-4 sm:right-6 top-1/2 -translate-y-1/2 z-40 h-[30vh] w-[3px] rounded-full overflow-hidden"
        style={{ background: 'rgba(255,255,255,0.08)' }}
      >
        <div
          className="w-full rounded-full transition-all duration-150 ease-out origin-top"
          style={{
            height: `${progress * 100}%`,
            background: 'linear-gradient(180deg, #FF4C4D, #B21B1C)',
            boxShadow: '0 0 8px rgba(178,27,28,0.6)',
          }}
        />
      </div>

      {/* Skip Intro button — shown during autoplay */}
      {isAutoplaying && (
        <button
          onClick={onSkipIntro}
          className="fixed bottom-8 right-6 sm:right-8 z-40 px-5 py-2.5 rounded-full
            text-xs font-bold text-white/70 cursor-pointer
            bg-white/[0.06] border border-white/[0.1] backdrop-blur-sm
            hover:bg-white/[0.12] hover:text-white hover:border-white/[0.2]
            transition-all duration-300 hover:scale-105 active:scale-95"
          style={{
            animation: 'fadeInUp 0.5s ease-out both',
            animationDelay: '1s',
          }}
        >
          Skip Intro ›
        </button>
      )}

      {/* Replay button — shown after autoplay, when auth overlay is visible */}
      {!isAutoplaying && showAuthOverlay && (
        <button
          onClick={onReplayIntro}
          className="fixed bottom-8 left-6 sm:left-8 z-40 p-3 rounded-full
            text-white/40 cursor-pointer
            bg-white/[0.04] border border-white/[0.06] backdrop-blur-sm
            hover:bg-white/[0.1] hover:text-white/80 hover:border-white/[0.15]
            transition-all duration-300 hover:scale-110 active:scale-95"
          title="Replay Animation"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
              d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
            />
          </svg>
        </button>
      )}

      {/* Scroll hint — shown after autoplay, when on last frame */}
      {!isAutoplaying && !showAuthOverlay && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2"
          style={{ animation: 'fadeInUp 0.6s ease-out both, pulse 2s ease-in-out infinite' }}
        >
          <span className="text-[12px] uppercase tracking-[0.2em] text-black font-extrabold"
            style={{ textShadow: '0 0 5px #FF4C4D, 0 0 10px #FF4C4D, 0 0 15px #B21B1C' }}
          >
            Scroll to explore
          </span>
          <svg className="w-5 h-5 text-black" fill="none" stroke="currentColor" viewBox="0 0 24 24"
            style={{ filter: 'drop-shadow(0 0 5px #FF4C4D) drop-shadow(0 0 10px #B21B1C)' }}
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
          </svg>
        </div>
      )}
    </>
  );
}
