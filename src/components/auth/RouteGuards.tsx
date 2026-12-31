import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Radio } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { sanitizeRedirectPath } from '../../utils/authErrors';

const AuthLoadingGate: React.FC = () => (
  <div className="min-h-[60vh] flex flex-col items-center justify-center px-4">
    <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#1DB954] to-[#8B5CF6] flex items-center justify-center shadow-[0_0_25px_rgba(139,92,246,0.45)] border border-white/20 animate-pulse">
      <Radio className="w-6 h-6 text-[#0A0A0D]" />
    </div>
    <p className="text-xs text-[#B4B4C4] mt-4 tracking-wide">Restoring session...</p>
  </div>
);

interface LocationState {
  from?: {
    pathname?: string;
    search?: string;
  };
}

/**
 * Protects authenticated routes (Room, Profile, etc.) by redirecting unauthenticated visitors to Login.
 */
export const ProtectedRoute: React.FC = () => {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const session = useAuthStore((state) => state.session);
  const isLoading = useAuthStore((state) => state.isLoading);
  const isInitialized = useAuthStore((state) => state.isInitialized);

  if (!isInitialized || isLoading) {
    return <AuthLoadingGate />;
  }

  if (!session || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
};

/**
 * Redirects authenticated users away from Login and Register back to the dashboard or original destination.
 */
export const GuestOnlyRoute: React.FC = () => {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const session = useAuthStore((state) => state.session);
  const isLoading = useAuthStore((state) => state.isLoading);
  const isInitialized = useAuthStore((state) => state.isInitialized);

  if (!isInitialized || isLoading) {
    return <AuthLoadingGate />;
  }

  if (session && user) {
    const state = location.state as LocationState | null;
    const rawCandidate = state?.from?.pathname
      ? `${state.from.pathname}${state.from.search || ''}`
      : '/';
    const destination = sanitizeRedirectPath(rawCandidate, '/');
    return <Navigate to={destination} replace />;
  }

  return <Outlet />;
};
