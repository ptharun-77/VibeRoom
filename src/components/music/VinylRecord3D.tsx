import React from 'react';
import { motion } from 'framer-motion';
import { use3DTilt } from '../../hooks/use3DTilt';
import type { Track } from '../../types';

interface VinylRecord3DProps {
  track: Track | null;
  isPlaying: boolean;
  onTogglePlay?: () => void;
}

export const VinylRecord3D: React.FC<VinylRecord3DProps> = ({
  track,
  isPlaying,
  onTogglePlay,
}) => {
  const { ref, tilt, transformStyle, handleMouseMove, handleMouseLeave } = use3DTilt(10);

  if (!track) return null;

  return (
    <div className="relative w-full max-w-md mx-auto py-3 sm:py-5 flex items-center justify-center select-none overflow-hidden">
      {/* Stage Container */}
      <div
        ref={ref}
        style={transformStyle}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onClick={onTogglePlay}
        className="relative cursor-pointer flex items-center justify-center"
      >
        {/* Ambient Backlight Aura matching track cover */}
        <div
          className="absolute -inset-8 rounded-full blur-3xl opacity-30 transition-all duration-1000 -z-10"
          style={{
            background: 'radial-gradient(circle, rgba(29, 185, 84, 0.35) 0%, rgba(139, 92, 246, 0.14) 70%, transparent 100%)',
            transform: isPlaying ? 'scale(1.1)' : 'scale(1)',
          }}
        />

        {/* 1. Glossy Vinyl Record (Bounded slide so 320px mobile never overflows) */}
        <motion.div
          animate={{
            x: isPlaying ? 46 : 12,
            rotate: isPlaying ? 360 : 0,
          }}
          transition={{
            x: { type: 'spring', stiffness: 120, damping: 20 },
            rotate: {
              duration: 2.2,
              repeat: isPlaying ? Infinity : 0,
              ease: 'linear',
            },
          }}
          className="w-40 h-40 sm:w-56 sm:h-56 rounded-full vinyl-disc relative flex items-center justify-center shadow-2xl z-0"
        >
          {/* Conic specular reflection light sheen */}
          <div className="absolute inset-0 rounded-full vinyl-sheen opacity-40 pointer-events-none" />

          {/* Concentric sound grooves */}
          <div className="absolute inset-3 rounded-full border border-white/[0.04]" />
          <div className="absolute inset-8 rounded-full border border-white/[0.04]" />
          <div className="absolute inset-14 rounded-full border border-white/[0.04]" />
          <div className="absolute inset-20 rounded-full border border-white/[0.04]" />

          {/* Center Record Paper Label with Artwork */}
          <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-white/20 relative shadow-inner flex items-center justify-center">
            <img
              src={track.artwork_url || track.cover_url}
              alt={track.title}
              className="w-full h-full object-cover"
            />
            {/* Center Spindle Hole */}
            <div className="w-3.5 h-3.5 rounded-full bg-[#0A0A0D] border border-white/40 absolute z-20 shadow-inner" />
          </div>
        </motion.div>

        {/* 2. Textured Album Jacket Sleeve */}
        <div className="w-40 h-40 sm:w-56 sm:h-56 rounded-2xl overflow-hidden bg-[#121217] border border-white/15 shadow-[0_20px_45px_rgba(0,0,0,0.8)] relative z-10 transition-transform">
          <img
            src={track.artwork_url || track.cover_url}
            alt={track.title}
            className="w-full h-full object-cover"
          />

          {/* Glass Specular Glare matching tilt position */}
          {tilt.isHovered && (
            <div
              className="absolute inset-0 pointer-events-none transition-opacity duration-200 z-20"
              style={{
                background: `radial-gradient(circle 280px at ${tilt.glareX}% ${tilt.glareY}%, rgba(255, 255, 255, 0.25), transparent 70%)`,
              }}
            />
          )}

          {/* Subtle Jacket Inner Shadow & Spine Sheen */}
          <div className="absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/40 to-transparent pointer-events-none" />
          <div className="absolute inset-0 border border-white/10 rounded-2xl pointer-events-none" />

          {/* Status Badge on Artwork */}
          <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[11px] font-medium text-white flex items-center gap-1.5 shadow-md">
            <span
              className={`w-2 h-2 rounded-full ${
                isPlaying ? 'bg-emerald-400 animate-ping' : 'bg-gray-400'
              }`}
            />
            <span>{isPlaying ? 'Spinning' : 'Paused'}</span>
          </div>
        </div>

        {/* 3. Turntable Tonearm / Stylus Needle */}
        <motion.div
          animate={{
            rotate: isPlaying ? 28 : 0,
          }}
          transition={{ type: 'spring', stiffness: 100, damping: 18 }}
          className="hidden sm:block absolute -top-4 right-6 w-32 h-6 origin-top-right z-30 pointer-events-none"
        >
          {/* Arm Base Pivot */}
          <div className="w-6 h-6 rounded-full bg-gradient-to-b from-gray-300 to-gray-700 border border-white/40 shadow-lg absolute right-0 -top-1" />
          {/* Metallic Stylus Rod */}
          <div className="w-24 h-1 bg-gradient-to-r from-gray-400 to-gray-200 absolute right-4 top-1.5 rounded-full shadow-md" />
          {/* Cartridge Head */}
          <div className="w-5 h-3 bg-purple-500 rounded-sm absolute left-1 top-0.5 shadow-md border border-white/30" />
        </motion.div>
      </div>
    </div>
  );
};

