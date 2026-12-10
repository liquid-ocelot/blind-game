export type Locale = 'fr' | 'en';

export const translations = {
  fr: {
    // Home
    'home.subtitle':
      'Le blind test musical à jouer entre amis. Écoute, devine, et prends la tête du classement.',
    'home.createRoom': 'Créer un salon',
    'home.connecting': 'Connexion au serveur…',
    'home.joinRoom': 'Rejoindre un salon',
    'home.howItWorks': 'Comment ça marche',
    'home.step': 'ÉTAPE {n}',
    'home.step1.title': 'Crée un salon',
    'home.step1.text':
      'Choisis solo ou équipes, active le mashup si tu veux, puis le nombre de manches et les bonus.',
    'home.step2.title': 'Invite tes amis',
    'home.step2.text':
      'Partage le code du salon ou fais scanner le QR code pour les faire entrer.',
    'home.step3.title': 'Devine les morceaux',
    'home.step3.text':
      'Trouve le titre avant les autres : plus tu réponds vite, plus tu marques de points.',
    'home.feature.soloTeam': 'Solo ou par équipe',
    'home.feature.mashup': 'Mashup',
    'home.feature.artistBonus': 'Bonus artiste',
    'home.feature.realtime': 'Temps réel',
    'home.feature.mobile': 'Rejoindre depuis un téléphone',

    // Join
    'join.title': 'Rejoindre un salon',
    'join.playerName': 'Nom du joueur',
    'join.playerNamePlaceholder': 'Ton pseudo',
    'join.roomCode': 'Code du salon',
    'join.roomCodePlaceholder': 'Ex: ABCD',
    'join.submit': 'Rejoindre',
    'join.backHome': "Retour à l'accueil",
    'join.errorDefault': 'Impossible de rejoindre ce salon',

    // QR Code
    'qr.title': 'Rejoindre en scannant',
    'qr.alt': 'QR code pour rejoindre le salon {code}',
    'qr.localhostHint':
      "Cette adresse est locale : ouvre le site via l'IP du réseau (ou définis NEXT_PUBLIC_PUBLIC_URL) pour que les téléphones puissent la joindre.",

    // Reactions
    'reactions.title': 'Réactions en direct',
    'reactions.ariaSend': 'Envoyer la réaction {emoji}',

    // Host live stats
    'stats.title': 'Statistiques en direct (hôte)',
    'stats.subtitle':
      'Temps moyen de réponse par joueur et taux de réussite par morceau',
    'stats.show': 'Afficher',
    'stats.hide': 'Masquer',
    'stats.avgByPlayer': '⏱️ Temps moyen par joueur',
    'stats.noPlayers': 'Aucun joueur connecté.',
    'stats.found': '{n} trouvé',
    'stats.foundPlural': '{n} trouvés',
    'stats.fastestTitle': 'Meilleur temps',
    'stats.successByTrack': '🎯 Taux de réussite par morceau',
    'stats.waitingFirstRound': 'En attente de la première manche…',
    'stats.currentTrackHidden': 'Morceau en cours…',
    'stats.avgPrefix': 'moy.',

    // Room (host)
    'room.title': 'Salon de jeu',
    'room.hostBadge': '👑 Hôte / Maître du jeu',
    'room.playerBadge': '🎮 Joueur',
    'room.startGame': 'Lancer la partie',
    'room.restartWithConfig': 'Relancer avec cette configuration',
    'room.waitingHost': "En attente de l'hôte pour lancer la partie...",
    'room.waitingPlayers': 'En attente de joueurs...',
    'room.roundsCount': 'Nombre de manches :',
    'room.minRounds': 'Min : 5 manches',
    'room.maxRounds': 'Max : 20 manches',
    'room.estimatedDuration': 'Durée estimée :',
    'room.about': 'environ {duration}',
    'room.ifFullRounds': "· si chaque manche va jusqu'au bout",
    'room.roundDuration': "Durée d'une manche :",
    'room.typoTolerance': 'Tolérance aux fautes :',
    'room.typoToleranceDesc':
      'Accepte 1 faute de frappe par mot de plus de 4 lettres dans les réponses.',
    'room.enabled': '✓ Activé',
    'room.disabled': '✕ Désactivé',

    // Play (player)
    'play.submitTitle': 'Valider le titre',
    'play.lastAnswer': 'Dernière réponse envoyée :',
    'play.roundEnded': 'Fin de la manche {round}',
    'play.personalScore': 'Score personnel : {score} pts',
    'play.individualScores': 'Scores individuels',
    'play.leaderboard': 'Classement',
    'play.you': '(Vous)',
    'play.gameFinished': 'Partie terminée !',
    'play.finalScore': 'Votre score final : {score} pts',
  },
  en: {
    // Home
    'home.subtitle':
      'The musical blind test to play with friends. Listen, guess, and top the leaderboard.',
    'home.createRoom': 'Create a room',
    'home.connecting': 'Connecting to server…',
    'home.joinRoom': 'Join a room',
    'home.howItWorks': 'How it works',
    'home.step': 'STEP {n}',
    'home.step1.title': 'Create a room',
    'home.step1.text':
      'Choose solo or teams, enable mashup if you like, then set rounds and bonuses.',
    'home.step2.title': 'Invite your friends',
    'home.step2.text':
      'Share the room code or let them scan the QR code to join.',
    'home.step3.title': 'Guess the tracks',
    'home.step3.text':
      'Find the title before everyone else: the faster you answer, the more points you score.',
    'home.feature.soloTeam': 'Solo or team',
    'home.feature.mashup': 'Mashup',
    'home.feature.artistBonus': 'Artist bonus',
    'home.feature.realtime': 'Real-time',
    'home.feature.mobile': 'Join from a phone',

    // Join
    'join.title': 'Join a room',
    'join.playerName': 'Player name',
    'join.playerNamePlaceholder': 'Your nickname',
    'join.roomCode': 'Room code',
    'join.roomCodePlaceholder': 'e.g. ABCD',
    'join.submit': 'Join',
    'join.backHome': 'Back to home',
    'join.errorDefault': 'Unable to join this room',

    // QR Code
    'qr.title': 'Scan to join',
    'qr.alt': 'QR code to join room {code}',
    'qr.localhostHint':
      'This address is local: open the site via your network IP (or set NEXT_PUBLIC_PUBLIC_URL) so phones can reach it.',

    // Reactions
    'reactions.title': 'Live reactions',
    'reactions.ariaSend': 'Send {emoji} reaction',

    // Host live stats
    'stats.title': 'Live statistics (host)',
    'stats.subtitle':
      'Average response time per player and success rate per track',
    'stats.show': 'Show',
    'stats.hide': 'Hide',
    'stats.avgByPlayer': '⏱️ Average time per player',
    'stats.noPlayers': 'No players connected.',
    'stats.found': '{n} found',
    'stats.foundPlural': '{n} found',
    'stats.fastestTitle': 'Fastest response',
    'stats.successByTrack': '🎯 Success rate per track',
    'stats.waitingFirstRound': 'Waiting for the first round…',
    'stats.currentTrackHidden': 'Current track…',
    'stats.avgPrefix': 'avg.',

    // Room (host)
    'room.title': 'Game room',
    'room.hostBadge': '👑 Host / Game master',
    'room.playerBadge': '🎮 Player',
    'room.startGame': 'Start game',
    'room.restartWithConfig': 'Play again with this setup',
    'room.waitingHost': 'Waiting for the host to start the game...',
    'room.waitingPlayers': 'Waiting for players...',
    'room.roundsCount': 'Number of rounds:',
    'room.minRounds': 'Min: 5 rounds',
    'room.maxRounds': 'Max: 20 rounds',
    'room.estimatedDuration': 'Estimated duration:',
    'room.about': 'about {duration}',
    'room.ifFullRounds': '· if every round runs full time',
    'room.roundDuration': 'Round duration:',
    'room.typoTolerance': 'Typo tolerance:',
    'room.typoToleranceDesc':
      'Allows 1 typo per word longer than 4 letters in answers.',
    'room.enabled': '✓ Enabled',
    'room.disabled': '✕ Disabled',

    // Play (player)
    'play.submitTitle': 'Submit title',
    'play.lastAnswer': 'Last answer sent:',
    'play.roundEnded': 'End of round {round}',
    'play.personalScore': 'Personal score: {score} pts',
    'play.individualScores': 'Individual scores',
    'play.leaderboard': 'Leaderboard',
    'play.you': '(You)',
    'play.gameFinished': 'Game over!',
    'play.finalScore': 'Your final score: {score} pts',
  },
} as const;

export type TranslationKey = keyof (typeof translations)['fr'];

export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const dict = translations[locale] ?? translations.fr;
  let text: string = dict[key] ?? translations.fr[key] ?? key;
  if (params) {
    for (const [paramKey, value] of Object.entries(params)) {
      text = text.replaceAll(`{${paramKey}}`, String(value));
    }
  }
  return text;
}
