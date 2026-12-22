// Lore text (CONTRACT-v4 §2): Tracery grammars as data, bound to one ruler + event per text. No DOM.
// Deterministic: tracery-grammar's setRng is wired to rot's RNG, and every text is expanded inside
// withSeed(hashSeed(worldSeed, sourceKey)), so the same source always reads the same.
import tracery from 'tracery-grammar';
import { City, Entrance, ITEMS } from './defs';
import type { HistEvent, History, Ruler } from './history';
import { hashSeed, int, RNG, withSeed } from './rng';

tracery.setRng(() => RNG.getUniform());

export interface Lore { text: string; facts: string[]; }

type Rules = Record<string, string[]>;
/** What each event type did, as a past-tense clause after "who …". */
const DEEDS: Record<string, string[]> = {
  founding: ['founded #city#', 'laid the first stone of #city#', 'raised #city# out of the mud'],
  war: ['broke the walls of #city#', 'made war on #city#, the seat of #foe#', 'marched against #foe# and burned #city#'],
  plague: ['saw the slop rise in #city#', 'buried half of #city# when the slop rose', 'shut the gates of #city# against the green plague'],
  betrayal: ['was betrayed by #who#', 'trusted #who#, and was sold for it', 'learned too late what #who# was'],
  pact_cult: ['made a pact with the Slop Cult', 'drank from the cup of the Slop Cult', 'gave #city# to the Slop Cult'],
  pact_dead: ['bargained with the Restless Dead', 'swore an oath to the Restless Dead', 'opened the crypts of #city# to the Restless Dead'],
  building: ['built the great #what# of #city#', 'raised a #what# in #city#', 'paid for the #what# of #city# in gold and blood'],
  flood: ['watched the waters drown #city#', 'held #city# against the great flood', 'rebuilt #city# after the flood'],
};
const AFTER: Record<string, string[]> = {
  founding: ['The first winter killed one settler in three.', 'The walls were mud before they were stone.'],
  war: ['The crows ate well that year.', 'Neither city ever forgave the other.'],
  plague: ['The bells of #city# rang for forty days.', 'The sewers ran green until spring.'],
  betrayal: ['#who.capitalize# was never seen at court again.', 'The court learned to taste its wine twice.'],
  pact_cult: ['The fountains of #city# have tasted strange ever since.', 'The cultists still sing #his# name in the drains.'],
  pact_dead: ['The dead kept the bargain. The living did not.', 'Since then the crypts of #city# have been quiet. Mostly.'],
  building: ['It stands still, more or less.', 'The masons were paid in slop.'],
  flood: ['The tide marks are still on the church wall.', 'Eels were caught in the market square for a month.'],
};
const DEATH: Record<string, string[]> = {
  battle: ['#He# fell in battle.', 'A spear found #him# at last.', '#He# died sword in hand.'],
  slop: ['The slop took #him# in the end.', '#He# dissolved, they say, into something green.'],
  poison: ['#He# died of a poisoned cup.', 'Poison did what no army could.'],
  betrayal: ['#He# was murdered by #traitor#.', '#traitor.capitalize# put a knife in #him#.'],
  'old age': ['#He# died old and grey in #to#.', '#He# outlived all #his# enemies.'],
  vanished: ['One night #he# walked into the dark and never returned.', 'No one saw #him# die.'],
};
const DEATH_FACT: Record<string, string> = { battle: 'fell in battle', slop: 'taken by the slop', poison: 'poisoned', betrayal: 'murdered by #traitor#', 'old age': 'died of old age', vanished: 'vanished' };

export const GRAMMARS: Record<'gravestone' | 'statue' | 'book' | 'rumour' | 'relic', Rules> = {
  gravestone: {
    origin: ['Here lies #ruler#, who #deed#. #death#', 'Beneath this stone sleeps #ruler# (#from#-#to#), who #deed#. #death#', '#ruler.capitalize#. #Reigned# #from# to #to#. Remember that #he# #deed#. #death#'],
    Reigned: ['Reigned', 'Ruled', 'Wore the crown'],
  },
  statue: {
    origin: ['A statue of #ruler#, #role#. #scrawl#', 'A weathered statue: #ruler#, #role#. The plinth says #he# #deed#. #scrawl#'],
    scrawl: ['#graffiti#', '#graffiti#', ''],
  },
  book: {
    origin: ['In the year #year#, #ruler# #deed#. #after# #coda#', '#Chronicler# writes that #ruler# #deed# in #year#. #after#', 'Of the reign of #ruler#: in #year# #he# #deed#. #after#'],
    Chronicler: ['The monk Bede the Lesser', 'An unsigned hand', 'The chronicler of #city#'],
    coda: ['So it is written.', 'The rest of the page is stained green.', 'Someone has underlined this twice.'],
  },
  rumour: {
    origin: ["They say #title# #name#'s #noun# still lies in the #tomb#, #dist# to the #dir#.", 'My gran swore #ruler# was buried with #his# #noun#. The #tomb#, #dist# to the #dir#.', "Go #dir# if you want #name#'s #noun#. The #tomb# is #dist# off. Mind the dead."],
  },
  relic: { origin: ['It was with #name# when #he# #deed#.', 'It remembers the day #name# #deed#.'] },
};

