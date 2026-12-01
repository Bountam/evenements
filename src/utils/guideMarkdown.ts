import type {
  DeviceCategory,
  GuideCommand,
  GuideDiagramId,
  GuideStopCriteria,
  OfflineGuideStep,
  OfflineRepairGuide,
  RepairSymptomDomain
} from '../types';

const VALID_CATEGORIES: DeviceCategory[] = [
  'laptop',
  'pc_tour',
  'cellulaire',
  'tablette',
  'autre'
];

const VALID_DOMAINS: RepairSymptomDomain[] = [
  'alimentation',
  'batterie',
  'ecran',
  'lenteur_os',
  'surchauffe',
  'clavier_ports',
  'wifi',
  'linux'
];

const VALID_DIAGRAMS: GuideDiagramId[] = [
  'm2-keys',
  'ddr-notches',
  'atx-24pin',
  'zif-edp',
  'multimeter-rails'
];

export function guideToMarkdown(guide: Partial<OfflineRepairGuide>): string {
  const lines: string[] = [];
  lines.push(`# ${guide.title || 'Nouvelle fiche de réparation'}`);
  lines.push('');
  lines.push(`- Appareil : ${guide.device || 'Ordinateur portable'}`);
  lines.push(`- Difficulté : ${guide.difficulty || 'Intermédiaire'}`);
  lines.push(`- Durée : ${guide.timeRequired || '15 à 30 minutes'}`);
  lines.push(
    `- Catégories : ${(guide.categories && guide.categories.length > 0 ? guide.categories : ['laptop']).join(', ')}`
  );
  lines.push(
    `- Symptômes : ${(guide.symptomDomains && guide.symptomDomains.length > 0 ? guide.symptomDomains : ['alimentation']).join(', ')}`
  );
  if (guide.brands && guide.brands.length > 0) {
    lines.push(`- Marques : ${guide.brands.join(', ')}`);
  }
  lines.push(
    `- Mots-clés : ${(guide.keywords && guide.keywords.length > 0 ? guide.keywords : ['diagnostic', 'atelier']).join(', ')}`
  );
  lines.push(
    `- Outils : ${(guide.tools && guide.tools.length > 0 ? guide.tools : ['Tournevis de précision']).join(', ')}`
  );
  lines.push('');

  lines.push('## Introduction');
  lines.push(
    guide.introduction ||
      'Décrire en 2 phrases le symptôme observé et le premier contrôle visuel avant ouverture.'
  );
  lines.push('');

  const steps = guide.steps && guide.steps.length > 0 ? guide.steps : [];
  if (steps.length === 0) {
    lines.push('## Étape 1 : Contrôle visuel et alimentation');
    lines.push('> Attention : Débrancher le secteur et déconnecter la batterie avant toute manipulation interne.');
    lines.push('- Vérifier les témoins lumineux, câbles et ports.');
    lines.push('> Explication : Évite un court-circuit dès l’ouverture du châssis.');
    lines.push('');
  } else {
    steps.forEach((step, idx) => {
      lines.push(`## Étape ${idx + 1} : ${step.title || `Étape ${idx + 1}`}`);
      if (step.diagramId) {
        lines.push(`[schéma: ${step.diagramId}]`);
      }
      for (const line of step.lines || []) {
        if (line.bullet === 'icon_caution') {
          lines.push(`> Attention : ${line.text}`);
        } else {
          lines.push(`- ${line.text}`);
        }
      }
      if (step.detail) {
        lines.push(`> Explication : ${step.detail}`);
      }
      for (const cmd of step.commands || []) {
        const lang = cmd.os === 'windows' ? 'powershell' : cmd.os === 'mac' ? 'zsh' : 'bash';
        lines.push(`\`\`\`${lang}`);
        lines.push(cmd.command);
        lines.push('```');
        if (cmd.explanation) {
          lines.push(`> Commande (${cmd.os}) : ${cmd.explanation}`);
        }
      }
      lines.push('');
    });
  }

  if (guide.stopCriteria) {
    lines.push("## Critères d'arrêt");
    lines.push(`- Réparé : ${guide.stopCriteria.repare}`);
    lines.push(`- Pièce à commander : ${guide.stopCriteria.pieceACommander}`);
    lines.push(`- Boutique Insertech : ${guide.stopCriteria.boutiqueInsertech}`);
    lines.push(`- Irréparable : ${guide.stopCriteria.irreparable}`);
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

function splitCsv(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function markdownToGuide(
  markdown: string,
  base?: Partial<OfflineRepairGuide>
): OfflineRepairGuide {
  const rawLines = (markdown || '').replace(/\r\n/g, '\n').split('\n');

  let title = base?.title || 'Fiche d’atelier Insertech';
  let device = base?.device || 'Ordinateur';
  let difficulty = base?.difficulty || 'Intermédiaire';
  let timeRequired = base?.timeRequired || '15 à 30 minutes';
  let categories: DeviceCategory[] = base?.categories?.length ? [...base.categories] : ['laptop'];
  let symptomDomains: RepairSymptomDomain[] = base?.symptomDomains?.length
    ? [...base.symptomDomains]
    : ['lenteur_os'];
  let brands: string[] = base?.brands ? [...base.brands] : [];
  let keywords: string[] = base?.keywords ? [...base.keywords] : ['atelier'];
  let tools: string[] = base?.tools?.length ? [...base.tools] : ['Tournevis de précision'];

  const introLines: string[] = [];
  const steps: OfflineGuideStep[] = [];
  const stopCriteria: GuideStopCriteria = {
    repare: base?.stopCriteria?.repare || 'Fonctionnement vérifié après redémarrage.',
    pieceACommander: base?.stopCriteria?.pieceACommander || 'Composant défectueux identifié à commander.',
    boutiqueInsertech: base?.stopCriteria?.boutiqueInsertech || 'Proposer un remplacement ou appareil reconditionné.',
    irreparable: base?.stopCriteria?.irreparable || 'Carte mère hors service ou coût disproportionné.'
  };

  let section: 'header' | 'intro' | 'step' | 'stop' = 'header';
  let currentStep: OfflineGuideStep | null = null;
  let inCode = false;
  let codeLang = 'bash';
  let codeLines: string[] = [];

  const flushStep = () => {
    if (!currentStep) return;
    if (currentStep.lines.length === 0) {
      currentStep.lines.push({ text: currentStep.title, bullet: 'black', level: 0 });
    }
    steps.push(currentStep);
    currentStep = null;
  };

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();

    if (inCode) {
      if (trimmed.startsWith('```')) {
        inCode = false;
        const commandText = codeLines.join('\n').trim();
        if (currentStep && commandText) {
          const os: GuideCommand['os'] =
            codeLang.includes('ps') || codeLang.includes('win') || codeLang === 'cmd'
              ? 'windows'
              : codeLang.includes('mac') || codeLang === 'zsh'
                ? 'mac'
                : 'linux';
          const nextCmd: GuideCommand = {
            id: `md-cmd-${steps.length + 1}-${(currentStep.commands?.length || 0) + 1}`,
            os,
            label: `Commande ${os}`,
            command: commandText,
            explanation: 'Exécuter dans un terminal administrateur ou live.',
            risk: 'lecture'
          };
          currentStep.commands = [...(currentStep.commands || []), nextCmd];
        }
        codeLines = [];
      } else {
        codeLines.push(rawLine);
      }
      continue;
    }

    if (trimmed.startsWith('```') && section === 'step') {
      inCode = true;
      codeLang = trimmed.slice(3).trim().toLowerCase() || 'bash';
      codeLines = [];
      continue;
    }

    if (trimmed.startsWith('# ') && section === 'header') {
      const h1 = trimmed.slice(2).trim();
      if (h1) title = h1;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      flushStep();
      const heading = trimmed.slice(3).trim();
      const lower = heading.toLowerCase();
      if (lower.startsWith('intro') || lower.includes('résumé')) {
        section = 'intro';
      } else if (lower.includes('critère') || lower.includes('arret') || lower.includes('arrêt')) {
        section = 'stop';
      } else {
        section = 'step';
        const stepTitle = heading.replace(/^étape\s*\d+\s*[:.-]?\s*/i, '').trim() || heading;
        currentStep = {
          stepid: steps.length + 1,
          orderby: steps.length + 1,
          title: stepTitle,
          images: [],
          lines: []
        };
      }
      continue;
    }

    if (!trimmed) continue;

    if (section === 'header') {
      const match = trimmed.match(/^-?\s*([^:]+)\s*:\s*(.+)$/);
      if (match) {
        const key = match[1].trim().toLowerCase();
        const val = match[2].trim();
        if (key.includes('appareil')) device = val;
        else if (key.includes('difficult')) difficulty = val;
        else if (key.includes('dur')) timeRequired = val;
        else if (key.includes('cat')) {
          const parsed = splitCsv(val).filter((c): c is DeviceCategory =>
            VALID_CATEGORIES.includes(c as DeviceCategory)
          );
          if (parsed.length > 0) categories = parsed;
        } else if (key.includes('sympt')) {
          const parsed = splitCsv(val).filter((d): d is RepairSymptomDomain =>
            VALID_DOMAINS.includes(d as RepairSymptomDomain)
          );
          if (parsed.length > 0) symptomDomains = parsed;
        } else if (key.includes('marque')) brands = splitCsv(val);
        else if (key.includes('mot')) keywords = splitCsv(val);
        else if (key.includes('outil')) tools = splitCsv(val);
      }
      continue;
    }

    if (section === 'intro') {
      introLines.push(trimmed);
      continue;
    }

    if (section === 'step' && currentStep) {
      const diagramMatch = trimmed.match(/^\[sch[eé]ma\s*:\s*([a-z0-9-]+)\]$/i);
      if (diagramMatch && VALID_DIAGRAMS.includes(diagramMatch[1] as GuideDiagramId)) {
        currentStep.diagramId = diagramMatch[1] as GuideDiagramId;
        continue;
      }

      if (trimmed.startsWith('>')) {
        const body = trimmed.replace(/^>\s*/, '').trim();
        if (/^attention\s*:/i.test(body)) {
          currentStep.lines.push({
            text: body.replace(/^attention\s*:\s*/i, '').trim(),
            bullet: 'icon_caution',
            level: 0
          });
        } else if (/^explication\s*:/i.test(body)) {
          currentStep.detail = body.replace(/^explication\s*:\s*/i, '').trim();
        } else if (/^commande/i.test(body) && currentStep.commands && currentStep.commands.length > 0) {
          const lastCmd = currentStep.commands[currentStep.commands.length - 1];
          const exp = body.replace(/^commande[^:]*:\s*/i, '').trim();
          if (exp) lastCmd.explanation = exp;
        } else {
          currentStep.lines.push({ text: body, bullet: 'icon_note', level: 0 });
        }
        continue;
      }

      const bulletText = trimmed.replace(/^[-*]\s*/, '').trim();
      if (bulletText) {
        currentStep.lines.push({
          text: bulletText,
          bullet: 'black',
          level: 0
        });
      }
      continue;
    }

    if (section === 'stop') {
      const m = trimmed.match(/^-?\s*([^:]+)\s*:\s*(.+)$/);
      if (m) {
        const k = m[1].trim().toLowerCase();
        const v = m[2].trim();
        if (k.includes('répar') || k.includes('repar')) stopCriteria.repare = v;
        else if (k.includes('pièce') || k.includes('piece')) stopCriteria.pieceACommander = v;
        else if (k.includes('boutique')) stopCriteria.boutiqueInsertech = v;
        else if (k.includes('irrépar') || k.includes('irrepar')) stopCriteria.irreparable = v;
      }
    }
  }

  flushStep();

  if (steps.length === 0) {
    steps.push({
      stepid: 1,
      orderby: 1,
      title: 'Vérification initiale',
      images: [],
      lines: [
        {
          text: 'Débrancher le secteur avant toute ouverture.',
          bullet: 'icon_caution',
          level: 0
        },
        {
          text: 'Exécuter les contrôles décrits sur la fiche.',
          bullet: 'black',
          level: 0
        }
      ]
    });
  }

  return {
    id: base?.id || `custom-${Date.now().toString(36)}`,
    source: base?.source || 'custom',
    lang: 'fr',
    title,
    device,
    brands,
    models: base?.models || [],
    categories,
    symptomDomains,
    keywords,
    difficulty,
    timeRequired,
    introduction:
      introLines.join(' ') ||
      'Fiche créée par l’équipe Insertech pour guider rapidement la réparation sur table.',
    tools,
    parts: base?.parts || [],
    steps,
    stopCriteria,
    updatedAt: Date.now(),
    reluPar: base?.reluPar ?? 'Atelier Insertech'
  };
}
