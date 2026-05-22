import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Button } from './ui';

export default function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [emailOrRollNo, setEmailOrRollNo] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loginType, setLoginType] = useState<'student' | 'institutional'>('student');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailOrRollNo || !password) return;

    setLoading(true);
    setError('');

    try {
      const res = await login({ emailOrRollNo, password, rememberMe });
      if (res.success) {
        navigate('/dashboard');
      } else {
        setError(res.error || res.message || 'Login failed. Please try again.');
      }
    } catch (err: any) {
      setError(err?.message || 'Invalid email/roll number or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleTabChange = (type: 'student' | 'institutional') => {
    setLoginType(type);
    setEmailOrRollNo('');
    setPassword('');
    setError('');
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[75vh] px-4 py-12 bg-gradient-to-br from-gray-50 via-white to-gray-50">
      <div className="w-full max-w-md bg-white rounded-2xl border border-gray-100 shadow-xl p-8 sm:p-10 transition-all duration-300 hover:shadow-2xl relative overflow-hidden">
        {/* Decorative Top Accent Line */}
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#B21B1C] via-[#E23B3D] to-[#B21B1C]"></div>

        <div className="text-center mb-8">
          <h2 className="text-3xl font-extrabold text-gray-900 tracking-tight">GU SOB</h2>
          <p className="text-sm font-semibold text-[#B21B1C] mt-1 tracking-wider uppercase">Internship Portal</p>
        </div>

        {/* Tab Selection */}
        <div className="flex p-1 bg-gray-100 rounded-xl mb-8 relative">
          <button
            type="button"
            onClick={() => handleTabChange('student')}
            className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all duration-300 relative z-10 cursor-pointer ${
              loginType === 'student'
                ? 'bg-white text-[#B21B1C] shadow-sm'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            Student Portal
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('institutional')}
            className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-all duration-300 relative z-10 cursor-pointer ${
              loginType === 'institutional'
                ? 'bg-white text-[#B21B1C] shadow-sm'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            Institutional Portal
          </button>
        </div>

        <div className="mb-6 text-center">
          <h3 className="text-xl font-bold text-gray-800">
            {loginType === 'student' ? 'Student Sign In' : 'Faculty & Manager Sign In'}
          </h3>
          <p className="text-xs text-gray-500 mt-1.5">
            {loginType === 'student'
              ? 'Access your student dashboard to log activities and track report reviews.'
              : 'Review portfolios, assign grades, log evaluations, or manage system users.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="text-xs font-bold text-gray-700 uppercase tracking-wider block mb-1.5">
              {loginType === 'student' ? 'Email or Roll Number' : 'Institutional Email'}
            </label>
            <input
              type="text"
              placeholder={
                loginType === 'student'
                  ? 'e.g. 210101001 or name@university.edu'
                  : 'name@university.edu or partner@company.com'
              }
              value={emailOrRollNo}
              onChange={(e) => setEmailOrRollNo(e.target.value)}
              className="w-full bg-white border border-gray-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-[#B21B1C] focus:ring-2 focus:ring-[#B21B1C]/10 disabled:bg-gray-50 transition-all font-medium"
              required
              disabled={loading}
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-xs font-bold text-gray-700 uppercase tracking-wider">Password</label>
              <Link
                to="/forgot-password"
                className="text-xs font-bold text-[#B21B1C] hover:text-[#8F1215] transition-colors"
              >
                Forgot Password?
              </Link>
            </div>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                className="w-full bg-white border border-gray-200 rounded-xl pl-4 pr-11 py-3 text-sm outline-none focus:border-[#B21B1C] focus:ring-2 focus:ring-[#B21B1C]/10 disabled:bg-gray-50 transition-all font-medium"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#B21B1C] cursor-pointer focus:outline-none flex items-center justify-center transition-colors"
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center pt-1">
            <input
              id="remember-me"
              type="checkbox"
              className="h-4 w-4 text-[#B21B1C] focus:ring-[#B21B1C] border-gray-300 rounded cursor-pointer transition-all"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              disabled={loading}
            />
            <label htmlFor="remember-me" className="ml-2 block text-xs font-bold text-gray-600 cursor-pointer select-none">
              Keep me signed in
            </label>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-100 text-[#B21B1C] text-xs font-bold px-4 py-3.5 rounded-xl flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span>{error}</span>
            </div>
          )}

          <Button type="submit" className="w-full py-3 rounded-xl font-bold bg-[#B21B1C] hover:bg-[#8F1215] shadow-lg shadow-red-900/10 hover:shadow-red-900/20 text-white transition-all duration-300 mt-2" isLoading={loading}>
            Sign In to Portal
          </Button>
        </form>

        {loginType === 'student' && (
          <div className="mt-8 pt-6 border-t border-gray-100 text-center">
            <p className="text-xs font-bold text-gray-500">
              Don't have a student account?{' '}
              <Link to="/register" className="text-[#B21B1C] hover:underline font-bold transition-colors">
                Register here (Part I)
              </Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

