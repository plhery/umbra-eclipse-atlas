import type { High, Lang } from './en';

const WINDS = [
  'le nord',
  'le nord-est',
  'l’est',
  'le sud-est',
  'le sud',
  'le sud-ouest',
  'l’ouest',
  'le nord-ouest',
];
/** À Tarifa, au Caire, aux Saintes. */
const at = (name: string) => `à ${name}`.replace(/^à Le /, 'au ').replace(/^à Les /, 'aux ');
/** De Tarifa, d’Assouan, du Caire, des Saintes. */
const of = (name: string) =>
  /^(?!ou[aeiou]|y[aeiou])[aeiouyœ]/i.test(name.normalize('NFD'))
    ? `d’${name}`
    : `de ${name}`.replace(/^de Le /, 'du ').replace(/^de Les /, 'des ');
const small = (word: string) => word.toLowerCase().replace('hotel', 'hôtel');
/** La plage de Bolonia, l’hôtel Mercure, Le parc Güell: these take an article, as names of towns do not. */
const the = (name: string) =>
  name
    .replace(/^(Plage|Place|Baie|Rue|Route|Corniche|Mosquée|Forêt)(?= |$)/, (w) => `la ${small(w)}`)
    .replace(/^(Hôtel|Hotel|Auberge|Allée|Avenue|Église|Île)(?= |$)/, (w) => `l’${small(w)}`)
    .replace(
      /^(Parc|Jardin|Camping|Phare|Plateau|Boulevard|Café|Restaurant|Musée|Temple)(?= |$)/,
      (w) => `Le ${small(w)}`,
    )
    .replace(/^(Temples|Colosses)(?= |$)/, (w) => `Les ${small(w)}`);
const long = (min: number, s: number) => `${min} min${s ? ` ${String(s).padStart(2, '0')}` : ''}`;

