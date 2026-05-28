/**
 * AuthOverlay.tsx
 * 
 * Glassmorphic Login/Register section that fades in after the
 * cinematic intro animation completes. Positioned over the final
 * frame of the sequence with backdrop blur and modern styling.
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

interface AuthOverlayProps {
  isVisible: boolean;
}

export default function AuthOverlay({ isVisible }: AuthOverlayProps) {
  const navigate = useNavigate();
  const { user } = useAuth();

  return (
    <div
      className={`fixed inset-0 z-30 flex items-center justify-center transition-all duration-1000 ease-out ${
        isVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Dark gradient overlay for readability */}
      <div
        className={`absolute inset-0 transition-opacity duration-1000 ${
          isVisible ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.75) 100%)',
        }}
      />

      {/* Auth card with glassmorphism */}
      <div
        className={`relative z-10 w-[90vw] max-w-md transition-all duration-1000 ease-out ${
          isVisible ? 'translate-y-0 opacity-100 scale-100' : 'translate-y-8 opacity-0 scale-95'
        }`}
        style={{ transitionDelay: isVisible ? '300ms' : '0ms' }}
      >
        {/* Glow ring behind card */}
        <div className="absolute -inset-1 rounded-3xl opacity-30 blur-xl pointer-events-none"
          style={{ background: 'linear-gradient(135deg, rgba(178,27,28,0.4), transparent, rgba(178,27,28,0.2))' }}
        />

        <div
          className="relative rounded-2xl p-8 sm:p-10 border border-white/[0.1] shadow-2xl"
          style={{
            background: 'rgba(15, 15, 17, 0.85)',
            backdropFilter: 'blur(40px) saturate(1.5)',
            WebkitBackdropFilter: 'blur(40px) saturate(1.5)',
          }}
        >
          {/* Logo */}
          <div className="flex justify-center mb-6">
            <img
              src="/logo.png"
              alt="Galgotias University"
              className="h-14 sm:h-16 w-auto object-contain"
              style={{ filter: 'brightness(1.15) drop-shadow(0 2px 8px rgba(0,0,0,0.3))' }}
            />
          </div>

          {/* Heading */}
          <h2 className="text-2xl sm:text-3xl font-extrabold text-center text-white mb-2 tracking-tight">
            Internship Portal
          </h2>
          <p className="text-center text-sm text-white/40 mb-8 font-medium">
            School of Business — Galgotias University
          </p>

          {/* CTA Buttons */}
          <div className="space-y-4">
            {!user ? (
              <>
                <button
                  onClick={() => navigate('/register')}
                  className="w-full py-4 rounded-xl font-bold text-white text-sm cursor-pointer
                    transition-all duration-300 hover:scale-[1.02] active:scale-[0.98]
                    shadow-lg hover:shadow-xl"
                  style={{
                    background: 'linear-gradient(135deg, #B21B1C 0%, #E21C1D 100%)',
                    boxShadow: '0 4px 20px rgba(178,27,28,0.4)',
                  }}
                >
                  Start Part I: Registration
                </button>

                <button
                  onClick={() => navigate('/login')}
                  className="w-full py-4 rounded-xl font-bold text-white text-sm cursor-pointer
                    transition-all duration-300 hover:scale-[1.02] active:scale-[0.98]
                    bg-white/[0.06] border border-white/[0.12] hover:bg-white/[0.1]
                    hover:border-white/[0.2]"
                >
                  Access Dashboard (Sign In)
                </button>
              </>
            ) : (
              <button
                onClick={() => navigate('/dashboard')}
                className="w-full py-4 rounded-xl font-bold text-white text-sm cursor-pointer
                  transition-all duration-300 hover:scale-[1.02] active:scale-[0.98]
                  shadow-lg hover:shadow-xl"
                style={{
                  background: 'linear-gradient(135deg, #B21B1C 0%, #E21C1D 100%)',
                  boxShadow: '0 4px 20px rgba(178,27,28,0.4)',
                }}
              >
                Go to Dashboard
              </button>
            )}
          </div>

          {/* Fine print */}
          <p className="text-[11px] text-white/25 text-center mt-6 leading-relaxed">
            Registration required to submit progress reports and secure faculty reviews.
          </p>
        </div>
      </div>
    </div>
  );
}
