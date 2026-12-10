import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, Compass, Radio, User } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useRoomStore } from '../../stores/useRoomStore';

export const MobileBottomNav: React.FC = () => {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const activeRoom = useRoomStore((state) => state.activeRoom);

  const items = [
    {
      to: '/',
      label: 'Home',
      icon: Home,
      isActive: location.pathname === '/',
    },
    {
      to: '/discover',
      label: 'Discover',
      icon: Compass,
      isActive: location.pathname.startsWith('/discover') || location.pathname.startsWith('/moods'),
    },
    {
      to: '/rooms',
      label: 'My Rooms',
      icon: Radio,
      isActive:
        location.pathname === '/rooms' ||
        location.pathname.startsWith('/join') ||
        location.pathname.startsWith('/room/'),
      hasBadge: Boolean(activeRoom),
    },
    {
      to: user ? '/profile' : '/login',
      label: user ? 'Profile' : 'Sign In',
      icon: User,
      isActive:
        location.pathname === '/profile' ||
        location.pathname === '/login' ||
        location.pathname === '/register',
    },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0D0D12]/95 backdrop-blur-xl border-t border-white/[0.08] pb-[max(0.35rem,env(safe-area-inset-bottom))]"
    >
      <div className="grid grid-cols-4 h-16 max-w-lg mx-auto">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] px-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1DB954] focus-visible:ring-inset ${
                item.isActive
                  ? 'text-[#F5F5F7]'
                  : 'text-[#8E8EA0] hover:text-[#D1D1DC]'
              }`}
            >
              <div className="relative flex items-center justify-center">
                <Icon
                  className={`w-5 h-5 transition-transform duration-150 ${
                    item.isActive ? 'text-[#1DB954] scale-105' : ''
                  }`}
                />
                {item.hasBadge && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full bg-[#1DB954] ring-2 ring-[#0D0D12]"
                  />
                )}
              </div>
              <span
                className={`text-[11px] leading-none truncate max-w-full ${
                  item.isActive ? 'font-semibold text-[#F5F5F7]' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
};
