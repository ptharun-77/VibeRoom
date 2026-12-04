import React from 'react';
import { motion } from 'framer-motion';
import { use3DTilt } from '../../hooks/use3DTilt';
import { cn } from '../../utils/cn';

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  enableTilt?: boolean;
  maxTilt?: number;
  glowColor?: string;
  className?: string;
  children: React.ReactNode;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  enableTilt = true,
  maxTilt = 6,
  glowColor = 'rgba(182, 154, 255, 0.22)',
  className,
  children,
  onClick,
  ...props
}) => {
  const { ref, tilt, transformStyle, handleMouseMove, handleMouseLeave } = use3DTilt(
    enableTilt ? maxTilt : 0
  );

  return (
    <motion.div
      ref={ref}
      style={transformStyle}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={onClick}
      className={cn(
        'relative rounded-[22px] overflow-hidden liquid-glass-card transition-colors duration-300 group',
        className
      )}
      {...(props as any)}
    >
      {/* Dynamic specular glare layer tracking cursor */}
      {tilt.isHovered && enableTilt && (
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-300 opacity-60 z-20"
          style={{
            background: `radial-gradient(circle 320px at ${tilt.glareX}% ${tilt.glareY}%, rgba(248, 244, 252, 0.14), transparent 70%)`,
          }}
        />
      )}

      {/* Ambient mood/accent glow behind card */}
      <div
        className="absolute -inset-1 rounded-[24px] opacity-0 group-hover:opacity-100 transition-opacity duration-500 blur-xl -z-10 pointer-events-none"
        style={{ background: glowColor }}
      />

      <div className="relative z-10">{children}</div>
    </motion.div>
  );
};
