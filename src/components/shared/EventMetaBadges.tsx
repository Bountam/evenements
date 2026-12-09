import React from 'react';
import { Calendar, MapPin, Building } from 'lucide-react';

interface EventMetaBadgesProps {
  date: string;
  location: string;
  partner?: string;
  className?: string;
}

export default function EventMetaBadges({
  date,
  location,
  partner,
  className = ''
}: EventMetaBadgesProps) {
  const formattedDate = new Date(date + 'T00:00:00').toLocaleDateString('fr-CA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  return (
    <div className={`flex items-center gap-3 text-xs 2xl:text-sm text-app-text-muted font-medium whitespace-nowrap ${className}`}>
      <span className="flex items-center gap-1 shrink-0" title={`Date de l'événement : ${formattedDate}`}>
        <Calendar size={12} className="text-app-primary-ink shrink-0" />
        <span>{formattedDate}</span>
      </span>

      <span className="flex items-center gap-1 shrink-0" title={`Lieu : ${location}`}>
        <MapPin size={12} className="text-app-primary-ink shrink-0" />
        <span>{location}</span>
      </span>

      {partner && (
        <span className="flex items-center gap-1 shrink-0 text-app-text" title={`Partenaire coorganisateur : ${partner}`}>
          <Building size={12} className="text-app-primary-ink shrink-0" />
          <span>{partner}</span>
        </span>
      )}
    </div>
  );
}
