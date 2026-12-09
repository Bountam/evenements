import React, { useEffect, useState } from 'react';
import { PencilLine, RotateCcw } from 'lucide-react';
import type { PublicCapsuleContent, PublicCapsuleMetric } from '../../types';
import { DEFAULT_PUBLIC_CAPSULES } from '../../data/insertechImpactFacts';
import Button from './Button';
import Modal from './Modal';
import { fieldInputClass, fieldLabelClass } from './TextField';

interface PublicCapsuleEditorModalProps {
  capsule: PublicCapsuleContent | null;
  onClose: () => void;
  onSave: (updated: PublicCapsuleContent) => Promise<void> | void;
}

export default function PublicCapsuleEditorModal({
  capsule,
  onClose,
  onSave
}: PublicCapsuleEditorModalProps) {
  const [badge, setBadge] = useState('');
  const [highlight, setHighlight] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [metrics, setMetrics] = useState<[PublicCapsuleMetric, PublicCapsuleMetric, PublicCapsuleMetric]>([
    { value: '', label: '' },
    { value: '', label: '' },
    { value: '', label: '' }
  ]);
  const [footer, setFooter] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!capsule) return;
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

  if (!capsule) return null;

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
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(capsule)}
      onClose={onClose}
      title={capsule.adminLabel}
      icon={PencilLine}
      maxWidth="max-w-xl"
      footer={
        <div className="flex items-center justify-between gap-2 flex-wrap w-full">
          <Button type="button" variant="subtle" size="sm" onClick={handleResetDefaults}>
            <RotateCcw size={14} aria-hidden="true" />
            <span>Réinitialiser</span>
          </Button>
          <div className="flex items-center gap-2 ml-auto">
            <Button type="button" variant="ghost" size="md" onClick={onClose}>
              <span>Annuler</span>
            </Button>
            <Button type="submit" form="capsule-editor-form" variant="primary" size="md" disabled={saving}>
              <span>{saving ? 'Enregistrement...' : 'Enregistrer'}</span>
            </Button>
          </div>
        </div>
      }
    >
      <form id="capsule-editor-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="capsule-badge" className={fieldLabelClass}>
              Badge thématique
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
              Chiffre ou mot vedette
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
            Titre principal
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
            Texte descriptif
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
                  className={fieldInputClass}
                />
                <input
                  id={`capsule-metric-label-${idx}`}
                  type="text"
                  aria-label={`Libellé repère ${idx + 1}`}
                  value={metrics[idx].label}
                  onChange={(e) => handleMetricChange(idx, 'label', e.target.value)}
                  placeholder="Libellé"
                  className={fieldInputClass}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="capsule-footer" className={fieldLabelClass}>
            Message de pied de carte
          </label>
          <input
            id="capsule-footer"
            type="text"
            value={footer}
            onChange={(e) => setFooter(e.target.value)}
            className={fieldInputClass}
          />
        </div>
      </form>
    </Modal>
  );
}
