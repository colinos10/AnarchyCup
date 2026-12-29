// ==========================================
// 📖 Contenu de /aide : à compléter quand une commande change.
// Chaque catégorie = un écran du guide ; chaque commande a sa fiche détaillée.
// ==========================================

export interface CommandHelp {
  name: string;            // sans le « / »
  who: string;             // qui peut l'utiliser
  summary: string;         // une phrase
  options?: string[];      // « nom : explication » (* = obligatoire)
  example?: string;
  tips?: string[];
}

export interface HelpCategory {
  id: string;
  label: string;
  emoji: string;
  adminOnly: boolean;
  intro: string;
  steps?: string[];        // déroulé pas à pas (affiché numéroté)
  commands: string[];      // fiches listées dans la catégorie
}

const site = () => (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const siteLink = (path = '') => (site() ? `${site()}${path}` : `le site de la ligue${path ? ` (page ${path})` : ''}`);

export const COMMANDS: Record<string, CommandHelp> = {
  'link-ign': {
    name: 'link-ign',
    who: 'Tout le monde',
    summary: 'Relie ton pseudo Paladins à ton compte Discord. À faire une fois, avant de rejoindre une équipe.',
    options: ['pseudo* : ton pseudo exact en jeu', 'plateforme* : PC, PlayStation, Xbox ou Switch', 'role : ton rôle préféré'],
    example: '/link-ign pseudo:Fox plateforme:PC role:Dégâts',
    tips: ['Le même profil se remplit sur le site, page « Profil ».']
  },
  roster: {
    name: 'roster',
    who: 'Tout le monde',
    summary: 'Affiche les joueurs d\'une équipe et leur pseudo Paladins.',
    options: ['equipe* : l\'équipe (liste proposée en tapant)'],
    example: '/roster equipe:[RVL] Revital'
  },
  classement: {
    name: 'classement',
    who: 'Tout le monde',
    summary: 'Classement de la saison en cours, division par division.',
    options: ['division : un numéro pour une seule division (toutes sinon)'],
    tips: ['Départage dans l\'ordre : points, confrontation directe, manches, points de capture.']
  },
  calendrier: {
    name: 'calendrier',
    who: 'Tout le monde',
    summary: 'Prochains matchs ou derniers résultats.',
    options: ['afficher : « Prochains matchs » ou « Résultats »', 'division : une seule division', 'equipe : les matchs d\'une seule équipe'],
    example: '/calendrier afficher:Résultats equipe:RVL'
  },
  'create-team': {
    name: 'create-team',
    who: 'Tout joueur sans équipe (il en devient le capitaine)',
    summary: 'Inscrit une équipe : crée son rôle, sa catégorie, ses salons texte et vocal, et l\'enregistre dans la ligue.',
    options: ['nom* : nom de l\'équipe', 'tag* : 2 à 6 lettres ou chiffres, affiché devant les pseudos', 'logo_fichier ou logo_url : le logo'],
    example: '/create-team nom:Revital tag:RVL',
    tips: [
      'Dans le salon de l\'équipe, le bouton « Modifier les Joueurs » sert à ajouter les coéquipiers.',
      `On peut aussi créer l'équipe et inviter ses joueurs sur ${siteLink('/mon-equipe')}.`,
      'Les inscriptions doivent être ouvertes (statut de saison).'
    ]
  },
  resultat: {
    name: 'resultat',
    who: 'Capitaine de l\'équipe gagnante',
    summary: 'Déclare le score final du match, avec une capture de fin de chaque manche. Le capitaine adverse reçoit des boutons pour confirmer ou contester.',
    options: [
      'mon_equipe* et adversaire* : manches gagnées',
      'capture1* à capture5 : écrans de fin de manche',
      'match : seulement si ce n\'est pas ton match en cours'
    ],
    example: '/resultat mon_equipe:2 adversaire:1 capture1:… capture2:… capture3:…',
    tips: [
      'Confirmé : le résultat devient officiel et entre au classement.',
      'Contesté : le match passe en litige, un admin tranche avec /ligue forcer-resultat.',
      `Même chose possible sur ${siteLink('/mon-equipe')}.`
    ]
  },
  tirage: {
    name: 'tirage',
    who: 'Capitaines du match (et admins)',
    summary: 'Avant chaque manche : tire une carte Siège pas encore jouée dans la série, 2 champions bannis par le bot et l\'équipe qui bannit en premier.',
    options: ['match : inutile si tu tapes la commande dans le fil du match', 'refaire : admin seulement, refait le dernier tirage tant que la manche n\'a pas de résultat'],
    tips: [
      'Possible à partir du check-in (30 min avant le match).',
      'Manche 1 : premier ban au hasard. Ensuite : le perdant de la manche précédente bannit en premier.',
      'Après la manche, un capitaine clique sur l\'équipe gagnante sous le tirage et indique les points de capture du perdant. Un capitaine peut recliquer pour corriger.',
      'Pas de nouveau tirage tant que la manche précédente n\'a pas de résultat.'
    ]
  },
  ligue: {
    name: 'ligue',
    who: 'Admins (permission « Gérer le serveur »)',
    summary: 'Toute la gestion de la saison. Chaque sous-commande a sa fiche : /aide commande:ligue …',
    options: [
      'infos : état de la saison, divisions, équipes pas encore placées',
      'statut : change la phase de la saison',
      'nouvelle-saison : clôt la saison et ouvre les inscriptions de la suivante',
      'divisions : crée D1, D2…',
      'placer : met une équipe dans une division',
      'calendrier : génère les matchs d\'une division',
      'calendrier-supprimer : efface le calendrier d\'une division (sans résultat)',
      'forcer-resultat : impose un résultat officiel',
      'forfait : déclare une équipe forfait',
      'fil : crée tout de suite le fil Discord d\'un match',
      'echeance : compte à rebours de l\'accueil du site',
      'rangs : relit tout de suite les rangs dans Paladins (si une clé est configurée)'
    ],
    tips: ['Toutes les réponses de /ligue ne sont visibles que par toi.']
  },
  'ligue infos': {
    name: 'ligue infos',
    who: 'Admins',
    summary: 'Photo de la saison : statut, divisions et leurs équipes, équipes inscrites mais pas encore placées.',
    tips: ['À lancer avant de générer les calendriers, pour vérifier que personne n\'est oublié.']
  },
  'ligue statut': {
    name: 'ligue statut',
    who: 'Admins',
    summary: 'Change la phase de la saison. La phase décide de ce que les joueurs peuvent faire.',
    options: ['statut* : Inscriptions ouvertes, Seeding, Phase de division, Playoffs, Barrages, Terminée'],
    tips: [
      'Inscriptions ouvertes et Seeding : création d\'équipe libre sur Discord et sur le site.',
      'Dissolution d\'équipe par le capitaine : seulement pendant les inscriptions.',
      'Phase de division et Playoffs : chaque joueur ajouté à un roster utilise un joker (2 par équipe et par saison).',
      'Barrages et Terminée : rosters gelés.'
    ]
  },
  'ligue nouvelle-saison': {
    name: 'ligue nouvelle-saison',
    who: 'Admins',
    summary: 'Termine la saison en cours et crée la suivante, inscriptions ouvertes. Le classement de l\'ancienne saison reste en base.',
    tips: ['À faire une fois les barrages joués. Pas de retour en arrière.']
  },
  'ligue divisions': {
    name: 'ligue divisions',
    who: 'Admins',
    summary: 'Crée les divisions de la saison : D1 (la plus forte), D2, etc.',
    options: ['nombre* : combien de divisions'],
    example: '/ligue divisions nombre:2'
  },
  'ligue placer': {
    name: 'ligue placer',
    who: 'Admins',
    summary: 'Place une équipe dans une division (ou la déplace).',
    options: ['equipe* : le tag (liste proposée)', 'division* : 1 pour D1, 2 pour D2…'],
    example: '/ligue placer equipe:RVL division:1',
    tips: ['À faire avant /ligue calendrier : une équipe placée après n\'aura pas de matchs.']
  },
  'ligue calendrier': {
    name: 'ligue calendrier',
    who: 'Admins',
    summary: 'Génère tous les matchs d\'une division : chaque équipe affronte une fois chacune des autres, avec des dates et une alternance équitable.',
    options: [
      'division* : le numéro',
      'debut* : date de la journée 1 (AAAA-MM-JJ)',
      'heure* : heure de Paris (HH:MM)',
      'format : Bo1, Bo3 (par défaut) ou Bo5',
      'rythme : 2 journées par week-end (samedi + dimanche) ou 1 par semaine'
    ],
    example: '/ligue calendrier division:1 debut:2027-01-09 heure:20:30 format:Bo3 rythme:2 journées par week-end',
    tips: ['Avec un nombre impair d\'équipes, une équipe est exemptée à chaque journée.', 'Une erreur ? /ligue calendrier-supprimer puis recommence (tant qu\'aucun résultat n\'est saisi).']
  },
  'ligue calendrier-supprimer': {
    name: 'ligue calendrier-supprimer',
    who: 'Admins',
    summary: 'Efface tous les matchs d\'une division, seulement si aucun n\'a encore de résultat.',
    options: ['division* : le numéro']
  },
  'ligue forcer-resultat': {
    name: 'ligue forcer-resultat',
    who: 'Admins',
    summary: 'Impose le résultat officiel d\'un match : litige tranché, score jamais déclaré, erreur à corriger.',
    options: ['match* : le match (liste proposée)', 'score_a* : manches de la 1re équipe affichée dans le match', 'score_b* : manches de la 2e'],
    tips: ['Vérifie l\'ordre des équipes dans la liste avant de taper les scores.', 'Le score doit être possible pour le format (ex. 2-0 ou 2-1 en Bo3).']
  },
  'ligue forfait': {
    name: 'ligue forfait',
    who: 'Admins',
    summary: 'Déclare une équipe forfait : défaite 0-2 en Bo3, aucun point.',
    options: ['match* : le match', 'equipe* : le tag de l\'équipe forfait'],
    tips: ['Le bot avertit à partir de 2 forfaits dans la saison (exclusion prévue par le règlement, à appliquer par les admins).']
  },
  'ligue echeance': {
    name: 'ligue echeance',
    who: 'Admins',
    summary: 'Affiche un compte à rebours sur l\'accueil du site (ex. « Début du seeding »). Sans échéance, l\'accueil compte jusqu\'au prochain match.',
    options: ['libelle : ce qui commence', 'date : AAAA-MM-JJ', 'heure : heure de Paris', 'effacer : retire le compte à rebours'],
    example: '/ligue echeance libelle:Début du seeding date:2027-02-06 heure:14:00'
  },
  'ligue rangs': {
    name: 'ligue rangs',
    who: 'Admins',
    summary: 'Relit tout de suite les rangs classés des joueurs dans l\'API Hi-Rez. Sinon, le bot le fait tout seul toutes les 12 heures.',
    tips: ['Ne marche qu\'avec une clé : TEMPEST_API_KEY (Tempest Stats) ou HIREZ_DEV_ID et HIREZ_AUTH_KEY (Hi-Rez).', 'Les joueurs qui masquent leur profil dans le jeu gardent leur rang déclaré.']
  },
  'ligue fil': {
    name: 'ligue fil',
    who: 'Admins',
    summary: 'Crée le fil privé d\'un match sans attendre les 24 h avant. Utile pour tester ou pour un match avancé.',
    options: ['match* : le match']
  },
  'delete-team': {
    name: 'delete-team',
    who: 'Admins',
    summary: 'Supprime une équipe : sa catégorie, ses salons, son rôle, les tags des pseudos, et la dissout dans la ligue.',
    options: ['team* : le rôle de l\'équipe'],
    tips: ['Irréversible. Pendant la saison, préfère un forfait ou une exclusion décidée par les admins.']
  },
  draft: {
    name: 'draft',
    who: 'Admins et casters',
    summary: 'Ouvre le panneau de contrôle de la draft des champions affichée dans OBS.'
  },
  veto: {
    name: 'veto',
    who: 'Tout le monde',
    summary: 'Pick & ban de cartes avec l\'équipe adverse, affiché en overlay.',
    options: ['adversaire* : le capitaine adverse', 'format* : BO1, BO3 ou BO5'],
    tips: ['Pour les matchs amicaux ou les shows. En ligue, la carte est tirée au sort par /tirage.']
  },
  prediction: {
    name: 'prediction',
    who: 'Administrateurs du serveur',
    summary: 'Pronostics des spectateurs dans l\'extension Twitch.',
    options: ['start : question*, option1*, option2*, duree (secondes)', 'resolve : gagnant* (option 1 ou 2)'],
    example: '/prediction start question:Qui gagne la manche ? option1:RVL option2:ALP duree:90'
  },
  'send-rules': {
    name: 'send-rules',
    who: 'Administrateurs du serveur',
    summary: 'Publie le règlement dans un salon.',
    options: ['salon : où le publier (le salon actuel sinon)'],
    tips: [`Le règlement complet est aussi sur ${siteLink('/reglement')}.`]
  },
  'stats-setup': {
    name: 'stats-setup',
    who: 'Admins',
    summary: 'Installe ou règle les salons compteurs (équipes inscrites, joueurs…).',
    options: ['max_equipes : nombre maximum d\'équipes affiché']
  },
  aide: {
    name: 'aide',
    who: 'Tout le monde',
    summary: 'Ce guide. Les parties admin ne s\'affichent qu\'aux admins.',
    options: ['commande : la fiche détaillée d\'une commande', 'publier : admin, poste le guide (avec son menu) dans le salon'],
    example: '/aide commande:ligue calendrier'
  }
};

export const CATEGORIES: HelpCategory[] = [
  {
    id: 'joueurs',
    label: 'Joueurs',
    emoji: '🎮',
    adminOnly: false,
    intro: 'Ce que tout le monde peut faire.',
    steps: [
      'Relie ton pseudo Paladins avec /link-ign (ou sur la page Profil du site).',
      'Sur la page Profil du site, indique ton rang classé et ajoute une capture de ton écran de classé : le staff le vérifie et ton rang s\'affiche avec une coche.',
      'Trouve une équipe : page Recrutement du site, ou demande à un capitaine de t\'inviter.',
      'Suis la ligue avec /calendrier et /classement.'
    ],
    commands: ['link-ign', 'roster', 'calendrier', 'classement', 'aide']
  },
  {
    id: 'capitaines',
    label: 'Capitaines',
    emoji: '👑',
    adminOnly: false,
    intro: 'Le capitaine représente l\'équipe : il l\'inscrit, fait le check-in, lance les tirages et déclare le score.',
    steps: [
      'Crée l\'équipe avec /create-team ou sur la page Mon équipe du site.',
      'Ajoute tes joueurs (bouton dans le salon de l\'équipe, ou invitations sur le site). 5 titulaires, 2 remplaçants maximum.',
      'Le jour du match, suis l\'écran « Jour de match ».',
      'Après la victoire, déclare le score avec /resultat ; si tu as perdu, confirme ou conteste le score adverse.'
    ],
    commands: ['create-team', 'tirage', 'resultat']
  },
  {
    id: 'match',
    label: 'Jour de match',
    emoji: '⚔️',
    adminOnly: false,
    intro: 'Tout se passe dans le fil privé du match, créé par le bot 24 h avant.',
    steps: [
      'Le fil donne l\'heure, le format, et le nom et le mot de passe de la partie personnalisée (le capitaine de la 1re équipe la crée).',
      'Check-in : entre 30 et 15 min avant, chaque capitaine clique sur « Je suis là ». Une équipe absente : les admins sont prévenus dans le fil.',
      'Avant chaque manche : /tirage dans le fil (carte, 2 bans du bot, premier ban).',
      'Après chaque manche : un capitaine clique sur l\'équipe gagnante et indique les points de capture du perdant.',
      'Fin de série : le bot l\'annonce, le capitaine gagnant fait /resultat avec les captures, l\'adversaire confirme.',
      'Pas de stream ? Le bouton « Mon lien POV » donne un lien de partage d\'écran pour les casters (Chrome ou Edge, sur le PC de jeu).'
    ],
    commands: ['tirage', 'resultat']
  },
  {
    id: 'saison',
    label: 'Admins : gérer une saison',
    emoji: '🗓️',
    adminOnly: true,
    intro: 'Le déroulé d\'une saison, dans l\'ordre. Toutes ces commandes répondent en privé. Tout se fait aussi sur le site, dans l\'espace admin (/admin, lien « Admin » en haut).',
    steps: [
      'Ouvrir les inscriptions : /ligue nouvelle-saison (ou /ligue statut Inscriptions ouvertes pour la toute première).',
      'Les équipes s\'inscrivent (Discord ou site). Suivre avec /ligue infos.',
      'Créer les divisions : /ligue divisions nombre:2.',
      'Placer chaque équipe : /ligue placer equipe:RVL division:1. Vérifier avec /ligue infos qu\'il ne reste personne.',
      'Générer les matchs de chaque division : /ligue calendrier …',
      'Lancer la phase : /ligue statut Phase de division. Les fils, le check-in et les tirages tournent seuls.',
      'Après la phase de division : /ligue statut Playoffs, puis Barrages. Le bot ne crée pas encore ces matchs : pour l\'instant, ils s\'organisent à la main.',
      'Fin de saison : /ligue statut Terminée, puis /ligue nouvelle-saison.'
    ],
    commands: ['ligue echeance', 'ligue infos', 'ligue statut', 'ligue nouvelle-saison', 'ligue divisions', 'ligue placer', 'ligue calendrier', 'ligue calendrier-supprimer']
  },
  {
    id: 'litiges',
    label: 'Admins : matchs et litiges',
    emoji: '⚖️',
    adminOnly: true,
    intro: 'Quand un match ne se passe pas comme prévu.',
    steps: [
      'Équipe absente au check-in : attendre, reporter, ou /ligue forfait.',
      'Score contesté : le match est « en litige ». Regarder les captures, trancher avec /ligue forcer-resultat.',
      'Score jamais déclaré : /ligue forcer-resultat.',
      'Mauvais tirage avant la manche : /tirage refaire:True dans le fil.',
      'Besoin du fil plus tôt : /ligue fil.',
      'Rangs : quand un joueur déclare son rang avec une capture, une demande arrive dans le salon du staff. « Valider le rang » ajoute la coche, « Refuser » retire la capture et le joueur est prévenu.'
    ],
    commands: ['ligue forcer-resultat', 'ligue forfait', 'ligue fil', 'ligue rangs', 'tirage', 'delete-team']
  },
  {
    id: 'stream',
    label: 'Admins : stream et casters',
    emoji: '🎬',
    adminOnly: true,
    intro: 'Overlays OBS, draft, pronostics Twitch et POV des joueurs.',
    steps: [
      'Overlays à ajouter en source navigateur dans OBS (adresse du bot) : /draft/caster?key=ADMIN_API_TOKEN (tableau de bord caster), /veto, /rosters, /match (bandeau, suit le score de la série tout seul).',
      'POV : dans le fil du match, « Liens casters » donne un lien par joueur à mettre en source navigateur (réservé aux admins et au rôle caster). Écran noir = le joueur n\'a pas ouvert son lien.',
      'Pronostics : /prediction start, puis /prediction resolve.'
    ],
    commands: ['draft', 'veto', 'prediction']
  },
  {
    id: 'config',
    label: 'Admins : réglages',
    emoji: '⚙️',
    adminOnly: true,
    intro: 'Mise en place du serveur et variables du conteneur.',
    steps: [
      'MATCH_CHANNEL_ID : salon où le bot crée les fils de match (obligatoire pour le jour de match).',
      'LEAGUE_ADMIN_ROLE_ID : rôle des admins de la ligue. Il est mentionné quand une équipe rate son check-in et donne accès à l\'espace admin du site (comme la permission « Gérer le serveur »).',
      'CASTER_ROLE_ID : rôle qui voit les liens POV.',
      'RESULTS_CHANNEL_ID : salon où les résultats officiels sont annoncés.',
      'STAFF_CHANNEL_ID : salon où arrivent les demandes « Contacter le staff » du site (boutons « Je m\'en occupe » et « Clore »).',
      'TEMPEST_API_KEY (ou HIREZ_DEV_ID et HIREZ_AUTH_KEY) : clé pour lire les rangs automatiquement (facultatif).',
      'Après un changement de variable : redémarrer le conteneur.'
    ],
    commands: ['send-rules', 'stats-setup']
  }
];

export function categoriesFor(isAdmin: boolean): HelpCategory[] {
  return CATEGORIES.filter((c) => isAdmin || !c.adminOnly);
}

export function isAdminCommand(name: string): boolean {
  const inPublic = CATEGORIES.filter((c) => !c.adminOnly).some((c) => c.commands.includes(name));
  return !inPublic;
}
