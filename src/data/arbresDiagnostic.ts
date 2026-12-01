import type {
  DeviceCategory,
  FollowUpType,
  RepairTicket,
  TicketStatus,
  TriageDetails
} from '../types';

function normalizeDiag(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export interface DiagnosticChoice {
  id: string;
  label: string;
  hint?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
  nextNodeId?: string;
  jumpToTreeId?: string;
  jumpNodeId?: string;
}

export interface DiagnosticReportPreset {
  status?: TicketStatus;
  actions?: string[];
  followUpType?: FollowUpType;
  followUpPart?: string;
  summary?: string;
}

export type DiagnosticDecisionNode =
  | {
      type: 'question';
      id: string;
      prompt: string;
      falcTip: string;
      choices: DiagnosticChoice[];
    }
  | {
      type: 'leaf';
      id: string;
      cause: string;
      action: string;
      safetyWarning: string;
      quickCheckId?: string;
      guideKeyword?: string;
      recommendedGuideIds?: string[];
      recommendedTool?: {
        tab: 'bios' | 'commands' | 'errors';
        query?: string;
      };
      nextTreeBridge?: {
        treeId: string;
        label: string;
      };
      reportPreset?: DiagnosticReportPreset;
    };

export interface DiagnosticChecklistStep {
  id: string;
  title: string;
  detail: string;
  safetyWarning?: string;
  guideKeyword?: string;
  recommendedGuideId?: string;
}

export interface DiagnosticDecisionTreeDef {
  id: string;
  mode: 'tree' | 'checklist';
  title: string;
  keywords: string[];
  categories: DeviceCategory[];
  startNodeId: string;
  nodes: Record<string, DiagnosticDecisionNode>;
  checklistSteps?: DiagnosticChecklistStep[];
  checklistSafetyBanner?: string;
  checklistGuideKeyword?: string;
  checklistGuideIds?: string[];
  checklistReportPreset?: DiagnosticReportPreset;
}

export const DIAGNOSTIC_DECISION_TREES: DiagnosticDecisionTreeDef[] = [
  // =========================================================================
  // 1. PORTABLE — Ne démarre pas / Alimentation
  // =========================================================================
  {
    id: 'laptop_power',
    mode: 'tree',
    title: 'Ne démarre pas',
    keywords: ['demarre', 'allume', 'power', 'aucun voyant', 'mort', 'alimentation', 'courant'],
    categories: ['laptop'],
    startNodeId: 'q_power_sign',
    nodes: {
      q_power_sign: {
        type: 'question',
        id: 'q_power_sign',
        prompt: 'Que se passe-t-il quand le chargeur est branché et qu’on appuie sur Power ?',
        falcTip: 'Regardez le voyant près de la prise de charge, le bouton Power et écoutez 5 secondes.',
        choices: [
          {
            id: 'c_dead',
            label: 'Aucun voyant, aucun bruit (appareil totalement inerte)',
            hint: 'Pas de LED de charge ni de ventilateur',
            tone: 'danger',
            nextNodeId: 'q_charger_test'
          },
          {
            id: 'c_led_only',
            label: 'Voyant de charge allumé, mais rien ne démarre (ou s’éteint aussitôt)',
            hint: 'LED allumée ou clignotante, pas de ventilateur',
            tone: 'warning',
            nextNodeId: 'q_power_reset_test'
          },
          {
            id: 'c_fans_no_image',
            label: 'Ventilateur ou clavier s’allume, mais l’écran reste noir',
            hint: 'L’appareil est alimenté : passer au diagnostic Affichage / RAM',
            tone: 'success',
            jumpToTreeId: 'pc_display',
            jumpNodeId: 'q_ext_monitor'
          },
          {
            id: 'c_unknown_power',
            label: 'Je ne sais pas / Aucun chargeur compatible sous la main',
            hint: 'Tester avec un bloc d’atelier ou mesurer au multimètre',
            nextNodeId: 'leaf_need_charger_test'
          }
        ]
      },
      q_charger_test: {
        type: 'question',
        id: 'q_charger_test',
        prompt: 'Le chargeur fournit-il bien sa tension nominale (19–20 V au multimètre) ou un autre chargeur d’atelier fonctionne-t-il ?',
        falcTip: 'Pour un port USB-C, utilisez un chargeur Power Delivery >= 45 W (un chargeur téléphone ne suffit pas).',
        choices: [
          {
            id: 'c_chg_bad',
            label: 'Non : 0 V ou faux contact sur le fil du chargeur',
            tone: 'danger',
            nextNodeId: 'leaf_bad_charger'
          },
          {
            id: 'c_chg_ok_flicker',
            label: 'Le voyant s’allume seulement quand on bouge la fiche dans la prise du PC',
            tone: 'warning',
            nextNodeId: 'leaf_dc_jack'
          },
          {
            id: 'c_chg_ok_dead',
            label: 'Chargeur sain (19–20 V OK), mais toujours aucun voyant sur le PC',
            nextNodeId: 'q_power_reset_test'
          },
          {
            id: 'c_chg_unknown',
            label: 'Je ne sais pas / Impossible de mesurer maintenant',
            nextNodeId: 'leaf_need_charger_test'
          }
        ]
      },
      q_power_reset_test: {
        type: 'question',
        id: 'q_power_reset_test',
        prompt: 'Après avoir débranché secteur + batterie et maintenu Power 20 s (reset EC), ou débranché la batterie interne, le PC réagit-il ?',
        falcTip: 'Sur ThinkPad/Acer, vérifiez aussi le petit trou Reset sous la coque. Inspectez d’abord qu’aucun port USB n’est cassé en court-circuit.',
        choices: [
          {
            id: 'c_boot_no_batt',
            label: 'Oui, il démarre sur secteur uniquement quand la batterie interne est débranchée',
            tone: 'success',
            nextNodeId: 'leaf_shorted_battery'
          },
          {
            id: 'c_cmos_blink',
            label: 'Il démarre ou clignote après réinitialisation mais n’affiche pas encore',
            tone: 'warning',
            nextNodeId: 'leaf_cmos_ram'
          },
          {
            id: 'c_still_dead',
            label: 'Non, aucune réaction même batterie interne et disque débranchés',
            tone: 'danger',
            nextNodeId: 'leaf_motherboard_power'
          },
          {
            id: 'c_reset_unknown',
            label: 'Je ne sais pas / Pas encore ouvert le capot',
            nextNodeId: 'leaf_power_reset'
          }
        ]
      },
      leaf_need_charger_test: {
        type: 'leaf',
        id: 'leaf_need_charger_test',
        cause: 'Chaîne d’alimentation externe à vérifier en priorité',
        action: 'Mesurer la tension du chargeur au multimètre (19–20 V) ou tester avec un bloc d’atelier de puissance équivalente (>= 45 W en USB-C PD).',
        safetyWarning: 'Ne jamais brancher un chargeur de tension supérieure ou avec câble dénudé.',
        quickCheckId: 'chk_power_outlet_charger',
        guideKeyword: 'dc jack',
        recommendedGuideIds: ['local-portable-prise-charge'],
        reportPreset: { actions: ['Test chargeur / connectique'] }
      },
      leaf_bad_charger: {
        type: 'leaf',
        id: 'leaf_bad_charger',
        cause: 'Bloc d’alimentation / chargeur du participant défectueux',
        action: 'Tester le portable avec un chargeur sain d’atelier et noter la tension/puissance (ex. 19 V 65 W) pour remplacement.',
        safetyWarning: 'Ne pas réparer un câble 120 V ou un chargeur abîmé au ruban adhésif.',
        quickCheckId: 'chk_power_outlet_charger',
        guideKeyword: 'power adapter',
        recommendedGuideIds: ['local-portable-prise-charge'],
        reportPreset: {
          status: 'semi_repare',
          actions: ['Test chargeur / connectique'],
          followUpType: 'piece_rechange',
          followUpPart: "Bloc d'alimentation / Chargeur",
          summary: 'Chargeur défectueux confirmé ; PC fonctionnel avec bloc sain.'
        }
      },
      leaf_dc_jack: {
        type: 'leaf',
        id: 'leaf_dc_jack',
        cause: 'Prise de charge (DC-in) ou port USB-C encrassé / desserré',
        action: 'Inspecter et nettoyer le port au cure-dent bois (hors tension), puis ouvrir pour vérifier si le faisceau DC-in est remplaçable.',
        safetyWarning: 'Couper la batterie avant de manipuler le connecteur DC-in sur carte mère.',
        quickCheckId: 'chk_batt_port_clean',
        guideKeyword: 'dc jack',
        recommendedGuideIds: ['local-portable-prise-charge'],
        reportPreset: {
          status: 'semi_repare',
          actions: ['Test chargeur / connectique'],
          followUpType: 'boutique_insertech',
          summary: 'Faux contact sur prise de charge interne.'
        }
      },
      leaf_shorted_battery: {
        type: 'leaf',
        id: 'leaf_shorted_battery',
        cause: 'Batterie interne en court-circuit ou bloquée bloquant le démarrage',
        action: 'Laisser la batterie débranchée si elle bloque le PC, vérifier si elle est gonflée et proposer une batterie neuve.',
        safetyWarning: 'Ne pas percer ni plier une batterie lithium ; isoler ses contacts si retirée.',
        quickCheckId: 'chk_power_drain_15s',
        guideKeyword: 'battery',
        recommendedGuideIds: ['local-portable-batterie-usure', 'local-portable-batterie-gonflee'],
        reportPreset: {
          status: 'repare',
          actions: ['Réinitialisation batterie / CMOS'],
          followUpType: 'piece_rechange',
          followUpPart: 'Batterie de remplacement',
          summary: 'Démarrage rétabli sur secteur après déconnexion batterie défectueuse.'
        }
      },
      leaf_power_reset: {
        type: 'leaf',
        id: 'leaf_power_reset',
        cause: 'Contrôleur électrique (EC) figé ou batterie interne à isoler',
        action: 'Ouvrir le capot, débrancher la nappe batterie, maintenir Power 20 s puis tester sur secteur seul.',
        safetyWarning: 'Toucher une partie métallique (ESD) et ne jamais toucher la carte mère avec batterie branchée.',
        quickCheckId: 'chk_power_drain_15s',
        guideKeyword: 'battery',
        recommendedGuideIds: ['local-portable-prise-charge', 'local-portable-pile-cmos'],
        reportPreset: { actions: ['Réinitialisation batterie / CMOS'] }
      },
      leaf_cmos_ram: {
        type: 'leaf',
        id: 'leaf_cmos_ram',
        cause: 'Pile CMOS vide ou barrette RAM mal enclenchée',
        action: 'Mesurer/remplacer la pile CR2032 et réinsérer les barrettes RAM une par une.',
        safetyWarning: 'Couper la batterie avant de toucher RAM ou pile CMOS.',
        quickCheckId: 'chk_power_ram_cmos',
        guideKeyword: 'cmos',
        recommendedGuideIds: ['local-portable-pile-cmos', 'local-portable-ram'],
        nextTreeBridge: { treeId: 'pc_display', label: 'Vérifier ensuite l’affichage' },
        reportPreset: {
          actions: ['Réinitialisation batterie / CMOS'],
          summary: 'Reset CMOS / vérification RAM effectués.'
        }
      },
      leaf_motherboard_power: {
        type: 'leaf',
        id: 'leaf_motherboard_power',
        cause: 'Court-circuit carte mère ou circuit d’alimentation (VRM / puce de charge)',
        action: 'Inspecter traces de liquide/composant brûlé et ports USB cassés ; sans anomalie simple, orienter vers atelier ou recyclage.',
        safetyWarning: 'Débrancher immédiatement si un composant chauffe anormalement au toucher.',
        quickCheckId: 'chk_gen_safety',
        guideKeyword: 'motherboard',
        recommendedGuideIds: ['local-portable-prise-charge', 'local-sauvetage-donnees'],
        reportPreset: {
          status: 'non_reparable',
          actions: ['Diagnostic partagé avec le visiteur'],
          followUpType: 'boutique_insertech',
          summary: 'Panne alimentation carte mère malgré chargeur sain et reset.'
        }
      }
    }
  },

  // =========================================================================
  // 2. PC TOUR — Ne démarre pas / Alimentation (zéro question batterie)
  // =========================================================================
  {
    id: 'desktop_power',
    mode: 'tree',
    title: 'Alimentation PC Tour',
    keywords: ['demarre', 'allume', 'power', 'alimentation', 'psu', 'tour', 'bips'],
    categories: ['pc_tour'],
    startNodeId: 'q_psu_external',
    nodes: {
      q_psu_external: {
        type: 'question',
        id: 'q_psu_external',
        prompt: 'Que se passe-t-il au branchement secteur et à l’appui sur le bouton de façade ?',
        falcTip: 'Vérifiez d’abord que l’interrupteur I/O à l’arrière du bloc d’alimentation est sur I.',
        choices: [
          {
            id: 'c_no_switch',
            label: 'Interrupteur sur 0 ou câble secteur douteux',
            nextNodeId: 'leaf_psu_cable'
          },
          {
            id: 'c_no_spin',
            label: 'Interrupteur sur I, mais aucun ventilateur ne tourne',
            tone: 'danger',
            nextNodeId: 'q_psu_paperclip'
          },
          {
            id: 'c_spin_beeps',
            label: 'Les ventilateurs tournent (avec ou sans bips/LED), mais pas d’image',
            tone: 'warning',
            nextNodeId: 'leaf_tower_no_post'
          },
          {
            id: 'c_boots_os_err',
            label: 'Le PC affiche le BIOS mais bloque au démarrage du système',
            tone: 'success',
            jumpToTreeId: 'pc_boot_disk',
            jumpNodeId: 'q_boot_symptom'
          }
        ]
      },
      q_psu_paperclip: {
        type: 'question',
        id: 'q_psu_paperclip',
        prompt: 'Que donne le test du bouton PWR_SW (au tournevis) ou le test trombone du bloc PSU débranché ?',
        falcTip: 'Toujours débrancher tous les câbles de la carte mère et des disques avant de faire le test trombone sur le connecteur 24 broches.',
        choices: [
          {
            id: 'c_pwr_sw_bad',
            label: 'Le PC démarre en reliant PWR_SW : le bouton du boîtier est HS',
            tone: 'success',
            nextNodeId: 'leaf_case_button'
          },
          {
            id: 'c_psu_dead',
            label: 'Le bloc PSU ne démarre pas au test trombone (ou tensions hors tolérance)',
            tone: 'danger',
            nextNodeId: 'leaf_psu_dead'
          },
          {
            id: 'c_psu_ok_board_dead',
            label: 'Le PSU démarre seul, mais coupe ou refuse dès qu’il est branché sur la carte mère',
            tone: 'danger',
            nextNodeId: 'leaf_tower_short'
          },
          {
            id: 'c_psu_unknown',
            label: 'Je ne sais pas / Pas de testeur ATX sous la main',
            nextNodeId: 'leaf_psu_test_guide'
          }
        ]
      },
      leaf_psu_cable: {
        type: 'leaf',
        id: 'leaf_psu_cable',
        cause: 'Interrupteur bloc PSU coupé ou cordon C13 défectueux',
        action: 'Basculer l’interrupteur sur I et tester avec un cordon secteur C13 d’atelier.',
        safetyWarning: 'Ne jamais ouvrir le boîtier d’un bloc d’alimentation (condensateurs haute tension).',
        quickCheckId: 'chk_tower_unplug_static',
        guideKeyword: 'power supply',
        recommendedGuideIds: ['local-tour-bloc-alimentation'],
        reportPreset: { status: 'repare', actions: ['Test chargeur / connectique'] }
      },
      leaf_case_button: {
        type: 'leaf',
        id: 'leaf_case_button',
        cause: 'Bouton Power du boîtier ou câble PWR_SW coupé',
        action: 'Vérifier le branchement sur le header F_PANEL ou relier provisoirement le bouton RESET SW sur PWR_SW.',
        safetyWarning: 'Débrancher le secteur avant de déplacer les connecteurs F_PANEL.',
        quickCheckId: 'chk_tower_cables_ram',
        guideKeyword: 'power supply',
        recommendedGuideIds: ['local-tour-bloc-alimentation'],
        reportPreset: { status: 'repare', actions: ['Test chargeur / connectique'], summary: 'Bouton façade réaffecté / reconnecté.' }
      },
      leaf_psu_dead: {
        type: 'leaf',
        id: 'leaf_psu_dead',
        cause: 'Bloc d’alimentation (PSU) hors service',
        action: 'Tester avec un bloc ATX sain d’atelier (vérifier si format ATX standard ou propriétaire Dell/HP) et remplacer le bloc.',
        safetyWarning: 'Ne JAMAIS réutiliser des câbles modulaires d’une autre marque de bloc PSU.',
        quickCheckId: 'chk_tower_cables_ram',
        guideKeyword: 'power supply',
        recommendedGuideIds: ['local-tour-bloc-alimentation'],
        reportPreset: {
          status: 'semi_repare',
          actions: ['Test chargeur / connectique'],
          followUpType: 'piece_rechange',
          followUpPart: "Bloc d'alimentation / Chargeur",
          summary: 'Bloc PSU ATX défectueux confirmé.'
        }
      },
      leaf_psu_test_guide: {
        type: 'leaf',
        id: 'leaf_psu_test_guide',
        cause: 'Test trombone & tensions ATX à réaliser hors carte mère',
        action: 'Suivre le schéma ATX 24 broches (PS_ON vert <-> masse noir) pour vérifier le bloc PSU en sécurité.',
        safetyWarning: 'Débrancher impérativement tous les câbles des composants avant le test trombone.',
        quickCheckId: 'chk_tower_unplug_static',
        guideKeyword: 'power supply',
        recommendedGuideIds: ['local-tour-bloc-alimentation']
      },
      leaf_tower_no_post: {
        type: 'leaf',
        id: 'leaf_tower_no_post',
        cause: 'Échec POST (RAM, carte graphique, sortie vidéo ou pile CMOS)',
        action: 'Vérifier que l’écran est branché sur la carte graphique dédiée, puis tester en config minimale (1 barrette RAM + Clear CMOS).',
        safetyWarning: 'Couper le courant secteur avant de toucher RAM ou carte PCIe.',
        quickCheckId: 'chk_tower_cables_ram',
        guideKeyword: 'ram',
        recommendedGuideIds: ['local-tour-bips-memoire', 'local-tour-pas-affichage'],
        nextTreeBridge: { treeId: 'pc_display', label: 'Basculer sur Écran / Affichage' },
        reportPreset: { actions: ['Ajout / remplacement SSD ou RAM', 'Réinitialisation batterie / CMOS'] }
      },
      leaf_tower_short: {
        type: 'leaf',
        id: 'leaf_tower_short',
        cause: 'Court-circuit sur carte mère, GPU ou périphérique SATA/PCIe',
        action: 'Débrancher GPU, disques SATA et périphériques USB un par un pour trouver le composant qui met le PSU en sécurité.',
        safetyWarning: 'Toujours débrancher le secteur entre chaque essai.',
        quickCheckId: 'chk_tower_unplug_static',
        guideKeyword: 'motherboard',
        recommendedGuideIds: ['local-tour-bips-memoire', 'local-tour-cmos-bios'],
        reportPreset: { status: 'non_reparable', followUpType: 'boutique_insertech' }
      }
    }
  },

  // =========================================================================
  // 3. PORTABLE — Batterie / Charge
  // =========================================================================
  {
    id: 'laptop_battery',
    mode: 'tree',
    title: 'Batterie / Charge',
    keywords: ['batterie', 'battery', 'charge', 'autonomie', 'se decharge', 'gonfle', 'chargeur'],
    categories: ['laptop'],
    startNodeId: 'q_swollen',
    nodes: {
      q_swollen: {
        type: 'question',
        id: 'q_swollen',
        prompt: 'Observez-vous un gonflement ou une anomalie sur le chargeur / port de charge ?',
        falcTip: 'Vérifiez le profil du boîtier et du pavé tactile à hauteur des yeux, puis le jeu dans la prise.',
        choices: [
          {
            id: 'c_swollen',
            label: 'Boîtier ou pavé tactile bombé / soulevé (suspicion batterie gonflée)',
            tone: 'danger',
            nextNodeId: 'leaf_swollen_battery'
          },
          {
            id: 'c_loose_port',
            label: 'Faux contact dans le port de charge (il faut bouger ou tenir le fil)',
            tone: 'warning',
            nextNodeId: 'leaf_charge_port'
          },
          {
            id: 'c_no_hold',
            label: 'Pas de gonflement, chargeur OK, mais la batterie ne tient plus ou reste à 0 %',
            nextNodeId: 'q_batt_os_check'
          },
          {
            id: 'c_batt_unknown',
            label: 'Je ne sais pas / Chargeur non disponible pour tester',
            nextNodeId: 'leaf_test_charger_first'
          }
        ]
      },
      q_batt_os_check: {
        type: 'question',
        id: 'q_batt_os_check',
        prompt: 'Que révèle le PC une fois allumé sur secteur ?',
        falcTip: 'Regardez l’icône batterie (ex. « Branché, pas en charge ») et la santé batterie (powercfg /batteryreport).',
        choices: [
          {
            id: 'c_capped',
            label: 'Bloqué vers 60–80 % (« Branché, pas en charge »)',
            tone: 'success',
            nextNodeId: 'leaf_charge_threshold'
          },
          {
            id: 'c_worn',
            label: 'Se coupe dès qu’on débranche ou capacité < 40 %',
            tone: 'warning',
            nextNodeId: 'leaf_worn_battery'
          },
          {
            id: 'c_off_on_ac',
            label: 'S’éteint même avec le chargeur branché',
            tone: 'danger',
            jumpToTreeId: 'laptop_power',
            jumpNodeId: 'q_charger_test'
          }
        ]
      },
      leaf_swollen_battery: {
        type: 'leaf',
        id: 'leaf_swollen_battery',
        cause: 'Batterie lithium gonflée — mise en sécurité requise',
        action: 'Ne plus charger, retirer la batterie avec outils plastique uniquement et l’isoler en bac sécurisé.',
        safetyWarning: 'NE JAMAIS percer, plier ou comprimer une batterie gonflée.',
        quickCheckId: 'chk_batt_safety_disconnect',
        guideKeyword: 'battery swollen',
        recommendedGuideIds: ['local-portable-batterie-gonflee'],
        reportPreset: {
          status: 'repare',
          actions: ['Réinitialisation batterie / CMOS'],
          followUpType: 'piece_rechange',
          followUpPart: 'Batterie de remplacement',
          summary: 'Retrait sécuritaire batterie gonflée ; appareil utilisable sur secteur.'
        }
      },
      leaf_charge_port: {
        type: 'leaf',
        id: 'leaf_charge_port',
        cause: 'Port de charge encrassé, fiche pliée ou connecteur DC-in desserré',
        action: 'Nettoyer au cure-dent bois hors tension, tester un chargeur sain et inspecter le câble DC-in interne.',
        safetyWarning: 'Jamais d’objet métallique dans un port alimenté.',
        quickCheckId: 'chk_batt_port_clean',
        guideKeyword: 'dc jack',
        recommendedGuideIds: ['local-portable-prise-charge'],
        reportPreset: { actions: ['Test chargeur / connectique'] }
      },
      leaf_test_charger_first: {
        type: 'leaf',
        id: 'leaf_test_charger_first',
        cause: 'Vérification chargeur au multimètre et santé batterie',
        action: 'Mesurer la tension du chargeur (19–20 V) et tester un bloc compatible d’atelier.',
        safetyWarning: 'Vérifier la polarité et la tension avant tout essai.',
        quickCheckId: 'chk_power_outlet_charger',
        guideKeyword: 'battery',
        recommendedGuideIds: ['local-portable-prise-charge', 'local-portable-batterie-usure']
      },
      leaf_charge_threshold: {
        type: 'leaf',
        id: 'leaf_charge_threshold',
        cause: 'Seuil de préservation batterie actif (Vantage, Dell Power, MyASUS) ou EC bloqué',
        action: 'Vérifier le logiciel fabricant pour désactiver la limite 60/80 %, ou effectuer un reset EC 20 s.',
        safetyWarning: 'Débrancher secteur avant tout reset matériel.',
        quickCheckId: 'chk_batt_cable_health',
        guideKeyword: 'battery',
        recommendedGuideIds: ['local-portable-batterie-usure'],
        recommendedTool: { tab: 'commands', query: 'batteryreport' },
        reportPreset: { status: 'repare', actions: ['Réinitialisation batterie / CMOS'] }
      },
      leaf_worn_battery: {
        type: 'leaf',
        id: 'leaf_worn_battery',
        cause: 'Batterie usée en fin de vie (< 40 % capacité)',
        action: 'Générer le rapport d’usure batterie et relever le numéro de pièce (P/N) exact pour remplacement.',
        safetyWarning: 'Débrancher la batterie avant toute manipulation interne.',
        quickCheckId: 'chk_batt_cable_health',
        guideKeyword: 'battery replacement',
        recommendedGuideIds: ['local-portable-batterie-usure'],
        recommendedTool: { tab: 'commands', query: 'batteryreport' },
        reportPreset: {
          status: 'semi_repare',
          actions: ['Diagnostic partagé avec le visiteur'],
          followUpType: 'piece_rechange',
          followUpPart: 'Batterie de remplacement'
        }
      }
    }
  },

  // =========================================================================
  // 4. PORTABLE & PC TOUR — Écran / Affichage
  // =========================================================================
  {
    id: 'pc_display',
    mode: 'tree',
    title: 'Écran / Affichage',
    keywords: ['ecran', 'affichage', 'carte video', 'moniteur', 'dalle', 'fissure', 'scintille', 'lignes', 'luminosite'],
    categories: ['laptop', 'pc_tour'],
    startNodeId: 'q_cracked',
    nodes: {
      q_cracked: {
        type: 'question',
        id: 'q_cracked',
        prompt: 'Quel est l’état visible de l’écran ou du moniteur ?',
        falcTip: 'Observez sous une lumière vive et testez si le PC répond (voyant Verr Maj qui s’allume/éteint).',
        choices: [
          {
            id: 'c_cracked',
            label: 'Vitre/dalle fissurée, taches d’encre ou lignes permanentes',
            tone: 'danger',
            nextNodeId: 'leaf_cracked_panel'
          },
          {
            id: 'c_black_screen',
            label: 'Écran totalement noir ou sombre (sans fissure visible)',
            tone: 'warning',
            nextNodeId: 'q_ext_monitor'
          },
          {
            id: 'c_flicker_angle',
            label: 'Image scintille ou change quand on bouge la charnière / le câble',
            nextNodeId: 'leaf_internal_panel'
          },
          {
            id: 'c_disp_unknown',
            label: 'Je ne sais pas / Pas d’écran externe sous la main',
            nextNodeId: 'leaf_flashlight_only'
          }
        ]
      },
      q_ext_monitor: {
        type: 'question',
        id: 'q_ext_monitor',
        prompt: 'Un écran externe (HDMI / DisplayPort / USB-C) affiche-t-il une image nette ?',
        falcTip: 'Appuyez sur Win + P puis Entrée si l’affichage est étendu. Sur PC tour, branchez sur la carte graphique dédiée.',
        choices: [
          {
            id: 'c_ext_ok',
            label: 'Oui : l’écran externe affiche normalement',
            tone: 'success',
            nextNodeId: 'q_flashlight'
          },
          {
            id: 'c_ext_no',
            label: 'Non : aucun signal non plus sur écran externe',
            tone: 'danger',
            nextNodeId: 'leaf_gpu_or_board'
          },
          {
            id: 'c_ext_unknown',
            label: 'Je ne sais pas / Impossible de tester un écran externe',
            nextNodeId: 'q_flashlight'
          }
        ]
      },
      q_flashlight: {
        type: 'question',
        id: 'q_flashlight',
        prompt: 'En éclairant l’écran interne de biais avec une lampe de poche, voyez-vous faiblement le bureau ?',
        falcTip: 'Collez presque la lampe contre la dalle dans une zone de texte ou logo.',
        choices: [
          {
            id: 'c_dim_visible',
            label: 'Oui, image très sombre visible à la lampe',
            tone: 'warning',
            nextNodeId: 'leaf_backlight'
          },
          {
            id: 'c_nothing_visible',
            label: 'Non, aucune image même à la lampe',
            nextNodeId: 'leaf_internal_panel'
          }
        ]
      },
      leaf_cracked_panel: {
        type: 'leaf',
        id: 'leaf_cracked_panel',
        cause: 'Dalle LCD physiquement fissurée',
        action: 'Relever la référence au dos de la dalle pour commande et proposer l’usage temporaire sur écran externe.',
        safetyWarning: 'Ne pas presser les fissures (éclats de verre / liquide LCD).',
        quickCheckId: 'chk_screen_external_test',
        guideKeyword: 'screen replacement',
        recommendedGuideIds: ['local-portable-retroeclairage'],
        reportPreset: {
          status: 'semi_repare',
          followUpType: 'piece_rechange',
          followUpPart: "Dalle d'écran / Câble vidéo"
        }
      },
      leaf_backlight: {
        type: 'leaf',
        id: 'leaf_backlight',
        cause: 'Panne de rétroéclairage, capteur fermeture (aimant) ou nappe eDP',
        action: 'Tester touches Fn luminosité, éloigner tout aimant, puis contrôler la nappe eDP côté dalle et carte mère.',
        safetyWarning: 'Débrancher impérativement la batterie avant de manipuler la nappe eDP (risque fusible).',
        quickCheckId: 'chk_screen_battery_off',
        guideKeyword: 'display cable',
        recommendedGuideIds: ['local-portable-retroeclairage']
      },
      leaf_internal_panel: {
        type: 'leaf',
        id: 'leaf_internal_panel',
        cause: 'Nappe vidéo eDP/LVDS pincée, déconnectée ou dalle LCD HS',
        action: 'Réinsérer la nappe vidéo hors batterie ; si l’image réagit au mouvement du couvercle, la nappe est usée.',
        safetyWarning: 'Débrancher impérativement la batterie avant de toucher le connecteur vidéo.',
        quickCheckId: 'chk_screen_touch_flex',
        guideKeyword: 'screen',
        recommendedGuideIds: ['local-portable-retroeclairage', 'local-tour-pas-affichage'],
        reportPreset: {
          status: 'semi_repare',
          followUpType: 'piece_rechange',
          followUpPart: "Dalle d'écran / Câble vidéo"
        }
      },
      leaf_flashlight_only: {
        type: 'leaf',
        id: 'leaf_flashlight_only',
        cause: 'Tests rapides lampe de poche & sortie vidéo à réaliser',
        action: 'Éclairer la dalle à la lampe de poche et tester un moniteur HDMI/DP dès qu’un câble est disponible.',
        safetyWarning: 'Couper batterie/secteur avant toute ouverture.',
        quickCheckId: 'chk_screen_external_test',
        guideKeyword: 'screen',
        recommendedGuideIds: ['local-portable-retroeclairage', 'local-tour-pas-affichage']
      },
      leaf_gpu_or_board: {
        type: 'leaf',
        id: 'leaf_gpu_or_board',
        cause: 'Échec POST (RAM, pile CMOS, GPU dédié ou carte mère)',
        action: 'Nettoyer et tester une barrette RAM à la fois, réinitialiser le CMOS et vérifier l’alimentation PCIe du GPU (PC tour).',
        safetyWarning: 'Manipuler la RAM hors tension (batterie + secteur débranchés, ESD).',
        quickCheckId: 'chk_tower_cables_ram',
        guideKeyword: 'ram',
        recommendedGuideIds: ['local-tour-bips-memoire', 'local-portable-ram', 'local-portable-pile-cmos'],
        reportPreset: { actions: ['Ajout / remplacement SSD ou RAM', 'Réinitialisation batterie / CMOS'] }
      }
    }
  },

  // =========================================================================
  // 5. PORTABLE — Clavier / Pavé tactile / Charnière
  // =========================================================================
  {
    id: 'laptop_input_hinge',
    mode: 'tree',
    title: 'Clavier / Pavé / Charnière',
    keywords: ['clavier', 'touche', 'pave', 'trackpad', 'charniere', 'boitier', 'coque', 'vis', 'liquide'],
    categories: ['laptop'],
    startNodeId: 'q_hinge_damage',
    nodes: {
      q_hinge_damage: {
        type: 'question',
        id: 'q_hinge_damage',
        prompt: 'Quel symptôme décrit le mieux la panne ?',
        falcTip: 'Ne forcez jamais l’ouverture d’un couvercle si le plastique près de la charnière s’écarte.',
        choices: [
          {
            id: 'c_hinge',
            label: 'Coque ouverte ou craquement près d’une charnière',
            tone: 'danger',
            nextNodeId: 'leaf_hinge_damage'
          },
          {
            id: 'c_liquid',
            label: 'Liquide renversé récemment ou touches collantes',
            tone: 'danger',
            nextNodeId: 'leaf_keyboard_liquid'
          },
          {
            id: 'c_keys_pad',
            label: 'Touches mortes ou pavé tactile inopérant (sans chute/liquide)',
            nextNodeId: 'q_usb_keyboard'
          }
        ]
      },
      q_usb_keyboard: {
        type: 'question',
        id: 'q_usb_keyboard',
        prompt: 'Un clavier ou une souris USB externe fonctionne-t-il normalement ?',
        falcTip: 'Permet de distinguer un blocage logiciel (touche Fn/accessibilité) d’un défaut matériel interne.',
        choices: [
          {
            id: 'c_usb_ok',
            label: 'Oui : le périphérique USB fonctionne parfaitement',
            tone: 'success',
            nextNodeId: 'leaf_keyboard_hardware'
          },
          {
            id: 'c_usb_fail',
            label: 'Non : même l’USB ou le système fige / ne répond pas',
            tone: 'warning',
            nextNodeId: 'leaf_keyboard_software'
          },
          {
            id: 'c_usb_unknown',
            label: 'Je ne sais pas / Pas de clavier USB disponible',
            nextNodeId: 'leaf_keyboard_hardware'
          }
        ]
      },
      leaf_hinge_damage: {
        type: 'leaf',
        id: 'leaf_hinge_damage',
        cause: 'Charnière grippée ou inserts filetés arrachés du boîtier',
        action: 'Ouvrir le capot pour libérer les charnières, desserrer légèrement l’écrou à friction et évaluer collage époxy ou remplacement capot.',
        safetyWarning: 'Ne pas forcer l’ouverture du couvercle : risque immédiat de briser la dalle LCD.',
        quickCheckId: 'chk_screen_touch_flex',
        guideKeyword: 'hinge',
        recommendedGuideIds: ['local-portable-charniere'],
        reportPreset: {
          status: 'semi_repare',
          followUpType: 'boutique_insertech',
          summary: 'Charnière / inserts boîtier endommagés.'
        }
      },
      leaf_keyboard_liquid: {
        type: 'leaf',
        id: 'leaf_keyboard_liquid',
        cause: 'Oxydation ou court-circuit suite à liquide renversé',
        action: 'Couper la batterie immédiatement, inspecter la carte mère et nettoyer l’oxydation à l’alcool isopropylique > 90 %.',
        safetyWarning: 'Ne jamais allumer ni charger avant nettoyage et séchage complet.',
        quickCheckId: 'chk_kb_ribbon_debris',
        guideKeyword: 'keyboard',
        recommendedGuideIds: ['local-portable-clavier'],
        reportPreset: { actions: ['Diagnostic partagé avec le visiteur'] }
      },
      leaf_keyboard_hardware: {
        type: 'leaf',
        id: 'leaf_keyboard_hardware',
        cause: 'Raccourci Fn/pavé, nappe ZIF délogée ou clavier interne HS',
        action: 'Vérifier touches Fn/Filtres, puis inspecter et réinsérer la nappe ZIF clavier/pavé (batterie coupée).',
        safetyWarning: 'Les loquets ZIF sont très fragiles : lever délicatement sans forcer.',
        quickCheckId: 'chk_kb_external_test',
        guideKeyword: 'keyboard',
        recommendedGuideIds: ['local-portable-clavier'],
        reportPreset: {
          status: 'semi_repare',
          followUpType: 'piece_rechange',
          followUpPart: 'Clavier / Pavé tactile'
        }
      },
      leaf_keyboard_software: {
        type: 'leaf',
        id: 'leaf_keyboard_software',
        cause: 'Blocage système, pilote I2C ou port USB défaillant',
        action: 'Tester en session Live Linux pour vérifier si le clavier et les ports USB répondent hors Windows.',
        safetyWarning: 'Confirmer la sauvegarde avant toute réinstallation de pilotes/OS.',
        quickCheckId: 'chk_kb_driver_lock',
        guideKeyword: 'trackpad',
        recommendedGuideIds: ['local-linux-ventoy-live', 'local-win-pilotes', 'local-portable-ports-audio']
      }
    }
  },

  // =========================================================================
  // 6. PORTABLE & PC TOUR — Démarrage système / Écran bleu / Disque
  // =========================================================================
  {
    id: 'pc_boot_disk',
    mode: 'tree',
    title: 'Démarrage / Disque / Écran bleu',
    keywords: ['demarrage', 'bleu', 'bsod', 'boucle', 'logo', 'disque', 'ssd', 'hdd', 'uefi', 'bios', 'grub', 'bitlocker'],
    categories: ['laptop', 'pc_tour'],
    startNodeId: 'q_boot_symptom',
    nodes: {
      q_boot_symptom: {
        type: 'question',
        id: 'q_boot_symptom',
        prompt: 'Que s’affiche-t-il exactement à l’écran lorsque l’ordinateur essaie de démarrer ?',
        falcTip: 'Lisez les mots exacts (ex. « No Bootable Device », écran bleu STOP, demande BitLocker, grub rescue> ou icône Mac).',
        choices: [
          {
            id: 'c_no_disk',
            label: '« No Bootable Device » / Disque absent dans le BIOS / Cliquetis',
            tone: 'danger',
            nextNodeId: 'q_disk_bios_check'
          },
          {
            id: 'c_win_bsod',
            label: 'Écran bleu Windows (BSOD), boucle « Réparation automatique » ou 0xc000000e',
            tone: 'warning',
            nextNodeId: 'leaf_win_boot_bsod'
          },
          {
            id: 'c_bitlocker',
            label: 'Écran bleu demandant une clé BitLocker (48 chiffres)',
            tone: 'warning',
            nextNodeId: 'leaf_bitlocker'
          },
          {
            id: 'c_linux_grub',
            label: 'Menu `grub rescue>`, `(initramfs)` ou démarrage Linux cassé',
            nextNodeId: 'leaf_linux_grub'
          },
          {
            id: 'c_mac_icon',
            label: 'Mac : dossier avec `?`, sens interdit ou barre figée',
            nextNodeId: 'leaf_mac_boot'
          }
        ]
      },
      q_disk_bios_check: {
        type: 'question',
        id: 'q_disk_bios_check',
        prompt: 'En démarrant sur la clé Live Linux (Ventoy), le disque est-il détecté et quel est son état SMART ?',
        falcTip: 'Regardez d’abord dans le BIOS si SATA Operation (AHCI vs RAID) n’a pas basculé.',
        choices: [
          {
            id: 'c_disk_absent',
            label: 'Totalement absent du BIOS et de `lsblk` (ou fait des cliquetis)',
            tone: 'danger',
            nextNodeId: 'leaf_disk_missing'
          },
          {
            id: 'c_smart_bad',
            label: 'Détecté, mais SMART signale des secteurs réalloués / erreurs critiques',
            tone: 'danger',
            nextNodeId: 'leaf_disk_failing'
          },
          {
            id: 'c_smart_ok',
            label: 'Disque détecté et SMART sain (problème de chargeur EFI / partition)',
            tone: 'success',
            nextNodeId: 'leaf_os_corrupted'
          },
          {
            id: 'c_disk_unknown',
            label: 'Je ne sais pas / Pas encore testé en Live USB',
            nextNodeId: 'leaf_live_usb_first'
          }
        ]
      },
      leaf_disk_missing: {
        type: 'leaf',
        id: 'leaf_disk_missing',
        cause: 'Disque M.2/SATA déconnecté ou SSD/HDD hors service',
        action: 'Réinsérer le disque hors tension (vérifier câble SATA sur PC tour) ; si toujours absent, installer un SSD neuf.',
        safetyWarning: 'Couper secteur et batterie avant de toucher au stockage interne.',
        quickCheckId: 'chk_os_space_smart',
        guideKeyword: 'ssd',
        recommendedGuideIds: ['local-portable-ssd', 'local-tour-ssd-ram'],
        reportPreset: {
          status: 'semi_repare',
          followUpType: 'piece_rechange',
          followUpPart: 'Disque SSD / NVMe'
        }
      },
      leaf_disk_failing: {
        type: 'leaf',
        id: 'leaf_disk_failing',
        cause: 'Disque en fin de vie (erreurs SMART) — sauvegarde urgente',
        action: 'Monter en lecture seule depuis Live Linux, copier les fichiers prioritaires (ou cloner via `ddrescue`) puis remplacer par un SSD.',
        safetyWarning: 'Éviter chkdsk/réinstallations tant que les photos/documents ne sont pas sauvés.',
        quickCheckId: 'chk_os_backup_first',
        guideKeyword: 'hard drive',
        recommendedGuideIds: ['local-diag-smart-disque', 'local-sauvetage-donnees', 'local-clonage-ddrescue'],
        recommendedTool: { tab: 'errors', query: 'SMART' },
        reportPreset: {
          status: 'semi_repare',
          actions: ['Sauvegarde / transfert de données'],
          followUpType: 'piece_rechange',
          followUpPart: 'Disque SSD / NVMe'
        }
      },
      leaf_os_corrupted: {
        type: 'leaf',
        id: 'leaf_os_corrupted',
        cause: 'Chargeur de démarrage (EFI/BCD/GRUB) ou système corrompu sur disque sain',
        action: 'Réparer le chargeur (`bcdboot` sous WinRE ou `grub-install` en Live Linux) après confirmation de sauvegarde.',
        safetyWarning: 'Confirmer l’état des sauvegardes avant toute modification de partition.',
        quickCheckId: 'chk_os_backup_first',
        guideKeyword: 'bcdboot',
        recommendedGuideIds: ['local-win-winre-demarrage', 'local-linux-grub-demarrage', 'local-sauvetage-donnees'],
        recommendedTool: { tab: 'commands', query: 'bcdboot' },
        reportPreset: { actions: ['Sauvegarde / transfert de données', 'Nettoyage logiciels / mises à jour'] }
      },
      leaf_live_usb_first: {
        type: 'leaf',
        id: 'leaf_live_usb_first',
        cause: 'Isolation requise via clé Ventoy / Live USB',
        action: 'Démarrer sur la clé Ventoy pour lire l’état SMART et vérifier si les données du participant sont accessibles.',
        safetyWarning: 'Ne pas formater ni écrire sur le disque avant contrôle SMART.',
        quickCheckId: 'chk_os_space_smart',
        guideKeyword: 'ventoy',
        recommendedGuideIds: ['local-linux-ventoy-live', 'local-sauvetage-donnees'],
        recommendedTool: { tab: 'bios' }
      },
      leaf_win_boot_bsod: {
        type: 'leaf',
        id: 'leaf_win_boot_bsod',
        cause: 'Écran bleu BSOD ou chargeur Windows endommagé',
        action: 'Relever le code STOP exact dans le Dictionnaire Codes d’erreur, contrôler SMART, puis réparer via WinRE (`bcdboot`, `DISM`, `sfc`).',
        safetyWarning: 'Sauvegarder les fichiers critiques en Live Linux avant toute réparation lourde.',
        quickCheckId: 'chk_os_backup_first',
        guideKeyword: 'bsod',
        recommendedGuideIds: ['local-win-bsod', 'local-win-winre-demarrage', 'local-win-dism-sfc'],
        recommendedTool: { tab: 'errors', query: 'BSOD' },
        reportPreset: { actions: ['Nettoyage logiciels / mises à jour'] }
      },
      leaf_bitlocker: {
        type: 'leaf',
        id: 'leaf_bitlocker',
        cause: 'Volume chiffré par BitLocker en attente de la clé de 48 chiffres',
        action: 'Vérifier d’abord si TPM/Secure Boot ont été coupés dans le BIOS ; sinon laisser le participant récupérer sa clé sur son compte Microsoft.',
        safetyWarning: 'Ne jamais formater sans accord exprès du participant (perte définitive des données chiffrées).',
        quickCheckId: 'chk_os_backup_first',
        guideKeyword: 'bitlocker',
        recommendedGuideIds: ['local-win-bitlocker'],
        recommendedTool: { tab: 'commands', query: 'manage-bde' }
      },
      leaf_linux_grub: {
        type: 'leaf',
        id: 'leaf_linux_grub',
        cause: 'Chargeur GRUB ou système de fichiers ext4 à réparer',
        action: 'Pour `grub rescue>` : vérifier l’ordre UEFI ou réinstaller GRUB en chroot. Pour `(initramfs)` : lancer `fsck` après contrôle SMART.',
        safetyWarning: 'Vérifier `lsblk -f` avant de monter ou réparer une partition.',
        quickCheckId: 'chk_os_space_smart',
        guideKeyword: 'grub',
        recommendedGuideIds: ['local-linux-grub-demarrage', 'local-linux-fichiers-fsck'],
        recommendedTool: { tab: 'errors', query: 'grub' },
        reportPreset: { actions: ['Installation Linux'] }
      },
      leaf_mac_boot: {
        type: 'leaf',
        id: 'leaf_mac_boot',
        cause: 'Volume macOS / APFS endommagé ou disque/nappe non détecté',
        action: 'Entrer en Mode Récupération (Cmd+R Intel ou maintenir Power Apple Silicon) et lancer Utilitaire de disque > S.O.S.',
        safetyWarning: 'Ne pas effacer le volume Données avant sauvegarde.',
        quickCheckId: 'chk_os_backup_first',
        guideKeyword: 'mac recovery',
        recommendedGuideIds: ['local-mac-recovery-demarrage'],
        recommendedTool: { tab: 'errors', query: 'Mac' }
      }
    }
  },

  // =========================================================================
  // 7. PORTABLE & PC TOUR — Surchauffe / Ventilateur / Bruit
  // =========================================================================
  {
    id: 'pc_overheat',
    mode: 'tree',
    title: 'Chauffe / Ventilateur',
    keywords: ['chauffe', 'surchauffe', 'brulant', 'ventilateur', 'bruit', 'poussiere', 'thermique', 'depoussierage'],
    categories: ['laptop', 'pc_tour'],
    startNodeId: 'q_fan_grind',
    nodes: {
      q_fan_grind: {
        type: 'question',
        id: 'q_fan_grind',
        prompt: 'Quel symptôme thermique ou sonore observez-vous ?',
        falcTip: 'Distinguez un souffle d’air fort d’un cliquetis/grincement mécanique ou d’un ventilateur immobile.',
        choices: [
          {
            id: 'c_grind',
            label: 'Grincement, frottement ou ventilateur qui ne tourne plus',
            tone: 'danger',
            nextNodeId: 'leaf_fan_dead'
          },
          {
            id: 'c_hot_dust',
            label: 'Grilles bouchées, air brûlant ou arrêt brutal en charge',
            tone: 'warning',
            nextNodeId: 'leaf_dust_paste'
          },
          {
            id: 'c_loud_clean',
            label: 'Souffle fort même au repos (PC propre extérieurement)',
            nextNodeId: 'leaf_cpu_load'
          }
        ]
      },
      leaf_dust_paste: {
        type: 'leaf',
        id: 'leaf_dust_paste',
        cause: 'Poussière accumulée dans le radiateur et pâte thermique sèche',
        action: 'Dépoussiérer les ailettes internes et renouveler la pâte thermique si le dissipateur est démonté.',
        safetyWarning: 'Maintenir les pales du ventilateur immobiles pendant le soufflage.',
        quickCheckId: 'chk_fan_hold_blades',
        guideKeyword: 'thermal paste',
        recommendedGuideIds: ['local-portable-surchauffe', 'local-tour-nettoyage'],
        reportPreset: {
          status: 'repare',
          actions: ['Nettoyage poussière interne', 'Remplacement pâte thermique']
        }
      },
      leaf_fan_dead: {
        type: 'leaf',
        id: 'leaf_fan_dead',
        cause: 'Ventilateur grippé, bloqué par un débris ou roulement HS',
        action: 'Ouvrir pour vérifier si un fil ou bouchon bloque les pales ; sinon relever la référence pour remplacer le ventilateur.',
        safetyWarning: 'Débrancher batterie/secteur avant de toucher le ventilateur.',
        quickCheckId: 'chk_fan_dust_vents',
        guideKeyword: 'fan',
        recommendedGuideIds: ['local-portable-surchauffe', 'local-tour-nettoyage'],
        reportPreset: {
          status: 'semi_repare',
          actions: ['Nettoyage poussière interne'],
          followUpType: 'piece_rechange',
          followUpPart: 'Pâte thermique / Ventilateur'
        }
      },
      leaf_cpu_load: {
        type: 'leaf',
        id: 'leaf_cpu_load',
        cause: 'Charge CPU excessive en arrière-plan ou pâte thermique âgée (> 4 ans)',
        action: 'Inspecter les processus au Gestionnaire des tâches / Moniteur système puis vérifier les températures CPU.',
        safetyWarning: 'Ne pas obstruer les grilles d’aération sous le châssis.',
        quickCheckId: 'chk_os_startup_safe',
        guideKeyword: 'thermal paste',
        recommendedGuideIds: ['local-win-lent-optimisation', 'local-portable-surchauffe', 'local-mac-lent'],
        reportPreset: { actions: ['Nettoyage logiciels / mises à jour'] }
      }
    }
  },

  // =========================================================================
  // 8. PORTABLE & PC TOUR — Wi-Fi / Ports / Audio / Imprimante
  // =========================================================================
  {
    id: 'pc_connectivity_ports',
    mode: 'tree',
    title: 'Wi-Fi / Ports / Audio / Imprimante',
    keywords: ['wifi', 'wi-fi', 'bluetooth', 'imprimante', 'port', 'usb', 'hdmi', 'audio', 'son', 'micro', 'camera'],
    categories: ['laptop', 'pc_tour'],
    startNodeId: 'q_conn_kind',
    nodes: {
      q_conn_kind: {
        type: 'question',
        id: 'q_conn_kind',
        prompt: 'Quel type de connexion ou périphérique pose problème ?',
        falcTip: 'Testez une clé USB ou un casque sain pour écarter un accessoire défectueux.',
        choices: [
          {
            id: 'c_wifi_bt',
            label: 'Wi-Fi ou Bluetooth absent / « Pas d’Internet »',
            nextNodeId: 'q_wifi_state'
          },
          {
            id: 'c_port_audio',
            label: 'Port USB, HDMI, audio ou microphone',
            nextNodeId: 'leaf_port_hardware'
          },
          {
            id: 'c_printer',
            label: 'Imprimante bloquée / hors connexion',
            nextNodeId: 'leaf_printer'
          }
        ]
      },
      q_wifi_state: {
        type: 'question',
        id: 'q_wifi_state',
        prompt: 'Que voyez-vous côté sans-fil dans le système ?',
        falcTip: 'Vérifiez d’abord le raccourci Fn + Wi-Fi et la visibilité d’un partage de connexion téléphone.',
        choices: [
          {
            id: 'c_airplane',
            label: 'Mode Avion actif ou touche Wi-Fi coupée',
            tone: 'success',
            nextNodeId: 'leaf_airplane_fix'
          },
          {
            id: 'c_connected_no_net',
            label: 'Connecté au réseau Wi-Fi, mais « Pas d’Internet » / pages bloquées',
            tone: 'warning',
            nextNodeId: 'leaf_net_stack'
          },
          {
            id: 'c_no_adapter',
            label: 'Carte Wi-Fi invisible / absente ou signal très faible à 1 mètre',
            tone: 'danger',
            nextNodeId: 'leaf_driver_card'
          }
        ]
      },
      leaf_port_hardware: {
        type: 'leaf',
        id: 'leaf_port_hardware',
        cause: 'Port USB/audio encrassé, sortie audio par défaut ou pilote manquant',
        action: 'Inspecter les broches (hors tension), vérifier les sorties audio/Bluetooth et contrôler en Live USB si besoin.',
        safetyWarning: 'Ne jamais insérer d’outil métallique dans un port alimenté.',
        quickCheckId: 'chk_kb_external_test',
        guideKeyword: 'usb port',
        recommendedGuideIds: ['local-portable-ports-audio', 'local-linux-imprimante-audio'],
        reportPreset: { actions: ['Test chargeur / connectique'] }
      },
      leaf_printer: {
        type: 'leaf',
        id: 'leaf_printer',
        cause: 'Spouleur d’impression bloqué ou port WSD/CUPS à reconfigurer',
        action: 'Purger la file du spouleur Windows (ou vérifier CUPS sous Linux) et reconfigurer en USB ou TCP/IP.',
        safetyWarning: 'Laisser le participant saisir ses mots de passe réseau.',
        quickCheckId: 'chk_wifi_switch_driver',
        guideKeyword: 'printer',
        recommendedGuideIds: ['local-imprimante-windows-bloquee', 'local-linux-imprimante-audio'],
        recommendedTool: { tab: 'commands', query: 'spooler' }
      },
      leaf_airplane_fix: {
        type: 'leaf',
        id: 'leaf_airplane_fix',
        cause: 'Wi-Fi désactivé par touche Fn, interrupteur ou réglage BIOS',
        action: 'Réactiver le commutateur physique/Fn et vérifier le statut dans l’OS (`rfkill list` sous Linux).',
        safetyWarning: 'Ne jamais conserver les mots de passe Wi-Fi personnels.',
        quickCheckId: 'chk_wifi_no_password_store',
        guideKeyword: 'wifi',
        recommendedGuideIds: ['local-portable-wifi-carte'],
        reportPreset: { status: 'repare', actions: ['Nettoyage logiciels / mises à jour'] }
      },
      leaf_net_stack: {
        type: 'leaf',
        id: 'leaf_net_stack',
        cause: 'Conflit DNS, proxy résiduel, date système fausse ou pile réseau corrompue',
        action: 'Vérifier l’heure système, désactiver tout proxy inconnu, puis réinitialiser Winsock/DNS.',
        safetyWarning: 'Laisser le participant saisir ses mots de passe (Loi 25).',
        quickCheckId: 'chk_wifi_switch_driver',
        guideKeyword: 'wifi',
        recommendedGuideIds: ['local-reseau-windows-pile'],
        recommendedTool: { tab: 'commands', query: 'winsock' },
        reportPreset: { status: 'repare', actions: ['Nettoyage logiciels / mises à jour'] }
      },
      leaf_driver_card: {
        type: 'leaf',
        id: 'leaf_driver_card',
        cause: 'Pilote réseau absent, fil d’antenne déclipsé ou carte M.2 Wi-Fi HS',
        action: 'Contrôler le pilote / ID matériel (ou `ubuntu-drivers` sous Linux), puis vérifier les antennes sur la carte M.2 (ou dongle USB).',
        safetyWarning: 'Couper la batterie avant d’ouvrir le châssis ; soulever les connecteurs d’antenne verticalement.',
        quickCheckId: 'chk_wifi_antenna_usb',
        guideKeyword: 'wifi card',
        recommendedGuideIds: ['local-portable-wifi-carte', 'local-win-pilotes', 'local-linux-wifi-pilotes'],
        reportPreset: { actions: ['Nettoyage logiciels / mises à jour'] }
      }
    }
  },

  // =========================================================================
  // 9. CELLULAIRE & TABLETTE — Charge / Batterie / Port
  // =========================================================================
  {
    id: 'mobile_charge_battery',
    mode: 'tree',
    title: 'Charge / Batterie / Port',
    keywords: ['charge', 'batterie', 'port', 'cable', 'faux contact', 'gonfle', 'vide vite', 'usb-c', 'lightning'],
    categories: ['cellulaire', 'tablette'],
    startNodeId: 'q_mobile_swollen',
    nodes: {
      q_mobile_swollen: {
        type: 'question',
        id: 'q_mobile_swollen',
        prompt: 'Que remarquez-vous sur la charge ou le boîtier de l’appareil ?',
        falcTip: 'Regardez le profil de l’appareil à hauteur des yeux puis l’insertion du câble.',
        choices: [
          {
            id: 'c_mob_swollen',
            label: 'Vitre ou dos soulevé / décollé (batterie gonflée)',
            tone: 'danger',
            nextNodeId: 'leaf_mobile_swollen'
          },
          {
            id: 'c_mob_lint',
            label: 'Le câble a du jeu ou ne s’enfonce plus au fond du port',
            tone: 'warning',
            nextNodeId: 'leaf_mobile_port_lint'
          },
          {
            id: 'c_mob_cable',
            label: 'Câble bien enclenché, mais charge lente, nulle ou autonomie faible',
            nextNodeId: 'q_mobile_cable'
          }
        ]
      },
      q_mobile_cable: {
        type: 'question',
        id: 'q_mobile_cable',
        prompt: 'Comment réagit l’appareil avec un câble et un bloc secteur d’atelier certifiés (après 10 min) ?',
        falcTip: 'Une batterie totalement vidée peut mettre 10 à 15 min avant d’afficher le logo de charge.',
        choices: [
          {
            id: 'c_mob_bad_cable',
            label: 'Il charge normalement avec le câble d’atelier',
            tone: 'success',
            nextNodeId: 'leaf_mobile_bad_cable'
          },
          {
            id: 'c_mob_battery_port',
            label: 'Rien ne charge (ou autonomie effondrée < 80 % / liquide récent)',
            tone: 'danger',
            nextNodeId: 'leaf_mobile_battery_port'
          }
        ]
      },
      leaf_mobile_swollen: {
        type: 'leaf',
        id: 'leaf_mobile_swollen',
        cause: 'Batterie gonflée — risque sécurité',
        action: 'Ne plus brancher ni chauffer l’appareil ; orienter vers un atelier équipé pour extraction sécurisée.',
        safetyWarning: 'NE JAMAIS presser l’écran ni percer une batterie lithium gonflée.',
        quickCheckId: 'chk_batt_safety_disconnect',
        guideKeyword: 'battery',
        recommendedGuideIds: ['local-cellulaire-batterie'],
        reportPreset: {
          status: 'semi_repare',
          followUpType: 'boutique_insertech',
          summary: 'Batterie mobile gonflée détectée — mise hors tension immédiate.'
        }
      },
      leaf_mobile_port_lint: {
        type: 'leaf',
        id: 'leaf_mobile_port_lint',
        cause: 'Port USB-C / Lightning encrassé par de la bourre tassée',
        action: 'Éteindre l’appareil et retirer doucement les peluches au fond du port avec un cure-dent en bois taillé fin.',
        safetyWarning: 'Jamais d’aiguille métallique : court-circuit immédiat sur les broches.',
        quickCheckId: 'chk_mob_nonmetal_pick',
        guideKeyword: 'charging port',
        recommendedGuideIds: ['local-cellulaire-port-charge'],
        reportPreset: { status: 'repare', actions: ['Test chargeur / connectique'] }
      },
      leaf_mobile_bad_cable: {
        type: 'leaf',
        id: 'leaf_mobile_bad_cable',
        cause: 'Câble ou bloc adaptateur du participant défectueux',
        action: 'Confirmer le bon fonctionnement sur câble sain et conseiller un câble certifié.',
        safetyWarning: 'Écarter tout câble effiloché ou surchauffant.',
        quickCheckId: 'chk_mob_nonmetal_pick',
        guideKeyword: 'charging port',
        recommendedGuideIds: ['local-cellulaire-port-charge'],
        reportPreset: { status: 'repare', actions: ['Test chargeur / connectique'] }
      },
      leaf_mobile_battery_port: {
        type: 'leaf',
        id: 'leaf_mobile_battery_port',
        cause: 'Batterie en fin de vie, corrosion liquide ou connecteur de charge HS',
        action: 'Vérifier s’il y a eu chute dans l’eau, consulter la santé batterie dans les réglages et noter le modèle exact.',
        safetyWarning: 'Ne pas décoller un écran/dos sans plaque chauffante adaptée.',
        quickCheckId: 'chk_mob_force_restart',
        guideKeyword: 'battery',
        recommendedGuideIds: ['local-cellulaire-batterie', 'local-cellulaire-port-charge', 'local-cellulaire-eau'],
        reportPreset: { status: 'semi_repare', followUpType: 'piece_rechange', followUpPart: 'Batterie de remplacement' }
      }
    }
  },

  // =========================================================================
  // 10. CELLULAIRE & TABLETTE — Écran / Tactile
  // =========================================================================
  {
    id: 'mobile_display_touch',
    mode: 'tree',
    title: 'Écran / Tactile',
    keywords: ['ecran', 'tactile', 'vitre', 'fissure', 'noir', 'appuie seul', 'lignes', 'taches'],
    categories: ['cellulaire', 'tablette'],
    startNodeId: 'q_mobile_cracked',
    nodes: {
      q_mobile_cracked: {
        type: 'question',
        id: 'q_mobile_cracked',
        prompt: 'Quel est l’état de l’écran ou du tactile ?',
        falcTip: 'Vérifiez sous une lumière oblique si des micro-fissures OLED existent sous la vitre.',
        choices: [
          {
            id: 'c_cracked',
            label: 'Vitre fissurée, taches noires ou lignes colorées',
            tone: 'danger',
            nextNodeId: 'leaf_mobile_cracked'
          },
          {
            id: 'c_black',
            label: 'Écran noir mais l’appareil vibre, sonne ou réagit au PC',
            tone: 'warning',
            nextNodeId: 'q_mobile_force_restart'
          },
          {
            id: 'c_ghost_touch',
            label: 'Tactile bloqué ou appuie tout seul (« ghost touch »)',
            nextNodeId: 'q_mobile_force_restart'
          },
          {
            id: 'c_dead_all',
            label: 'Aucune vibration ni réaction même au branchement',
            nextNodeId: 'leaf_mobile_check_charge'
          }
        ]
      },
      q_mobile_force_restart: {
        type: 'question',
        id: 'q_mobile_force_restart',
        prompt: 'Après retrait d’une éventuelle vitre de protection et un redémarrage forcé (15 s), l’écran/tactile revient-il ?',
        falcTip: 'iPhone 8+ : Vol+ bref, Vol- bref, maintenir Power 15 s. Android : Vol- + Power 15 s.',
        choices: [
          {
            id: 'c_fixed',
            label: 'Oui : l’affichage et le tactile fonctionnent à nouveau',
            tone: 'success',
            nextNodeId: 'leaf_mobile_glitch_fixed'
          },
          {
            id: 'c_not_fixed',
            label: 'Non : toujours noir ou tactile HS',
            tone: 'danger',
            nextNodeId: 'leaf_mobile_panel_flex'
          }
        ]
      },
      leaf_mobile_cracked: {
        type: 'leaf',
        id: 'leaf_mobile_cracked',
        cause: 'Bloc écran / vitre tactile fissuré à remplacer',
        action: 'Protéger avec du ruban large, sauvegarder (souris USB OTG si tactile HS mais image visible) et référencer la pièce.',
        safetyWarning: 'Porter des lunettes de protection si le verre s’effrite.',
        quickCheckId: 'chk_mob_unlock_backup',
        guideKeyword: 'screen',
        recommendedGuideIds: ['local-cellulaire-ecran'],
        reportPreset: {
          status: 'semi_repare',
          actions: ['Sauvegarde / transfert de données'],
          followUpType: 'piece_rechange',
          followUpPart: "Dalle d'écran / Câble vidéo"
        }
      },
      leaf_mobile_glitch_fixed: {
        type: 'leaf',
        id: 'leaf_mobile_glitch_fixed',
        cause: 'Gel logiciel ou protection d’écran défectueuse',
        action: 'Contrôler le stockage libre (> 15 %) et les mises à jour pour éviter un nouveau blocage.',
        safetyWarning: 'Confirmer une sauvegarde régulière avec le participant.',
        quickCheckId: 'chk_mob_force_restart',
        guideKeyword: 'screen',
        recommendedGuideIds: ['local-ios-bloque-stockage', 'local-tablette-android-lente'],
        reportPreset: { status: 'repare', actions: ['Nettoyage logiciels / mises à jour'] }
      },
      leaf_mobile_panel_flex: {
        type: 'leaf',
        id: 'leaf_mobile_panel_flex',
        cause: 'Nappe écran déconnectée (chute) ou dalle HS',
        action: 'Référencer le modèle exact pour ouverture en atelier et remplacement écran.',
        safetyWarning: 'Débrancher la batterie dès l’ouverture avant de toucher les nappes.',
        quickCheckId: 'chk_mob_force_restart',
        guideKeyword: 'screen',
        recommendedGuideIds: ['local-cellulaire-ecran'],
        reportPreset: { status: 'semi_repare', followUpType: 'piece_rechange', followUpPart: "Dalle d'écran / Câble vidéo" }
      },
      leaf_mobile_check_charge: {
        type: 'leaf',
        id: 'leaf_mobile_check_charge',
        cause: 'Appareil déchargé ou défaut d’alimentation / port USB',
        action: 'Basculer sur la piste Charge / Batterie / Port pour nettoyer le port et tester un câble sain.',
        safetyWarning: 'Vérifier l’absence de batterie gonflée.',
        quickCheckId: 'chk_mob_nonmetal_pick',
        guideKeyword: 'charging port',
        recommendedGuideIds: ['local-cellulaire-port-charge'],
        nextTreeBridge: { treeId: 'mobile_charge_battery', label: 'Aller sur Charge / Batterie' }
      }
    }
  },

  // =========================================================================
  // 11. CELLULAIRE & TABLETTE — Lent / Stockage plein / Applis
  // =========================================================================
  {
    id: 'mobile_slow_storage',
    mode: 'tree',
    title: 'Lent / Stockage / Applis',
    keywords: ['lent', 'stockage', 'sature', 'plein', 'memoire', 'applications', 'plantent', 'mise a jour'],
    categories: ['cellulaire', 'tablette'],
    startNodeId: 'q_mobile_storage_full',
    nodes: {
      q_mobile_storage_full: {
        type: 'question',
        id: 'q_mobile_storage_full',
        prompt: 'Que montrent les réglages de stockage et les applications ?',
        falcTip: 'Vérifiez Réglages > Stockage (souvent saturé par photos, WhatsApp ou « Supprimés récemment »).',
        choices: [
          {
            id: 'c_full',
            label: 'Stockage rempli à > 85–90 %',
            tone: 'danger',
            nextNodeId: 'leaf_mobile_storage_full'
          },
          {
            id: 'c_apps_crash',
            label: 'Stockage correct, mais plusieurs applis/pages plantent',
            tone: 'warning',
            nextNodeId: 'leaf_mobile_app_cache'
          },
          {
            id: 'c_old_slow',
            label: 'Appareil très encombré : envisager une remise à zéro après sauvegarde',
            nextNodeId: 'leaf_mobile_os_update'
          }
        ]
      },
      leaf_mobile_storage_full: {
        type: 'leaf',
        id: 'leaf_mobile_storage_full',
        cause: 'Stockage interne saturé bloquant système et mises à jour',
        action: 'Transférer photos/vidéos sur PC ou carte SD puis vider « Supprimés récemment » et les caches lourds.',
        safetyWarning: 'Ne jamais effacer de photos sans vérifier la copie sur un autre support.',
        quickCheckId: 'chk_os_backup_first',
        guideKeyword: 'storage',
        recommendedGuideIds: ['local-tablette-android-lente', 'local-ios-bloque-stockage'],
        reportPreset: { status: 'repare', actions: ['Sauvegarde / transfert de données', 'Nettoyage logiciels / mises à jour'] }
      },
      leaf_mobile_app_cache: {
        type: 'leaf',
        id: 'leaf_mobile_app_cache',
        cause: 'Android System WebView obsolète ou cache d’application corrompu',
        action: 'Mettre à jour Android System WebView + Chrome (ou iOS), et vider le cache des applis qui plantent.',
        safetyWarning: 'Vérifier que le participant connaît ses identifiants avant de réinstaller une appli.',
        quickCheckId: 'chk_mob_force_restart',
        guideKeyword: 'webview',
        recommendedGuideIds: ['local-tablette-android-lente', 'local-ios-bloque-stockage'],
        reportPreset: { status: 'repare', actions: ['Nettoyage logiciels / mises à jour'] }
      },
      leaf_mobile_os_update: {
        type: 'leaf',
        id: 'leaf_mobile_os_update',
        cause: 'Système encombré nécessitant mises à jour ou réinitialisation',
        action: 'Sauvegarder, retirer le compte Google/Apple AVANT reset (évite verrou FRP/Activation Lock), puis réinitialiser.',
        safetyWarning: 'Loi 25 & antivol : vérifier Apple ID / compte Google avec le participant avant tout reset.',
        quickCheckId: 'chk_os_backup_first',
        guideKeyword: 'reset',
        recommendedGuideIds: ['local-tablette-android-lente', 'local-ios-bloque-stockage'],
        reportPreset: { actions: ['Sauvegarde / transfert de données', 'Nettoyage logiciels / mises à jour'] }
      }
    }
  },

  // =========================================================================
  // 12. CELLULAIRE & TABLETTE — Wi-Fi / Réseau / Son / Caméra
  // =========================================================================
  {
    id: 'mobile_network_audio',
    mode: 'tree',
    title: 'Wi-Fi / Réseau / Son / Caméra',
    keywords: ['wifi', 'cellulaire', 'sim', 'bluetooth', 'son', 'micro', 'camera', 'bouton'],
    categories: ['cellulaire', 'tablette'],
    startNodeId: 'q_mobile_audio_or_net',
    nodes: {
      q_mobile_audio_or_net: {
        type: 'question',
        id: 'q_mobile_audio_or_net',
        prompt: 'Quel domaine pose problème sur ce cellulaire / cette tablette ?',
        falcTip: 'Vérifiez d’abord si un casque Bluetooth est encore connecté à distance.',
        choices: [
          {
            id: 'c_sound_mic',
            label: 'Son faible, micro muet ou caméra floue',
            nextNodeId: 'leaf_mobile_clean_grille'
          },
          {
            id: 'c_sim',
            label: 'Aucune carte SIM détectée ou réseau cellulaire coupé',
            nextNodeId: 'leaf_mobile_sim_airplane'
          },
          {
            id: 'c_wifi',
            label: 'Wi-Fi ou Bluetooth instable / refuse de se connecter',
            nextNodeId: 'leaf_mobile_reset_net'
          }
        ]
      },
      leaf_mobile_clean_grille: {
        type: 'leaf',
        id: 'leaf_mobile_clean_grille',
        cause: 'Grilles obstruées, Bluetooth encore jumelé ou autorisation appli refusée',
        action: 'Couper le Bluetooth pour tester le haut-parleur, brosser doucement la grille sans aiguille et vérifier les autorisations micro/caméra.',
        safetyWarning: 'Ne jamais enfoncer d’aiguille dans le trou du micro (perce la membrane).',
        quickCheckId: 'chk_mob_nonmetal_pick',
        guideKeyword: 'speaker',
        recommendedGuideIds: ['local-cellulaire-port-charge'],
        reportPreset: { status: 'repare', actions: ['Diagnostic partagé avec le visiteur'] }
      },
      leaf_mobile_sim_airplane: {
        type: 'leaf',
        id: 'leaf_mobile_sim_airplane',
        cause: 'Mode Avion actif ou mauvais contact carte SIM',
        action: 'Désactiver Mode Avion, éjecter la SIM avec la broche dans le bon orifice, nettoyer et réinsérer.',
        safetyWarning: 'Ne pas confondre le trou du micro avec le trou d’éjection du tiroir SIM.',
        quickCheckId: 'chk_wifi_no_password_store',
        guideKeyword: 'sim',
        recommendedGuideIds: ['local-cellulaire-port-charge']
      },
      leaf_mobile_reset_net: {
        type: 'leaf',
        id: 'leaf_mobile_reset_net',
        cause: 'Profil Wi-Fi / réglages réseau à réinitialiser',
        action: 'Oublier le réseau Wi-Fi et reconnecter, ou réinitialiser uniquement les réglages réseau.',
        safetyWarning: 'Prévenir le participant que les mots de passe Wi-Fi enregistrés seront effacés.',
        quickCheckId: 'chk_wifi_no_password_store',
        guideKeyword: 'wifi',
        recommendedGuideIds: ['local-tablette-android-lente', 'local-ios-bloque-stockage']
      }
    }
  },

  // =========================================================================
  // 13. AUTRE (imprimante, périphérique, Chromebook...)
  // =========================================================================
  {
    id: 'other_general',
    mode: 'tree',
    title: 'Diagnostic appareil / périphérique',
    keywords: ['autre', 'imprimante', 'console', 'bourrage', 'mecanique', 'connexion', 'cable', 'configuration', 'entretien'],
    categories: ['autre'],
    startNodeId: 'q_other_power',
    nodes: {
      q_other_power: {
        type: 'question',
        id: 'q_other_power',
        prompt: 'Quel symptôme principal présente le périphérique ou l’appareil ?',
        falcTip: 'Contrôlez le bloc secteur, le câble USB/HDMI et s’il y a un bourrage visible.',
        choices: [
          {
            id: 'c_no_pwr',
            label: 'Ne s’allume pas / aucun témoin',
            tone: 'danger',
            nextNodeId: 'leaf_other_power'
          },
          {
            id: 'c_mech',
            label: 'Blocage mécanique, bourrage papier ou encrassement',
            tone: 'warning',
            nextNodeId: 'leaf_other_mech'
          },
          {
            id: 'c_printer_sw',
            label: 'Imprimante allumée mais bloquée côté ordinateur',
            nextNodeId: 'leaf_other_config'
          }
        ]
      },
      leaf_other_power: {
        type: 'leaf',
        id: 'leaf_other_power',
        cause: 'Câble secteur, bloc externe ou interrupteur défectueux',
        action: 'Mesurer la tension du bloc externe au multimètre et tester avec un cordon sain.',
        safetyWarning: 'Débrancher du secteur avant toute ouverture.',
        quickCheckId: 'chk_gen_safety',
        guideKeyword: 'power',
        recommendedGuideIds: ['local-portable-prise-charge']
      },
      leaf_other_mech: {
        type: 'leaf',
        id: 'leaf_other_mech',
        cause: 'Blocage mécanique, poussière ou pièce usée',
        action: 'Retirer doucement tout débris ou papier coincé dans le sens normal du défilement sans forcer les engrenages.',
        safetyWarning: 'Couper le courant avant d’approcher les parties mobiles.',
        quickCheckId: 'chk_gen_cables',
        guideKeyword: 'cleaning',
        recommendedGuideIds: ['local-imprimante-windows-bloquee']
      },
      leaf_other_config: {
        type: 'leaf',
        id: 'leaf_other_config',
        cause: 'Spouleur d’impression, câble USB ou pilote à rétablir',
        action: 'Tester un câble USB court (< 2 m), purger le spouleur Windows ou configurer CUPS sous Linux.',
        safetyWarning: 'Confirmer avec le participant avant toute remise à zéro.',
        quickCheckId: 'chk_gen_cables',
        guideKeyword: 'printer',
        recommendedGuideIds: ['local-imprimante-windows-bloquee', 'local-linux-imprimante-audio']
      }
    }
  },

  // =========================================================================
  // 14. CHECKLIST GUIDÉE — Installer Linux / Réinstaller l'OS
  // =========================================================================
  {
    id: 'service_linux_reinstall',
    mode: 'checklist',
    title: 'Installer Linux / Réinstaller OS',
    keywords: ['linux', 'reinstaller', 'windows', 'macos', 'double boot', 'double demarrage', 'systeme libre'],
    categories: ['laptop', 'pc_tour'],
    startNodeId: '',
    nodes: {},
    checklistSafetyBanner:
      'OBLIGATOIRE : Confirmer avec le visiteur que toutes ses photos et documents sont sauvegardés avant toute modification de disque.',
    checklistGuideKeyword: 'linux',
    checklistGuideIds: ['local-linux-mint-installation', 'local-win-reinstallation'],
    checklistReportPreset: {
      status: 'repare',
      actions: ['Sauvegarde / transfert de données', 'Installation Linux']
    },
    checklistSteps: [
      {
        id: 'step_linux_backup',
        title: '1. Confirmer la sauvegarde des fichiers personnels',
        detail: 'Vérifier sur clé USB ou disque externe que Documents, Photos et Bureau sont bien copiés.',
        safetyWarning: 'Ne jamais formater sans accord explicite du participant.',
        recommendedGuideId: 'local-sauvetage-donnees'
      },
      {
        id: 'step_linux_bios',
        title: '2. Brancher le secteur et accéder au BIOS / UEFI',
        detail: 'Entrer au démarrage (F2, F12, Del ou Option) et noter UEFI + mode SATA (AHCI requis pour Linux).'
      },
      {
        id: 'step_linux_secureboot',
        title: '3. Adapter Secure Boot / Fast Boot si besoin',
        detail: 'Désactiver Fast Boot ; désactiver Secure Boot si la clé Ventoy ou le pilote Wi-Fi l’exige.'
      },
      {
        id: 'step_linux_liveusb',
        title: '4. Tester d’abord en session Live USB',
        detail: 'Vérifier Wi-Fi, son, clavier, pavé tactile et luminosité avant de lancer l’installation.',
        recommendedGuideId: 'local-linux-ventoy-live'
      },
      {
        id: 'step_linux_finish',
        title: '5. Installer, mettre à jour et présenter au visiteur',
        detail: 'Lancer les mises à jour système et montrer navigateur, bureautique et bouton éteindre.',
        recommendedGuideId: 'local-linux-mint-installation'
      }
    ]
  },

  // =========================================================================
  // 15. CHECKLIST GUIDÉE — Nettoyage logiciel & lenteur PC
  // =========================================================================
  {
    id: 'service_clean_tuneup',
    mode: 'checklist',
    title: 'Nettoyage logiciel & lenteur',
    keywords: ['lenteur', 'lent', 'nettoyage', 'virus', 'publicites', 'disque plein', 'mises a jour', 'optimisation'],
    categories: ['laptop', 'pc_tour'],
    startNodeId: '',
    nodes: {},
    checklistSafetyBanner:
      'Demander l’accord du participant avant de désinstaller un programme ou supprimer des fichiers.',
    checklistGuideKeyword: 'ssd',
    checklistGuideIds: ['local-win-lent-optimisation', 'local-win-malwares', 'local-linux-lent-disque'],
    checklistReportPreset: {
      status: 'repare',
      actions: ['Nettoyage logiciels / mises à jour']
    },
    checklistSteps: [
      {
        id: 'step_clean_backup',
        title: '1. Vérifier que les fichiers importants sont à l’abri',
        detail: 'Confirmer avec le participant s’il dispose d’une sauvegarde récente.'
      },
      {
        id: 'step_clean_space_smart',
        title: '2. Contrôler espace disque (> 15 %) et santé SMART',
        detail: 'Un disque saturé ou un vieux HDD mécanique à 100 % explique la majorité des lenteurs.',
        recommendedGuideId: 'local-diag-smart-disque'
      },
      {
        id: 'step_clean_startup',
        title: '3. Alléger les programmes au démarrage',
        detail: 'Désactiver les lanceurs inutiles et repérer les antivirus redondants.',
        recommendedGuideId: 'local-win-lent-optimisation'
      },
      {
        id: 'step_clean_browser',
        title: '4. Nettoyer notifications/extensions et analyse antivirus',
        detail: 'Retirer les notifications web trompeuses, extensions douteuses et lancer Defender.',
        recommendedGuideId: 'local-win-malwares'
      },
      {
        id: 'step_clean_ssd_linux',
        title: '5. Évaluer mises à jour, SSD ou passage à Linux',
        detail: 'Si le PC reste très lent (HDD / 4 Go RAM), proposer un SSD ou une installation Linux.',
        recommendedGuideId: 'local-portable-ssd'
      }
    ]
  },

  // =========================================================================
  // 16. CHECKLIST GUIDÉE — Compte / Courriel / Données
  // =========================================================================
  {
    id: 'service_account_data',
    mode: 'checklist',
    title: 'Compte / Courriel / Données',
    keywords: ['compte', 'courriel', 'mot de passe', 'donnees', 'sauvegarder', 'transferer', 'apple id', 'google', 'photos'],
    categories: ['laptop', 'pc_tour', 'cellulaire', 'tablette', 'autre'],
    startNodeId: '',
    nodes: {},
    checklistSafetyBanner:
      'Confidentialité Loi 25 : toujours laisser le participant saisir lui-même ses mots de passe et ne jamais les noter.',
    checklistGuideKeyword: 'backup',
    checklistGuideIds: ['local-sauvetage-donnees', 'local-win-mot-de-passe', 'local-mac-compte-filevault'],
    checklistReportPreset: {
      status: 'repare',
      actions: ['Sauvegarde / transfert de données']
    },
    checklistSteps: [
      {
        id: 'step_acct_privacy',
        title: '1. Vérifier l’accès au compte avec le participant',
        detail: 'Laisser le visiteur taper ses codes/mots de passe ou utiliser la récupération sur son propre téléphone.'
      },
      {
        id: 'step_acct_space',
        title: '2. Contrôler l’espace sur le support de destination',
        detail: 'Vérifier que la clé USB, le disque externe ou le nouvel appareil a assez d’espace libre.'
      },
      {
        id: 'step_acct_copy',
        title: '3. Copier (sans couper) les dossiers prioritaires',
        detail: 'Copier Photos, Documents, Bureau et favoris navigateur afin de garder l’original intact.',
        recommendedGuideId: 'local-sauvetage-donnees'
      },
      {
        id: 'step_acct_verify',
        title: '4. Ouvrir 2-3 fichiers copiés pour confirmer',
        detail: 'Vérifier avec le visiteur que ses fichiers s’ouvrent bien sur le nouveau support avant de clôturer.'
      }
    ]
  }
];

export function resolveInitialNodeForTree(
  tree: DiagnosticDecisionTreeDef,
  ticket: RepairTicket
): { nodeId: string; skippedReason?: string } {
  if (tree.mode === 'checklist') {
    return { nodeId: '' };
  }

  const triage = ticket.extraData?.triage as TriageDetails | undefined;
  const symptomIds = Array.isArray(triage?.symptomIds)
    ? triage.symptomIds
    : Array.isArray(ticket.extraData?.symptoms)
      ? ticket.extraData.symptoms
      : [];
  const details = Array.isArray(triage?.symptomDetails) ? triage.symptomDetails : [];
  const normDetails = normalizeDiag(details.join(' '));
  const normSymptoms = normalizeDiag(symptomIds.join(' '));
  const normAll = normalizeDiag(`${normSymptoms} ${normDetails} ${ticket.initialDiagnosis || ''}`);

  if (tree.id === 'pc_display') {
    if (normDetails.includes('fissur')) {
      return { nodeId: 'leaf_cracked_panel', skippedReason: 'Dalle fissurée notée à l’accueil' };
    }
    if (normDetails.includes('totalement noir') || triage?.powerState === 'allume') {
      return { nodeId: 'q_ext_monitor', skippedReason: 'Écran noir noté à l’accueil' };
    }
  }

  if (tree.id === 'mobile_display_touch') {
    if (normDetails.includes('fissur')) {
      return { nodeId: 'leaf_mobile_cracked', skippedReason: 'Vitre fissurée notée à l’accueil' };
    }
    if (normDetails.includes('totalement noir')) {
      return { nodeId: 'q_mobile_force_restart', skippedReason: 'Écran noir noté à l’accueil' };
    }
  }

  if (tree.id === 'laptop_battery' && normDetails.includes('gonfl')) {
    return { nodeId: 'leaf_swollen_battery', skippedReason: 'Batterie gonflée signalée à l’accueil' };
  }

  if (tree.id === 'mobile_charge_battery' && normDetails.includes('gonfl')) {
    return { nodeId: 'leaf_mobile_swollen', skippedReason: 'Batterie gonflée signalée à l’accueil' };
  }

  if (tree.id === 'laptop_power') {
    if (normDetails.includes('aucune reaction')) {
      return { nodeId: 'q_charger_test', skippedReason: 'Aucun voyant signalé à l’accueil' };
    }
    if (normDetails.includes('voyant allume')) {
      return { nodeId: 'q_power_reset_test', skippedReason: 'Voyant déjà allumé noté à l’accueil' };
    }
  }

  if (tree.id === 'laptop_input_hinge') {
    if (normSymptoms.includes('charniere') || normDetails.includes('charniere') || normDetails.includes('boitier')) {
      return { nodeId: 'leaf_hinge_damage', skippedReason: 'Charnière / boîtier signalé à l’accueil' };
    }
    if (normDetails.includes('liquide') || triage?.liquidOrDrop) {
      return { nodeId: 'leaf_keyboard_liquid', skippedReason: 'Liquide ou chute signalé à l’accueil' };
    }
    if (normSymptoms.includes('clavier')) {
      return { nodeId: 'q_usb_keyboard', skippedReason: 'Symptôme clavier ciblé depuis l’accueil' };
    }
  }

  if (tree.id === 'mobile_slow_storage' && normAll.includes('stockage satur')) {
    return { nodeId: 'leaf_mobile_storage_full', skippedReason: 'Stockage saturé noté à l’accueil' };
  }

  if (tree.id === 'pc_overheat' && normDetails.includes('depoussierage')) {
    return { nodeId: 'leaf_dust_paste', skippedReason: 'Nettoyage préventif demandé à l’accueil' };
  }

  return { nodeId: tree.startNodeId };
}

export function getRecommendedTreesForTicket(ticket: RepairTicket): {
  trees: DiagnosticDecisionTreeDef[];
  recommendedTreeId: string;
} {
  const categoryTrees = DIAGNOSTIC_DECISION_TREES.filter((tree) =>
    tree.categories.includes(ticket.objectCategory)
  );
  const candidateTrees = categoryTrees.length > 0 ? categoryTrees : DIAGNOSTIC_DECISION_TREES;

  const triage = ticket.extraData?.triage as TriageDetails | undefined;
  const symptomsText = Array.isArray(triage?.symptomIds)
    ? triage.symptomIds.join(' ')
    : Array.isArray(ticket.extraData?.symptoms)
      ? ticket.extraData.symptoms.join(' ')
      : '';
  const detailsText = Array.isArray(triage?.symptomDetails) ? triage.symptomDetails.join(' ') : '';
  const triageText = normalizeDiag(`${symptomsText} ${detailsText} ${ticket.initialDiagnosis || ''}`);
  const objectText = normalizeDiag(ticket.objectName || '');

  const scored = candidateTrees
    .map((tree, idx) => {
      let score = 0;
      for (const kw of tree.keywords) {
        const normKw = normalizeDiag(kw);
        if (!normKw) continue;
        if (triageText.includes(normKw)) score += 4;
        if (objectText.includes(normKw)) score += 1;
      }
      if (triage?.powerState === 'ne_sallume_pas' && (tree.id === 'laptop_power' || tree.id === 'desktop_power')) {
        score += 3;
      }
      return { tree, score, idx };
    })
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));

  return {
    trees: scored.map((s) => s.tree),
    recommendedTreeId: scored[0]?.tree.id || candidateTrees[0].id
  };
}
