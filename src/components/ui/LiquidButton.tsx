import React from 'react';
import { motion } from 'framer-motion';
import { useMagnetic } from '../../hooks/useMagnetic';
import { cn } from '../../utils/cn';

interface LiquidButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'glass' | 'accent' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  magnetic?: boolean;
  glow?: boolean;
  children: React.ReactNode;
}

export const LiquidButton: React.FC<LiquidButtonProps> = ({
  variant = 'primary',
  size = 'md',
  magnetic = true,
  glow = true,
  className,
  children,
  onClick,
  disabled,
  ...props
}) => {
  const { ref, magneticStyle, handleMouseMove, handleMouseLeave } = useMagnetic(magnetic ? 0.2 : 0);

  const sizeClasses = {
    sm: 'px-3.5 py-1.5 text-xs rounded-full',
    md: 'px-5 py-2.5 text-sm rounded-full',
    lg: 'px-7 py-3.5 text-base font-semibold rounded-full',
  };

  const variantClasses = {
    primary:
      'bg-[#F8F4FC] hover:bg-white text-[#17112F] font-semibold shadow-lg shadow-[#17112F]/40 border border-white/80',
    glass:
      'bg-white/[0.08] hover:bg-white/[0.14] text-[#F8F4FC] border border-[#F8F4FC]/16 hover:border-[#B69AFF]/50 shadow-md backdrop-blur-xl',
    accent:
      'bg-gradient-to-r from-[#F09ACB] via-[#D85CBA] to-[#8B5CF6] text-[#F8F4FC] font-semibold shadow-lg shadow-[#8B5CF6]/30 border border-white/25 hover:border-white/50',
    danger:
      'bg-rose-500/14 hover:bg-rose-500/24 text-rose-200 border border-rose-400/30 hover:border-rose-300/60',
  };

  return (
    <motion.button
      ref={ref}
      style={magneticStyle}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={onClick}
      disabled={disabled}
      whileHover={{ scale: disabled ? 1 : 1.02 }}
      whileTap={{ scale: disabled ? 1 : 0.97 }}
      transition={{ type: 'spring', stiffness: 400, damping: 25 }}
      className={cn(
        'relative inline-flex items-center justify-center gap-2 font-medium overflow-hidden transition-all duration-300 cursor-pointer select-none group',
        sizeClasses[size],
        variantClasses[variant],
        glow &&
          (variant === 'accent'
            ? 'hover:shadow-[0_0_26px_rgba(240,154,203,0.38)]'
            : variant === 'primary'
              ? 'hover:shadow-[0_0_24px_rgba(248,244,252,0.28)]'
              : 'hover:shadow-[0_0_22px_rgba(182,154,255,0.24)]'),
        disabled && 'opacity-50 cursor-not-allowed pointer-events-none',
        className
      )}
      {...(props as any)}
    >
      {/* Glossy specular top highlight */}
      <span className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/45 to-transparent pointer-events-none" />

      {/* Moving liquid sheen on hover */}
      <span className="absolute inset-0 w-1/2 h-full bg-gradient-to-r from-transparent via-white/15 to-transparent -skew-x-12 -translate-x-full group-hover:translate-x-[300%] transition-transform duration-1000 ease-in-out pointer-events-none" />

      <span className="relative z-10 flex items-center gap-2">{children}</span>
    </motion.button>
  );
};
