import React, { useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { formatTime } from '../../utils/time';

interface AudioWaveformVisualizerProps {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
  canSeek?: boolean;
  barCount?: number;
  height?: number;
  activeColor?: string;
}

// Generate static stylized frequency bar distribution heights (0.2 to 1.0)
const SEED_BARS = [
  0.35, 0.5, 0.75, 0.4, 0.65, 0.9, 0.55, 0.8, 0.45, 0.95,
  0.6, 0.85, 0.7, 0.5, 0.9, 0.75, 0.6, 0.85, 0.95, 0.65,
  0.4, 0.7, 0.85, 0.6, 0.75, 0.9, 0.55, 0.8, 0.65, 0.95,
  0.5, 0.85, 0.7, 0.4, 0.75, 0.6, 0.9, 0.55, 0.7, 0.45
];

export const AudioWaveformVisualizer: React.FC<AudioWaveformVisualizerProps> = ({
  isPlaying,
  currentTime,
  duration,
  onSeek,
  canSeek = true,
  barCount = 40,
  height = 48,
  activeColor = 'from-[#F09ACB] via-[#D85CBA] to-[#B69AFF]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState<number>(0);

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  const handlePointerSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current || duration <= 0) return;
    const rect = containerRef.current.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const targetPercent = clickX / rect.width;
    onSeek(targetPercent * duration);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canSeek || !containerRef.current || duration <= 0) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    setHoverX(x);
    setHoverTime((x / rect.width) * duration);
  };

  const handleMouseLeave = () => {
    setHoverTime(null);
  };

  return (
    <div className="relative w-full select-none py-2">
      {/* Hover Timestamp Tooltip */}
      {canSeek && hoverTime !== null && (
        <div
          className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#17112F] border border-[#B69AFF]/40 text-[10px] text-[#F8F4FC] font-mono shadow-lg pointer-events-none z-20"
          style={{ left: `${hoverX}px` }}
        >
          {formatTime(hoverTime)}
        </div>
      )}

      {/* Waveform Bars Container */}
      <div
        ref={containerRef}
        onClick={handlePointerSeek}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className={`flex items-center gap-[3px] h-12 group px-1 ${
          canSeek ? 'cursor-pointer' : 'cursor-not-allowed'
        }`}
        style={{ height: `${height}px` }}
      >
        {Array.from({ length: barCount }).map((_, i) => {
          const barFraction = (i / barCount) * 100;
          const isPassed = barFraction <= progressPercent;
          const baseHeight = SEED_BARS[i % SEED_BARS.length];

          // Subtly animate heights while playing
          return (
            <motion.div
              key={i}
              className="flex-1 rounded-full transition-colors duration-150 relative overflow-hidden"
              animate={
                isPlaying
                  ? {
                      scaleY: [1, 1.25, 0.85, 1],
                    }
                  : { scaleY: 1 }
              }
              transition={{
                duration: 0.8 + (i % 5) * 0.15,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              style={{
                height: `${Math.max(14, baseHeight * height)}px`,
              }}
            >
              <div
                className={`w-full h-full rounded-full transition-all duration-200 ${
                  isPassed
                    ? `bg-gradient-to-t ${activeColor} shadow-[0_0_10px_rgba(240,154,203,0.55)]`
                    : 'bg-white/12 group-hover:bg-white/22'
                }`}
              />
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};

