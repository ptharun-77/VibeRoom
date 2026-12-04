import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, Search, User } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';

interface NavbarProps {
  onOpenCreateModal?: () => void;
}

const NAV_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/discover', label: 'Discover' },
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
    <header className="sticky top-0 z-40 px-4 sm:px-6 lg:px-10 pt-4 pb-3 bg-gradient-to-b from-[#210F23]/88 via-[#17112F]/72 to-transparent backdrop-blur-md">
      <div className="max-w-[1440px] mx-auto space-y-3">
        <div className="flex items-center justify-between gap-3">
          {/* Left: VibeRoom Brand Emblem */}
          <Link to="/" className="flex items-center gap-2.5 group shrink-0">
            <motion.div
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.96 }}
              className="w-9 h-9 rounded-full bg-gradient-to-br from-[#F09ACB] via-[#B69AFF] to-[#849BFF] p-[1.5px] shadow-[0_4px_20px_rgba(240,154,203,0.28)]"
            >
              <div className="w-full h-full rounded-full bg-[#17112F]/90 flex items-center justify-center">
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4 text-[#F8F4FC]"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M7 16.5C7 10.7 11.2 6.2 16.5 5.2C14.1 8.4 13.7 12.8 15.8 17.5C11.4 18.7 8.4 18.1 7 16.5Z"
                    fill="url(#vrBrandGrad)"
                  />
                  <path
                    d="M5 12.5C5 8.8 7.6 5.6 11.2 4.5"
                    stroke="#F09ACB"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                  <defs>
                    <linearGradient id="vrBrandGrad" x1="7" y1="5" x2="17" y2="18" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#F8F4FC" />
                      <stop offset="1" stopColor="#B69AFF" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>
            </motion.div>

            <div className="flex items-baseline gap-2">
              <span className="text-lg font-bold tracking-tight text-[#F8F4FC]">
                VibeRoom
              </span>
              <span className="hidden xl:inline text-[10px] font-medium tracking-widest uppercase text-[#968AA8]">
                Live Sound
              </span>
            </div>
          </Link>

          {/* Center: Floating Liquid-Glass Navigation Pill (Desktop & Tablet) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 p-1.5 rounded-full liquid-glass"
          >
            {NAV_LINKS.map((link) => {
              const isActive = location.pathname === link.to;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`relative px-5 py-1.5 rounded-full text-sm font-medium transition-colors duration-200 ${
                    isActive
                      ? 'text-[#17112F] font-semibold'
                      : 'text-[#C4B8D4] hover:text-[#F8F4FC]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="navActivePill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-[#F8F4FC] shadow-[0_4px_16px_rgba(248,244,252,0.28)]"
                    />
                  )}
                  <span className="relative z-10">{link.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right: Create Room Utility Pill, Search Button & User Avatar */}
          <div className="flex items-center gap-2.5 shrink-0">
            {onOpenCreateModal && (
              <button
                type="button"
                onClick={onOpenCreateModal}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full liquid-pill text-xs font-semibold text-[#F8F4FC] cursor-pointer"
              >
                <span className="w-5 h-3.5 rounded-full bg-gradient-to-r from-[#F09ACB] to-[#B69AFF] flex items-center justify-end p-0.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#F8F4FC]" />
                </span>
                <span className="hidden sm:inline">Create Room</span>
                <Plus className="w-3.5 h-3.5 sm:hidden text-[#F09ACB]" />
              </button>
            )}

            <Link
              to="/discover"
              aria-label="Search rooms"
              className="w-9 h-9 rounded-full liquid-pill flex items-center justify-center text-[#C4B8D4] hover:text-[#F8F4FC]"
            >
              <Search className="w-4 h-4" />
            </Link>

            {user ? (
              <Link to="/profile" aria-label="User profile" className="group">
                <div className="w-9 h-9 rounded-full overflow-hidden border border-[#F8F4FC]/25 p-0.5 bg-gradient-to-br from-[#F09ACB] to-[#B69AFF] shadow-[0_4px_16px_rgba(182,154,255,0.25)] transition-transform group-hover:scale-105">
                  {user.avatar_url ? (
                    <img
                      src={user.avatar_url}
                      alt={user.display_name}
                      className="w-full h-full object-cover rounded-full"
                    />
                  ) : (
                    <div className="w-full h-full rounded-full bg-gradient-to-br from-[#F09ACB] via-[#D85CBA] to-[#8B5CF6] flex items-center justify-center text-[#17112F] text-xs font-extrabold tracking-tight">
                      {initials}
                    </div>
                  )}
                </div>
              </Link>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#F8F4FC] hover:bg-white text-[#17112F] text-xs font-semibold shadow-md transition"
              >
                <User className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </Link>
            )}
          </div>
        </div>

        {/* Mobile Pill Navigation Strip */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar"
        >
          {NAV_LINKS.map((link) => {
            const isActive = location.pathname === link.to;
            return (
              <Link
                key={link.to}
                to={link.to}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
                  isActive
                    ? 'bg-[#F8F4FC] text-[#17112F] shadow-sm'
                    : 'liquid-pill text-[#C4B8D4] hover:text-[#F8F4FC]'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
