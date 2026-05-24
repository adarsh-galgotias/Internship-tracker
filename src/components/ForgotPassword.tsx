import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Input, Button } from './ui';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [devResetLink, setDevResetLink] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await res.json();
      
      if (res.ok && data.success) {
        setSuccess(true);
        if (data.devResetLink) {
          setDevResetLink(data.devResetLink);
        }
      } else {
        setError(data.message || 'Failed to request password reset. Try again.');
      }
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 py-12">
      <div className="w-full max-w-md bg-white border border-gray-200 shadow-xl rounded-xl p-8 sm:p-10">
        {!success ? (
          <div>
            <div className="text-center mb-8">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#B21B1C]">Reset Password</h2>
              <p className="text-sm text-gray-500 mt-2">
                Enter your registered email address to receive a secure password reset link. (Works for students, faculty, managers, and administrators)
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6">
              <div>
                <Input
                  label="Email Address"
                  type="email"
                  placeholder="name@university.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={loading}
                />
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 text-[#B21B1C] text-xs font-semibold px-4 py-3 rounded-md">
                  {error}
                </div>
              )}

              <Button type="submit" className="w-full" isLoading={loading}>
                Request Reset Link
              </Button>
            </form>
          </div>
        ) : (
          <div className="text-center space-y-6">
            <div className="flex justify-center items-center h-16 w-16 mx-auto rounded-full bg-red-50 scale-110">
              <svg className="h-8 w-8 text-[#B21B1C]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <h3 className="text-2xl font-bold text-gray-900">Check Your Inbox</h3>
            <p className="text-sm text-gray-600 px-4 leading-relaxed">
              If an account exists for <strong className="text-gray-900">{email}</strong>, a password reset link has been dispatched to it.
            </p>
            <p className="text-xs text-gray-500 italic">
              Please check your spam/junk folder if you do not receive it in a few minutes.
            </p>

            {/* Developer SMTP Bypass Banners — only shown in local development */}
            {devResetLink && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-left space-y-2 shadow-sm animate-in fade-in duration-300 mt-4">
                <div className="flex items-center gap-1.5 text-amber-800">
                  <svg className="h-4.5 w-4.5 flex-shrink-0 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <h4 className="text-xs font-bold uppercase tracking-wider">Developer Sandbox Bypass</h4>
                </div>
                <p className="text-[11px] text-amber-700 font-semibold leading-relaxed">
                  SMTP credentials are not configured in <code className="px-1 bg-amber-100/50 rounded font-mono">.env</code>. Copy the bypass URL below to set your new password directly:
                </p>
                <div className="space-y-1.5 p-2 bg-white/60 rounded border border-amber-100">
                  <a 
                    href={devResetLink} 
                    target="_blank" 
                    rel="noopener noreferrer" 
                    className="text-[11px] font-semibold text-[#B21B1C] hover:underline break-all block"
                  >
                    {devResetLink}
                  </a>
                  <button 
                    onClick={() => {
                      navigator.clipboard.writeText(devResetLink);
                      alert('Password reset link copied to clipboard!');
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 hover:text-[#B21B1C] cursor-pointer bg-amber-100 px-1.5 py-0.5 rounded transition-all"
                  >
                    <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                    </svg>
                    Copy Link
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-8 pt-6 border-t border-gray-100 text-center">
          <Link to="/login" className="text-xs font-bold text-[#B21B1C] hover:underline hover:text-[#8F1215] transition-colors">
            Back to Login
          </Link>
        </div>
      </div>
    </div>
  );
}
