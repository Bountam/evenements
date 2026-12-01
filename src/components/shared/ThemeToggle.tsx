import React from 'react';
import { Sun, Moon } from 'lucide-react';

interface ThemeToggleProps {
  isLightTheme: boolean;
  onToggle: () => void;
  className?: string;
}

export default function ThemeToggle({
  isLightTheme,
  onToggle,
  className = ''
}: ThemeToggleProps) {
  const label = isLightTheme ? 'Passer au thème sombre' : 'Passer au thème clair';

  return (
    <button
      type="button"
      onClick={onToggle}
      title={label}
      aria-label={label}
      className={`min-h-9 min-w-9 inline-flex items-center justify-center p-2 rounded-xl bg-app-card border border-app-card-border text-app-text hover:text-app-primary-ink hover:border-app-primary-soft-border transition-colors duration-150 cursor-pointer shadow-xs ${className}`}
    >
      {isLightTheme ? <Moon size={15} aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />}
    </button>
  );
}
