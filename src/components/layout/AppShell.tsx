import React, { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Navbar } from './Navbar';
import { GlobalAudioPlayer } from '../music/GlobalAudioPlayer';
import { AtmosphericBackground } from '../music/AtmosphericBackground';
import { CreateRoomModal } from '../../features/rooms/CreateRoomModal';
import { useRoomStore } from '../../stores/useRoomStore';
import { useAuthStore } from '../../stores/useAuthStore';

export const AppShell: React.FC = () => {
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const activeRoom = useRoomStore((state) => state.activeRoom);
  const user = useAuthStore((state) => state.user);

  const handleOpenCreateModal = () => {
    if (!user) {
      navigate('/login', { state: { from: location } });
      return;
    }
    setIsCreateModalOpen(true);
  };

  const isHomeRoute = location.pathname === '/';

  return (
    <div className="min-h-screen text-[#F8F4FC] flex flex-col selection:bg-[#F09ACB]/35 selection:text-[#F8F4FC] relative overflow-x-hidden">
      {/* Dynamic Atmospheric Ambient Background */}
      <AtmosphericBackground mood={activeRoom?.mood || user?.favorite_mood || 'chill'} />

      {/* Centered Floating Pill Navigation Bar */}
      <Navbar onOpenCreateModal={handleOpenCreateModal} />

      {/* Main Content Viewport */}
      <main className="flex-1 min-w-0 relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pb-32 sm:pb-24">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            <Outlet context={{ openCreateModal: handleOpenCreateModal }} />
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Floating Compact Now Playing Bar (always mounts audio; hides bar on desktop Home where panel lives) */}
      <GlobalAudioPlayer hideBarOnDesktop={isHomeRoute} />

      {/* Create Room Modal */}
      <CreateRoomModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
      />
    </div>
  );
};
