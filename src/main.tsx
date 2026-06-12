import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// 🎯 CRITICAL SSO RECOVERY INTERCEPTOR
// This runs BEFORE React components or Context Providers initialize.
(function handleSSOOauthSync() {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const sessionToken = params.get('session_token');
    const refreshToken = params.get('refresh_token');

    if (sessionToken) {
      console.log("🎯 SSO Interceptor: Extracted active session tokens. Synchronizing LocalStorage...");
      
      // 1. Store tokens using the exact keys expected by AuthContext.tsx
      localStorage.setItem('accessToken', sessionToken);
      if (refreshToken) {
        localStorage.setItem('refreshToken', refreshToken);
      }
      
      try {
        // 2. Decode JWT structure securely to instantly create 'authUser' cache profile
        const base64Url = sessionToken.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(
          window.atob(base64)
            .split('')
            .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
            .join('')
        );
        
        const decoded = JSON.parse(jsonPayload);
        
        // Structure matches the AuthUser interface exactly
        const authUser = {
          id: decoded.userId || decoded.id,
          userId: decoded.userId || decoded.id,
          email: decoded.email,
          role: decoded.role || 'student',
          name: decoded.name || decoded.email.split('@')[0]
        };
        
        localStorage.setItem('authUser', JSON.stringify(authUser));
        console.log("✅ SSO LocalStorage sync completed successfully before React Context mount.");
        
      } catch (e) {
        console.error("❌ Failed parsing SSO credentials:", e);
      }
      
      // Clean query tokens entirely out of the address bar cleanly
      window.history.replaceState({}, document.title, '/dashboard');
    }
  }
})();

// React application renders normally here
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
