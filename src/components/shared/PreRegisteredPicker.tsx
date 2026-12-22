import React, { useMemo, useState } from 'react';
import { CheckCircle2, Search, UserCheck, Users, X } from 'lucide-react';
import type { GenericAttendee } from '../../types';
import {
  emptyContactDraft,
  formatPhoneLive,
  fullName,
  readContact,
  type ContactDraft
} from '../../utils/contact';
import Modal from './Modal';
import Button from './Button';
import Badge from './Badge';
import ScrollZone from './ScrollZone';
import { fieldInputClass } from './TextField';

interface PreRegisteredPickerProps {
  attendees: GenericAttendee[];
  selectedAttendeeId: string | null;
  onSelect: (attendee: GenericAttendee, draft: ContactDraft) => void;
  onClear: () => void;
}

/**
 * Construit un `ContactDraft` pré-rempli depuis une fiche préinscrite (Odoo ou autre).
 */
export function attendeeToContactDraft(attendee: GenericAttendee): ContactDraft {
  const contact = readContact(attendee);
  const displayName = fullName(contact) || attendee.name;
  const base = emptyContactDraft('activity');
  return {
    ...base,
    displayName,
    firstName: contact.firstName,
    lastName: contact.lastName,
    pronouns: contact.pronouns || '',
    phone: contact.phone ? formatPhoneLive(contact.phone) : '',
    email: contact.email || attendee.email || '',
    postalCode: contact.postalCode || '',
    wantsToVolunteer: Boolean(contact.wantsToVolunteer),
    roles: contact.volunteer?.roles ? [...contact.volunteer.roles] : [],
    techSkills: contact.volunteer?.techSkills ? [...contact.volunteer.techSkills] : [],
    hasVehicle: Boolean(contact.volunteer?.hasVehicle),
    tshirtSize: contact.volunteer?.tshirtSize || '',
    dietaryRestrictions: contact.volunteer?.dietaryRestrictions || '',
    birthDay: contact.volunteer?.birthDay ? String(contact.volunteer.birthDay) : '',
    birthMonth: contact.volunteer?.birthMonth ? String(contact.volunteer.birthMonth) : '',
    consentActivity: Boolean(contact.consent?.activity),
    consentVolunteer: Boolean(contact.consent?.volunteer),
    consentNewsletter: Boolean(contact.consent?.newsletter)
  };
}

export default function PreRegisteredPicker({
  attendees,
  selectedAttendeeId,
  onSelect,
  onClear
}: PreRegisteredPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  // Exclure les sondages bénévoles purs, les billets Bénévole et les inscriptions annulées
  const eligible = useMemo(
    () =>
      attendees.filter(
        (a) =>
          a.extraData?.source !== 'sondage_benevole' &&
          a.extraData?.odooStatus !== 'Annulé' &&
          a.extraData?.odooTicketName !== 'Bénévole'
      ),
    [attendees]
  );

  const selectedAttendee = useMemo(
    () => eligible.find((a) => a.id === selectedAttendeeId) || null,
    [eligible, selectedAttendeeId]
  );

  const waitingCount = useMemo(
    () => eligible.filter((a) => !a.presenceConfirmed).length,
    [eligible]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? eligible.filter((a) => {
          const c = readContact(a);
          return (
            a.name.toLowerCase().includes(q) ||
            (c.email || a.email || '').toLowerCase().includes(q) ||
            (c.phone || '').includes(q.replace(/\D/g, ''))
          );
        })
      : eligible;
    // En attente d'arrivée d'abord, puis déjà pointés présents
    return [...list].sort((a, b) => {
      if (a.presenceConfirmed !== b.presenceConfirmed) return a.presenceConfirmed ? 1 : -1;
      return a.name.localeCompare(b.name, 'fr-CA');
    });
  }, [eligible, query]);

  if (eligible.length === 0) return null;

  return (
    <>
      <div
        data-testid="preregistered-banner"
        className="shrink-0 px-3 py-2 rounded-xl bg-app-surface-subtle border border-app-card-border flex flex-wrap items-center justify-between gap-2"
      >
        {selectedAttendee ? (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <UserCheck size={15} className="text-app-primary-ink shrink-0" aria-hidden="true" />
              <span className="text-xs font-bold text-app-text break-words">
                Préinscrit : {selectedAttendee.name}
              </span>
              <Badge tone="success">Coordonnées pré-remplies</Badge>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
                Changer
              </Button>
              <Button
                variant="subtle"
                size="sm"
                aria-label="Retirer le préinscrit sélectionné"
                onClick={onClear}
              >
                <X size={14} aria-hidden="true" />
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <Users size={15} className="text-app-primary-ink shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold text-app-text tabular-nums">
                Préinscrits Odoo : {waitingCount} attendu{waitingCount > 1 ? 's' : ''} / {eligible.length}
              </span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              data-testid="btn-open-preregistered-picker"
              onClick={() => setOpen(true)}
            >
              <Search size={13} className="text-app-primary-ink" aria-hidden="true" />
              <span>Choisir un préinscrit</span>
            </Button>
          </>
        )}
      </div>

      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        title={`Préinscrits (${waitingCount} attendu${waitingCount > 1 ? 's' : ''})`}
        icon={Users}
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          <div className="relative">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher par nom, courriel ou téléphone…"
              data-testid="input-search-preregistered"
              className={fieldInputClass}
              autoFocus
            />
          </div>

          <ScrollZone className="max-h-[55dvh] pr-1 space-y-1.5">
            {filtered.length === 0 ? (
              <p className="py-6 text-center text-xs text-app-text-muted">
                Aucun préinscrit trouvé pour cette recherche.
              </p>
            ) : (
              filtered.map((att) => {
                const c = readContact(att);
                const isSelected = att.id === selectedAttendeeId;
                return (
                  <button
                    key={att.id}
                    type="button"
                    data-testid={`preregistered-item-${att.id}`}
                    onClick={() => {
                      onSelect(att, attendeeToContactDraft(att));
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full min-h-12 px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer ${
                      isSelected
                        ? 'bg-app-primary-soft border-app-primary-soft-border'
                        : 'bg-app-surface-subtle border-app-card-border hover:border-app-primary-soft-border'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-bold text-app-text break-words">{att.name}</p>
                      <p className="text-micro text-app-text-muted break-words">
                        {[c.email || att.email, c.phone ? formatPhoneLive(c.phone) : '', c.postalCode]
                          .filter(Boolean)
                          .join(' • ') || 'Aucune coordonnée renseignée'}
                      </p>
                    </div>
                    {att.presenceConfirmed ? (
                      <Badge tone="success">
                        <CheckCircle2 size={12} aria-hidden="true" />
                        <span>Présent</span>
                      </Badge>
                    ) : (
                      <Badge tone="neutral">Attendu</Badge>
                    )}
                  </button>
                );
              })
            )}
          </ScrollZone>
        </div>
      </Modal>
    </>
  );
}
