import React, { useEffect, useState } from 'react';
import { PencilLine, RotateCcw } from 'lucide-react';
import type { PublicCapsuleContent, PublicCapsuleMetric } from '../../types';
import { DEFAULT_PUBLIC_CAPSULES } from '../../data/insertechImpactFacts';
import Button from './Button';
import Modal from './Modal';
import { fieldInputClass, fieldLabelClass } from './TextField';

export interface PublicCapsuleEditorFormProps {
  capsule: PublicCapsuleContent;
  onCancel: () => void;
  onSave: (updated: PublicCapsuleContent) => Promise<void> | void;
}

export function PublicCapsuleEditorForm({
  capsule,
  onCancel,
  onSave
}: PublicCapsuleEditorFormProps) {
  const [badge, setBadge] = useState(capsule.badge);
  const [highlight, setHighlight] = useState(capsule.highlight);
  const [title, setTitle] = useState(capsule.title);
  const [body, setBody] = useState(capsule.body);
  const [metrics, setMetrics] = useState<[PublicCapsuleMetric, PublicCapsuleMetric, PublicCapsuleMetric]>([
    { ...capsule.metrics[0] },
    { ...capsule.metrics[1] },
    { ...capsule.metrics[2] }
  ]);
  const [footer, setFooter] = useState(capsule.footer);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBadge(capsule.badge);
    setHighlight(capsule.highlight);
    setTitle(capsule.title);
    setBody(capsule.body);
    setMetrics([
      { ...capsule.metrics[0] },
      { ...capsule.metrics[1] },
      { ...capsule.metrics[2] }
    ]);
    setFooter(capsule.footer);
  }, [capsule]);

  const base = DEFAULT_PUBLIC_CAPSULES[capsule.id];

  const handleResetDefaults = () => {
    setBadge(base.badge);
    setHighlight(base.highlight);
    setTitle(base.title);
    setBody(base.body);
    setMetrics([
      { ...base.metrics[0] },
      { ...base.metrics[1] },
      { ...base.metrics[2] }
    ]);
    setFooter(base.footer);
  };

  const handleMetricChange = (idx: 0 | 1 | 2, key: 'value' | 'label', next: string) => {
    setMetrics((prev) => {
      const clone: [PublicCapsuleMetric, PublicCapsuleMetric, PublicCapsuleMetric] = [
        { ...prev[0] },
        { ...prev[1] },
        { ...prev[2] }
      ];
      clone[idx] = { ...clone[idx], [key]: next };
      return clone;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        ...capsule,
        badge: badge.trim() || base.badge,
        highlight: highlight.trim() || base.highlight,
        title: title.trim() || base.title,
        body: body.trim() || base.body,
        metrics: [
          {
            value: metrics[0].value.trim() || base.metrics[0].value,
            label: metrics[0].label.trim() || base.metrics[0].label
          },
          {
            value: metrics[1].value.trim() || base.metrics[1].value,
            label: metrics[1].label.trim() || base.metrics[1].label
          },
          {
            value: metrics[2].value.trim() || base.metrics[2].value,
            label: metrics[2].label.trim() || base.metrics[2].label
          }
        ],
        footer: footer.trim() || base.footer
      });
      onCancel();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="@container space-y-3">
      <div className="grid grid-cols-1 @sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label htmlFor="capsule-badge" className={fieldLabelClass}>
            Badge
          </label>
          <input
            id="capsule-badge"
            type="text"
            value={badge}
            onChange={(e) => setBadge(e.target.value)}
            className={fieldInputClass}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="capsule-highlight" className={fieldLabelClass}>
            Chiffre vedette
          </label>
          <input
            id="capsule-highlight"
            type="text"
            value={highlight}
            onChange={(e) => setHighlight(e.target.value)}
            className={fieldInputClass}
          />
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="capsule-title" className={fieldLabelClass}>
          Titre
        </label>
        <input
          id="capsule-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={fieldInputClass}
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="capsule-body" className={fieldLabelClass}>
          Texte
        </label>
        <textarea
          id="capsule-body"
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className={`${fieldInputClass} min-h-20`}
        />
      </div>

      <div className="space-y-2">
        <span className={fieldLabelClass}>3 repères chiffrés</span>
        <div className="grid grid-cols-1 @sm:grid-cols-3 gap-2">
          {([0, 1, 2] as const).map((idx) => (
            <div
              key={idx}
              className="p-2.5 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-1.5"
            >
              <input
                id={`capsule-metric-value-${idx}`}
                type="text"
                aria-label={`Chiffre repère ${idx + 1}`}
                value={metrics[idx].value}
                onChange={(e) => handleMetricChange(idx, 'value', e.target.value)}
                placeholder="Chiffre"
                className={`${fieldInputClass} rounded-lg`}
              />
              <input
                id={`capsule-metric-label-${idx}`}
                type="text"
                aria-label={`Libellé repère ${idx + 1}`}
                value={metrics[idx].label}
                onChange={(e) => handleMetricChange(idx, 'label', e.target.value)}
                placeholder="Libellé"
                className={`${fieldInputClass} rounded-lg`}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="capsule-footer" className={fieldLabelClass}>
          Pied de carte
        </label>
        <input
          id="capsule-footer"
          type="text"
          value={footer}
          onChange={(e) => setFooter(e.target.value)}
          className={fieldInputClass}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-app-card-border">
        <Button type="button" variant="subtle" size="sm" onClick={handleResetDefaults}>
          <RotateCcw size={14} aria-hidden="true" />
          <span>Réinitialiser</span>
        </Button>
        <div className="flex items-center gap-2 ml-auto">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            <span>Annuler</span>
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={saving}>
            <span>{saving ? 'Enregistrement…' : 'Enregistrer'}</span>
          </Button>
        </div>
      </div>
    </form>
  );
}

export interface PublicCapsuleEditorModalProps {
  capsule: PublicCapsuleContent | null;
  onClose: () => void;
  onSave: (updated: PublicCapsuleContent) => Promise<void> | void;
}

export default function PublicCapsuleEditorModal({
  capsule,
  onClose,
  onSave
}: PublicCapsuleEditorModalProps) {
  if (!capsule) return null;

  return (
    <Modal
      isOpen={Boolean(capsule)}
      onClose={onClose}
      title={capsule.adminLabel}
      icon={PencilLine}
      maxWidth="max-w-xl"
    >
      <PublicCapsuleEditorForm capsule={capsule} onCancel={onClose} onSave={onSave} />
    </Modal>
  );
}
