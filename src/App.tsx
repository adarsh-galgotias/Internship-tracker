import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Link, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth, authFetch } from './contexts/AuthContext';
import RegistrationForm from './components/RegistrationForm';
import Dashboard from './components/Dashboard';
import ReportForm from './components/ReportForm';
import LoginPage from './components/LoginPage';
import VerifyEmail from './components/VerifyEmail';
import ForgotPassword from './components/ForgotPassword';
import ResetPassword from './components/ResetPassword';
import LandingPage from './landing/LandingPage';

const LOGO_URL = "/logo.png";

// A wrapper to protect pages that require active auth sessions
function ProtectedRoute({ children, allowedRoles }: { children: React.ReactNode; allowedRoles?: string[] }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
        <svg className="animate-spin h-8 w-8 text-[#B21B1C]" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
        </svg>
        <p className="text-sm font-semibold text-gray-500">Loading secure session...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const handleAccessReport = () => {
    if (user) {
      navigate('/dashboard');
    } else {
      navigate('/login');
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full min-h-[60vh] px-4 max-w-4xl py-20 mx-auto text-center">
      <h2 className="text-3xl sm:text-4xl font-bold text-[#B21B1C] mb-4">School of Business</h2>
      <p className="text-lg text-gray-700 max-w-2xl leading-relaxed mb-8">
        Welcome to the School of Business Internship Progress Report. Record your Internship details and generate report.
      </p>
      
      <div className="flex flex-col gap-6 w-full max-w-sm mx-auto">
        <div className="flex flex-col gap-4 w-full">
          {!user ? (
            <>
              <button 
                onClick={() => navigate('/register')}
                className="w-full px-8 py-3.5 bg-[#B21B1C] outline-none text-white text-sm font-bold shadow-md hover:bg-[#8F1215] transition-colors rounded-md cursor-pointer"
              >
                Start Part I (Registration)
              </button>
              <button 
                onClick={handleAccessReport}
                className="w-full px-8 py-3.5 bg-white border border-gray-300 text-gray-800 text-sm font-bold hover:bg-gray-50 transition-colors shadow-sm rounded-md cursor-pointer"
              >
                Access your Report (Sign In)
              </button>
            </>
          ) : (
            <button 
              onClick={() => navigate('/dashboard')}
              className="w-full px-8 py-3.5 bg-[#B21B1C] text-white text-sm font-bold shadow-md hover:bg-[#8F1215] transition-colors rounded-md cursor-pointer"
            >
              Go to your Dashboard
            </button>
          )}
        </div>
        <p className="text-xs font-semibold text-gray-600 bg-gray-50 p-4 rounded-md border border-gray-200">
          * Students who have registered must verify their email and sign in to submit report logs and track faculty verification progress.
        </p>
      </div>
    </div>
  );
}

function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const isHome = location.pathname === '/';

  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changing, setChanging] = useState(false);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  // ─── 🟢 MOODLE SSO TOKENS CAPTURE LOGIC ──────────────────────────────────────
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    
    // Case 1: User DB mein tha -> Direct login session token mila
    // const sessionToken = params.get('session_token');

    const sessionToken = params.get('session_token');
    const ssoRefreshToken = params.get('refresh_token');
    if (sessionToken) {
      console.log("🎯 SSO Case 1: Active session token found. Logging in...");
      
      // 1. Store tokens using the EXACT keys defined in AuthContext.tsx
      localStorage.setItem('accessToken', sessionToken);
      if (ssoRefreshToken) {
        localStorage.setItem('refreshToken', ssoRefreshToken);
      }
      
      try {
        // 2. Safely decode the JWT token payload to populate 'authUser' immediately
        // This avoids page flickers and satisfies: if (storedUser && accessToken)
        const base64Url = sessionToken.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(
          window.atob(base64)
            .split('')
            .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
            .join('')
        );
        
        const decoded = JSON.parse(jsonPayload);
        
        // Construct the user structure expected by AuthUser type
        const authUser = {
          id: decoded.userId,
          userId: decoded.userId,
          email: decoded.email,
          role: decoded.role,
          name: decoded.name || decoded.email.split('@')[0]
        };
        
        localStorage.setItem('authUser', JSON.stringify(authUser));
        console.log("📦 SSO LocalStorage sync completed successfully.");
        
      } catch (e) {
        console.error("❌ Failed to parse SSO JWT token details:", e);
      }
      
      // Clean URL params and reload to initialize AuthContext state cleanly
      window.history.replaceState({}, document.title, '/dashboard');
      window.location.href = '/dashboard';
      return;
    }

    // Case 2: User DB mein nahi tha -> Secure prefill token mila
    const prefillToken = params.get('prefill_token');
    if (prefillToken) {
      console.log("🎯 SSO Case 2: Prefill JWT found. Extracting data...");
      try {
        // Base64 URL safe decoding (Plain Javascript without any npm library)
        const base64Url = prefillToken.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(atob(base64).split('').map(function(c) {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));

        const decodedData = JSON.parse(jsonPayload);

        console.log(decodedData);
      
        if (decodedData && decodedData.email) {
          // Temporary local storage entries for prefilling
          localStorage.setItem('sso_email', decodedData.email);
          localStorage.setItem('sso_name', decodedData.name || '');
          localStorage.setItem('sso_phone', decodedData.phone || '');
          localStorage.setItem('sso_rollNo', decodedData.rollNo || '');
          localStorage.setItem('sso_department', decodedData.department || '');
          localStorage.setItem('sso_address', decodedData.address || '');
          localStorage.setItem('sso_admissionYear', decodedData.admissionYear || '');
          localStorage.setItem('sso_section', decodedData.section || '');
          localStorage.setItem('sso_program ', decodedData.program || '');
          
          console.log(`✅ Data extracted for registration: ${decodedData.email}`);
          
          // Clean URL params and shift student to register form
          window.history.replaceState({}, document.title, '/register');
          navigate('/register', { replace: true });
        }
      } catch (err) {
        console.error("❌ Failed to parse prefill token:", err);
      }
    }
  }, [location.search, navigate]);
  // ───────────────────────────────────────────────────────────────────────────

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-[100dvh] bg-gray-100 flex flex-col font-sans selection:bg-red-100">
      <header className="w-full shrink-0 sticky top-0 shadow-lg z-50 flex flex-col bg-[#202020]">
        {/* Navigation Bar */}
        <div className="py-2 px-4 sm:px-8 w-full">
           <div className="max-w-6xl w-full mx-auto flex items-center justify-between">
             {/* Left side: Logo + Back button + Title */}
             <div className="flex items-center gap-3 sm:gap-4 overflow-hidden min-w-0">
                {/* Logo — always visible, prominent */}
                <Link to="/" className="shrink-0 flex items-center justify-center bg-white rounded-md shadow-md px-4 py-1.5 hover:bg-gray-50 transition-colors">
                   <img src={LOGO_URL} alt="Galgotias Logo" className="h-12 sm:h-15 w-auto object-contain" />
                </Link>

               {!isHome && (
                  <button 
                    onClick={() => navigate(-1)} 
                    className="p-1 sm:p-2 text-white hover:bg-white/10 rounded-md transition-colors flex items-center justify-center shrink-0 cursor-pointer" 
                    title="Go Back"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                  </button>
               )}
               <Link to="/" className="inline-block hover:opacity-90 transition-opacity truncate min-w-0">
                  <h1 className="text-base sm:text-xl lg:text-2xl font-bold text-white tracking-tight whitespace-nowrap truncate min-w-0">Internship Progress Report</h1>
               </Link>
             </div>
             
             {/* Right side: User info + Auth button */}
             <div className="flex items-center gap-3 sm:gap-4 shrink-0 ml-4">
               {user && (
                 <div className="hidden md:flex flex-col text-right">
                   <span className="text-xs text-gray-400 font-semibold">Logged in as</span>
                   <span className="text-sm text-white font-bold max-w-[150px] truncate" title={user.name}>{user.name}</span>
                   <span className="text-[10px] text-gray-400 max-w-[150px] truncate mt-0.5" title={user.email}>{user.email}</span>
                 </div>
               )}

               {user ? (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setShowChangePassword(true)}
                      className="px-3.5 py-1.5 bg-transparent border border-gray-400 text-white hover:bg-white/10 text-xs font-semibold rounded-md transition-colors cursor-pointer"
                    >
                      Change Password
                    </button>
                    <button
                      onClick={handleLogout}
                      className="px-3.5 py-1.5 bg-transparent border border-gray-400 text-white hover:bg-white/10 text-xs font-semibold rounded-md transition-colors cursor-pointer"
                    >
                      Logout
                    </button>
                  </div>
               ) : (
                  location.pathname !== '/login' && (
                    <Link to="/login">
                      <button className="px-4 py-1.5 bg-[#B21B1C] text-white hover:bg-[#8F1215] text-xs font-bold rounded-md transition-colors shadow-sm cursor-pointer">
                        Sign In
                      </button>
                    </Link>
                  )
               )}
             </div>
           </div>
        </div>
      </header>

      <main className="flex-1 w-full flex flex-col p-4 sm:p-8">
        <div className="max-w-6xl w-full mx-auto bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden flex-1 flex flex-col">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/register" element={<RegistrationForm />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            
            {/* Protected student & admin pages */}
            <Route 
              path="/dashboard" 
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/report/:studentId/:reportNumber" 
              element={
                <ProtectedRoute>
                  <ReportForm />
                </ProtectedRoute>
              } 
            />
          </Routes>
        </div>
      </main>

      {showChangePassword && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-[9999]">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6 sm:p-8 space-y-6 relative border border-gray-200 animate-in fade-in duration-200">
            <button 
              onClick={() => {
                setShowChangePassword(false);
                setMessage('');
              }}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 cursor-pointer"
            >
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <div className="text-center">
              <h3 className="text-xl font-bold text-[#B21B1C]">Change Password</h3>
              <p className="text-xs text-gray-500 mt-1">Update your password to keep your account secure.</p>
            </div>

            {message && (
              <div className={`p-3 rounded-lg text-xs font-semibold border ${isError ? 'bg-red-50 border-red-200 text-[#B21B1C]' : 'bg-green-50 border-green-200 text-green-800'}`}>
                {message}
              </div>
            )}

            <form onSubmit={async (e) => {
              e.preventDefault();
              if (newPassword !== confirmPassword) {
                setMessage('New passwords do not match.');
                setIsError(true);
                return;
              }
              if (newPassword.length < 8) {
                setMessage('Password must be at least 8 characters.');
                setIsError(true);
                return;
              }
              if (!/[A-Z]/.test(newPassword)) {
                setMessage('Password must contain at least one uppercase letter (A-Z).');
                setIsError(true);
                return;
              }
              if (!/[a-z]/.test(newPassword)) {
                setMessage('Password must contain at least one lowercase letter (a-z).');
                setIsError(true);
                return;
              }
              if (!/\d/.test(newPassword)) {
                setMessage('Password must contain at least one number (0-9).');
                setIsError(true);
                return;
              }
              if (!/[!@#$%^&*(),.?":{}|<>]/.test(newPassword)) {
                setMessage('Password must contain at least one special character.');
                setIsError(true);
                return;
              }
              setChanging(true);
              setMessage('');
              try {
                const res = await authFetch('/api/auth/change-password', {
                  method: 'POST',
                  body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
                });
                const result = await res.json();
                if (res.ok && result.success) {
                  setMessage('Password changed successfully!');
                  setIsError(false);
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setTimeout(() => {
                    setShowChangePassword(false);
                    setMessage('');
                  }, 1500);
                } else {
                  setMessage(result.message || 'Failed to update password.');
                  setIsError(true);
                }
              } catch (err) {
                setMessage('Network error. Please try again.');
                setIsError(true);
              } finally {
                setChanging(false);
              }
            }} className="space-y-4 text-left">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">Current Password</label>
                <input 
                  type="password" 
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#B21B1C] text-sm" 
                  value={currentPassword}
                  onChange={e => setCurrentPassword(e.target.value)}
                  required
                  disabled={changing}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">New Password</label>
                <input 
                  type="password" 
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#B21B1C] text-sm" 
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  required
                  disabled={changing}
                  minLength={8}
                />
                <p className="text-[10px] text-gray-500 mt-1">Min 8 characters, must include uppercase, lowercase, number, and special char.</p>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">Confirm New Password</label>
                <input 
                  type="password" 
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#B21B1C] text-sm" 
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  required
                  disabled={changing}
                />
              </div>
              <button 
                type="submit" 
                className="w-full py-2.5 bg-[#B21B1C] hover:bg-[#8F1215] text-white text-sm font-bold rounded-md shadow-md transition-colors cursor-pointer flex items-center justify-center gap-2"
                disabled={changing}
              >
                {changing ? (
                  <>
                    <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    Updating...
                  </>
                ) : 'Update Password'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/*" element={<Layout />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}