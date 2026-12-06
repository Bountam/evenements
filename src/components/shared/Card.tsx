import React from 'react';
import { withDefaultRadius } from './Button';

export type CardVariant = 'default' | 'subtle' | 'highlight';
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

const VARIANTS: Record<CardVariant, string> = {
  default: 'surface-card border-app-card-border',
  subtle: 'bg-app-surface-subtle border border-app-card-border',
  highlight: 'surface-card border-2 border-primary bg-app-primary-soft/50'
};

const PADDINGS: Record<CardPadding, string> = {
  none: '',
  sm: 'p-3 sm:p-4',
  md: 'p-4 sm:p-5',
  lg: 'p-5 sm:p-6'
};

export interface CardProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'article';
  variant?: CardVariant;
  padding?: CardPadding;
}

/** Conteneur de surface unifié « Atelier lumineux » avec rayons concentriques (rounded-2xl). */
export default function Card({
  as: Tag = 'div',
  variant = 'default',
  padding = 'md',
  className = '',
  children,
  ...rest
}: CardProps) {
  return (
    <Tag
      className={`${withDefaultRadius('rounded-2xl', className)} text-app-text ${VARIANTS[variant]} ${PADDINGS[padding]} ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
}