/** 8-way compass word for a vector (screen y grows south). */
export const compass = (dx: number, dy: number) => ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8];
export const distWord = (d: number) => d < 25 ? 'not far' : d < 60 ? 'some way' : 'far';

const deedKey = (ev: HistEvent) => ev.type === 'pact' ? `pact_${ev.with}` : ev.type;
const cityName = (cities: City[], i: number) => cities[i]?.name ?? 'the old town';

/** Bindings for one ruler (+ one event): everything the grammars may reference. */
function bind(h: History, cities: City[], r: Ruler, ev: HistEvent | undefined, tombs?: Entrance[]): Rules {
  const she = r.title === 'Queen', foe = ev?.foe !== undefined ? h.rulers[ev.foe] : undefined;
  const traitor = r.events.find(e => e.type === 'betrayal')?.who ?? 'a trusted friend';
  const tomb = tombs?.find(t => t.id === r.tomb);
  return {
    ruler: [`${r.title} ${r.name} ${r.epithet}`], name: [r.name], title: [r.title],
    He: [she ? 'She' : 'He'], he: [she ? 'she' : 'he'], him: [she ? 'her' : 'him'], his: [she ? 'her' : 'his'],
    from: [String(r.from)], to: [String(r.to)], year: [String(ev?.year ?? r.from)],
    city: [cityName(cities, ev?.city ?? r.city)], foe: [foe ? `${foe.title} ${foe.name}` : 'its lord'],
    who: [ev?.who ?? traitor], traitor: [traitor], what: [ev?.what ?? 'wall'],
    deed: ev ? DEEDS[deedKey(ev)] : ['ruled'], after: ev ? AFTER[deedKey(ev)] : [''],
    death: DEATH[r.death], noun: [ITEMS[r.relic]?.name.split("'s ")[1] ?? 'crown'], tomb: [tomb?.name ?? 'old tomb'],
  };
}

function expand(seed: number, key: string, rules: Rules): string {
  return withSeed(hashSeed(seed, key), () => {
    const g = tracery.createGrammar(rules);
    g.addModifiers(tracery.baseEngModifiers);
    return g.flatten('#origin#').replace(/\s+/g, ' ').trim();
  });
}
/** Pick a stable event index for a source (own seed so it does not depend on the text grammar). */
const pickEvent = (seed: number, key: string, r: Ruler) => withSeed(hashSeed(seed, key, 'event'), () => int(0, r.events.length - 1));
const facts = (r: Ruler, ...k: (string | number)[]) => k.map(x => `r${r.id}:${typeof x === 'number' ? 'e' + x : x}`);

/** Gravestone at (x,y): the ruler of the nearest tomb within 3 tiles, otherwise a stable pick. */
export function gravestoneLore(h: History, cities: City[], tombs: Entrance[], x: number, y: number): Lore {
  const key = `grave:${x},${y}`;
  const near = h.rulers.find(r => { const t = tombs.find(e => e.id === r.tomb); return !!t && Math.max(Math.abs(t.x - x), Math.abs(t.y - y)) <= 3; });
  const r = near ?? h.rulers[hashSeed(h.seed, key) % h.rulers.length];
  const k = pickEvent(h.seed, key, r);
  return { text: expand(h.seed, key, { ...GRAMMARS.gravestone, ...bind(h, cities, r, r.events[k], tombs) }), facts: facts(r, k, 'death', ...(near ? ['tomb'] : [])) };
}

