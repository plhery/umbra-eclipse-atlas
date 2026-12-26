import type { High, Lang } from './en';

const WINDS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ovest', 'ovest', 'nord-ovest'];
const long = (min: number, s: number) => `${min} min${s ? ` ${s} s` : ''}`;
/** A Tarifa, ad Assuan, al Cairo, alla Mecca, all’Aquila, but: a L’Hospitalet. */
const at = (name: string) =>
  /^[aàá]/i.test(name)
    ? `ad ${name}`
    : `a ${name}`
        .replace(/^a Il /, 'al ')
        .replace(/^a La (?=Mecca)/, 'alla ')
        .replace(/^a L[’'](?=Avana|Aia|Aquila)/, 'all’');
/** Il 98%, l’80%, l’11%, l’1%, lo 0%. */
const the = (much: string) =>
  /^0\D/.test(much) ? `lo ${much}` : /^(1|8\d?|11)\D/.test(much) ? `l’${much}` : `il ${much}`;
const upper = (words: string) => words[0].toUpperCase() + words.slice(1);

export const it: Lang = {
  title: '%NAME%: da dove vedrai l’eclissi?',
  description:
    'Scegli un hotel, una spiaggia o una via e guarda se un edificio, un albero o una collina copre da lì l’eclissi totale di Sole del 2 agosto 2027, per quanto tempo farà buio e dove metterti se non si vede.',
  pick: 'Scegli un hotel, una spiaggia o una via e guarda se c’è qualcosa davanti.',
  picture: 'Un Sole nero dal bordo luminoso sopra degli alberi e una casa al crepuscolo',

  ask: 'Vedrai l’eclissi?',
  tap: 'Tocca il punto esatto',
  whole: 'Tutta la mappa',
  hotel: 'Hotel, spiaggia, via',
  town: 'Città',
  clear: 'Cancella',
  here: 'Dove sono',
  seats: 'In prima fila',
  free: 'Vista libera',
  centre: (far) => `a ${far} dal centro`,
  none: 'Nessuna eclissi',
  light: (ring) => (ring ? 'Niente anello' : 'Niente buio'),
  word: (ring) => (ring ? 'di anello' : 'di buio'),
  nothing: 'Nessun posto con questo nome. Prova con la città.',
  silent: 'La ricerca non risponde. Tocca la mappa.',
  shy: 'Il telefono non dice dove sei. Scrivilo tu.',
  noMap: 'Qui la mappa non si apre. Scrivi un posto.',
  which: 'Quale eclissi?',
  close: 'Chiudi',
  language: 'Lingua',

  looking: 'Vediamo…',
  map: 'Mappa',
  back: 'Torna alla mappa',
  ready: 'Preparati',
  move: (far) => (far ? `Spostami di ${far}` : 'Spostami'),
  there: 'Portami lì',
  away: (town, far) => `Portami ${at(town)}, ${far}`,
  share: 'Condividi questo posto',
  copied: 'Copiato',
  local: (time) => `${time} (ora locale)`,
  bring: (always) =>
    `Porta gli occhiali da eclissi${always ? ' e tienili sugli occhi per tutto il tempo' : ''}.`,
  sources: 'Fonti',
  privacy: 'Fonti e privacy',
  view: 'Quello che si vede da lì, guardando verso il Sole',
  time: 'Ora',
  ground: 'Mappa intorno al tuo punto. Trascinala o usa le frecce per spostarlo.',
  further: 'Riduci',
  nearer: 'Ingrandisci',
  sunUp: 'Gira la mappa verso il Sole',
  northUp: 'Gira la mappa verso nord',
  north: 'N',

  home: ['Da casa', 'Guarda dove sarà il Sole.', 'Apri Street View'],
  before: [
    'Il giorno prima',
    'Mettiti qui alle ',
    '. Hai il sole in faccia? Allora vedrai l’eclissi.',
    'Indicazioni',
  ],
  glasses: ['Occhiali da eclissi', 'Non guardare mai il Sole senza occhiali da eclissi certificati.'],
  keep: {
    total: 'Toglili solo mentre è completamente buio. Rimettili prima che torni la luce.',
    ring: 'Tienili sugli occhi per tutto il tempo. Anche l’anello è Sole.',
    none: 'Tienili sugli occhi per tutto il tempo. Qui non diventa mai completamente buio.',
    edge: 'Tienili sugli occhi per tutto il tempo. Qui potrebbe non diventare completamente buio.',
  },
  wear: {
    always: 'Occhiali da eclissi per tutto il tempo',
    off: 'Occhiali sempre, tranne quando è completamente buio',
    on: 'Indossa gli occhiali da eclissi',
  },
  heights: 'Le altezze sono misurate dallo spazio e possono essere sbagliate.',

  main: (ring, during, time) =>
    ring
      ? `Alle ${time} compare l’anello, per circa ${during}.`
      : `Alle ${time} fa buio per circa ${during}.`,
  yes: 'Vedrai l’eclissi.',
  clouds: 'Sì, nuvole permettendo.',
  roof: 'Dal tetto, sì.',
  until: (time) => `L’inizio resta nascosto fino alle ${time}.`,
  tide: 'Alta marea: la spiaggia può essere stretta.',
  sunny: (n) =>
    n > 19
      ? 'Cielo sereno quasi ogni anno.'
      : n < 1
        ? 'Cielo quasi mai sereno.'
        : `Cielo sereno ${n} ann${n > 1 ? 'i' : 'o'} su 20.`,
  skies: ['quasi sempre sereno', 'spesso sereno', 'spesso nuvoloso', 'quasi sempre nuvoloso'],
  inTheWay: {
    tree: 'C’è un albero davanti.',
    building: 'C’è un edificio davanti.',
    hill: 'C’è una collina davanti.',
  },
  mayHide: {
    tree: 'Qui un albero può coprire l’eclissi.',
    building: 'Qui un edificio può coprire l’eclissi.',
    hill: 'Qui una collina può coprire l’eclissi.',
  },
  about: (tall, far) => (tall ? `Alto ${tall}, a ${far}.` : `A ${far}.`),
  behind: (far) => `E dietro c’è una collina, a ${far}.`,
  untold: (far, open) =>
    `L’edificio ${far ? `a ${far}` : 'accanto'} può ${open ? 'essere più alto di quanto sembra' : 'coprire l’eclissi'}.`,
  misses: 'Sulla mappa mancano edifici intorno a te.',
  tight: 'Troppo al limite per dirlo.',
  unsure: 'Difficile dirlo.',
  step: (far) => `Spostati di ${far}.`,
  walk: (far) => `Meglio fare ${far} a piedi.`,
  go: (far) => `Meglio a ${far} da qui.`,
  to: (name) => `Vista libera: ${name}.`,
  seeAt: (name, far) => `Vista libera: ${name}, a ${far}.`,
  water: ['Qui sei in acqua.', 'Perfetto, se hai una barca.'],
  tree: ['Sei sotto un albero.', 'Spostati un po’.'],
  low: ['Qui il Sole è troppo basso.', 'È proprio sull’orizzonte'],
  sits: 'Il Sole è proprio sull’orizzonte',
  gets: (ring) => (ring ? 'Qui vedrai l’anello.' : 'Qui farà buio.'),
  hills: 'Qui non abbiamo ancora la mappa di case e alberi.',
  edge: 'Proprio al limite.',
  brief: (ring) =>
    ring
      ? 'Qui l’anello dura meno di un minuto, o non compare affatto.'
      : 'Qui fa buio per meno di un minuto, o per niente.',
  busy: 'Il sito è affollato. Un attimo…',
  offline: ['Sei offline.', 'I posti che hai già guardato funzionano ancora.'],
  unmapped: 'Al momento non c’è una mappa di questo posto.',
  unseen: 'Da qui non si vede.',
  stays: (ring) => (ring ? 'Qui niente anello.' : 'Qui non farà buio.'),
  covered: (much) => `Qui la Luna copre ${the(much)} del Sole.`,
  coveredAt: (much, time, where) => `Alle ${time} la Luna copre ${the(much)} del Sole, ${where}.`,
  other: (ring, town, far) => `${upper(at(town))}, a ${far}, ${ring ? 'si vede l’anello' : 'fa buio'}.`,
  strip: (ring, far) => `${ring ? 'L’anello si vede' : 'Fa buio'} a ${far} da qui.`,

  near: (name) => `In zona ${name}`,
  where: (wind: number, high: High) => `${high && (high === 'low' ? 'basso ' : 'alto ')}verso ${WINDS[wind]}`,
  under: 'meno di 1 min',
  lasting: long,
  during: long,
  units: { m: 'm', km: 'km' },
  comma: ', ',
  parts: {
    patagonia: 'Patagonia',
    alaska: 'Alaska',
    caribbean: 'Caraibi',
    westAfrica: 'Africa occidentale',
    canaries: 'Canarie',
    montana: 'Montana',
    papua: 'Papua',
    hawaii: 'Hawaii',
    california: 'California',
  },
};
