import { useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { ProtectedRoute, GuestOnlyRoute } from './components/auth/RouteGuards';
import { HomePage } from './pages/HomePage';
import { DiscoverPage } from './pages/DiscoverPage';
import { MoodDiscoveryPage } from './pages/MoodDiscoveryPage';
import { RoomPage } from './pages/RoomPage';
import { LibraryPage } from './pages/LibraryPage';
import { JoinInvitePage } from './pages/JoinInvitePage';
import { ProfilePage } from './pages/ProfilePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { useAuthStore } from './stores/useAuthStore';

export function App() {
  const initializeAuth = useAuthStore((state) => state.initializeAuth);

  useEffect(() => {
    const unsubscribe = initializeAuth();
    return unsubscribe;
  }, [initializeAuth]);

  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/discover" element={<DiscoverPage />} />
            <Route path="/moods" element={<MoodDiscoveryPage />} />
            <Route path="/library" element={<LibraryPage />} />

            {/* Protected routes requiring an authenticated Supabase session */}
            <Route element={<ProtectedRoute />}>
              <Route path="/room/:roomId" element={<RoomPage />} />
              <Route path="/join" element={<JoinInvitePage />} />
              <Route path="/join/:token" element={<JoinInvitePage />} />
              <Route path="/profile" element={<ProfilePage />} />
            </Route>

            {/* Guest-only routes redirecting authenticated users away to the dashboard */}
            <Route element={<GuestOnlyRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </MotionConfig>
  );
}

export default App;
