import React from 'react';
import { HolidaySnowCap } from './HolidayDecorations';
import { useHolidayMode } from '../../utils/holidayTheme';

interface RoleTileButtonProps {
  label: string;
  description?: string;
  icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean }>;
  onClick: () => void;
}

/** Tuile carrée 1:1 standardisée pour la sélection ou la bascule de rôle terrain. */
export default function RoleTileButton({ label, description, icon: Icon, onClick }: RoleTileButtonProps) {
  const holidayEnabled = useHolidayMode();

  return (
    <button
      type="button"
      onClick={onClick}
      title={description}
      className="relative aspect-square w-full p-4 sm:p-5 court:p-2.5 rounded-2xl surface-card hover:border-app-primary-soft-border focus-visible:border-app-primary-ink flex flex-col items-center justify-center text-center gap-3 sm:gap-4 court:gap-2 transition-colors duration-150 cursor-pointer"
    >
      {holidayEnabled && <HolidaySnowCap variant="compact" />}
      <div className="w-14 h-14 sm:w-16 sm:h-16 court:w-11 court:h-11 rounded-xl bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center shrink-0">
        <Icon size={32} className="w-8 h-8 sm:w-9 sm:h-9 court:w-6 court:h-6" aria-hidden={true} />
      </div>
      <span className="font-display font-bold text-sm sm:text-lg court:text-xs text-app-text leading-snug text-balance max-w-full">
        {label}
      </span>
    </button>
  );
}
