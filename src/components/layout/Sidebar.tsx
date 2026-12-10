import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Compass,
  Disc3,
  Home,
  Library,
  Lock,
  Plus,
  Radio,
  Sparkles,
  User,
} from 'lucide-react';
import { ALL_MOODS } from '../../features/mood/moodConfigs';
import { useAuthStore } from '../../stores/useAuthStore';
import { useRoomStore } from '../../stores/useRoomStore';
import { LiquidButton } from '../ui/LiquidButton';

interface SidebarProps {
  onOpenCreateModal: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ onOpenCreateModal }) => {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const activeRoom = useRoomStore((state) => state.activeRoom);

  const navLinks = [
    { to: '/', label: 'Home', icon: Home },
    { to: '/discover', label: 'Discover', icon: Compass },
    { to: '/rooms', label: 'My Rooms', icon: Radio },
    { to: '/moods', label: 'Moods', icon: Sparkles },
    { to: '/library', label: 'Library', icon: Library },
  ];

  const initials = user?.display_name
    ? user.display_name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('')
    : 'VR';

  return (
    <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 p-3 pr-0">
      <div className="sticky top-3 h-[calc(100vh-6.25rem)] rounded-2xl bg-[#121217] border border-white/[0.08] p-4 flex flex-col justify-between overflow-hidden">
        <div className="space-y-5 overflow-y-auto pr-1">
          {/* VibeRoom Brand */}
          <Link to="/" className="flex items-center gap-3 px-2 py-1 group">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#1DB954] to-[#8B5CF6] p-[1.5px] shrink-0">
              <div className="w-full h-full rounded-full bg-[#0A0A0D] flex items-center justify-center">
                <Disc3 className="w-4 h-4 text-[#1DB954]" />
              </div>
            </div>
            <div className="min-w-0">
              <p className="font-display text-base font-extrabold tracking-tight text-[#F5F5F7]">
                VibeRoom
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#7C7C8E]">
                Social Listening
              </p>
            </div>
          </Link>

          {/* Primary Navigation */}
          <nav aria-label="Sidebar navigation" className="space-y-1">
            {navLinks.map((link) => {
              const Icon = link.icon;
              const isActive =
                link.to === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(link.to);
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                    isActive
                      ? 'text-[#F5F5F7] bg-white/[0.09]'
                      : 'text-[#B4B4C4] hover:text-[#F5F5F7] hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#1DB954]' : 'text-[#7C7C8E]'
                    }`}
                  />
                  <span>{link.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Create Room & Redeem Invite */}
          <div className="space-y-2">
            <LiquidButton
              variant="primary"
              size="md"
              onClick={onOpenCreateModal}
              className="w-full justify-center"
            >
              <Plus className="w-4 h-4" />
              <span>Create Room</span>
            </LiquidButton>

            <Link
              to="/join"
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-[#C4B5FD] hover:text-[#F5F5F7] transition"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Join Private Invite</span>
            </Link>
          </div>

          {/* Active Lounge Shortcut */}
          {activeRoom && (
            <div className="pt-3 border-t border-white/[0.08]">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-[#7C7C8E] px-2 mb-2">
                Active Lounge
              </p>
              <Link
                to={`/room/${activeRoom.id}`}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] transition"
              >
                <span className="w-2 h-2 rounded-full bg-[#1DB954] animate-pulse shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#F5F5F7] truncate">
                    {activeRoom.name}
                  </p>
                  <p className="text-[11px] text-[#7C7C8E] truncate">
                    {activeRoom.is_private ? 'Private' : 'Public'} · {activeRoom.genre}
                  </p>
                </div>
              </Link>
            </div>
          )}

          {/* Mood Channels */}
          <div className="pt-3 border-t border-white/[0.08]">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-[#7C7C8E] px-2 mb-2">
              Mood Stations
            </p>
            <div className="space-y-0.5">
              {ALL_MOODS.map((m) => (
                <Link
                  key={m.id}
                  to={`/moods?mood=${m.id}`}
                  className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-[#B4B4C4] hover:text-[#F5F5F7] hover:bg-white/[0.04] transition"
                >
                  <span className="text-sm">{m.emoji}</span>
                  <span>{m.label}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom User Account Footer */}
        <div className="pt-3 border-t border-white/[0.08]">
          {user ? (
            <Link
              to="/profile"
              className="flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-white/[0.05] transition"
            >
              <div className="w-8 h-8 rounded-full overflow-hidden bg-[#1E1E28] border border-white/12 flex items-center justify-center text-xs font-bold text-[#F5F5F7] shrink-0">
                {user.avatar_url ? (
                  <img
                    src={user.avatar_url}
                    alt={user.display_name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{initials}</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#F5F5F7] truncate">
                  {user.display_name}
                </p>
                <p className="text-[11px] text-[#7C7C8E] truncate">@{user.username}</p>
              </div>
            </Link>
          ) : (
            <Link to="/login" className="block">
              <LiquidButton variant="secondary" size="sm" className="w-full justify-center">
                <User className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </LiquidButton>
            </Link>
          )}
        </div>
      </div>
    </aside>
  );
};
