import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { MoodType } from '../../types';

interface AtmosphericBackgroundProps {
  mood?: MoodType;
}

const MOOD_GRADIENTS: Record<MoodType, { topLeft: string; rightPanel: string; centerGlow: string }> = {
  chill: {
    topLeft: 'rgba(145, 55, 105, 0.42)',
    rightPanel: 'rgba(111, 75, 160, 0.34)',
    centerGlow: 'rgba(240, 154, 203, 0.14)',
  },
  focus: {
    topLeft: 'rgba(132, 155, 255, 0.28)',
    rightPanel: 'rgba(111, 75, 160, 0.34)',
    centerGlow: 'rgba(182, 154, 255, 0.16)',
  },
  happy: {
    topLeft: 'rgba(216, 92, 186, 0.34)',
    rightPanel: 'rgba(240, 154, 203, 0.22)',
    centerGlow: 'rgba(182, 154, 255, 0.15)',
  },
  energetic: {
    topLeft: 'rgba(216, 92, 186, 0.40)',
    rightPanel: 'rgba(139, 92, 246, 0.34)',
    centerGlow: 'rgba(240, 154, 203, 0.18)',
  },
  relaxed: {
    topLeft: 'rgba(111, 75, 160, 0.34)',
    rightPanel: 'rgba(132, 155, 255, 0.24)',
    centerGlow: 'rgba(182, 154, 255, 0.14)',
  },
};

export const AtmosphericBackground: React.FC<AtmosphericBackgroundProps> = ({ mood = 'chill' }) => {
  const current = MOOD_GRADIENTS[mood] || MOOD_GRADIENTS.chill;

  return (
    <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden select-none">
      {/* Base Diagonal Burgundy -> Midnight Purple -> Deep Navy */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 12% 14%, rgba(145, 55, 105, 0.34) 0%, transparent 48%), radial-gradient(circle at 86% 24%, rgba(111, 75, 160, 0.28) 0%, transparent 52%), linear-gradient(135deg, #210F23 0%, #17112F 54%, #100F22 100%)',
        }}
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={mood}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.2, ease: 'easeInOut' }}
          className="absolute inset-0"
        >
          {/* Top-Left Deep Burgundy / Rose Bloom */}
          <div
            className="absolute -top-36 -left-24 w-[760px] h-[560px] rounded-full blur-[150px] transition-all duration-1000"
            style={{ background: current.topLeft }}
          />

          {/* Right Midnight Violet Glow behind Now Playing Panel */}
          <div
            className="absolute top-12 -right-28 w-[680px] h-[620px] rounded-full blur-[160px] transition-all duration-1000"
            style={{ background: current.rightPanel }}
          />

          {/* Soft Center Pink-Lavender Diffusion */}
          <div
            className="absolute top-1/3 left-1/3 w-[520px] h-[420px] rounded-full blur-[160px] transition-all duration-1000"
            style={{ background: current.centerGlow }}
          />
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
