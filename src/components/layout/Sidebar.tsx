import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Compass,
  Library,
  PlusCircle,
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
    { to: '/', label: 'Home', icon: Radio },
    { to: '/discover', label: 'Discover', icon: Compass },
    { to: '/moods', label: 'Moods', icon: Sparkles },
    { to: '/library', label: 'Library', icon: Library },
  ];

  return (
    <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 p-4 pr-0">
      <div className="sticky top-4 h-[calc(100vh-7.5rem)] rounded-3xl liquid-glass border border-white/10 p-4 flex flex-col justify-between overflow-hidden">
        <div className="space-y-5 overflow-y-auto pr-1">
          {/* VibeRoom Brand */}
          <Link to="/" className="flex items-center gap-3 px-2 py-1 group">
            <motion.div
              whileHover={{ scale: 1.06, rotate: 4 }}
              whileTap={{ scale: 0.96 }}
              className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-500 via-teal-500 to-violet-600 flex items-center justify-center shadow-[0_0_20px_rgba(29,185,84,0.35)] border border-white/20 shrink-0"
            >
              <Radio className="w-5 h-5 text-white" />
            </motion.div>
            <div className="min-w-0">
              <p className="text-base font-extrabold tracking-tight text-white">
                VibeRoom
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                Shared Listening
              </p>
            </div>
          </Link>

          {/* Primary Navigation */}
          <nav aria-label="Sidebar navigation" className="space-y-1">
            {navLinks.map((link) => {
              const Icon = link.icon;
              const isActive = location.pathname === link.to;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`relative flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-semibold transition-colors ${
                    isActive
                      ? 'text-white bg-gradient-to-r from-emerald-500/20 to-violet-600/20 border border-emerald-400/35'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.05] border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${
                      isActive ? 'text-emerald-400' : 'text-zinc-400'
                    }`}
                  />
                  <span>{link.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Create Public Room CTA */}
          <LiquidButton
            variant="primary"
            size="sm"
            onClick={onOpenCreateModal}
            className="w-full justify-center py-2.5"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Create Room</span>
          </LiquidButton>

          {/* Active Room Quick Return */}
          {activeRoom && (
            <div className="pt-2 border-t border-white/10">
              <p className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500 px-2 mb-2">
                Active Lounge
              </p>
              <Link
                to={`/room/${activeRoom.id}`}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-2xl bg-violet-500/10 border border-violet-400/25 hover:border-emerald-400/40 transition"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {activeRoom.name}
                  </p>
                  <p className="text-[10px] text-zinc-400 truncate">
                    {activeRoom.genre}
                  </p>
                </div>
              </Link>
            </div>
          )}

          {/* Mood Channels */}
          <div className="pt-2 border-t border-white/10">
            <p className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500 px-2 mb-2">
              Mood Stations
            </p>
            <div className="space-y-1">
              {ALL_MOODS.map((m) => (
                <Link
                  key={m.id}
                  to={`/discover?mood=${m.id}`}
                  className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs text-zinc-400 hover:text-white hover:bg-white/[0.04] transition"
                >
                  <span>{m.emoji}</span>
                  <span>{m.label}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Account Footer */}
        <div className="pt-3 mt-3 border-t border-white/10">
          {user ? (
            <Link
              to="/profile"
              className="flex items-center gap-2.5 p-2 rounded-2xl hover:bg-white/[0.05] transition"
            >
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.display_name}
                  className="w-8 h-8 rounded-full object-cover border border-white/20 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-zinc-800 border border-white/15 flex items-center justify-center text-xs font-bold text-emerald-300 shrink-0">
                  {user.display_name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {user.display_name}
                </p>
                <p className="text-[10px] text-zinc-400 font-mono truncate">
                  @{user.username}
                </p>
              </div>
            </Link>
          ) : (
            <Link to="/login" className="block">
              <LiquidButton variant="glass" size="sm" className="w-full">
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