export const fr: Lang = {
  title: '%NAME%\u00a0: verrez-vous l’éclipse\u202f?',
  description:
    'Choisissez un hôtel, une plage ou une rue et voyez si un bâtiment, un arbre ou une colline y cache l’éclipse totale de Soleil du 2 août 2027, combien de temps il fera nuit et où vous mettre sinon.',
  pick: 'Choisissez un hôtel, une plage ou une rue, et voyez ce qui gêne la vue.',
  picture: 'Un Soleil noir au bord lumineux, au-dessus d’arbres et d’une maison au crépuscule',

  ask: 'Verrez-vous l’éclipse\u202f?',
  tap: 'Touchez l’endroit exact',
  whole: 'Toute la carte',
  hotel: 'Hôtel, plage, adresse',
  town: 'Ville',
  clear: 'Effacer',
  here: 'Ma position',
  seats: 'Les meilleures places',
  free: 'Vue dégagée',
  centre: (far) => `à ${far} du centre`,
  none: 'Pas d’éclipse',
  light: (ring) => (ring ? 'Pas d’anneau' : 'Il fera jour'),
  word: (ring) => (ring ? 'd’anneau' : 'de nuit'),
  nothing: 'Rien à ce nom. Essayez la ville.',
  silent: 'La recherche ne répond pas. Touchez la carte.',
  shy: 'Votre téléphone ne dit pas où vous êtes. Écrivez le lieu.',
  noMap: 'La carte ne s’ouvre pas ici. Écrivez un lieu.',
  which: 'Quelle éclipse\u202f?',
  close: 'Fermer',
  language: 'Langue',

  looking: 'On regarde…',
  map: 'Carte',
  back: 'Retour à la carte',
  ready: 'Se préparer',
  move: (far) => (far ? `Me déplacer de ${far}` : 'Me déplacer'),
  there: 'M’y emmener',
  away: (town, far) => `M’emmener ${at(town)}, ${far}`,
  share: 'Partager cet endroit',
  copied: 'Copié',
  local: (time) => `${time} (heure locale)`,
  bring: (always) =>
    `Prenez des lunettes d’éclipse${always ? ' et gardez-\u2060les sur les yeux tout le temps' : ''}.`,
  sources: 'Sources',
  privacy: 'Sources et vie privée',
  view: 'Ce que l’on voit de là, en regardant vers le Soleil',
  time: 'Heure',
  ground: 'Carte autour de votre point. Faites-la glisser, ou utilisez les flèches, pour le déplacer.',
  further: 'Dézoomer',
  nearer: 'Zoomer',
  sunUp: 'Tourner la carte vers le Soleil',
  northUp: 'Tourner la carte vers le nord',
  north: 'N',

  home: ['De chez vous', 'Voyez où sera le Soleil.', 'Ouvrir Street View'],
  before: [
    'La veille',
    'Mettez-\u2060vous ici à ',
    '. Vous êtes au soleil\u202f? Alors vous verrez l’éclipse.',
    'Itinéraire',
  ],
  glasses: ['Lunettes d’éclipse', 'Ne regardez jamais le Soleil sans lunettes d’éclipse certifiées.'],
  // \u2060 keeps “Gardez-les” on one line.
  keep: {
    total:
      'Gardez-\u2060les, sauf quand il fait complètement nuit. Remettez-\u2060les avant le retour de la lumière.',
    ring: 'Gardez-\u2060les tout le temps. Un anneau, c’est encore le Soleil.',
    none: 'Gardez-\u2060les tout le temps. Ici, la Lune ne cachera jamais tout le Soleil.',
    edge: 'Gardez-\u2060les tout le temps. Ici, la Lune pourrait ne pas cacher tout le Soleil.',
  },
  wear: {
    always: 'Lunettes d’éclipse tout le temps',
    off: 'Lunettes d’éclipse, sauf quand il fait complètement nuit',
    on: 'Avec des lunettes d’éclipse',
  },
  heights: 'Les hauteurs sont mesurées depuis l’espace et peuvent être fausses.',

  main: (ring, during, time) =>
    ring
      ? `À ${time}, l’anneau apparaîtra pendant environ ${during}.`
      : `À ${time}, il fera nuit pendant environ ${during}.`,
  yes: 'Vous verrez l’éclipse.',
  clouds: 'Oui, si les nuages le veulent bien.',
  roof: 'Depuis le toit, oui.',
  until: (time) => `Le début sera caché jusqu’à ${time}.`,
  tide: 'Marée haute\u00a0: la plage sera peut-être étroite.',
  sunny: (n) =>
    n > 19
      ? 'Du soleil presque chaque année.'
      : n < 1
        ? 'Presque jamais de soleil.'
        : `Du soleil ${n} année${n > 1 ? 's' : ''} sur 20.`,
  skies: ['le plus souvent ensoleillé', 'souvent ensoleillé', 'souvent nuageux', 'le plus souvent nuageux'],
  inTheWay: {
    tree: 'Un arbre cache l’éclipse.',
    building: 'Un bâtiment cache l’éclipse.',
    hill: 'Une colline cache l’éclipse.',
  },
  mayHide: {
    tree: 'Un arbre peut cacher l’éclipse ici.',
    building: 'Un bâtiment peut cacher l’éclipse ici.',
    hill: 'Une colline peut cacher l’éclipse ici.',
  },
  about: (tall, far) => (tall ? `${tall} de haut, à ${far}.` : `À ${far}.`),
  behind: (far) => `Et une colline derrière, à ${far}.`,
  untold: (far, open) =>
    `Le bâtiment ${far ? `à ${far}` : 'd’à côté'} ${open ? 'est peut-être plus haut qu’il n’en a l’air' : 'peut cacher l’éclipse ici'}.`,
  misses: 'Il manque des bâtiments sur la carte autour de vous.',
  tight: 'Trop juste pour être sûr.',
  unsure: 'Impossible à dire d’ici.',
  step: (far) => `Déplacez-vous de ${far}.`,
  walk: (far) => `Marchez plutôt ${far}.`,
  go: (far) => `Plutôt à ${far} d’ici.`,
  to: (name) => `Direction ${name}.`,
  seeAt: (name, far) =>
    `Vous verrez l’éclipse depuis ${the(name).replace(/^L(?=es? [a-zéô])/, 'l')}, à ${far}.`,
  water: ['C’est de l’eau.', 'Parfait si vous avez un bateau.'],
  tree: ['Vous êtes sous un arbre.', 'Décalez-vous un peu.'],
  low: ['Le Soleil est trop bas ici.', 'Il est juste sur l’horizon'],
  sits: 'Le Soleil est juste sur l’horizon',
  gets: (ring) => (ring ? 'Ici, vous aurez l’anneau.' : 'Ici, il fera nuit.'),
  hills: 'Pas encore de carte des maisons et des arbres ici.',
  edge: 'Juste à la limite.',
  brief: (ring) =>
    ring
      ? 'Ici, vous aurez l’anneau moins d’une minute, ou pas du tout.'
      : 'Ici, il fera nuit moins d’une minute, ou pas du tout.',
  busy: 'Il y a du monde. Un instant…',
  offline: ['Vous êtes hors ligne.', 'Les endroits déjà vus marchent encore.'],
  unmapped: 'Pas de carte de cet endroit pour l’instant.',
  unseen: 'Pas d’éclipse ici.',
  stays: (ring) => (ring ? 'Pas d’anneau ici.' : 'Il ne fera pas nuit ici.'),
  covered: (much) => `La Lune cachera ${much} du Soleil ici.`,
  coveredAt: (much, time, where) => `La Lune cachera ${much} du Soleil à ${time}, ${where}.`,
  other: (ring, town, far) => `${ring ? 'L’anneau passe' : 'Il fera nuit'} ${at(town)}, à ${far}.`,
  strip: (ring, far) => `${ring ? 'L’anneau passe' : 'Il fera nuit'} à ${far} d’ici.`,

  near: (name) => `Près ${of(the(name))}`,
  where: (wind: number, high: High) => `${high && (high === 'low' ? 'bas ' : 'haut ')}vers ${WINDS[wind]}`,
  under: 'moins d’1 min',
  lasting: long,
  during: long,
  units: { m: 'm', km: 'km' },
  comma: ', ',
  parts: {
    patagonia: 'Patagonie',
    alaska: 'Alaska',
    caribbean: 'Caraïbes',
    westAfrica: 'Afrique de l’Ouest',
    canaries: 'Canaries',
    montana: 'Montana',
    papua: 'Papouasie',
    hawaii: 'Hawaï',
    california: 'Californie',
  },
};
