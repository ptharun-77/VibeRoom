import React, { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';
import { MobileBottomNav } from './MobileBottomNav';
import { GlobalAudioPlayer } from '../music/GlobalAudioPlayer';
import { AtmosphericBackground } from '../music/AtmosphericBackground';
import { CreateRoomModal } from '../../features/rooms/CreateRoomModal';
import { useRoomStore } from '../../stores/useRoomStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { usePlayerStore } from '../../stores/usePlayerStore';

export const AppShell: React.FC = () => {
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const activeRoom = useRoomStore((state) => state.activeRoom);
  const user = useAuthStore((state) => state.user);
  const hasCurrentTrack = usePlayerStore((state) => Boolean(state.currentTrack));

  const handleOpenCreateModal = () => {
    if (!user) {
      navigate('/login', { state: { from: location } });
      return;
    }
    setIsCreateModalOpen(true);
  };

  // Reserve bottom space on mobile/desktop so neither mini-player nor fixed mobile nav overlaps content
  const mainBottomPadding = hasCurrentTrack
    ? 'pb-40 md:pb-28'
    : 'pb-24 md:pb-12';

  return (
    <div className="min-h-screen bg-[#0A0A0D] text-[#F5F5F7] flex flex-col relative overflow-x-hidden">
      {/* Subtle Moody Backdrop */}
      <AtmosphericBackground mood={activeRoom?.mood || user?.favorite_mood || 'chill'} />

      {/* Mobile & Tablet Top Bar */}
      <Navbar onOpenCreateModal={handleOpenCreateModal} />

      <div className="flex-1 flex relative z-10 w-full max-w-[1480px] mx-auto">
        {/* Desktop Persistent Navigation Rail */}
        <Sidebar onOpenCreateModal={handleOpenCreateModal} />

        {/* Main Scrollable Content Viewport */}
        <main className={`flex-1 min-w-0 px-3 sm:px-6 lg:px-8 pt-3 sm:pt-5 ${mainBottomPadding}`}>
          <Outlet context={{ openCreateModal: handleOpenCreateModal }} />
        </main>
      </div>

      {/* Responsive Persistent Music Player (Mini-player above bottom nav on mobile; full bar on md+) */}
      <GlobalAudioPlayer />

      {/* Mobile-First Fixed Bottom Navigation */}
      <MobileBottomNav />

      {/* Create Room Modal */}
      <CreateRoomModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
      />
    </div>
  );
};
