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
    <div className="relative w-full max-w-lg mx-auto py-6 flex items-center justify-center select-none">
      {/* 3D Stage Container */}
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
          className="absolute -inset-10 rounded-full blur-3xl opacity-35 transition-all duration-1000 -z-10"
          style={{
            background: 'radial-gradient(circle, rgba(139, 92, 246, 0.4) 0%, rgba(99, 102, 241, 0.1) 70%, transparent 100%)',
            transform: isPlaying ? 'scale(1.15)' : 'scale(1)',
          }}
        />

        {/* 1. Realistic Glossy Vinyl Record (Slides out from jacket sleeve) */}
        <motion.div
          animate={{
            x: isPlaying ? 100 : 25,
            rotate: isPlaying ? 360 : 0,
          }}
          transition={{
            x: { type: 'spring', stiffness: 120, damping: 20 },
            rotate: {
              duration: 2.2, // ~33 1/3 RPM realism
              repeat: isPlaying ? Infinity : 0,
              ease: 'linear',
            },
          }}
          className="w-56 h-56 sm:w-64 sm:h-64 rounded-full vinyl-disc relative flex items-center justify-center shadow-2xl z-0"
        >
          {/* Conic specular reflection light sheen */}
          <div className="absolute inset-0 rounded-full vinyl-sheen opacity-40 pointer-events-none" />

          {/* Concentric sound grooves */}
          <div className="absolute inset-3 rounded-full border border-white/[0.04]" />
          <div className="absolute inset-8 rounded-full border border-white/[0.04]" />
          <div className="absolute inset-14 rounded-full border border-white/[0.04]" />
          <div className="absolute inset-20 rounded-full border border-white/[0.04]" />

          {/* Center Record Paper Label with Artwork */}
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden border-2 border-white/20 relative shadow-inner flex items-center justify-center">
            <img
              src={track.artwork_url || track.cover_url}
              alt={track.title}
              className="w-full h-full object-cover"
            />
            {/* Center Spindle Hole */}
            <div className="w-4 h-4 rounded-full bg-[#050608] border border-white/40 absolute z-20 shadow-inner" />
          </div>
        </motion.div>

        {/* 2. Textured Album Jacket Sleeve */}
        <div className="w-56 h-56 sm:w-64 sm:h-64 rounded-2xl overflow-hidden liquid-glass border border-white/15 shadow-[0_25px_50px_-12px_rgba(0,0,0,0.85)] relative z-10 transition-transform">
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

