import React, { useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import type { GuideDiagramId } from '../../../types';
import Badge from '../../shared/Badge';
import Button from '../../shared/Button';
import Card from '../../shared/Card';

interface DiagramMeta {
  title: string;
  subtitle: string;
  legend: string;
}

const DIAGRAM_META: Record<GuideDiagramId, DiagramMeta> = {
  'm2-keys': {
    title: 'Clés M.2 : SATA (B+M) vs NVMe (M)',
    subtitle: 'Vérifier les encoches et la longueur (2242 / 2280) avant d’insérer.',
    legend: 'Clé B+M (2 encoches) : compatible SATA ou PCIe x2. Clé M (1 encoche à droite) : NVMe PCIe x4 uniquement.'
  },
  'ddr-notches': {
    title: 'Encoches mémoire vive (DDR3 / DDR3L / DDR4 / DDR5)',
    subtitle: 'Ne jamais forcer une barrette : l’encoche sert de détrompeur.',
    legend: 'DDR3 (1,5 V) et DDR3L (1,35 V) partagent la même encoche : lire l’étiquette PC3 vs PC3L.'
  },
  'atx-24pin': {
    title: 'Connecteur ATX 24 broches & tensions nominales',
    subtitle: 'Test trombone hors carte mère : relier PS_ON (vert, #16) à la masse (noir).',
    legend: 'Tolérances ATX : +12 V (11,4–12,6 V), +5 V (4,75–5,25 V), +3,3 V (3,14–3,46 V).'
  },
  'zif-edp': {
    title: 'Connecteurs de nappe ZIF et câble vidéo eDP',
    subtitle: 'Couper impérativement la batterie avant de manipuler une nappe.',
    legend: 'ZIF à volet : relever à 90° sans forcer. Tiroir coulissant : tirer de 2 mm de chaque côté.'
  },
  'multimeter-rails': {
    title: 'Mesures rapides au multimètre (DC 20 V)',
    subtitle: 'Vérifier le chargeur et la pile CMOS CR2032 avant d’ouvrir.',
    legend: 'Chargeur portable : 19–20 V stables en continu. Pile CR2032 : >= 2,8 V OK, < 2,5 V à remplacer.'
  }
};

function DiagramSvg({ id, large = false }: { id: GuideDiagramId; large?: boolean }) {
  const heightCls = large ? 'w-full max-h-[60dvh]' : 'w-full h-44 sm:h-48';

  if (id === 'm2-keys') {
    return (
      <svg viewBox="0 0 560 200" className={heightCls} role="img" aria-label={DIAGRAM_META[id].title}>
        {/* M.2 NVMe (Clé M) */}
        <g>
          <text x="16" y="24" className="fill-app-text font-sans text-xs font-bold">
            M.2 NVMe — Clé M (1 encoche à droite)
          </text>
          <rect x="16" y="34" width="380" height="54" rx="6" className="fill-app-surface-subtle stroke-app-card-border" strokeWidth="2" />
          {/* Trou vis demi-lune à gauche */}
          <circle cx="16" cy="61" r="6" className="fill-app-card stroke-app-card-border" strokeWidth="2" />
          {/* Étiquette longueur */}
          <line x1="20" y1="44" x2="390" y2="44" className="stroke-app-text-muted" strokeDasharray="4 3" />
          <text x="150" y="59" className="fill-app-text-muted font-mono text-xs">
            2280 (22 x 80 mm) / 2242 (42 mm)
          </text>
          {/* Connecteur doré avec 1 encoche M */}
          <rect x="366" y="38" width="28" height="26" rx="2" className="fill-warning/30 stroke-warning" strokeWidth="1.5" />
          <rect x="366" y="64" width="28" height="7" className="fill-app-bg" />
          <rect x="366" y="71" width="28" height="13" rx="2" className="fill-warning/30 stroke-warning" strokeWidth="1.5" />
          <text x="404" y="66" className="fill-app-primary-ink font-sans text-xs font-bold">
            Encoche M (PCIe NVMe)
          </text>
        </g>

        {/* M.2 SATA (Clé B+M) */}
        <g>
          <text x="16" y="118" className="fill-app-text font-sans text-xs font-bold">
            M.2 SATA — Clé B+M (2 encoches)
          </text>
          <rect x="16" y="128" width="380" height="54" rx="6" className="fill-app-surface-subtle stroke-app-card-border" strokeWidth="2" />
          <circle cx="16" cy="155" r="6" className="fill-app-card stroke-app-card-border" strokeWidth="2" />
          <text x="120" y="159" className="fill-app-text-muted font-mono text-xs">
            SATA III (6 Gb/s) — incompatible port NVMe seul
          </text>
          <rect x="366" y="132" width="28" height="12" rx="2" className="fill-info/30 stroke-info" strokeWidth="1.5" />
          <rect x="366" y="144" width="28" height="6" className="fill-app-bg" />
          <rect x="366" y="150" width="28" height="14" rx="2" className="fill-info/30 stroke-info" strokeWidth="1.5" />
          <rect x="366" y="164" width="28" height="6" className="fill-app-bg" />
          <rect x="366" y="170" width="28" height="9" rx="2" className="fill-info/30 stroke-info" strokeWidth="1.5" />
          <text x="404" y="160" className="fill-info font-sans text-xs font-bold">
            2 encoches B + M
          </text>
        </g>
      </svg>
    );
  }

  if (id === 'ddr-notches') {
    return (
      <svg viewBox="0 0 560 210" className={heightCls} role="img" aria-label={DIAGRAM_META[id].title}>
        {[
          { y: 18, label: 'DDR3 / DDR3L (204 broches SO-DIMM)', sub: 'DDR3 = 1,5 V · DDR3L = 1,35 V (PC3L)', notchX: 190, colorCls: 'fill-info/25 stroke-info' },
          { y: 82, label: 'DDR4 (260 broches SO-DIMM · 1,2 V)', sub: 'Encoche décalée vers la droite', notchX: 255, colorCls: 'fill-app-primary-soft stroke-app-primary-ink' },
          { y: 146, label: 'DDR5 (262 broches SO-DIMM · 1,1 V)', sub: 'Encoche quasi centrée + PMIC sur barrette', notchX: 222, colorCls: 'fill-warning/25 stroke-warning' }
        ].map((row) => (
          <g key={row.label} transform={`translate(16, ${row.y})`}>
            <text x="0" y="12" className="fill-app-text font-sans text-xs font-bold">
              {row.label}
            </text>
            <text x="295" y="12" className="fill-app-text-muted font-sans text-micro">
              {row.sub}
            </text>
            <rect x="0" y="20" width={row.notchX} height="28" rx="3" className={row.colorCls} strokeWidth="1.5" />
            <rect x={row.notchX + 12} y="20" width={360 - row.notchX - 12} height="28" rx="3" className={row.colorCls} strokeWidth="1.5" />
            <path d={`M ${row.notchX} 48 L ${row.notchX + 6} 36 L ${row.notchX + 12} 48 Z`} className="fill-danger" />
          </g>
        ))}
      </svg>
    );
  }

  if (id === 'atx-24pin') {
    return (
      <svg viewBox="0 0 560 215" className={heightCls} role="img" aria-label={DIAGRAM_META[id].title}>
        {/* Loquet en haut */}
        <rect x="148" y="14" width="84" height="10" rx="3" className="fill-app-surface-subtle stroke-app-card-border" strokeWidth="1.5" />
        <text x="190" y="10" textAnchor="middle" className="fill-app-text-muted font-sans text-micro font-bold">
          Loquet de verrouillage (vue côté fils / broches)
        </text>
        <rect x="30" y="24" width="320" height="68" rx="8" className="fill-app-surface-subtle stroke-app-card-border" strokeWidth="2" />
        {Array.from({ length: 12 }).map((_, col) => {
          const x = 44 + col * 25;
          const isPsOn = col === 3; // Broche 16 (colonne 4 rangée haut côté loquet selon orientation classique)
          const isGnd = col === 4 || col === 2;
          return (
            <g key={col}>
              <rect
                x={x}
                y="34"
                width="16"
                height="18"
                rx="3"
                className={
                  isPsOn
                    ? 'fill-success stroke-success'
                    : isGnd
                      ? 'fill-app-text stroke-app-text'
                      : 'fill-app-card stroke-app-card-border'
                }
                strokeWidth="1.5"
              />
              <rect
                x={x}
                y="62"
                width="16"
                height="18"
                rx="3"
                className="fill-app-card stroke-app-card-border"
                strokeWidth="1.5"
              />
            </g>
          );
        })}
        {/* Pont trombone */}
        <path d="M 127 34 C 127 18, 152 18, 152 34" fill="none" className="stroke-app-primary-ink" strokeWidth="3.5" strokeLinecap="round" />
        <text x="140" y="110" textAnchor="middle" className="fill-app-primary-ink font-sans text-xs font-bold">
          Trombone : PS_ON (Vert) ↔ COM / GND (Noir)
        </text>

        {/* Tableau tensions */}
        <g transform="translate(366, 24)">
          <rect x="0" y="0" width="178" height="164" rx="10" className="fill-app-card stroke-app-card-border" strokeWidth="1.5" />
          <text x="12" y="22" className="fill-app-text font-sans text-xs font-bold">
            Tensions ATX (±5 %)
          </text>
          <text x="12" y="48" className="fill-warning font-mono text-xs font-bold">
            Jaune (+12 V) : 11,4–12,6 V
          </text>
          <text x="12" y="72" className="fill-danger font-mono text-xs font-bold">
            Rouge (+5 V) : 4,75–5,25 V
          </text>
          <text x="12" y="96" className="fill-info font-mono text-xs font-bold">
            Orange (+3,3 V) : 3,14–3,46 V
          </text>
          <text x="12" y="122" className="fill-accent font-mono text-xs font-bold">
            Violet (5VSB) : 4,75–5,25 V
          </text>
          <text x="12" y="148" className="fill-app-text-muted font-sans text-micro">
            Sonde noire sur fil noir (COM)
          </text>
        </g>

        <text x="30" y="145" className="fill-danger font-sans text-xs font-bold">
          Sécurité : débrancher tous les câbles de la carte mère
        </text>
        <text x="30" y="164" className="fill-app-text-muted font-sans text-xs">
          et des disques avant le test trombone. Ne jamais ouvrir le bloc PSU.
        </text>
      </svg>
    );
  }

  if (id === 'zif-edp') {
    return (
      <svg viewBox="0 0 560 200" className={heightCls} role="img" aria-label={DIAGRAM_META[id].title}>
        {/* ZIF volet */}
        <g transform="translate(16, 16)">
          <rect x="0" y="0" width="250" height="168" rx="10" className="fill-app-surface-subtle stroke-app-card-border" strokeWidth="1.5" />
          <text x="14" y="24" className="fill-app-text font-sans text-xs font-bold">
            1. Connecteur ZIF à volet (clavier / pavé)
          </text>
          <rect x="24" y="66" width="140" height="24" rx="3" className="fill-app-card stroke-app-card-border" strokeWidth="2" />
          {/* Volet relevé */}
          <path d="M 32 66 L 44 40 L 154 40 L 146 66 Z" className="fill-app-primary-soft stroke-app-primary-ink" strokeWidth="2" />
          <text x="94" y="56" textAnchor="middle" className="fill-app-primary-ink font-sans text-micro font-bold">
            Lever à 90° (fragile)
          </text>
          {/* Nappe */}
          <rect x="52" y="90" width="84" height="54" rx="2" className="fill-info/25 stroke-info" strokeWidth="1.5" />
          <line x1="54" y1="98" x2="134" y2="98" className="stroke-app-text" strokeWidth="2" strokeDasharray="3 2" />
          <text x="14" y="156" className="fill-app-text-muted font-sans text-micro">
            Enfoncer la nappe jusqu’à la ligne repère puis rabattre.
          </text>
        </g>

        {/* eDP écran */}
        <g transform="translate(284, 16)">
          <rect x="0" y="0" width="260" height="168" rx="10" className="fill-app-surface-subtle stroke-app-card-border" strokeWidth="1.5" />
          <text x="14" y="24" className="fill-app-text font-sans text-xs font-bold">
            2. Nappe vidéo eDP (30 ou 40 broches)
          </text>
          <rect x="20" y="50" width="220" height="26" rx="4" className="fill-danger/15 stroke-danger" strokeWidth="1.5" />
          <text x="130" y="67" textAnchor="middle" className="fill-danger font-sans text-xs font-bold">
            Batterie débranchée OBLIGATOIRE
          </text>
          <rect x="44" y="94" width="172" height="22" rx="3" className="fill-app-card stroke-app-card-border" strokeWidth="2" />
          <rect x="64" y="116" width="132" height="26" rx="3" className="fill-warning/25 stroke-warning" strokeWidth="1.5" />
          <text x="130" y="133" textAnchor="middle" className="fill-app-text font-sans text-micro font-bold">
            Tirer bien droit dans l’axe
          </text>
          <text x="14" y="156" className="fill-app-text-muted font-sans text-micro">
            Sinon risque de court-circuit sur le fusible rétroéclairage.
          </text>
        </g>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 560 200" className={heightCls} role="img" aria-label={DIAGRAM_META[id].title}>
      {/* Chargeur */}
      <g transform="translate(16, 16)">
        <rect x="0" y="0" width="256" height="168" rx="10" className="fill-app-surface-subtle stroke-app-card-border" strokeWidth="1.5" />
        <text x="14" y="24" className="fill-app-text font-sans text-xs font-bold">
          Chargeur PC (Multimètre sur V⎓ 20 V)
        </text>
        <circle cx="80" cy="86" r="32" className="fill-app-card stroke-app-text" strokeWidth="4" />
        <circle cx="80" cy="86" r="10" className="fill-danger/30 stroke-danger" strokeWidth="2.5" />
        <text x="128" y="76" className="fill-danger font-sans text-xs font-bold">
          Sonde rouge (+) au centre
        </text>
        <text x="128" y="98" className="fill-app-text font-sans text-xs font-bold">
          Sonde noire (-) à l’extérieur
        </text>
        <text x="14" y="148" className="fill-success font-mono text-xs font-bold">
          Attendu : 19,0 – 20,5 V stables (±0,5 V)
        </text>
      </g>

      {/* Pile CR2032 */}
      <g transform="translate(288, 16)">
        <rect x="0" y="0" width="256" height="168" rx="10" className="fill-app-surface-subtle stroke-app-card-border" strokeWidth="1.5" />
        <text x="14" y="24" className="fill-app-text font-sans text-xs font-bold">
          Pile CMOS CR2032 (3 V lithium)
        </text>
        <circle cx="72" cy="86" r="32" className="fill-app-card stroke-app-card-border" strokeWidth="3" />
        <text x="72" y="92" textAnchor="middle" className="fill-app-text font-display text-lg font-bold">
          +
        </text>
        <text x="118" y="72" className="fill-success font-mono text-xs font-bold">
          2,8 – 3,3 V : Bonne
        </text>
        <text x="118" y="94" className="fill-warning font-mono text-xs font-bold">
          2,5 – 2,7 V : Faible
        </text>
        <text x="118" y="116" className="fill-danger font-mono text-xs font-bold">
          &lt; 2,5 V : À remplacer
        </text>
        <text x="14" y="148" className="fill-app-text-muted font-sans text-micro">
          Ne jamais pincer avec un outil métallique.
        </text>
      </g>
    </svg>
  );
}

export default function RepairDiagrams({ id }: { id: GuideDiagramId }) {
  const [expanded, setExpanded] = useState(false);
  const meta = DIAGRAM_META[id];
  if (!meta) return null;

  return (
    <>
      <Card variant="subtle" padding="sm" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Badge tone="info">Schéma repère</Badge>
              <span className="text-xs font-semibold text-app-text truncate">{meta.title}</span>
            </div>
            <p className="text-xs text-app-text-muted mt-0.5">{meta.subtitle}</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setExpanded(true)}
            aria-label={`Agrandir le schéma : ${meta.title}`}
          >
            <Maximize2 size={14} aria-hidden="true" />
            <span>Agrandir</span>
          </Button>
        </div>

        <div className="rounded-xl bg-app-card border border-app-card-border p-2">
          <DiagramSvg id={id} />
        </div>

        <p className="text-xs text-app-text-muted">{meta.legend}</p>
      </Card>

      {expanded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={meta.title}
          onClick={() => setExpanded(false)}
          className="fixed inset-0 z-50 bg-app-bg/95 p-4 flex flex-col items-center justify-center gap-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl bg-app-card border border-app-card-border rounded-2xl p-4 sm:p-6 shadow-2xl space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-base sm:text-lg font-bold text-app-text">{meta.title}</h3>
                <p className="text-xs sm:text-sm text-app-text-muted">{meta.subtitle}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setExpanded(false)}>
                <X size={15} aria-hidden="true" />
                <span>Fermer</span>
              </Button>
            </div>
            <div className="rounded-xl bg-app-surface-subtle border border-app-card-border p-3">
              <DiagramSvg id={id} large />
            </div>
            <p className="text-xs sm:text-sm text-app-text">{meta.legend}</p>
          </div>
        </div>
      )}
    </>
  );
}
