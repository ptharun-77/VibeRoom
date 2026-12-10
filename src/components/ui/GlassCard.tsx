import React from 'react';
import { cn } from '../../utils/cn';

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  enableTilt?: boolean;
  maxTilt?: number;
  glowColor?: string;
  className?: string;
  children: React.ReactNode;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  className,
  children,
  onClick,
  ...props
}) => {
  return (
    <div
      onClick={onClick}
      className={cn(
        'relative rounded-2xl overflow-hidden vr-surface-interactive group',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};
