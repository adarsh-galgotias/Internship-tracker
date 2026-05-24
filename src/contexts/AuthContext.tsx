import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AuthUser, LoginRequest, LoginResponse, ApiResponse } from '../types';

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (data: LoginRequest) => Promise<ApiResponse<LoginResponse>>;
  logout: () => void;
  refreshAccessToken: () => Promise<boolean>;
  getAccessToken: () => string | null;
}

const AuthContext = createContext<AuthContextType | null>(null);

const ACCESS_TOKEN_KEY = 'accessToken';
const REFRESH_TOKEN_KEY = 'refreshToken';
const USER_KEY = 'authUser';

let refreshPromise: Promise<boolean> | null = null;

async function globalRefresh(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY) || sessionStorage.getItem(REFRESH_TOKEN_KEY);
    if (!refreshToken) return false;

    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      const result = await response.json();

      if (result.success && result.data?.accessToken) {
        localStorage.setItem(ACCESS_TOKEN_KEY, result.data.accessToken);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);



  const getAccessToken = useCallback((): string | null => {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  }, []);

  const login = useCallback(async (data: LoginRequest): Promise<ApiResponse<LoginResponse>> => {
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const result = await response.json();
      console.log('🔑 Login API Result:', result);

      if (result.success && result.data) {
        const { accessToken, refreshToken, user: authUser } = result.data;
        localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
        localStorage.setItem(USER_KEY, JSON.stringify(authUser));
        localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken); // Ensure session persistence across refreshes, new tabs, and minimize actions
        setUser(authUser);
        return { success: true, data: result.data };
      }

      return { success: false, error: result.error || result.message || 'Login failed' };
    } catch (err) {
      console.error('Login error:', err);
      return { success: false, error: 'Network error. Please try again.' };
    }
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(REFRESH_TOKEN_KEY);
    // Clear legacy localStorage keys
    localStorage.removeItem('currentStudentId');
    localStorage.removeItem('students');
    localStorage.removeItem('reports');
    setUser(null);
  }, []);

  const refreshAccessToken = useCallback(async (): Promise<boolean> => {
    const success = await globalRefresh();
    if (!success) {
      logout();
    }
    return success;
  }, [logout]);

  // Listen to external auth state updates (e.g. from token refresh in authFetch)
  useEffect(() => {
    const handleSync = () => {
      try {
        const storedUser = localStorage.getItem(USER_KEY);
        if (storedUser) {
          setUser(JSON.parse(storedUser));
        }
      } catch (err) {
        console.error('Failed to sync auth user:', err);
      }
    };
    window.addEventListener('auth-user-sync', handleSync);
    return () => window.removeEventListener('auth-user-sync', handleSync);
  }, []);

  // Restore session from localStorage on mount and check freshness dynamically
  useEffect(() => {
    async function verifyAndSyncSession() {
      try {
        const storedUser = localStorage.getItem(USER_KEY);
        const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
        
        if (storedUser && accessToken) {
          // Pre-populate state to avoid page flickers/delays
          const parsedUser = JSON.parse(storedUser);
          setUser(parsedUser);
          
          try {
            // Verify with backend to get latest updates (e.g. role promotions)
            const res = await authFetch('/api/auth/me');
            if (res.ok) {
              const result = await res.json();
              if (result.success && result.data?.user) {
                const freshUser = result.data.user;
                localStorage.setItem(USER_KEY, JSON.stringify(freshUser));
                setUser(freshUser);
                if (result.data.accessToken) {
                  localStorage.setItem(ACCESS_TOKEN_KEY, result.data.accessToken);
                }
              } else {
                logout();
              }
            } else if (res.status === 401 || res.status === 403) {
              // Explicit invalidation
              logout();
            } else {
              // Transient server error (e.g., 500, 503, 429) -> retain cached session
              console.warn(`Sync session failed with status ${res.status}. Retaining cached local session.`);
            }
          } catch (fetchErr) {
            // Network failure completely -> retain cached session
            console.warn('Network error while syncing session. Retaining cached local session:', fetchErr);
          }
        } else {
          setUser(null);
        }
      } catch (err) {
        console.error('Failed to restore or verify auth session:', err);
        logout();
      } finally {
        setIsLoading(false);
      }
    }
    
    verifyAndSyncSession();
  }, [logout]);

  const value: AuthContextType = {
    user,
    isLoading,
    isAuthenticated: !!user,
    login,
    logout,
    refreshAccessToken,
    getAccessToken,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Hook to access auth context. Must be used within AuthProvider. */
export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

/** Decodes JWT token payload. */
function decodeJWT(token: string): AuthUser | null {
  try {
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      window.atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch (e) {
    return null;
  }
}

/**
 * Helper for making authenticated API calls.
 * Automatically attaches JWT Bearer token and handles 401 refresh.
 */
export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);

  const headers = new Headers(options.headers);
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  let response = await fetch(url, { ...options, headers });

  // If 401, try to refresh the token and retry once
  if (response.status === 401) {
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY) || sessionStorage.getItem(REFRESH_TOKEN_KEY);
    if (refreshToken) {
      const success = await globalRefresh();
      if (success) {
        const newAccessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
        if (newAccessToken) {
          const decodedUser = decodeJWT(newAccessToken);
          if (decodedUser) {
            localStorage.setItem(USER_KEY, JSON.stringify(decodedUser));
            window.dispatchEvent(new Event('auth-user-sync'));
          }

          headers.set('Authorization', `Bearer ${newAccessToken}`);
          response = await fetch(url, { ...options, headers });
        }
      }
    }
  }

  return response;
}
