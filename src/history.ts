// Generated history (CONTRACT-v4 §1): a short line of rulers per continent, their deeds, deaths, tombs and relics.
// Own RNG stream (hashSeed(seed, 'history', continentId)) so the world layout is untouched. No DOM.
import { Continent, ITEMS, ItemDef, RELIC_POWERS } from './defs';
import { eventTitle } from './lore';
import { chance, hashSeed, int, pick, RNG, withSeed } from './rng';

export type EventType = 'founding' | 'war' | 'plague' | 'betrayal' | 'pact' | 'building' | 'flood';
export type Death = 'battle' | 'slop' | 'poison' | 'betrayal' | 'old age' | 'vanished';
export interface HistEvent {
  type: EventType; year: number; city: number;   // city index where it happened
  foe?: number;                 // war: the other ruler's id (their city is `city`)
  who?: string;                 // betrayal: the traitor
  with?: 'cult' | 'dead';       // pact
  what?: 'church' | 'sewer' | 'wall';   // building
}
export interface Ruler {
  id: number; name: string; title: 'King' | 'Queen'; epithet: string; city: number; from: number; to: number;
  events: HistEvent[]; death: Death; tomb: string; relic: string;
  relicBase: string;            // ITEMS id the relic is shaped like ('amulet' = new kind)
}
export interface History { seed: number; continentId: number; rulers: Ruler[]; }

const NAMES: [string, 'King' | 'Queen'][] = [
  ['Aldric', 'King'], ['Morwen', 'Queen'], ['Osric', 'King'], ['Ysolde', 'Queen'], ['Hamund', 'King'], ['Brannoc', 'King'], ['Eadric', 'King'], ['Sigrun', 'Queen'],
  ['Wulfhild', 'Queen'], ['Cenred', 'King'], ['Rowena', 'Queen'], ['Leofric', 'King'], ['Ethelind', 'Queen'], ['Godric', 'King'], ['Maude', 'Queen'], ['Hild', 'Queen'],
];
const TRAITORS = ['the steward Godwin', 'the chancellor Wystan', 'Lady Elfrida', 'the bishop Odo', 'the general Haakon', 'the cupbearer Tova', 'Prince Edwy', 'the alchemist Merewyn'];
const GENERIC_EPITHETS = ['the Grey', 'the Unwashed', 'the Hollow', 'the Stern', 'the Damp', 'the Lean'];

export const relicId = (h: { seed: number; continentId: number }, r: number) => `relic_${h.seed}_${h.continentId}_${r}`;
export const bookId = (h: { seed: number; continentId: number }, r: number, k: number) => `book_${h.seed}_${h.continentId}_${r}_${k}`;
export const rulerName = (r: Ruler) => `${r.title} ${r.name} ${r.epithet}`;

export function generateHistory(seed: number, continent: Continent): History {
  const h = withSeed(hashSeed(seed, 'history', continent.id), () => build(seed, continent));
  registerItems(h);
  return h;
}

