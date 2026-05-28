/**
 * LoadingScreen.tsx
 * 
 * Cinematic loading screen shown while frames are preloading.
 * Displays a progress bar, percentage, and branded animations.
 * Fades out smoothly when loading completes.
 */

import React from 'react';

interface LoadingScreenProps {
  progress: number; // 0 to 100
  isVisible: boolean;
}

export default function LoadingScreen({ progress, isVisible }: LoadingScreenProps) {
  return (
    <div
      className={`fixed inset-0 z-[9998] flex flex-col items-center justify-center transition-all duration-700 ease-out ${
        isVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
      style={{ background: 'linear-gradient(135deg, #0A0A0C 0%, #111114 50%, #0F0F11 100%)' }}
    >
      {/* Ambient glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] rounded-full opacity-20 pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(178,27,28,0.4) 0%, transparent 70%)' }}
      />

      {/* Logo */}
      <div className="relative z-10 flex flex-col items-center">
        <img
          src="/logo.png"
          alt="Galgotias University"
          className="h-20 sm:h-24 w-auto object-contain mb-8 drop-shadow-2xl"
          style={{ filter: 'brightness(1.1) drop-shadow(0 0 30px rgba(178,27,28,0.3))' }}
        />

        {/* Title */}
        <h2 className="text-lg sm:text-xl font-bold text-white/90 tracking-tight mb-2">
          Internship Progress Report
        </h2>
        <p className="text-xs sm:text-sm text-white/40 font-medium mb-10">
          School of Business — Galgotias University
        </p>

        {/* Progress bar container */}
        <div className="w-64 sm:w-80">
          {/* Track */}
          <div className="h-[3px] bg-white/[0.08] rounded-full overflow-hidden mb-4">
            {/* Fill */}
            <div
              className="h-full rounded-full transition-all duration-300 ease-out"
              style={{
                width: `${progress}%`,
                background: 'linear-gradient(90deg, #B21B1C, #E25C5E, #FF4C4D)',
                boxShadow: '0 0 12px rgba(178,27,28,0.6)',
              }}
            />
          </div>

          {/* Percentage display */}
          <div className="flex justify-between items-center">
            <span className="text-[10px] uppercase tracking-[0.2em] text-white/30 font-semibold">
              Loading Experience
            </span>
            <span className="text-sm font-bold tabular-nums"
              style={{
                background: 'linear-gradient(135deg, #FF4C4D, #E25C5E)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              }}
            >
              {Math.round(progress)}%
            </span>
          </div>
        </div>
      </div>

      {/* Film grain overlay */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.03] mix-blend-overlay"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
          backgroundSize: '150px 150px',
        }}
      />
    </div>
  );
}