/** City statue: a ruler of that city (founder first), else a stable pick. Rulers who made a cult pact or were betrayed get graffiti. */
export function statueLore(h: History, cities: City[], x: number, y: number): Lore {
  const key = `statue:${x},${y}`;
  const ci = cities.findIndex(c => x >= c.rect.x && y >= c.rect.y && x < c.rect.x + c.rect.w && y < c.rect.y + c.rect.h);
  const mine = h.rulers.filter(r => r.city === ci);
  const r = mine.find(r => r.events.some(e => e.type === 'founding')) ?? mine[0] ?? h.rulers[hashSeed(h.seed, key) % h.rulers.length];
  const fk = r.events.findIndex(e => e.type === 'founding' && e.city === ci);
  const k = fk >= 0 ? fk : pickEvent(h.seed, key, r);
  const shame = r.events.some(e => e.type === 'pact' && e.with === 'cult') || r.death === 'vanished';
  const rules = { ...GRAMMARS.statue, ...bind(h, cities, r, r.events[k]),
    role: [fk >= 0 ? `founder of ${cityName(cities, ci)}` : `once ruler of ${cityName(cities, r.city)}`],
    graffiti: shame ? ["Someone has scratched 'TRAITOR' on the plinth.", 'Green slime has been smeared across its face.'] : ['Pigeons have claimed the crown.', 'Fresh flowers lie at its feet.', 'A child has chalked a moustache on it.'] };
  return { text: expand(h.seed, key, rules), facts: facts(r, k) };
}

/** A book's chronicle passage about one fixed (ruler, event). */
export function bookLore(h: History, cities: City[], rid: number, k: number): Lore {
  const r = h.rulers[rid];
  return { text: expand(h.seed, `book:${rid}:${k}`, { ...GRAMMARS.book, ...bind(h, cities, r, r.events[k]) }), facts: facts(r, k) };
}

/** Rumour from a speaker at (sx,sy) about where a ruler's relic lies (real compass direction). */
export function rumourLore(h: History, cities: City[], tombs: Entrance[], rid: number, speaker: string, sx: number, sy: number): Lore {
  const r = h.rulers[rid], t = tombs.find(e => e.id === r.tomb)!;
  const rules = { ...GRAMMARS.rumour, ...bind(h, cities, r, undefined, tombs), dir: [compass(t.x - sx, t.y - sy)], dist: [distWord(Math.hypot(t.x - sx, t.y - sy))] };
  return { text: expand(h.seed, `rumour:${speaker}:${rid}`, rules), facts: facts(r, 'tomb') };
}

/** One line of history for a found relic. */
export function relicLine(h: History, cities: City[], rid: number): string {
  const r = h.rulers[rid], k = pickEvent(h.seed, `relic:${rid}`, r);
  return expand(h.seed, `relic:${rid}`, { ...GRAMMARS.relic, ...bind(h, cities, r, r.events[k]) });
}

// ---- plain (non-random) wording for book names and the journal ----
export function eventTitle(h: History, r: Ruler, ev: HistEvent): string {
  const foe = ev.foe !== undefined ? h.rulers[ev.foe] : undefined;
  switch (ev.type) {
    case 'founding': return `The Founding (${r.name})`;
    case 'war': return `${r.name}'s War with ${foe?.name ?? 'a rival'}`;
    case 'plague': return `The Slop Plague of ${ev.year}`;
    case 'betrayal': return `The Betrayal of ${r.name}`;
    case 'pact': return `${r.name}'s Pact`;
    case 'building': return `The ${ev.what![0].toUpperCase() + ev.what!.slice(1)} of ${r.name}`;
    case 'flood': return `The Flood of ${ev.year}`;
  }
}
const FACT_DEED: Record<string, string> = {
  founding: 'founded #city#', war: 'made war on #city# (#foe#)', plague: 'the slop rose in #city#', betrayal: 'betrayed by #who#',
  pact_cult: 'made a pact with the Slop Cult', pact_dead: 'made a pact with the Restless Dead', building: 'built the #what# of #city#', flood: 'flood in #city#',
};
const fill = (s: string, b: Rules) => s.replace(/#(\w+)#/g, (_, k) => b[k]?.[0] ?? k);
/** Journal line for one fact key (`r2:e1`, `r2:death`, `r2:tomb`, `r2:relic`). */
export function factLine(h: History, cities: City[], tombs: Entrance[], key: string): string {
  const [rs, f] = key.split(':'), r = h.rulers[+rs.slice(1)];
  if (f === 'death') return `Death: ${fill(DEATH_FACT[r.death], bind(h, cities, r, undefined))}`;
  if (f === 'tomb') return `Buried: ${tombs.find(t => t.id === r.tomb)?.name ?? '?'}`;
  if (f === 'relic') return `Relic: ${ITEMS[r.relic]?.name ?? r.relic} ✓`;
  const ev = r.events[+f.slice(1)];
  return `${ev.year}: ${fill(FACT_DEED[deedKey(ev)], bind(h, cities, r, ev))}`;
}
/** Every fact key of a ruler, in journal order. */
export const rulerFacts = (r: Ruler) => [...r.events.map((_, k) => `r${r.id}:e${k}`), `r${r.id}:death`, `r${r.id}:tomb`, `r${r.id}:relic`];
