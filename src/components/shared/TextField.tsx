import React from 'react';
import { withDefaultRadius } from './Button';

export const fieldLabelClass = 'text-xs font-semibold text-app-text block';
export const fieldInputClass =
  'w-full min-h-10 bg-app-input border border-app-input-border rounded-xl px-3 py-2 text-app-text text-sm focus:outline-none focus:border-app-primary-ink transition-colors duration-150 placeholder:text-app-text-muted/75';

interface TextFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: React.ReactNode;
  icon?: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean | 'true' }>;
  error?: string | null;
  className?: string;
  inputClassName?: string;
}

// Champ avec libellé lié, icône alignée et message d'erreur annoncé
export default function TextField({ id, label, icon: Icon, error, className = '', inputClassName = '', ...inputProps }: TextFieldProps) {
  const errorId = `${id}-error`;
  return (
    <div className={`space-y-1 ${className}`}>
      <label htmlFor={id} className={fieldLabelClass}>
        {label}
      </label>
      <div className="relative">
        {Icon && <Icon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted pointer-events-none" aria-hidden="true" />}
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          {...inputProps}
          className={`w-full min-h-10 bg-app-input border border-app-input-border ${withDefaultRadius('rounded-xl', inputClassName)} px-3 py-2 text-app-text text-sm focus:outline-none focus:border-app-primary-ink transition-colors duration-150 placeholder:text-app-text-muted/75 ${Icon ? 'pl-9' : ''} ${inputClassName}`}
        />
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-xs font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
