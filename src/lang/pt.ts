import type { High, Lang } from './en';

const WINDS = [
  'ao norte',
  'a nordeste',
  'a leste',
  'a sudeste',
  'ao sul',
  'a sudoeste',
  'a oeste',
  'a noroeste',
];
/** Cairo, Rio and Porto take an article: "perto do Cairo". So does "Cidade do Cabo", and so do hotels and beaches. */
const the = (name: string) =>
  /^((Novo )?Cairo|Porto|Rio de Janeiro)$|^(Hotel|Templo|Parque|Jardim|Museu|Café|Restaurante|Farol) /.test(
    name,
  )
    ? 'o'
    : /^(Cidade|Praia|Rua|Avenida|Praça|Igreja|Mesquita|Baía|Ilha) /.test(name)
      ? 'a'
      : '';
const of = (name: string) => `d${the(name) || 'e'} ${name}`;
const at = (name: string) => `${{ o: 'No', a: 'Na', '': 'Em' }[the(name)]} ${name}`;
const to = (name: string) => `${{ o: 'ao', a: 'à', '': 'a' }[the(name)]} ${name}`;
const long = (min: number, s: number) => `${min} min${s ? ` ${s} s` : ''}`;

export const pt: Lang = {
  title: '%NAME%: dá para ver o eclipse daí?',
  description:
    'Escolha um hotel, uma praia ou uma rua e veja se um prédio, uma árvore ou um morro vai esconder o eclipse total do Sol de 2 de agosto de 2027, por quanto tempo fica escuro e aonde ir se não der para ver.',
  pick: 'Escolha um hotel, uma praia ou uma rua e veja se algo esconde o Sol.',
  picture: 'Um Sol preto de borda brilhante sobre árvores e uma casa ao anoitecer',

  ask: 'Você vai ver o eclipse?',
  tap: 'Toque no ponto exato',
  whole: 'Ver a faixa toda',
  hotel: 'Hotel, praia, rua',
  town: 'Cidade',
  clear: 'Apagar',
  here: 'Onde estou',
  seats: 'Os melhores lugares',
  free: 'Vista livre',
  centre: (far) => `a ${far} do centro`,
  none: 'Sem eclipse',
  light: (ring) => (ring ? 'Sem anel' : 'Continua claro'),
  word: (ring) => (ring ? 'de anel' : 'no escuro'),
  nothing: 'Nada com esse nome. Tente a cidade.',
  silent: 'A busca não responde. Toque no mapa.',
  shy: 'Seu celular não disse onde você está. Digite o lugar.',
  noMap: 'O mapa não abre aqui. Digite um lugar.',
  which: 'Qual eclipse?',
  close: 'Fechar',
  language: 'Idioma',

  looking: 'Conferindo…',
  map: 'Mapa',
  back: 'Voltar ao mapa',
  ready: 'Prepare-se',
  move: (far) => (far ? `Me leve a ${far} daqui` : 'Me leve a um lugar melhor'),
  there: 'Me leve até lá',
  away: (town, far) => `Me leve ${to(town)}, a ${far}`,
  share: 'Compartilhar este lugar',
  copied: 'Copiado',
  local: (time) => `${time} (hora local)`,
  bring: (always) => `Leve óculos para eclipse${always ? ' e use-os o tempo todo' : ''}.`,
  sources: 'Fontes',
  privacy: 'Fontes e privacidade',
  view: 'O que se vê de lá, na direção do Sol',
  time: 'Hora',
  ground: 'Mapa em volta do seu ponto. Arraste ou use as setas para movê-lo.',
  further: 'Afastar',
  nearer: 'Aproximar',
  sunUp: 'Virar o mapa para o Sol',
  northUp: 'Virar o mapa para o norte',
  north: 'N',

  home: ['De casa', 'Veja onde o Sol vai estar.', 'Abrir o Street View'],
  before: [
    'Na véspera',
    'Fique aqui às ',
    '. Bateu sol no rosto? Então você vai ver o eclipse.',
    'Como chegar',
  ],
  glasses: ['Óculos para eclipse', 'Nunca olhe para o Sol sem óculos para eclipse certificados.'],
  keep: {
    total: 'Só tire os óculos enquanto estiver totalmente escuro. Coloque de novo antes de a luz voltar.',
    ring: 'Use os óculos o tempo todo. O anel ainda é o Sol.',
    none: 'Use os óculos o tempo todo. Aqui não vai ficar totalmente escuro.',
    edge: 'Use os óculos o tempo todo. Aqui pode não ficar totalmente escuro.',
  },
  wear: {
    always: 'Óculos para eclipse o tempo todo',
    off: 'Fique de óculos, exceto no escuro total',
    on: 'Com óculos para eclipse',
  },
  heights: 'As alturas são medidas por satélite e podem estar erradas.',

  main: (ring, during, time) =>
    ring
      ? `Às ${time} o anel aparece por cerca de ${during}.`
      : `Às ${time} fica escuro por cerca de ${during}.`,
  yes: 'Você vai ver o eclipse.',
  clouds: 'Sim, se as nuvens deixarem.',
  roof: 'Do telhado, sim.',
  until: (time) => `O começo fica escondido até as ${time}.`,
  tide: 'Maré alta: a praia pode ficar estreita.',
  sunny: (n) =>
    n > 19
      ? 'Nesse dia faz sol quase todo ano.'
      : n < 1
        ? 'Nesse dia quase nunca faz sol.'
        : `Nesse dia faz sol em ${n} de cada 20 anos.`,
  skies: ['quase sempre com sol', 'muitas vezes com sol', 'muitas vezes nublado', 'quase sempre nublado'],
  inTheWay: {
    tree: 'Uma árvore esconde o Sol.',
    building: 'Um prédio esconde o Sol.',
    hill: 'Um morro esconde o Sol.',
  },
  mayHide: {
    tree: 'Aqui uma árvore pode esconder o Sol.',
    building: 'Aqui um prédio pode esconder o Sol.',
    hill: 'Aqui um morro pode esconder o Sol.',
  },
  about: (tall, far) => (tall ? `${tall} de altura, a ${far}.` : `A ${far}.`),
  behind: (far) => `E tem um morro atrás, a ${far}.`,
  untold: (far, open) =>
    `Aqui o prédio ${far ? `a ${far}` : 'ao lado'} pode ${open ? 'ser mais alto do que parece' : 'esconder o Sol'}.`,
  misses: 'Faltam prédios no mapa em volta de você.',
  tight: 'Talvez dê, talvez não.',
  unsure: 'Daqui não dá para saber.',
  step: (far) => `Vá ${far} para o lado.`,
  walk: (far) => `Melhor andar ${far}.`,
  go: (far) => `Melhor a ${far} daqui.`,
  to: (name) => `Vá até ${the(name)}${the(name) && ' '}${name}.`,
  seeAt: (name, far) => `Dá para ver ${of(name)}, a ${far}.`,
  water: ['Isso é água.', 'Ótimo, se você tiver um barco.'],
  tree: ['Você está embaixo de uma árvore.', 'Saia de baixo dela.'],
  low: ['O Sol está baixo demais aqui.', 'Fica bem no horizonte'],
  sits: 'O Sol fica bem no horizonte',
  gets: (ring) => (ring ? 'Aqui dá para ver o anel.' : 'Aqui fica escuro.'),
  hills: 'Ainda não há mapa de casas e árvores aqui.',
  edge: 'Bem no limite.',
  brief: (ring) =>
    ring
      ? 'Aqui o anel aparece por menos de um minuto, se aparecer.'
      : 'Aqui fica escuro por menos de um minuto, se ficar.',
  busy: 'Muita gente agora. Um instante…',
  offline: ['Você está sem internet.', 'Os lugares que você já abriu ainda funcionam.'],
  unmapped: 'No momento não há mapa deste lugar.',
  unseen: 'Aqui não tem eclipse.',
  stays: (ring) => (ring ? 'Aqui não tem anel.' : 'Aqui não vai escurecer.'),
  covered: (much) => `Aqui o Sol fica ${much} coberto.`,
  coveredAt: (much, time, where) => `Sol ${much} coberto às ${time}, ${where}.`,
  other: (ring, town, far) => `${at(town)}, a ${far}, ${ring ? 'tem anel' : 'fica escuro'}.`,
  strip: (ring, far) => `A faixa ${ring ? 'do anel' : 'escura'} fica a ${far}.`,

  near: (name) => `Perto ${of(name)}`,
  where: (wind: number, high: High) => `${high && (high === 'low' ? 'baixo, ' : 'alto, ')}${WINDS[wind]}`,
  under: 'menos de 1 min',
  lasting: long,
  during: long,
  units: { m: 'm', km: 'km' },
  comma: ', ',
  parts: {
    patagonia: 'Patagônia',
    alaska: 'Alasca',
    caribbean: 'Caribe',
    westAfrica: 'África Ocidental',
    canaries: 'Ilhas Canárias',
    montana: 'Montana',
    papua: 'Papua',
    hawaii: 'Havaí',
    california: 'Califórnia',
  },
};
