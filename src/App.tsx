import React, { Suspense, lazy, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { ProtectedRoute, GuestOnlyRoute } from './components/auth/RouteGuards';
import { HomePage } from './pages/HomePage';
import { DiscoverPage } from './pages/DiscoverPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { AuthCallbackPage } from './pages/AuthCallbackPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { useAuthStore } from './stores/useAuthStore';

const MoodDiscoveryPage = lazy(() =>
  import('./pages/MoodDiscoveryPage').then((m) => ({ default: m.MoodDiscoveryPage }))
);
const LibraryPage = lazy(() =>
  import('./pages/LibraryPage').then((m) => ({ default: m.LibraryPage }))
);
const MyRoomsPage = lazy(() =>
  import('./pages/MyRoomsPage').then((m) => ({ default: m.MyRoomsPage }))
);
const JoinInvitePage = lazy(() =>
  import('./pages/JoinInvitePage').then((m) => ({ default: m.JoinInvitePage }))
);
const RoomPage = lazy(() =>
  import('./pages/RoomPage').then((m) => ({ default: m.RoomPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);

const RouteLoadingFallback: React.FC = () => (
  <div className="min-h-[50vh] flex items-center justify-center">
    <div className="w-7 h-7 rounded-full border-2 border-[#1DB954] border-t-transparent animate-spin" />
  </div>
);

export function App() {
  const initializeAuth = useAuthStore((state) => state.initializeAuth);

  useEffect(() => {
    const unsubscribe = initializeAuth();
    return unsubscribe;
  }, [initializeAuth]);

  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/discover" element={<DiscoverPage />} />
              <Route path="/rooms" element={<MyRoomsPage />} />
              <Route path="/moods" element={<MoodDiscoveryPage />} />
              <Route path="/library" element={<LibraryPage />} />

              {/* Protected routes requiring an authenticated Supabase session */}
              <Route element={<ProtectedRoute />}>
                <Route path="/room/:roomId" element={<RoomPage />} />
                <Route path="/join" element={<JoinInvitePage />} />
                <Route path="/join/:token" element={<JoinInvitePage />} />
                <Route path="/profile" element={<ProfilePage />} />
              </Route>

              {/* OAuth & Email verification callback and password recovery routes */}
              <Route path="/auth/callback" element={<AuthCallbackPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              {/* Guest-only routes redirecting authenticated users away to the dashboard */}
              <Route element={<GuestOnlyRoute />}>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </MotionConfig>
  );
}

export default App;
