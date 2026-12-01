import { DONNEES, cmd, type FicheSource } from './helpers';

export const FICHES_MOBILES: FicheSource[] = [
  {
    id: 'cellulaire-port-charge',
    titre: 'Cellulaire ou tablette qui charge mal : nettoyer ou évaluer le port USB-C / Lightning',
    appareil: 'Cellulaire ou tablette',
    categories: ['cellulaire', 'tablette'],
    domaines: ['alimentation', 'clavier_ports'],
    difficulte: 'Facile',
    duree: '10 - 35 min',
    intro:
      'Un câble qui ressort tout seul ou ne charge qu’en tordant la fiche provient dans 80 % des cas de peluches de poche compressées tout au fond du port. Un nettoyage prudent règle le souci sans ouvrir un écran collé.',
    outils: ['Lampe de poche', 'Cure-dent en bois taillé fin ou outil plastique fin', 'Alcool > 90 %', 'Câble & bloc chargeur de test'],
    pieces: ['Carte fille / nappe port de charge du modèle exact'],
    recherche: 'phone charging port cleaning replacement',
    motsCles: ['port charge', 'usb-c', 'lightning', 'peluche', 'poussiere', 'cable lache', 'humidite'],
    actionsSuggerees: ['Test chargeur / connectique'],
    pieceSuggerree: "Bloc d'alimentation / Chargeur",
    criteresArret: {
      repare: 'Le câble s’enclenche avec un clic franc et charge stable sans faux contact.',
      pieceACommander: 'Module/nappe port de charge du modèle exact.',
      boutiqueInsertech: 'Orientation vers atelier spécialisé si port soudé sur carte mère.',
      irreparable: 'Port arraché avec pistes carte mère manquantes et appareil trop ancien.'
    },
    etapes: [
      {
        titre: 'Écarter le câble, le bloc secteur et la détection d’humidité',
        lignes: [
          'Tester avec un câble et un bloc chargeur certifiés connus sains.',
          'Si Android/iPhone affiche une alerte « Humidité détectée dans le port », éteindre l’appareil et laisser sécher à l’air libre (jamais de sèche-cheveux chaud).'
        ]
      },
      {
        titre: 'Déloger la bourre tassée sans court-circuit',
        lignes: [
          '!Éteindre l’appareil. Ne JAMAIS insérer d’aiguille, trombone ou pince métallique dans le port : risque immédiat de court-circuit ou de casser les broches.',
          'Éclairer le fond du port et gratter très doucement le fond autour de la languette centrale (USB-C) avec un cure-dent taillé en biseau fin.',
          'Finir avec une pointe à peine humide d’alcool isopropylique > 90 %, laisser sécher 5 minutes avant de brancher.'
        ],
        detail:
          'Piège fréquent : sur Lightning (iPhone), les broches dorées sont sur le bas du port — nettoyer doucement le fond sans frotter les contacts. Sur USB-C, ne jamais faire levier contre la fragile languette centrale.'
      },
      {
        titre: 'Évaluer si le port est cassé',
        lignes: [
          'Si le câble ne tient toujours pas après nettoyage complet et présente des broches tordues/brûlées, noter la référence du modèle pour remplacement (carte fille sur majorité d’Android).'
        ]
      }
    ]
  },
  {
    id: 'cellulaire-batterie',
    titre: 'Batterie mobile usée ou gonflée : test d’état, sécurité et remplacement',
    appareil: 'Cellulaire ou tablette',
    categories: ['cellulaire', 'tablette'],
    domaines: ['batterie'],
    difficulte: 'Difficile',
    duree: '40 - 90 min',
    intro:
      'Sous 80 % de capacité maximale ou > 500 cycles, un téléphone coupe brutalement à 20–30 % ou au froid. Attention : si le dos ou la vitre se soulève, la batterie est gonflée et impose des précautions strictes.',
    outils: ['Spatules & médiators plastique', 'Ventouse', 'Plaque chauffante 60 °C', 'Tournevis Pentalobe/Tri-wing/PH000', 'Alcool > 90 %'],
    pieces: ['Batterie du modèle exact + adhésifs batterie + joint d’écran'],
    recherche: 'phone battery replacement',
    motsCles: ['batterie telephone', 'gonflee', '80%', 'coupe', 'iphone', 'samsung', 'pixel'],
    actionsSuggerees: ['Diagnostic partagé avec le visiteur'],
    pieceSuggerree: 'Batterie de remplacement',
    criteresArret: {
      repare: 'Batterie neuve chargée, capteur température fonctionnel, appareil refermé proprement.',
      pieceACommander: 'Batterie exacte + adhésifs prédécoupés + joint d’étanchéité.',
      boutiqueInsertech: 'Ouverture d’écran/dos collé réalisée en atelier avec plaque chauffante.',
      irreparable: 'Batterie percée/fumante (évacuer dehors) ou connecteur FPC carte mère arraché.'
    },
    etapes: [
      {
        titre: 'Vérifier l’état et repérer tout gonflement avant de toucher',
        lignes: [
          '!Si l’écran ou la vitre arrière se décolle/bombe, NE PLUS charger ni presser l’appareil.',
          'Sur iPhone : Réglages > Batterie > État de la batterie (< 80 % = à changer). Sur Android : code `*#*#4636#*#*` ou appli Samsung Members.'
        ]
      },
      {
        titre: 'Ouvrir prudemment (sous 25 % de charge)',
        lignes: [
          'Décharger la batterie sous 25 % avant ouverture (moins réactive en cas d’incident).',
          'Chauffer modérément le pourtour (60 °C max), créer un jour avec la ventouse et glisser le médiator sans dépasser 4–5 mm de profondeur (nappes fragiles sur les bords !).',
          'Débrancher immédiatement la batterie avant toute autre nappe.'
        ],
        detail:
          'Sur iPhone 12 à 15, l’ouverture se fait souvent par l’écran et les nappes sont extrêmement courtes : toujours vérifier le sens d’ouverture exact du modèle sur iFixit.'
      },
      {
        titre: 'Retirer les languettes adhésives et recycler',
        lignes: [
          'Tirer les languettes d’adhésif très lentement bien à plat ; si elles cassent, déposer quelques gouttes d’alcool > 90 % sur les bords et attendre 3 minutes.',
          '!Ne JAMAIS faire levier sous une batterie lithium avec un outil métallique.',
          'Prévenir le participant que l’étanchéité IP d’origine n’est plus garantie et recycler l’ancienne batterie.'
        ]
      }
    ]
  },
  {
    id: 'cellulaire-ecran',
    titre: 'Écran de cellulaire/tablette noir, fissuré ou tactile fou : diagnostic et remplacement',
    appareil: 'Cellulaire ou tablette',
    categories: ['cellulaire', 'tablette'],
    domaines: ['ecran'],
    difficulte: 'Difficile',
    duree: '45 - 110 min',
    intro:
      'Un écran noir sur un téléphone qui vibre encore peut simplement être figé (redémarrage matériel forcé), avoir une nappe déclipsée suite à une chute ou une dalle OLED fendue sous une vitre intacte.',
    outils: ['Ventouse & médiators', 'Plaque chauffante', 'Ruban adhésif large', 'Lunettes de protection', 'Tournevis de précision'],
    pieces: ['Bloc écran complet (vitre + dalle) du modèle exact + joint'],
    recherche: 'phone screen replacement',
    motsCles: ['ecran noir', 'tactile', 'fissure', 'redemarrage force', 'oled', 'lcd', 'true tone', 'face id'],
    actionsSuggerees: ['Sauvegarde / transfert de données', 'Diagnostic partagé avec le visiteur'],
    pieceSuggerree: "Dalle d'écran / Câble vidéo",
    criteresArret: {
      repare: 'Affichage uniforme sans taches et tactile fluide sur les 4 bords et coins.',
      pieceACommander: 'Bloc écran complet exact (éviter dalle LCD bas de gamme sur modèle OLED d’origine).',
      boutiqueInsertech: 'Sauvegarde par adaptateur HDMI/souris USB OTG ou remplacement en atelier.',
      irreparable: 'Coût de la dalle OLED supérieur à la valeur de l’appareil reconditionné.'
    },
    etapes: [
      {
        titre: 'Tester le redémarrage matériel forcé et isoler la panne',
        lignes: [
          'Si l’appareil vibre/sonne mais reste noir : tenter un redémarrage forcé (iPhone récent : Vol+ bref, Vol- bref, maintenir Power 15 s ; Android : Vol- + Power 15 s).',
          'Si le tactile est bloqué mais l’écran affiche : brancher une souris USB via adaptateur OTG pour sauvegarder les données !',
          'Retirer d’abord toute vitre de protection fissurée ou humide.'
        ],
        detail:
          'Un choc peut casser la couche OLED interne sans fissurer la vitre extérieure : observer sous lumière rasante pour repérer une micro-fêlure violette/noire.'
      },
      {
        titre: 'Sécuriser les éclats et sauvegarder avant démontage',
        lignes: [
          DONNEES,
          '!Poser un ruban adhésif d’emballage transparent sur toute vitre fissurée pour retenir les éclats et porter des lunettes de protection.',
          'Débrancher la batterie avant de déconnecter les nappes écran.'
        ]
      },
      {
        titre: 'Tester le nouvel écran avant de refermer et préserver les capteurs',
        lignes: [
          'Transférer les modules fixés à l’ancien écran (capteur proximité/Face ID iPhone : ne jamais plier ni abîmer cette nappe sous peine de perdre Face ID).',
          'Brancher le nouvel écran et la batterie pour tester tactile + luminosité AVANT de coller le joint.'
        ]
      }
    ]
  },
  {
    id: 'cellulaire-eau',
    titre: 'Cellulaire ou tablette tombé dans l’eau : urgence coupure et désoxydation',
    appareil: 'Cellulaire ou tablette',
    categories: ['cellulaire', 'tablette'],
    domaines: ['alimentation', 'batterie'],
    difficulte: 'Moyen',
    duree: '30 - 90 min',
    intro:
      'Ce n’est pas l’eau pure qui tue l’électronique, mais le courant électrique passant à travers les minéraux/sucre (corrosion galvanique). Couper la batterie au plus vite et brosser à l’alcool > 90 % sauve souvent l’appareil.',
    outils: ['Alcool isopropylique > 90 %', 'Brosse antistatique souple', 'Outils ouverture', 'Tournevis de précision'],
    pieces: ['Batterie ou nappe de charge si oxydée'],
    recherche: 'phone water damage repair',
    motsCles: ['eau', 'liquide', 'tombe dans leau', 'corrosion', 'oxydation', 'riz'],
    actionsSuggerees: ['Diagnostic partagé avec le visiteur'],
    criteresArret: {
      repare: 'Carte mère nettoyée, sèche, appareil démarre et sauvegarde immédiate réalisée.',
      pieceACommander: 'Batterie ou sous-carte de charge si connecteur rongé.',
      boutiqueInsertech: 'Nettoyage complet carte mère en atelier.',
      irreparable: 'Oxydation avancée ayant rongé les composants BGA/PMIC.'
    },
    etapes: [
      {
        titre: 'Premiers gestes d’urgence (sans allumer)',
        lignes: [
          '!Ne PAS allumer, ne PAS brancher le chargeur, ne PAS secouer ni chauffer fort.',
          'Éteindre immédiatement s’il tourne encore, retirer coque, tiroir SIM et microSD.',
          'i:Le riz est inutile et dépose de la poussière collante : il retarde la vraie désoxydation.'
        ]
      },
      {
        titre: 'Ouvrir et déconnecter la batterie en premier',
        lignes: [
          'Ouvrir selon le modèle (guide iFixit) et débrancher la batterie dès que possible pour stopper l’électrolyse.'
        ]
      },
      {
        titre: 'Nettoyer la corrosion et sauvegarder d’urgence',
        lignes: [
          'Brosser doucement toute trace blanche/verte autour des connecteurs FPC et puces avec de l’alcool > 90 %.',
          'Laisser sécher au moins 1 h à l’air ventilé avant test.',
          '!Prévenir le participant de sauvegarder immédiatement ses photos si le téléphone redémarre : une corrosion résiduelle peut réapparaître des semaines plus tard.'
        ]
      }
    ]
  },
  {
    id: 'tablette-android-lente',
    titre: 'Tablette ou cellulaire Android lent : stockage, WebView et réinitialisation sans blocage FRP',
    appareil: 'Tablette ou cellulaire Android',
    categories: ['tablette', 'cellulaire'],
    domaines: ['lenteur_os'],
    difficulte: 'Très facile',
    duree: '20 - 45 min',
    intro:
      'Les tablettes et téléphones Android à 16–32 Go saturent très vite à cause des caches vidéo/WhatsApp et d’un Android System WebView obsolète. Attention avant une réinitialisation d’usine : vérifier le compte Google pour éviter le verrou antivol FRP.',
    outils: ['Câble USB transfert photos', 'PC ou carte microSD'],
    pieces: ['Carte microSD si prise en charge'],
    recherche: 'Android tablet slow factory reset',
    motsCles: ['android lent', 'stockage plein', 'webview', 'frp', 'reinitialiser', 'cache', 'tablette'],
    actionsSuggerees: ['Sauvegarde / transfert de données', 'Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: '> 20 % d’espace libre, applis essentielles et WebView à jour, navigation fluide.',
      pieceACommander: 'Carte microSD (attention : certaines tablettes ne permettent plus d’y déplacer les applis).',
      boutiqueInsertech: 'Transfert photos et remise à zéro guidée.',
      irreparable: 'Mémoire flash eMMC soudée passée en lecture seule (données figées même après reset).'
    },
    etapes: [
      {
        titre: 'Libérer le stockage interne (règle des 15–20 %)',
        lignes: [
          DONNEES,
          'Paramètres > Stockage : copier photos/vidéos sur PC ou carte microSD puis vider la corbeille de Galerie/Google Photos (qui garde les fichiers 30–60 jours !).',
          'Vider le cache (jamais « Effacer les données » sans prévenir) des applis lourdes : navigateurs, YouTube, réseaux sociaux.'
        ]
      },
      {
        titre: 'Mettre à jour Android System WebView et Chrome',
        lignes: [
          'Un WebView ancien fait planter la moitié des applications (banque, courriel, formulaires).',
          'Désactiver les applications préinstallées inutiles et les widgets animés.'
        ]
      },
      {
        titre: 'Réinitialisation d’usine : protéger contre le blocage FRP',
        lignes: [
          '!OBLIGATOIRE avant de réinitialiser : vérifier la sauvegarde ET retirer le compte Google dans Paramètres > Comptes (ou confirmer que le participant connaît son mot de passe Google pour passer la protection antivol FRP).'
        ],
        detail:
          'Si on réinitialise depuis le mode Recovery Android sans supprimer le compte Google d’abord, l’appareil exigera impérativement cet identifiant et mot de passe Google au redémarrage (Factory Reset Protection).'
      }
    ]
  },
  {
    id: 'ios-bloque-stockage',
    titre: 'iPhone ou iPad bloqué / stockage plein : libérer « Données système » et restaurer',
    appareil: 'iPhone ou iPad',
    categories: ['cellulaire', 'tablette'],
    domaines: ['lenteur_os', 'ecran'],
    difficulte: 'Facile',
    duree: '20 - 50 min',
    intro:
      'iPhone qui boucle sur la pomme parce que le stockage était à 100 % ou iPad ralenti par 15 Go de « Données système » : comment redémarrer de force, libérer l’espace ou lancer une mise à jour sans effacer via Finder/iTunes.',
    outils: ['Câble Lightning / USB-C fiable', 'PC avec Appareils Apple/iTunes ou Mac'],
    pieces: [],
    recherche: 'iPhone stuck Apple logo storage full update',
    motsCles: ['iphone', 'ipad', 'logo apple', 'boucle', 'stockage sature', 'donnees systeme', 'dfu', 'recovery'],
    actionsSuggerees: ['Sauvegarde / transfert de données', 'Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'iOS démarré avec >= 5–10 Go libres et sauvegarde confirmée.',
      pieceACommander: 'Aucune.',
      boutiqueInsertech: 'Sauvegarde et mise à jour/restauration en atelier.',
      irreparable: 'Verrouillage d’activation Apple ID inconnu ou erreur NAND matérielle (4013/9 répétées sur câble/PC différents).'
    },
    etapes: [
      {
        titre: 'Si iOS démarre : purger « Données système » et photos supprimées',
        lignes: [
          DONNEES,
          'Réglages > Général > Stockage iPhone : vider l’album « Supprimés récemment » dans Photos et nettoyer les caches Safari / Messages.',
          'Faire une sauvegarde sur PC/Mac ou iCloud avant toute mise à jour iOS.'
        ]
      },
      {
        titre: 'Si bloqué sur la pomme (souvent causé par stockage plein à 0 Mo)',
        lignes: [
          '!NE PAS cliquer « Restaurer » sur PC/Mac (cela efface tout) : tenter d’abord « Mettre à jour » en Mode Récupération.',
          'Brancher au PC/Mac, passer en Mode Récupération (iPhone 8+ : Vol+ bref, Vol- bref, maintenir Power jusqu’à l’écran câble+ordinateur) et choisir **Mettre à jour**.'
        ],
        detail:
          'Si l’erreur 4013 apparaît pendant la mise à jour, tester un autre câble Apple certifié et un port USB direct sur le PC (jamais un hub) avant de soupçonner la carte mère.'
      },
      {
        titre: 'Vérifier l’identifiant Apple si une restauration complète est décidée',
        lignes: [
          'Confirmer que le participant connaît son identifiant Apple et son mot de passe (Activation Lock) avant d’effacer l’appareil.'
        ]
      }
    ]
  }
];
