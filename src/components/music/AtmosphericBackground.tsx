import React from 'react';
import type { MoodType } from '../../types';

interface AtmosphericBackgroundProps {
  mood?: MoodType;
}

const MOOD_GLOWS: Record<MoodType, { top: string; side: string }> = {
  chill: {
    top: 'rgba(139, 92, 246, 0.13)',
    side: 'rgba(29, 185, 84, 0.08)',
  },
  focus: {
    top: 'rgba(59, 130, 246, 0.12)',
    side: 'rgba(139, 92, 246, 0.09)',
  },
  happy: {
    top: 'rgba(29, 185, 84, 0.13)',
    side: 'rgba(245, 158, 11, 0.08)',
  },
  energetic: {
    top: 'rgba(217, 70, 239, 0.11)',
    side: 'rgba(29, 185, 84, 0.09)',
  },
  relaxed: {
    top: 'rgba(16, 185, 129, 0.13)',
    side: 'rgba(139, 92, 246, 0.08)',
  },
};

export const AtmosphericBackground: React.FC<AtmosphericBackgroundProps> = ({
  mood = 'chill',
}) => {
  const palette = MOOD_GLOWS[mood] || MOOD_GLOWS.chill;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none -z-10 overflow-hidden select-none bg-[#0A0A0D]"
    >
      {/* Subtle top Spotify-like ambient wash transitioning smoothly into dark charcoal */}
      <div
        className="absolute -top-32 left-1/2 -translate-x-1/2 w-[900px] max-w-[140vw] h-[420px] rounded-full blur-[120px] transition-colors duration-700"
        style={{ background: palette.top }}
      />
      <div
        className="hidden sm:block absolute top-1/3 -right-40 w-[560px] h-[440px] rounded-full blur-[140px] transition-colors duration-700"
        style={{ background: palette.side }}
      />
    </div>
  );
};
