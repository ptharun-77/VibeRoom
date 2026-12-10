import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'glass'
  | 'accent'
  | 'danger'
  | 'ghost';

export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

interface LiquidButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  magnetic?: boolean;
  glow?: boolean;
  children: React.ReactNode;
}

export const LiquidButton: React.FC<LiquidButtonProps> = ({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  className,
  children,
  onClick,
  disabled,
  type = 'button',
  ...props
}) => {
  const sizeClasses: Record<ButtonSize, string> = {
    sm: 'min-h-[36px] px-3.5 py-1.5 text-xs rounded-full',
    md: 'min-h-[42px] px-5 py-2.5 text-sm rounded-full',
    lg: 'min-h-[48px] px-6 py-3 text-sm sm:text-base font-semibold rounded-full',
    icon: 'w-10 h-10 min-w-[40px] min-h-[40px] p-0 rounded-full',
  };

  const variantClasses: Record<ButtonVariant, string> = {
    primary:
      'bg-[#1DB954] hover:bg-[#1ed760] active:bg-[#17a349] text-[#07150C] font-semibold shadow-sm border border-[#1DB954]',
    secondary:
      'bg-[#F5F5F7] hover:bg-white text-[#0A0A0D] font-semibold shadow-sm border border-white/80',
    glass:
      'bg-white/[0.07] hover:bg-white/[0.12] active:bg-white/[0.16] text-[#F5F5F7] border border-white/12 hover:border-white/22',
    accent:
      'bg-[#8B5CF6] hover:bg-[#9970f8] active:bg-[#7c4dff] text-white font-semibold shadow-sm border border-violet-400/35',
    danger:
      'bg-rose-500/14 hover:bg-rose-500/24 active:bg-rose-500/30 text-rose-200 border border-rose-500/35 hover:border-rose-400/55',
    ghost:
      'bg-transparent hover:bg-white/[0.07] active:bg-white/[0.12] text-[#B4B4C4] hover:text-[#F5F5F7] border border-transparent',
  };

  const isDisabled = Boolean(disabled || isLoading);

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={isDisabled}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 select-none cursor-pointer active:scale-[0.97]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1DB954] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0A0D]',
        sizeClasses[size],
        variantClasses[variant],
        isDisabled && 'opacity-50 cursor-not-allowed pointer-events-none active:scale-100',
        className
      )}
      {...props}
    >
      {isLoading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
      <span className="inline-flex items-center justify-center gap-2">{children}</span>
    </button>
  );
};
