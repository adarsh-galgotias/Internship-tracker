import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Link, useNavigate, useLocation } from 'react-router-dom';
import RegistrationForm from './components/RegistrationForm';
import Dashboard from './components/Dashboard';
import ReportForm from './components/ReportForm';

const LOGO_URL = "/api/logo.gif";

function Home() {
  const navigate = useNavigate();
  const location = useLocation();
  const [showLogin, setShowLogin] = useState(false);
  const [showAlreadySubmittedModal, setShowAlreadySubmittedModal] = useState(false);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (location.state && (location.state as any).alreadySubmitted) {
      setShowAlreadySubmittedModal(true);
      // Clean up search history state so it doesn't trigger on simple page refreshes
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    setError('');
    
    try {
      const res = await fetch(`/api/student?email=${encodeURIComponent(email)}`);
      const data = await res.json();
      if (data.student) {
        localStorage.setItem('currentStudentId', data.student.id);
        localStorage.setItem('students', JSON.stringify([data.student]));
        if (data.reports) {
          localStorage.setItem('reports', JSON.stringify(data.reports));
        }
        navigate('/dashboard');
      } else {
        setError('No student found with this email. Please register first.');
      }
    } catch (err) {
      setError('Failed to fetch data.');
    } finally {
      setLoading(false);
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
          <button 
            onClick={() => navigate('/register')}
            className="w-full px-8 py-3.5 bg-[#B21B1C] outline-none text-white text-sm font-bold shadow-md hover:bg-[#8F1215] transition-colors rounded-md"
          >
            Start Part I (Registration)
          </button>
          <button 
            onClick={() => setShowLogin(true)}
            className="w-full px-8 py-3.5 bg-white border border-gray-300 text-gray-800 text-sm font-bold hover:bg-gray-50 transition-colors shadow-sm rounded-md"
          >
            Access your Report
          </button>
        </div>
        <p className="text-xs font-semibold text-gray-600 bg-gray-50 p-4 rounded-md border border-gray-200">
          * Students who have submitted Part 1 earlier are not required to submit again and can access their report by clicking on the Access your Report button.
        </p>
      </div>

      {/* Already Registered / Submitted Alert Popup */}
      {showAlreadySubmittedModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white p-8 sm:p-10 max-w-md border border-gray-300 rounded-md shadow-xl text-center animate-in fade-in zoom-in duration-200">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#B21B1C]/10 mb-4 scale-110">
              <svg className="h-8 w-8 text-[#B21B1C]" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 11.517 1.285l-.041.02a.75.75 0 01-.517-1.285zM12 21a9 9 0 100-18 9 9 0 000 18z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold mb-3 text-gray-900">Already Registered!</h3>
            <p className="text-sm text-gray-600 mb-6 leading-relaxed">
              You have already registered for this program. You can check your dashboard and record reports by clicking the <span className="font-semibold text-[#B21B1C]">"Access your Report"</span> button.
            </p>
            <div className="flex gap-4 justify-center">
              <button 
                onClick={() => {
                  setShowAlreadySubmittedModal(false);
                  setShowLogin(true);
                }} 
                className="px-6 py-2.5 bg-[#B21B1C] text-white text-sm font-bold hover:bg-[#8F1215] rounded-md flex-1 transition-all shadow-sm"
              >
                Access your Report
              </button>
              <button 
                onClick={() => setShowAlreadySubmittedModal(false)}
                className="px-4 py-2.5 bg-gray-100 border border-gray-300 text-gray-700 text-sm font-bold hover:bg-gray-200 rounded-md flex-1 transition-all"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showLogin && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white p-8 sm:p-10 max-w-md border border-gray-300 w-full rounded-md shadow-xl animate-in fade-in zoom-in duration-200 text-left">
            <h3 className="text-xl font-bold mb-4 text-gray-900">Access your Report</h3>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              Enter the email address you used to register.
            </p>
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <input 
                  type="email" 
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  className="w-full px-4 py-2.5 bg-white border border-gray-300 rounded-md text-sm focus:outline-none focus:border-[#B21B1C] transition-colors"
                  required
                />
              </div>
              {error && <p className="text-xs text-[#B21B1C] font-semibold">{error}</p>}
              <div className="flex gap-4 pt-4">
                <button type="button" onClick={() => setShowLogin(false)} className="px-6 py-2.5 bg-gray-100 border border-gray-300 text-gray-700 text-sm font-bold hover:bg-gray-200 rounded-md flex-1 transition-colors">Cancel</button>
                <button type="submit" disabled={loading} className="px-6 py-2.5 bg-[#B21B1C] text-white text-sm font-bold hover:bg-[#8F1215] rounded-md flex-1 disabled:opacity-50 transition-colors shadow-sm">
                  {loading ? 'Loading...' : 'Go'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const isHome = location.pathname === '/';

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col font-sans selection:bg-red-100">
      <header className="w-full shrink-0 sticky top-0 shadow-lg z-50 flex flex-col bg-[#202020]">
        {/* Dark Bar */}
        <div className="py-2.5 px-4 sm:px-8 w-full">
           <div className="max-w-6xl w-full mx-auto flex items-center justify-between">
             <div className="flex-1 flex items-center justify-start gap-2 sm:gap-4 overflow-hidden shrink border-r border-[#ffffff20] pr-4">
               {!isHome && (
                  <button 
                    onClick={() => navigate(-1)} 
                    className="p-1 sm:p-2 text-white hover:bg-white/10 rounded-md transition-colors flex items-center justify-center -ml-1 sm:-ml-2 shrink-0" 
                    title="Go Back"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                  </button>
               )}
               <Link to="/" className="inline-block hover:opacity-90 transition-opacity truncate min-w-0">
                  <h1 className="text-base sm:text-xl lg:text-2xl font-bold text-white tracking-tight whitespace-nowrap truncate min-w-0">Internship Progress Report</h1>
               </Link>
             </div>
             
             <div className="flex justify-center items-center h-12 sm:h-14 shrink-0 bg-white px-2 py-1 rounded-md ml-4 shadow-md max-w-[120px] sm:max-w-[160px] overflow-hidden">
                <Link to="/" className="h-full flex items-center justify-center">
                   <img src={LOGO_URL} alt="Galgotias Logo" className="h-full w-auto max-h-10 sm:max-h-12 object-contain" />
                </Link>
             </div>
           </div>
        </div>
      </header>

      <main className="flex-1 w-full flex flex-col p-4 sm:p-8">
        <div className="max-w-6xl w-full mx-auto bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden flex-1">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/register" element={<RegistrationForm />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/report/:studentId/:reportNumber" element={<ReportForm />} />
          </Routes>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Layout />
    </BrowserRouter>
  );
}