function build(seed: number, cont: Continent): History {
  const h: History = { seed, continentId: cont.id, rulers: [] };
  const tombs = RNG.shuffle(cont.entrances.filter(e => e.theme === 'tomb'));
  const n = Math.min(int(4, 8), tombs.length);   // one tomb per ruler (v0.4 worlds have 3 tombs)
  const names = RNG.shuffle(NAMES.slice());
  const capital = Math.max(0, cont.cities.findIndex(c => c.capital));
  let year = int(120, 380);
  for (let i = 0; i < n; i++) {
    const [name, title] = names[i];
    const from = year; year += int(6, 38);
    h.rulers.push({ id: i, name, title, epithet: '', city: i === 0 ? capital : int(0, cont.cities.length - 1), from, to: year, events: [], death: 'old age', tomb: tombs[i].id, relic: relicId(h, i), relicBase: pick(['sword', 'axe', 'chain_armor', 'shield', 'amulet']) });
  }
  const founded = new Set<number>();
  for (const r of h.rulers) {
    const types: EventType[] = [];
    if (!founded.has(r.city) && (r.id === 0 || chance(0.5))) { types.push('founding'); founded.add(r.city); }
    const foes = h.rulers.filter(o => o.city !== r.city);
    for (let k = int(2, 4), guard = 0; types.length < k && guard < 50; guard++) {
      const t = pick<EventType>(['war', 'plague', 'betrayal', 'pact', 'building', 'flood']);
      if (t === 'war' ? !foes.length : types.includes(t)) continue;   // only wars repeat
      types.push(t);
    }
    const years = types.map(() => int(r.from, r.to - 1)).sort((a, b) => a - b);
    r.events = types.map((type, k): HistEvent => {
      const ev: HistEvent = { type, year: years[k], city: r.city };
      if (type === 'war') { const f = pick(foes); ev.foe = f.id; ev.city = f.city; }
      if (type === 'betrayal') ev.who = pick(TRAITORS);
      if (type === 'pact') ev.with = chance(0.5) ? 'cult' : 'dead';
      if (type === 'building') ev.what = pick<'church' | 'sewer' | 'wall'>(['church', 'sewer', 'wall']);
      return ev;
    });
    const has = (t: EventType, w?: string) => r.events.some(e => e.type === t && (!w || e.with === w));
    // coherence: a cult pact ends in slop or vanishing; betrayal deaths need a traitor
    if (has('pact', 'cult')) r.death = pick<Death>(['slop', 'vanished']);
    else {
      const pool: Death[] = ['old age', 'battle', 'slop', 'poison', 'vanished'];
      if (has('war')) pool.push('battle', 'battle');
      if (has('betrayal')) pool.push('betrayal', 'betrayal', 'poison');
      if (has('plague')) pool.push('slop');
      r.death = pick(pool);
    }
    const ep: string[] = [];
    if (has('flood')) ep.push('the Drowned');
    if (has('plague') || r.death === 'slop') ep.push('the Pale');
    if (has('pact', 'cult')) ep.push(r.title === 'Queen' ? 'Slopmother' : 'Slopfather', 'the Green');
    if (has('pact', 'dead')) ep.push('Gravefriend', 'the Bone-Wed');
    if (has('war') || r.death === 'battle') ep.push('the Bold', 'Wallbreaker');
    if (has('building') || has('founding')) ep.push('the Builder');
    if (has('betrayal')) ep.push('the Betrayed');
    if (r.death === 'vanished') ep.push('the Lost');
    if (r.death === 'old age') ep.push('the Old');
    r.epithet = ep.length && chance(0.85) ? pick(ep) : pick(GENERIC_EPITHETS);
    const tomb = cont.entrances.find(e => e.id === r.tomb)!;
    tomb.name = `Tomb of ${rulerName(r)}`;   // the only change to the world
  }
  // a book in each city church, beside the crypt stairs
  const ow = cont.overworld;
  for (const e of cont.entrances) if (e.theme === 'catacomb' && h.rulers.length) {
    const ci = +e.id.split('_')[1];
    const spot = [[-1, 0], [1, 0], [-1, 1], [1, 1]].map(([dx, dy]) => [e.x + dx, e.y + dy]).find(([x, y]) => ow.tiles[y * ow.w + x] === 'church_floor' && !ow.entities.some(n => n.x === x && n.y === y));
    const r = h.rulers.find(x => x.city === ci) ?? pick(h.rulers);
    if (spot) ow.items.push({ id: bookId(h, r.id, int(0, r.events.length - 1)), x: spot[0], y: spot[1], qty: 1 });
  }
  return h;
}

/** Strength of each relic power for a ruler: 2 per matching death, 1 per matching event. */
export function relicPowers(r: Ruler): string[] {
  const score = (id: string) => {
    const p = RELIC_POWERS[id];
    return (p.deaths?.includes(r.death) ? 2 : 0) + r.events.filter(e => p.events?.includes(e.type) || p.events?.includes(`${e.type}:${e.with}`)).length;
  };
  return Object.keys(RELIC_POWERS).map(id => [id, score(id)] as const).filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id]) => id);   // stable sort: table order breaks ties
}

const NOUN: Record<string, string> = { sword: 'blade', axe: 'axe', chain_armor: 'hauberk', shield: 'shield', amulet: 'amulet' };
/** Relics and books are dynamic ITEMS rows, registered before any save loads (equipment is stored by id). */
function registerItems(h: History) {
  for (const r of h.rulers) {
    const kind = r.relicBase;
    const base = ITEMS[kind];
    const def: ItemDef = kind === 'amulet'
      ? { name: '', glyph: '"', fg: '#ffd060', kind: 'amulet', sprite: 'relic_amulet' }
      : { ...base, name: '', fg: '#ffd060', sprite: kind };
    ITEMS[r.relic] = { ...def, name: `${r.name}'s ${NOUN[kind]}`, relic: r.id, powers: relicPowers(r), price: undefined };   // relics cannot be traded
    r.events.forEach((ev, k) => { ITEMS[bookId(h, r.id, k)] = { name: `book: ${eventTitle(h, r, ev)}`, glyph: '+', fg: '#c09050', kind: 'book', sprite: 'book', lore: [r.id, k], price: 25 }; });
  }
}
