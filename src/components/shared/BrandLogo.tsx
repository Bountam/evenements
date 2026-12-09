import React from 'react';
import logoInsertechImage from '../../assets/logo-insertech.png';

interface BrandLogoProps {
  size?: 'md' | 'lg';
  alt?: string;
  src?: string;
}

// Pastille du logo principal (Insertech par défaut ou personnalisé), identique dans les en-têtes régie et public
export default function BrandLogo({ size = 'md', alt = 'Insertech', src }: BrandLogoProps) {
  return (
    <div
      className={`${size === 'lg' ? 'h-10 sm:h-11 px-3 rounded-xl' : 'h-9 px-2 sm:h-10 sm:px-2.5 court:h-8 rounded-xl'} py-1 bg-white border border-app-card-border shadow-xs shrink-0 flex items-center justify-center`}
    >
      <img
        src={src || logoInsertechImage}
        alt={alt}
        className={`h-full w-auto ${size === 'lg' ? 'max-h-8' : 'max-h-5 sm:max-h-7 court:max-h-5'} object-contain`}
      />
    </div>
  );
}
