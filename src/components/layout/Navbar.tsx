import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Disc3, Plus, Search, User } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';

interface NavbarProps {
  onOpenCreateModal?: () => void;
}

const TABLET_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/discover', label: 'Discover' },
  { to: '/rooms', label: 'My Rooms' },
  { to: '/moods', label: 'Moods' },
  { to: '/library', label: 'Library' },
];

export const Navbar: React.FC<NavbarProps> = ({ onOpenCreateModal }) => {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);

  const initials = user?.display_name
    ? user.display_name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('')
    : 'VR';

  return (
    <header className="lg:hidden sticky top-0 z-30 bg-[#0A0A0D]/90 backdrop-blur-xl border-b border-white/[0.08] pt-[env(safe-area-inset-top)]">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
        {/* Left: VibeRoom Brand */}
        <Link to="/" className="flex items-center gap-2 min-w-0 shrink-0">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#1DB954] to-[#8B5CF6] p-[1.5px] shrink-0">
            <div className="w-full h-full rounded-full bg-[#0A0A0D] flex items-center justify-center">
              <Disc3 className="w-4 h-4 text-[#1DB954]" />
            </div>
          </div>
          <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#F5F5F7] truncate">
            VibeRoom
          </span>
        </Link>

        {/* Tablet Nav Links (md: 768px-1023px only; mobile uses fixed MobileBottomNav, desktop uses Sidebar) */}
        <nav
          aria-label="Tablet navigation"
          className="hidden md:flex lg:hidden items-center gap-1 p-1 rounded-full bg-[#121217] border border-white/[0.08]"
        >
          {TABLET_LINKS.map((link) => {
            const isActive = location.pathname === link.to;
            return (
              <Link
                key={link.to}
                to={link.to}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-[#F5F5F7] text-[#0A0A0D]'
                    : 'text-[#B4B4C4] hover:text-[#F5F5F7]'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Right Actions: Search, Library, Create Room, Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <Link
            to="/discover"
            aria-label="Search rooms"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center text-[#B4B4C4] hover:text-[#F5F5F7] transition md:hidden"
          >
            <Search className="w-4 h-4" />
          </Link>

          <Link
            to="/library"
            aria-label="Sound library"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center text-[#B4B4C4] hover:text-[#F5F5F7] transition md:hidden"
          >
            <Disc3 className="w-4 h-4" />
          </Link>

          {onOpenCreateModal && (
            <button
              type="button"
              onClick={onOpenCreateModal}
              aria-label="Create Room"
              className="inline-flex items-center gap-1.5 h-9 px-3 sm:px-3.5 rounded-full bg-[#1DB954] hover:bg-[#1ed760] active:bg-[#17a349] text-[#07150C] text-xs font-semibold transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="hidden min-[360px]:inline">Create</span>
            </button>
          )}

          {/* Tablet Profile Avatar (Mobile uses Bottom Nav Profile tab) */}
          <div className="hidden md:flex items-center">
            {user ? (
              <Link
                to="/profile"
                aria-label="User profile"
                className="w-9 h-9 rounded-full overflow-hidden border border-white/15 bg-[#181820] flex items-center justify-center text-xs font-bold text-[#F5F5F7]"
              >
                {user.avatar_url ? (
                  <img
                    src={user.avatar_url}
                    alt={user.display_name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{initials}</span>
                )}
              </Link>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 text-xs font-semibold text-[#F5F5F7]"
              >
                <User className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
