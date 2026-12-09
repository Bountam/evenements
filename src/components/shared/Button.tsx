import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'subtle' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

const HAS_BASE_RADIUS = /(?:^|\s)rounded(?:-(?:none|xs|sm|md|lg|xl|2xl|full|concentric|\[[^\]]+\]))?(?=\s|$)/;

/** Retourne le rayon par défaut si `className` ne fournit pas déjà une classe `rounded-*` de base. */
export function withDefaultRadius(fallbackRadius: string, className = ''): string {
  return HAS_BASE_RADIUS.test(className) ? '' : fallbackRadius;
}

const BASE =
  'inline-flex items-center justify-center gap-2 font-semibold text-balance text-center transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-secondary font-bold shadow-xs hover:brightness-95',
  secondary: 'bg-app-card border border-app-card-border text-app-text hover:border-app-primary-soft-border shadow-xs',
  subtle: 'bg-app-surface-subtle border border-app-card-border text-app-text hover:border-app-primary-soft-border',
  ghost: 'text-app-text-muted hover:text-app-text hover:bg-app-surface-subtle',
  danger: 'bg-danger-soft/50 border border-danger-border text-danger hover:bg-danger-soft'
};

// Cibles tactiles : md, lg et icon respectent >= 44 px (WCAG 2.5.5), sm et icon-sm 36 px pour les barres denses
const SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 py-1.5 text-xs',
  md: 'min-h-11 px-4 py-2 text-xs sm:text-sm',
  lg: 'min-h-12 px-5 py-2.5 text-sm',
  icon: 'min-h-11 min-w-11 p-2',
  'icon-sm': 'min-h-9 min-w-9 p-2'
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  ref?: React.Ref<HTMLButtonElement>;
}

export default function Button({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  className = '',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`${BASE} ${withDefaultRadius('rounded-xl', className)} ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...rest}
    />
  );
}
