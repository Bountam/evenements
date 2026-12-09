import type {
  PublicCapsuleContent,
  PublicCapsuleId,
  PublicCapsuleMetric,
  PublicMediaShowcaseConfig
} from '../types';

export const PUBLIC_CAPSULE_ORDER: PublicCapsuleId[] = [
  'capsule_economie_sociale',
  'capsule_economie_circulaire',
  'capsule_insertion',
  'capsule_techno_engage'
];

/**
 * Contenu par défaut des 4 capsules d'engagement pour l'Écran Public.
 * Tous les chiffres proviennent exclusivement du Rapport Annuel Insertech 2025-2026.
 */
export const DEFAULT_PUBLIC_CAPSULES: Record<PublicCapsuleId, PublicCapsuleContent> = {
  capsule_economie_sociale: {
    id: 'capsule_economie_sociale',
    adminLabel: 'Capsule économie sociale',
    badge: 'Économie sociale',
    highlight: '57 %',
    title: 'Une entreprise d’économie sociale depuis 1998',
    body: 'Plus de la moitié de nos revenus proviennent de nos ventes et sont réinvestis directement dans notre mission sociale et environnementale.',
    metrics: [
      { value: '100', label: 'ordinateurs donnés à Montréal-Nord' },
      { value: '2 159', label: 'personnes accompagnées en communauté' },
      { value: '84 %', label: 'ventes en produits reconditionnés' }
    ],
    footer: 'Chaque achat en boutique soutient directement la solidarité numérique.',
    tone: 'accent',
    enabled: true
  },
  capsule_economie_circulaire: {
    id: 'capsule_economie_circulaire',
    adminLabel: 'Capsule économie circulaire',
    badge: 'Économie circulaire',
    highlight: '160 tonnes',
    title: 'Prolonger la vie de vos appareils, c’est concret',
    body: 'Réparer ou choisir un ordinateur reconditionné détourne directement les déchets électroniques de l’enfouissement.',
    metrics: [
      { value: '28 582', label: 'appareils traités écologiquement' },
      { value: '9 250', label: 'reconditionnés vendus' },
      { value: '77 %', label: 'portables d’entreprises réemployés' }
    ],
    footer: 'Le meilleur appareil pour la planète est celui qui existe déjà.',
    tone: 'primary',
    enabled: true
  },
  capsule_insertion: {
    id: 'capsule_insertion',
    adminLabel: 'Capsule insertion',
    badge: 'Insertion',
    highlight: '69 jeunes',
    title: 'Un parcours de 6 mois vers l’emploi en TI',
    body: 'Insertech accompagne de jeunes adultes en formation pratique sur de vrais ordinateurs pour bâtir leur avenir professionnel.',
    metrics: [
      { value: '54', label: 'parcours complétés en 2025-2026' },
      { value: '31', label: 'personnes intégrées en emploi' },
      { value: '45', label: 'entreprises partenaires en récupération' }
    ],
    footer: 'Derrière chaque ordinateur reconditionné, il y a un tremplin vers l’emploi.',
    tone: 'accent',
    enabled: true
  },
  capsule_techno_engage: {
    id: 'capsule_techno_engage',
    adminLabel: 'Capsule techno engagé',
    badge: 'Techno engagé',
    highlight: '4 000+',
    title: 'Apprendre à réparer ensemble, partout au Québec',
    body: 'Cliniques technos gratuites, ateliers citoyens et Semaine du Numérique Responsable mobilisent la communauté.',
    metrics: [
      { value: '35', label: 'cliniques technos individuelles gratuites' },
      { value: '588', label: 'participants Semaine Numérique Responsable' },
      { value: '3 380 kg', label: 'CO₂e évités à la boutique Angus' }
    ],
    footer: 'Envie de partager vos savoirs techniques ? Devenez bénévole chez Insertech.',
    tone: 'primary',
    enabled: true
  }
};

/**
 * Fusionne les textes par défaut avec les personnalisations enregistrées par l'administrateur.
 */
export function resolvePublicCapsules(config?: PublicMediaShowcaseConfig | null): PublicCapsuleContent[] {
  const overrides = config?.capsules;
  const legacyHideAll = overrides === undefined && config?.showAwareness === false;

  return PUBLIC_CAPSULE_ORDER.map((id) => {
    const base = DEFAULT_PUBLIC_CAPSULES[id];
    const custom = overrides?.[id];
    const metrics: [PublicCapsuleMetric, PublicCapsuleMetric, PublicCapsuleMetric] = [
      {
        value: custom?.metrics?.[0]?.value?.trim() || base.metrics[0].value,
        label: custom?.metrics?.[0]?.label?.trim() || base.metrics[0].label
      },
      {
        value: custom?.metrics?.[1]?.value?.trim() || base.metrics[1].value,
        label: custom?.metrics?.[1]?.label?.trim() || base.metrics[1].label
      },
      {
        value: custom?.metrics?.[2]?.value?.trim() || base.metrics[2].value,
        label: custom?.metrics?.[2]?.label?.trim() || base.metrics[2].label
      }
    ];

    return {
      ...base,
      badge: custom?.badge?.trim() || base.badge,
      highlight: custom?.highlight?.trim() || base.highlight,
      title: custom?.title?.trim() || base.title,
      body: custom?.body?.trim() || base.body,
      metrics,
      footer: custom?.footer?.trim() || base.footer,
      enabled: typeof custom?.enabled === 'boolean' ? custom.enabled : legacyHideAll ? false : base.enabled
    };
  });
}
