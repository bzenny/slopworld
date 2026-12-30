// Game state + turn loop (player acts, then monsters act). No DOM: the sim drives this headless.
import * as ROT from 'rot-js';
import { CREATURES, EFFECTS, Effect, Entity, factionDef, FACTIONS, GameMap, ITEMS, LABEL_SYLLABLES, LOOT, Mods, MUTATIONS, MutationDef, opaque, POTION_LOOKS, RECIPES, RELIC_POWERS, RelicPower, SKILLS, SLOP_DEAL_FROM, SLOP_HIT_CHANCE, repTier, SLOP_THRESHOLDS, THEME, TILE_SLOP, TILES, walkable, World } from './defs';
import { generateLevel, levelId, MAX_DEPTH } from './dungeon';
import { bookLore, compass, factLine, gravestoneLore, Lore, relicLine, rulerFacts, rumourLore, statueLore } from './lore';
import { bfs, chance, DIRS8, hashSeed, int, pick, RNG, weighted, withSeed } from './rng';
import { generateWorld } from './world';
import { newTips, Tips, tipsUpdate, veteranTips } from './tips';
import { hasBoots, mayEnter, MainQuest, migrateStory, newMain, startStory, storyKill, storyLevels, storyPickup } from './story';
import { statueSpot } from './traces';
import { assignGivers, onKill, onLevel, openTalk, Quest, questsUpdate, resolveTalk, ShopState } from './talk';

export type Cmd =
  | { t: 'move'; dx: number; dy: number } | { t: 'wait' } | { t: 'down' } | { t: 'up' }
  | { t: 'pickup' } | { t: 'use'; index: number }
  | { t: 'fire'; dx: number; dy: number }        // acid spit (needs the mutation)
  | { t: 'chat'; dx: number; dy: number }        // talk to an adjacent non-hostile creature
  | { t: 'attack'; dx: number; dy: number }      // deliberate attack (Shift+direction): hits even peaceful creatures
  | { t: 'craft'; index: number }                // v6: make RECIPES[index]
  | { t: 'choose'; index: number };              // resolve pendingChoice (cleanse: 0 = yes, 1 = no)

export interface MutationOffer { ids: string[]; deal: boolean; }
export type Choice = { kind: 'mutation'; threshold: number; options: MutationOffer[] } | { kind: 'cleanse'; cost: number }
  | { kind: 'ritual'; uid: number; who: string }    // share a potion (0 = yes, 1 = no)
  | { kind: 'talk'; uid: number; line: string; options: string[] }   // v5 conversation: option ids from talk.ts DIALOGUE
  | { kind: 'trade'; uid: number; mode: 'buy' | 'sell' }            // row index; -1 = back to the menu, -2 = Buy/Sell
  | { kind: 'skill'; level: number; options: string[] }             // v6: SKILLS ids
  | { kind: 'identify'; options: string[] };                        // v6: unknown item ids
type Actor = { ent: Entity; getSpeed: () => number };

export interface InvItem { id: string; qty: number; }
export interface Msg { text: string; color: string; }

const BONY = new Set(['skeleton', 'zombie', 'ghoul', 'wraith']);
const SPLAT = new Set(['bat', 'slime', 'green_ooze', 'spider']);

export const HUNGRY_AFTER = 1500, STARVING_AFTER = 2500;

export class Game {
  world: World;
  maps = new Map<string, GameMap>();
  map: GameMap;
  player: Entity;
  level = 1; xp = 0; gold = 0; turn = 0;
  inv: InvItem[] = [];
  weapon: string | null = null; armor: string | null = null; shield: string | null = null; amulet: string | null = null;
  torchTurns = 0;
  messages: Msg[] = [];
  visible = new Set<number>();
  dead = false; killedBy = '';
  won = false;                                // the Axolotl King is dead: the run is over
  main: MainQuest = newMain();
  tips: Tips = newTips();
  ridgeStatue = -1;                           // overworld tile, scenery only (from the seed, not saved)
  kills = 0;
  fx: number[] = [];   // tile indices hit this turn (render flashes them)
  choices: Choice[] = [];                     // queued overlays; game time pauses while any is open
  cooldowns: Record<string, number> = {};     // ability id -> turns left
  lastAte = 0;
  rep: Record<string, number> = {};          // base reputation per faction id (effRep adds live modifiers)
  met = new Set<string>();                    // factions killed, chatted with or provoked
  lore = new Set<string>();                   // known history facts: r2:e1, r2:death, r2:tomb, r2:relic
  quests: Quest[] = [];                       // v5: active, done and failed
  questCounts: Record<number, number> = {};   // v5: quests finished per city (the offer sequence index)
  lastBumpTalk = -1;
  /** fed -> hungry (no natural healing) -> starving (lose 1 HP every 20 turns). Rations reset it. */
  hungerState(): 'fed' | 'hungry' | 'starving' { const t = this.turn - this.lastAte; return t >= STARVING_AFTER ? 'starving' : t >= HUNGRY_AFTER ? 'hungry' : 'fed'; }   // uid of the talker just bumped: a second bump swaps places
  shopState: Record<number, ShopState> = {};  // v5: per merchant uid, items bought since the last restock
  known = new Set<string>(['potion_red', 'potion_green']);   // v6: identified kinds (ident items only)
  skills: Record<string, number> = {};        // v6: skill id -> rank
  looks: Record<string, string> = {};         // v6: potion -> POTION_LOOKS key, scroll -> label (from the seed, not saved)
  private cleaving = false;
  private tiers: Record<string, string> = {}; // last logged tier per faction
  private sched = new ROT.Scheduler.Speed<Actor>();
  private schedMap: GameMap | null = null;
  private actors = new Map<Entity, Actor>();

  constructor(public seed: number) {
    RNG.setSeed(seed);
    this.world = generateWorld(seed);
    this.looks = rollLooks(seed);
    const cont = this.world.continents[0];
    this.map = cont.overworld;
    this.maps.set(this.map.id, this.map);
    const cap = cont.cities.find(c => c.capital)!;
    const pd = CREATURES.player;
    this.player = { uid: 0, kind: 'player', x: cap.center[0], y: cap.center[1], hp: pd.hp, maxHp: pd.hp, atk: pd.atk, def: pd.def, xp: 0, awake: true, effects: [], mutations: [], slop: 0 };
    for (const f of Object.keys(FACTIONS)) if (f !== 'town') this.rep[f] = FACTIONS[f].rep;
    cont.cities.forEach((_, i) => { this.rep[`town:${i}`] = FACTIONS.town.rep; });
    this.inv.push({ id: 'dagger', qty: 1 }, { id: 'leather_armor', qty: 1 }, { id: 'potion_red', qty: 2 }, { id: 'torch', qty: 1 }, { id: 'food', qty: 2 });
    this.weapon = 'dagger'; this.armor = 'leather_armor';
    this.log(`Welcome to SlopWorld. You stand in ${cap.name}, capital of ${cont.name}.`, '#ffd060');
    this.log('Sewers lie beneath the grates, catacombs below the church. Press ? for help.', '#c0c0c0');
    this.checkTiers(true);
    assignGivers(this);
    startStory(this);
    this.ridgeStatue = statueSpot(this);
    this.computeFov();
  }

  get continent() { return this.world.continents[this.map.continentId]; }
  get atk() { return this.player.atk + (this.weapon ? ITEMS[this.weapon].atk ?? 0 : 0) + this.mod(this.player, 'atk'); }
  get def() { return this.player.def + (this.armor ? ITEMS[this.armor].def ?? 0 : 0) + (this.shield ? ITEMS[this.shield].def ?? 0 : 0) + this.mod(this.player, 'def'); }
  get pendingChoice(): Choice | null { return this.choices[0] ?? null; }
  get hist() { return this.continent.history!; }

  // ---- Phase 3: lore + relics ----
  /** Powers of equipped relics (applied live, like mutations). */
  relicPowers(): RelicPower[] { return [this.weapon, this.armor, this.shield, this.amulet].flatMap(id => id ? ITEMS[id]?.powers ?? [] : []).map(p => RELIC_POWERS[p]).filter(Boolean); }
  loreTotal() { return this.hist.rulers.reduce((n, r) => n + rulerFacts(r).length, 0); }
  /** Log a lore text and learn its facts. */
  read(l: Lore, color = '#e0d0a0') {
    this.log(l.text, color);
    const n = l.facts.filter(f => !this.lore.has(f)).length;
    for (const f of l.facts) this.lore.add(f);
    if (n) this.log(`(+${n} lore: ${this.lore.size}/${this.loreTotal()}. q for journal)`, '#a09060');
  }
  /** A townsperson's rumour about where a relic lies, preferring relics not yet found. */
  rumour(e: Entity): Lore {
    const rs = this.hist.rulers, open = rs.filter(r => !this.lore.has(`r${r.id}:relic`));
    const r = (open.length ? open : rs)[int(0, (open.length ? open : rs).length - 1)];
    return rumourLore(this.hist, this.continent.cities, this.continent.entrances, r.id, `${e.uid}`, e.x, e.y);
  }

  // ---- effects + mutations (generic: all behaviour comes from the EFFECTS / MUTATIONS rows) ----
  muts(e: Entity = this.player): MutationDef[] { return (e.mutations ?? []).map(id => MUTATIONS[id]).filter(Boolean); }
  hasMutation(id: string) { return !!this.player.mutations?.includes(id); }
  /** Sum of an additive modifier over the entity's effects (+ mutations). */
  mod(e: Entity, k: Exclude<keyof Mods, 'speed' | 'regenEvery'>): number {
    let n = 0;
    for (const f of e.effects ?? []) n += EFFECTS[f.id]?.[k] ?? 0;
    for (const m of this.muts(e)) n += m[k] ?? 0;
    if (e === this.player) for (const p of this.relicPowers()) n += p[k] ?? 0;
    if (e === this.player) for (const id in this.skills) n += (SKILLS[id]?.[k] ?? 0) * this.skills[id];
    return n;
  }
  speedOf(e: Entity): number {
    let s = (CREATURES[e.kind]?.speed ?? 100) + this.mod(e, 'speedAdd');
    for (const f of e.effects ?? []) s *= EFFECTS[f.id]?.speed ?? 1;
    for (const m of this.muts(e)) s *= m.speed ?? 1;
    return Math.max(10, s);
  }
  hasEffect(e: Entity, id: string) { return !!e.effects?.some(f => f.id === id); }
  addEffect(e: Entity, id: string, turns: number, mag = 1) {
    const d = EFFECTS[id]; if (!d) return;
    if (e === this.player && this.relicPowers().some(p => p.immune?.includes(id))) return;   // relic immunity
    const effs = (e.effects ??= []);
    const cur = effs.find(f => f.id === id);
    if (cur) { cur.turns = Math.max(cur.turns, turns); cur.mag = Math.max(cur.mag, mag); return; }
    const eff: Effect = { id, turns, mag }; effs.push(eff);
    if (e === this.player) this.log(`You are ${d.name}.`, d.color);
    else if (this.visible.has(e.y * this.map.w + e.x)) this.log(`${this.The(e)} is ${d.name}.`, d.color);
    d.onApply?.(this, e, eff);
  }
  removeEffect(e: Entity, id: string, quiet = false) {
    const eff = e.effects?.find(f => f.id === id); if (!eff) return;
    e.effects = e.effects!.filter(f => f !== eff);
    EFFECTS[id]?.onExpire?.(this, e, eff);
    if (!quiet && e === this.player) this.log(`You are no longer ${EFFECTS[id]?.name ?? id}.`, '#a0a0a0');
  }
  private tickEffects(e: Entity) {
    for (const eff of (e.effects ?? []).slice()) {
      EFFECTS[eff.id]?.onTick?.(this, e, eff);
      if (e.hp <= 0) return;
      if (--eff.turns <= 0) this.removeEffect(e, eff.id);
    }
  }
  /** Direct damage (effects, hunger, acid). Handles death for player and monsters. */
  hurt(e: Entity, n: number, cause: string) {
    if (e.hp <= 0) return;
    e.hp -= n;
    if (e.hp > 0) return;
    if (e === this.player) { this.dead = true; this.killedBy = cause; this.log(`You succumb to ${cause}...`, '#ff2020'); }
    else this.kill(e);
  }
  roll(p: number) { return chance(p); }
  The(e: Entity) { const n = CREATURES[e.kind]?.name ?? e.kind; return `The ${n}`; }
  isHostile(e: Entity) { return e !== this.player && (!e.faction || !!e.provoked || (e.kind !== 'priest' && this.effRep(e.faction) < (factionDef(e.faction)?.hostileBelow ?? 0))); }   // no faction (boss): always

  // ---- reputation: base in `rep`, effRep adds mutation + slop modifiers live ----
  baseRep(f: string) { return this.rep[f] ?? factionDef(f)?.rep ?? 0; }
  effRep(f: string): number {
    let n = this.baseRep(f);
    for (const m of this.muts()) n += m.rep?.[f] ?? 0;
    for (const p of this.relicPowers()) n += p.rep?.[f] ?? 0;
    return n + (factionDef(f)?.slop?.(this.player.slop ?? 0) ?? 0);
  }
  tier(f: string) { return repTier(this.effRep(f)); }
  factionName(f: string): string {
    const n = factionDef(f)?.name ?? f;
    return f.startsWith('town:') ? n.replace('{city}', this.continent.cities[+f.slice(5)]?.name ?? 'Town') : n;
  }
  /** Change base rep (clamped to -100..100). Gains never push past `cap`. */
  changeRep(f: string, n: number, cap = 100) {
    const b = this.baseRep(f);
    this.rep[f] = Math.max(-100, Math.min(100, n > 0 ? Math.max(b, Math.min(cap, b + n)) : b + n));
    this.checkTiers();
  }
  /** Logs every faction whose tier changed since the last call. */
  private checkTiers(quiet = false) {
    for (const f of Object.keys(this.rep)) {
      const t = this.tier(f);
      if (!quiet && this.met.has(f) && this.tiers[f] && this.tiers[f] !== t.name) { const n = this.factionName(f); this.log(`${n.startsWith('The ') ? n : 'The ' + n} now regard you as ${t.name}.`, t.color); }
      this.tiers[f] = t.name;
    }
  }
  /** First attack on a non-hostile creature: its faction (and, for town folk, nearby guards) turns on you. */
  private provoke(d: Entity) {
    const f = d.faction, wasHostile = this.isHostile(d);
    d.provoked = true;
    if (!f || wasHostile) return;
    const town = f.startsWith('town:');
    this.met.add(f);
    for (const e of this.map.entities) if (Math.max(Math.abs(e.x - d.x), Math.abs(e.y - d.y)) <= 8 && (e.faction === f || (town && e.faction === 'crown'))) e.provoked = true;
    this.log(`You have angered the ${this.factionName(f).replace(/^The /, '')}!`, '#ff9040');
    this.changeRep(f, -5);
    if (town) this.changeRep('crown', -5);   // the Crown keeps the peace in the cities
  }
  adjacentFoes(): Entity[] {
    const p = this.player;
    return this.map.entities.filter(e => e.hp > 0 && this.isHostile(e) && Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) === 1);
  }
  /** Entities perceived without line of sight (bone sense). */
  senses(e: Entity): boolean {
    const p = this.player;
    return this.muts().some(m => m.senses && m.senses.kinds.includes(e.kind) && Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) <= m.senses.range);
  }
  playerCanWalk(t: string) { return walkable(t) || this.muts().some(m => m.walk?.includes(t)) || this.relicPowers().some(p => p.walk?.includes(t)) || Object.keys(this.skills).some(id => SKILLS[id]?.walk?.includes(t)); }
  /** Newest physical mutation's tint (render multiplies the player sprite). */
  playerTint(): string | undefined { return this.muts().filter(m => m.kind === 'physical' && m.tint).pop()?.tint; }

  addSlop(n: number) {
    const p = this.player, before = p.slop ?? 0;
    for (const pw of this.relicPowers()) if (n > 0 && pw.slopMult) n = Math.ceil(n * pw.slopMult);
    p.slop = Math.min(100, Math.max(0, before + n));
    for (const t of SLOP_THRESHOLDS) if (before < t && p.slop >= t) {
      const options = this.mutationOffers(t);
      if (options.length) { this.choices.push({ kind: 'mutation', threshold: t, options }); this.log(`The slop in you reaches ${t}%. You feel yourself changing...`, '#8fdc5a'); }
      else this.log('The slop churns, but there is nothing left in you to change.', '#8fdc5a');
    }
    this.checkTiers();
  }
  private mutationOffers(threshold: number): MutationOffer[] {
    const owned = new Set(this.player.mutations);
    for (const c of this.choices) if (c.kind === 'mutation') for (const o of c.options) for (const id of o.ids) owned.add(id);   // no repeats across queued overlays
    const free = Object.values(MUTATIONS).filter(m => !owned.has(m.id));
    const shuffle = <T>(a: T[]) => RNG.shuffle(a);
    const phys = shuffle(free.filter(m => m.kind === 'physical')), ment = free.filter(m => m.kind === 'mental');
    const defects = shuffle(free.filter(m => m.kind === 'defect'));
    const goods = [...phys.slice(0, 1), ...shuffle([...phys.slice(1), ...ment])];   // >= 1 physical first
    const offers: MutationOffer[] = [];
    const deal = threshold >= SLOP_DEAL_FROM && defects.length > 0 && goods.length >= 3;
    for (const m of goods.splice(0, deal ? 2 : 3)) offers.push({ ids: [m.id], deal: false });
    if (deal && goods.length) offers.push({ ids: [...goods.splice(0, 2).map(m => m.id), defects[0].id], deal: true });   // at most 1 defect
    return offers;
  }
  gainMutation(id: string) {
    const d = MUTATIONS[id]; if (!d || this.hasMutation(id)) return;
    (this.player.mutations ??= []).push(id);
    d.apply?.(this);
    this.log(d.msg, '#8fdc5a');
    this.checkTiers();
  }
  /** v6 potion of purity: lose slop, but never below the last threshold reached (no mutation is undone). */
  purify(n: number) {
    const p = this.player, s = p.slop ?? 0, floor = Math.max(0, ...SLOP_THRESHOLDS.filter(t => t <= s));
    p.slop = Math.max(floor, s - n);
    this.log(p.slop < s ? 'You feel cleaner.' : 'The slop in you clings on.', '#f0f0ff');
    this.checkTiers();
  }
  /** v6 mutagen: +10 slop and a mutation pick right away (3 offers, as at a threshold). */
  mutagen() {
    this.addSlop(10);
    const options = this.mutationOffers(this.player.slop ?? 0);
    if (options.length) { this.choices.push({ kind: 'mutation', threshold: this.player.slop ?? 0, options }); this.log('The mutagen burns through you. You feel yourself changing...', '#8fdc5a'); }
    else this.log('The mutagen churns, but there is nothing left in you to change.', '#8fdc5a');
  }

  // ---- v6 §2: skills ----
  skill(id: string) { return this.skills[id] ?? 0; }
  /** 1 of 3 skills not at max rank, deterministic per seed + level. */
  skillOffers(level: number): string[] {
    const open = Object.keys(SKILLS).filter(id => this.skill(id) < SKILLS[id].ranks);
    return withSeed(hashSeed(this.seed, 'skill', level), () => RNG.shuffle(open).slice(0, 3));
  }
  gainSkill(id: string) {
    const d = SKILLS[id]; if (!d || this.skill(id) >= d.ranks) return;
    this.skills[id] = this.skill(id) + 1;
    d.apply?.(this);
    this.log(`You learn ${skillName(id, this.skills[id])}.`, '#80d0ff');
  }
  /** Sidebar line: "Dodge II, Swim". */
  skillLine() { return Object.keys(this.skills).filter(id => this.skills[id] > 0).map(id => skillName(id, this.skills[id])).join(', '); }

  // ---- v6 §1: unidentified items ----
  isKnown(id: string) { return !ITEMS[id]?.ident || this.known.has(id); }
  /** Every item name shown to the player goes through here. */
  itemName(id: string): string {
    const d = ITEMS[id]; if (!d) return id;
    const look = this.looks[id];
    if (!d.ident || !look) return d.name;
    if (d.kind === 'potion') return this.isKnown(id) ? `${d.name} (${look})` : `${look} potion`;
    return this.isKnown(id) ? d.name : `scroll labelled ${look}`;
  }
  /** Shuffled potions are drawn with their appearance (sprite + glyph colour). */
  itemLook(id: string): { sprite: string; fg: string } | undefined {
    const look = ITEMS[id]?.kind === 'potion' ? this.looks[id] : undefined;
    return look ? { sprite: `pot_${look}`, fg: POTION_LOOKS[look] } : undefined;
  }
  identify(id: string) {
    if (this.isKnown(id)) return;
    this.known.add(id);
    this.log(`It was ${/^[aeiou]/.test(ITEMS[id].name) ? 'an' : 'a'} ${ITEMS[id].name}!`, '#80d0ff');
  }
  unknownKinds(): string[] { return Object.keys(ITEMS).filter(id => !this.isKnown(id)); }
  /** Scroll of identify: one unknown kind (held kinds first); a choice when there are 2+. */
  identifyPick() {
    const held = this.unknownKinds().filter(id => this.inv.some(s => s.id === id));
    const opts = held.length ? held : this.unknownKinds();
    if (!opts.length) this.log('You already know every potion and scroll.', '#a0a0a0');
    else if (opts.length === 1) this.identify(opts[0]);
    else this.choices.push({ kind: 'identify', options: opts });
  }
  /** Scroll of teleportation: a random reachable floor tile on this level. */
  teleport() {
    const m = this.map, p = this.player;
    const d = bfs(m.w, m.h, (x, y) => this.playerCanWalk(m.tiles[y * m.w + x]), p.x, p.y);
    const spots: number[] = []; d.forEach((v, i) => { if (v > 0 && walkable(m.tiles[i]) && !this.entityAt(i % m.w, (i / m.w) | 0) && !m.links.has(i)) spots.push(i); });
    if (!spots.length) { this.log('You feel a brief tug.', '#c0c0ff'); return; }
    const i = pick(spots); p.x = i % m.w; p.y = (i / m.w) | 0;
    this.log('The world blurs. You are somewhere else.', '#c0c0ff');
    this.computeFov();
  }
  /** Scroll of fire: every visible hostile takes level + 4 (your kills). */
  fireScroll() {
    const m = this.map, foes = m.entities.filter(e => e.hp > 0 && this.isHostile(e) && this.visible.has(e.y * m.w + e.x));
    this.log(foes.length ? 'Flames burst from the scroll!' : 'Flames burst from the scroll, but touch no one.', '#ff8040');
    for (const e of foes) { this.fx.push(e.y * m.w + e.x); if (!e.home) e.awake = true; this.hurt(e, this.level + 4, 'fire'); }
  }
  /** Scroll of lore: one unknown history fact about a random ruler. */
  loreScroll() {
    const h = this.continent.history;
    const rs = h?.rulers.filter(r => rulerFacts(r).some(k => !this.lore.has(k))) ?? [];
    if (!h || !rs.length) { this.log('The scroll tells you nothing you do not know.', '#a0a0a0'); return; }
    const k = pick(rulerFacts(pick(rs)).filter(f => !this.lore.has(f)));
    this.read({ text: factLine(h, this.continent.cities, this.continent.entrances, k), facts: [k] });
  }

  // ---- v6 §3: crafting ----
  /** Inventory indices that satisfy a recipe, or null. */
  recipeSlots(index: number): number[] | null {
    const r = RECIPES[index]; if (!r) return null;
    const used: number[] = [];
    for (const need of r.needs) {
      const k = this.inv.findIndex((s, i) => !used.includes(i) && s.id !== r.makes && (need.startsWith('kind:') ? ITEMS[s.id].kind === need.slice(5) : s.id === need));
      if (k < 0) return null;
      used.push(k);
    }
    return used;
  }
  private craft(index: number): boolean {
    const r = RECIPES[index]; if (!r) return false;
    const slots = this.recipeSlots(index);
    if (!slots) { this.log(`You lack what a ${r.name.toLowerCase()} needs.`, '#808080'); return false; }
    const ids = slots.map(i => this.inv[i].id);
    for (const id of ids) { const k = this.inv.findIndex(s => s.id === id); if (--this.inv[k].qty <= 0) this.inv.splice(k, 1); }
    const slot = this.inv.find(s => s.id === r.makes);
    if (slot) slot.qty++; else this.inv.push({ id: r.makes, qty: 1 });
    this.log(r.msg, '#c0ff80');
    return true;
  }

  private resolveChoice(index: number) {
    const c = this.choices[0]; if (!c) return;
    if (c.kind === 'talk' || c.kind === 'trade') { resolveTalk(this, c, index); return; }
    if (c.kind === 'skill' || c.kind === 'identify') {
      const id = c.options[index]; if (!id) return;
      this.choices.shift();
      if (c.kind === 'skill') this.gainSkill(id); else this.identify(id);
      return;
    }
    if (c.kind === 'mutation') {
      const o = c.options[index]; if (!o) return;
      this.choices.shift();
      for (const id of o.ids) this.gainMutation(id);
      return;
    }
    this.choices.shift();
    if (c.kind === 'ritual') {
      const e = this.map.entities.find(x => x.uid === c.uid && x.hp > 0);
      if (index !== 0) this.log('You keep your potions to yourself.', '#a0a0a0');
      else if (e) this.ritual(e);
      return;
    }
    if (index !== 0) { this.log('The priest shrugs. "The offer stands."', '#a0a0c0'); return; }
    if (this.gold < c.cost) { this.log(`"Purity costs ${c.cost} gold, child." You cannot afford it.`, '#ff8080'); return; }
    const p = this.player, crossed = Math.floor((p.slop ?? 0) / 20);
    this.gold -= c.cost;
    p.slop = Math.max(0, (crossed - 1) * 20);
    const last = p.mutations?.pop();
    if (last) { MUTATIONS[last]?.remove?.(this); this.log(`The priest's rite burns away your ${MUTATIONS[last]?.name.toLowerCase() ?? last}.`, '#f0f0ff'); }
    else this.log('The priest\'s rite washes the slop from you.', '#f0f0ff');
  }

  /** Acid spit (or any `fire` ability): first creature within range in a straight line. */
  private fire(dx: number, dy: number): boolean {
    const m = this.muts().find(x => x.ability?.cmd === 'fire'); const ab = m?.ability;
    if (!m || !ab) { this.log('You have nothing to fire.', '#808080'); return false; }
    if ((this.cooldowns[m.id] ?? 0) > 0) { this.log(`${m.name} needs ${this.cooldowns[m.id]} more turns.`, '#808080'); return false; }
    if (!dx && !dy) return false;
    this.cooldowns[m.id] = ab.cooldown;
    let x = this.player.x, y = this.player.y;
    for (let r = 0; r < ab.range; r++) {
      x += dx; y += dy;
      const t = this.tileAt(x, y);
      const e = this.entityAt(x, y);
      if (e) {
        this.fx.push(y * this.map.w + x);
        this.provoke(e); if (!e.home) e.awake = true;
        this.log(`Your acid splashes ${this.The(e).toLowerCase()}!`, '#d0ff40');
        this.addEffect(e, ab.effect, ab.turns);
        this.hurt(e, this.level + 2, 'acid');
        return true;
      }
      if (!walkable(t) || opaque(t)) break;
    }
    this.fx.push(y * this.map.w + x);
    this.log('Your acid spatters harmlessly.', '#a0c040');
    return true;
  }

  /** Talk to an adjacent creature (`c` + direction): opens the conversation menu (talk.ts). Takes no game time. */
  private chat(dx: number, dy: number): boolean {
    const e = this.entityAt(this.player.x + dx, this.player.y + dy);
    if (!e) { this.log('No one to talk to.', '#808080'); return false; }
    openTalk(this, e);
    return false;
  }
  /** The speaker's opening line (talk overlay). */
  speakerLine(e: Entity) { return pickLine(e); }
  /** Slop ritual: share a potion (red first) for +15 rep and the faction's secret. False if refused. */
  ritual(e: Entity): boolean {
    const k = ['potion_red', 'potion_green'].map(id => this.inv.findIndex(s => s.id === id)).find(i => i >= 0);
    if (!e.faction || e.ritual || k === undefined) return false;
    const slot = this.inv[k], f = e.faction, name = CREATURES[e.kind].name;
    if (--slot.qty <= 0) this.inv.splice(k, 1);
    e.ritual = true; this.met.add(f);
    this.log(`You share a ${ITEMS[slot.id].name} with the ${name}.`, '#c0a0ff');
    this.changeRep(f, 15);
    const secret = factionDef(f)?.secret;
    if (secret === 'slop') { this.log('You drink from the communal cup.', '#8fdc5a'); this.addSlop(10); }
    else if (secret === 'entrance') this.revealEntrance();
    return true;
  }
  /** Mark the nearest unvisited entrance on the overworld (unseen ones first) and say where it lies. */
  private revealEntrance() {
    const ow = this.continent.overworld;
    let px = this.player.x, py = this.player.y;
    if (this.map !== ow) { const root = this.maps.get(this.map.id.split(':')[0] + ':1'); if (root?.exitUp) { px = root.exitUp.x; py = root.exitUp.y; } }
    const cand = this.continent.entrances.filter(e => !this.maps.has(levelId(e.id, 1)));
    const pool = cand.some(e => !ow.seen[e.y * ow.w + e.x]) ? cand.filter(e => !ow.seen[e.y * ow.w + e.x]) : cand;
    const ent = pool.sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))[0];
    if (!ent) { this.log('They have no secrets you do not already know.', '#a0a0a0'); return; }
    for (let y = ent.y - 1; y <= ent.y + 1; y++) for (let x = ent.x - 1; x <= ent.x + 1; x++) if (x >= 0 && y >= 0 && x < ow.w && y < ow.h) ow.seen[y * ow.w + x] = 1;
    const dx = ent.x - px, dy = ent.y - py, d = Math.hypot(dx, dy);
    const dir = compass(dx, dy);
    this.log(`They whisper of the ${ent.name}, ${d < 25 ? 'close by' : d < 60 ? 'some way' : 'far'} to the ${dir}.`, '#ffd060');
  }

  get xpNext() { return 20 * this.level + 6 * this.level * this.level; }   // balance v0.6.1

  log(text: string, color = '#d0d0d0') { this.messages.push({ text, color }); if (this.messages.length > 200) this.messages.shift(); }

  tileAt(x: number, y: number, m = this.map) { return x < 0 || y < 0 || x >= m.w || y >= m.h ? 'void' : m.tiles[y * m.w + x]; }
  entityAt(x: number, y: number, m = this.map) { return m.entities.find(e => e.x === x && e.y === y && e.hp > 0); }

  locationName(): string {
    const m = this.map;
    if (m.theme !== 'overworld') return `${m.name}`;
    const c = this.continent.cities.find(c => this.player.x >= c.rect.x && this.player.y >= c.rect.y && this.player.x < c.rect.x + c.rect.w && this.player.y < c.rect.y + c.rect.h);
    return c ? `${c.name}${c.capital ? ' (capital)' : ''}` : `Wilds of ${this.continent.name}`;
  }

  fovRadius() { return (this.map.theme === 'overworld' ? 14 : 7 + (this.torchTurns > 0 ? 3 : 0) + this.mod(this.player, 'fovUnder')) + this.mod(this.player, 'fov'); }

  computeFov() {
    const m = this.map;
    this.visible.clear();
    const fov = new ROT.FOV.PreciseShadowcasting((x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h && (!opaque(m.tiles[y * m.w + x]) || (x === this.player.x && y === this.player.y)));
    fov.compute(this.player.x, this.player.y, this.fovRadius(), (x, y) => {
      if (x < 0 || y < 0 || x >= m.w || y >= m.h) return;
      const i = y * m.w + x; this.visible.add(i); m.seen[i] = 1;
    });
  }

  /** Returns true if the command consumed a turn. */
  act(cmd: Cmd): boolean {
    if (this.dead || this.won) return false;
    if (cmd.t === 'choose') { this.resolveChoice(cmd.index); this.checkTiers(); questsUpdate(this); return false; }
    if (this.choices.length) return false;   // overlay open: time is paused
    this.fx = [];
    let took = false;
    switch (cmd.t) {
      case 'move': {
        let { dx, dy } = cmd;
        if (chance(this.mod(this.player, 'misdirect'))) { [dx, dy] = DIRS8[int(0, 7)]; this.log('You stumble about in confusion.', '#ff80ff'); }
        took = this.tryMove(dx, dy); break;
      }
      case 'fire': took = this.fire(cmd.dx, cmd.dy); break;
      case 'chat': took = this.chat(cmd.dx, cmd.dy); break;
      case 'attack': {
        const target = this.entityAt(this.player.x + cmd.dx, this.player.y + cmd.dy);
        if (!target || target === this.player) { this.log('You swing at the air.', '#808080'); break; }   // free: no turn spent
        this.attack(this.player, target); took = true; break;
      }
      case 'wait': took = true; break;
      case 'down': took = this.descend(); break;
      case 'up': took = this.ascend(); break;
      case 'pickup': took = this.pickup(); break;
      case 'use': took = this.useItem(cmd.index); break;
      case 'craft': took = this.craft(cmd.index); break;
    }
    if (took && !this.won) this.endTurn();
    this.checkTiers();
    questsUpdate(this);
    if (took) tipsUpdate(this);
    return took;
  }

  private endTurn() {
    const p = this.player;
    this.turn++;
    if (this.torchTurns > 0 && --this.torchTurns === 0) this.log('Your torch gutters out.', '#a08060');
    for (const k in this.cooldowns) if (this.cooldowns[k] > 0 && --this.cooldowns[k] === 0) this.log(`${MUTATIONS[k]?.name ?? k} is ready.`, '#8fdc5a');
    const hurting = this.hasEffect(p, 'poisoned') || this.hasEffect(p, 'bleeding');
    this.tickEffects(p);
    if (this.dead) return;
    const regen = Math.min(12, ...this.muts().map(m => m.regenEvery ?? 12));
    const hunger = this.hungerState();   // play-test v0.7.1: resting was free, so potions piled up unused
    if (!hurting && hunger === 'fed' && this.turn % regen === 0 && p.hp < p.maxHp) p.hp++;
    if (hunger === 'starving' && this.turn % 20 === 0) { this.log('You are starving.', '#ff8080'); this.hurt(p, 1, 'starvation'); if (this.dead) return; }
    if (hunger !== 'fed' && this.turn - this.lastAte === HUNGRY_AFTER) this.log('You are hungry. You will not heal until you eat.', '#ffb060');
    for (const m of this.muts()) { m.onTurn?.(this); if (this.dead) return; }
    const ts = TILE_SLOP[this.tileAt(p.x, p.y)];
    if (ts?.perTurn && chance(ts.perTurnChance ?? 1)) this.addSlop(ts.perTurn);
    this.computeFov();
    this.runScheduler();
    this.computeFov();
  }

  private tryMove(dx: number, dy: number): boolean {
    const p = this.player, m = this.map;
    const nx = p.x + dx, ny = p.y + dy;
    const target = this.entityAt(nx, ny);
    if (!target) this.lastBumpTalk = -1;
    if (target) {
      if (this.isHostile(target)) { this.attack(p, target); return true; }
      if ((target.kind === 'merchant' || target.kind === 'priest' || target.captain || target.giver) && this.lastBumpTalk !== target.uid) {   // v5: bump to talk (free)
        this.lastBumpTalk = target.uid; openTalk(this, target); return false;   // bumping the same person again swaps (play-test v0.7.1: talkers blocked lanes)
      }
      this.lastBumpTalk = -1;
      const swapFrom = target.faction ? factionDef(target.faction)?.swapFrom : undefined;
      if (swapFrom !== undefined && this.effRep(target.faction!) < swapFrom) { this.log(`The ${CREATURES[target.kind].name} does not make way for you.`, '#a0a0a0'); return false; }
      // peaceful: swap places
      target.x = p.x; target.y = p.y; p.x = nx; p.y = ny;
      if (this.muts().some(m => m.shunnedBy?.includes(target.kind))) this.log(`The ${CREATURES[target.kind].name} holds their nose and turns away.`, '#a0a080');
      else if (chance(0.3)) this.log(`The ${CREATURES[target.kind].name} ${pickLine(target)}`, '#a0a0c0');
      return true;
    }
    const t = this.tileAt(nx, ny);
    if (t === 'chest_closed') {
      m.tiles[ny * m.w + nx] = 'chest_open';
      const fixed = m.chestLoot?.[ny * m.w + nx];
      const id = fixed?.id ?? weighted(LOOT, Math.max(1, m.depth)), pick2 = this.skill('lockpick') > 0;
      const qty = fixed?.qty ?? (id === 'gold' ? int(10, 30) : 1);
      m.items.push({ id, x: nx, y: ny, qty: id === 'gold' && pick2 ? qty * 2 : qty });
      const extra = pick2 ? weighted(LOOT.filter(l => l[0] !== 'gold'), Math.max(1, m.depth)) : null;   // v6 lockpick: one more item
      if (extra) m.items.push({ id: extra, x: nx, y: ny, qty: 1 });
      this.log(`You open the chest: ${this.itemName(id)}${extra ? ' and ' + this.itemName(extra) : ''}!`, '#ffd060');
      return true;
    }
    if (t === 'ow_gravestone' || t === 'statue') {   // lore: bump to read (free)
      const c = this.continent;
      if (c.history?.rulers.length) this.read(t === 'statue' ? statueLore(c.history, c.cities, nx, ny) : gravestoneLore(c.history, c.cities, c.entrances, nx, ny));
      return false;
    }
    if (!this.playerCanWalk(t)) { return false; }
    if (t === 'door_closed') { m.tiles[ny * m.w + nx] = 'door_open'; this.log('You open the door.'); }
    p.x = nx; p.y = ny;
    if (t === 'sewer_sludge' && !hasBoots(this) && !this.hasEffect(p, 'poisoned') && chance(0.3)) { this.log('The sludge burns! (a salve or green potion cures it)', '#80ff40'); this.addEffect(p, 'poisoned', 6); }
    const ts = TILE_SLOP[t];
    if (ts?.step) {   // mushrooms only grow in caves
      if (ts.msg) this.log(ts.msg, '#c0ff80');
      if (ts.consume) m.tiles[ny * m.w + nx] = ts.consume;
      if (ts.effect) this.addEffect(p, ts.effect[0], ts.effect[1]);
      this.addSlop(ts.step);
    }
    // auto-pickup gold
    const gi = m.items.findIndex(i => i.x === nx && i.y === ny && i.id === 'gold');
    if (gi >= 0) { this.gold += m.items[gi].qty; this.log(`You pick up ${m.items[gi].qty} gold.`, '#ffd700'); m.items.splice(gi, 1); }
    const here = m.items.filter(i => i.x === nx && i.y === ny);
    if (here.length) this.log(`You see here: ${here.map(i => this.itemName(i.id)).join(', ')}. (g to pick up)`, '#a0a0a0');
    if (m.links.has(ny * m.w + nx)) this.descend();
    return true;
  }

  attack(a: Entity, d: Entity) {
    const aAtk = a === this.player ? this.atk : a.atk;
    const dDef = d === this.player ? this.def : d.def;
    const an = a === this.player ? 'You' : `The ${CREATURES[a.kind].name}`;
    const dn = d === this.player ? 'you' : d.name ?? `the ${CREATURES[d.kind].name}`;
    if (a === this.player) this.provoke(d);
    const dodge = d === this.player ? this.skill('dodge') * (SKILLS.dodge.dodge ?? 0) : 0;
    if (dodge && chance(dodge)) { this.log(`You dodge ${an.toLowerCase()}.`, '#80d0ff'); return; }   // v6 skill
    if (!chance(0.85)) { this.log(`${an} miss${a === this.player ? '' : 'es'} ${dn}.`, '#808080'); return; }
    const dmg = Math.max(1, int(Math.ceil(aAtk / 2), aAtk) - Math.floor(dDef / 2) - int(0, Math.ceil(dDef / 2))) + (a === this.player && d.faction === 'dead' && this.skill('tomblore') ? 2 : 0);
    d.hp -= dmg;
    this.fx.push(d.y * this.map.w + d.x);
    if (chance(0.3)) this.decal(d.x, d.y, 'blood');
    this.log(`${an} hit${a === this.player ? '' : 's'} ${dn} for ${dmg}.`, a === this.player ? '#e0e0e0' : '#ff8080');
    if (d === this.player && CREATURES[a.kind].slopHit && d.hp > 0 && chance(SLOP_HIT_CHANCE)) this.addSlop(CREATURES[a.kind].slopHit!);
    if (d.hp <= 0) {
      if (d === this.player) { this.dead = true; this.killedBy = CREATURES[a.kind].name; this.log('You die...', '#ff2020'); return; }
      this.kill(d, a === this.player);
      if (a === this.player && this.skill('cleave') && !this.cleaving) {   // v6: one free swing at another adjacent foe
        const next = this.adjacentFoes()[0];
        if (next) { this.cleaving = true; this.log('You cleave on!', '#80d0ff'); this.attack(a, next); this.cleaving = false; }
      }
    }
  }

  /** byPlayer = false: a monster killed a follower (no rep, xp or loot). */
  private kill(d: Entity, byPlayer = true) {
    const f = d.faction, wasHostile = this.isHostile(d);
    this.log(`${d.name ?? CREATURES[d.kind].name[0].toUpperCase() + CREATURES[d.kind].name.slice(1)} dies!`, '#ffa040');
    this.map.entities = this.map.entities.filter(e => e !== d);
    const act = this.actors.get(d); if (act) { this.sched.remove(act); this.actors.delete(d); }
    this.decal(d.x, d.y, BONY.has(d.kind) ? 'bones' : SPLAT.has(d.kind) ? 'blood' : 'corpse');
    onKill(this, d, byPlayer);
    storyKill(this, d, byPlayer);
    if (!byPlayer) return;
    this.kills++;
    if (f) {   // reputation: the victim's kin, the Crown for town folk, a bounty for hostile wild things
      this.met.add(f);
      const fd = factionDef(f), town = f.startsWith('town:');
      this.changeRep(f, fd?.kill ?? -10);
      if (town) this.changeRep('crown', -20);
      else if (wasHostile && fd?.bounty) this.changeRep('crown', fd.bounty, 50);
    }
    if (d.kind === 'cultist' && hashSeed(this.seed, 'jar', this.map.id, d.uid, this.turn) % 100 < 30) this.map.items.push({ id: 'slop_jar', x: d.x, y: d.y, qty: 1 });   // v6: own stream
    if (chance(0.25)) { const id = chance(0.5) ? 'gold' : weighted(LOOT, Math.max(1, this.map.depth)); this.map.items.push({ id, x: d.x, y: d.y, qty: id === 'gold' ? int(2, 8) : 1 }); }   // play-test v0.7.1: non-gold drops came in stacks of 2-8
    if (d.kind === 'axolotl_king') this.log('The Axolotl King is slain! The caves fall silent.', '#ff80c0');
    this.gainXp(d.xp);
  }

  decal(x: number, y: number, id: string) {
    const m = this.map; (m.decals ??= {})[y * m.w + x] = id;
  }

  private gainXp(n: number) {
    this.xp += n;
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext; this.level++;
      this.player.maxHp += 5; this.player.atk += 1; if (this.level % 3 === 0) this.player.def += 1;   // balance v0.6.1
      this.player.hp = this.player.maxHp;
      this.log(`You reach level ${this.level}! (+HP, +atk)`, '#80ff80');
      const options = this.skillOffers(this.level);   // v6: plus a skill pick
      if (options.length) this.choices.push({ kind: 'skill', level: this.level, options });
    }
  }

  // ---- save / load: the world regenerates from the seed; only changed state is stored ----
  toSave(): string {
    const maps = [...this.maps.values()].map(m => ({ id: m.id, tiles: packTiles(m.tiles), seen: packBits(m.seen), entities: m.entities, items: m.items, decals: m.decals, exitUp: m.exitUp }));
    const { seed, level, xp, gold, turn, inv, weapon, armor, shield, amulet, torchTurns, kills, player, choices, cooldowns, lastAte, rep, quests, questCounts, shopState, skills, main, tips } = this;
    return JSON.stringify({ v: 6, hunger: 1, main, tips, seed, known: [...this.known], skills, mapId: this.map.id, player, level, xp, gold, turn, inv, weapon, armor, shield, amulet, torchTurns, kills, choices, cooldowns, lastAte, rep, met: [...this.met], lore: [...this.lore], quests, questCounts, shopState, messages: this.messages.filter(m => !/^(Game loaded|Loaded \d+ sprites|Art: DawnLike|No sprite atlas)/.test(m.text)).slice(-30), maps });
  }

  static fromSave(json: string): Game {
    const s = JSON.parse(json);
    if (![1, 2, 3, 4, 5, 6].includes(s.v)) throw new Error('unknown save version');
    // history, relic ITEMS and renamed tombs regenerate from the seed in the constructor below (ids are unchanged)
    const g = new Game(s.seed);
    for (const sm of s.maps) {
      const [entId, depth] = sm.id.split(':');
      const m = g.maps.get(sm.id) ?? g.getLevel(entId, +depth);
      const tiles = s.v === 1 ? sm.tiles : unpackTiles(sm.tiles);
      const seen = s.v === 1 ? Uint8Array.from(sm.seen) : unpackBits(sm.seen, tiles.length);
      Object.assign(m, { tiles, seen, entities: sm.entities, items: sm.items, decals: sm.decals, exitUp: sm.exitUp });
      if (s.v < 3) for (const e of m.entities as (Entity & { hostile?: boolean })[]) {   // v2 migration: hostile flag -> faction + provoked
        const f = CREATURES[e.kind]?.faction;
        if (f === 'town') { const ci = g.continent.cities.findIndex(c => e.home && c.rect.x === e.home.x && c.rect.y === e.home.y); e.faction = `town:${Math.max(0, ci)}`; }
        else if (f) e.faction = f;
        if (e.hostile && (f === 'town' || f === 'crown')) e.provoked = true;
        delete e.hostile;
      }
    }
    if (s.v >= 3) { Object.assign(g.rep, s.rep); g.met = new Set(s.met ?? []); }
    g.lore = new Set(s.v >= 4 ? s.lore ?? [] : []);   // v3 -> v4: lore []
    if (s.v >= 5) { g.quests = s.quests ?? []; g.questCounts = s.questCounts ?? {}; g.shopState = s.shopState ?? {}; }
    else assignGivers(g);   // v4 -> v5: no quests; givers chosen again on the saved townsfolk
    if (s.v >= 6) { g.known = new Set(s.known ?? []); g.skills = s.skills ?? {}; }   // v5 -> v6: red + green known, no skills, no catch-up picks
    for (const k of ['player', 'level', 'xp', 'gold', 'turn', 'inv', 'weapon', 'armor', 'shield', 'amulet', 'torchTurns', 'kills', 'messages', 'choices', 'cooldowns', 'lastAte'] as const) if (s[k] !== undefined) (g as any)[k] = s[k];
    const p = g.player;
    p.effects ??= []; p.mutations ??= []; p.slop ??= 0; delete (p as any).hostile;
    g.tips = s.tips ?? veteranTips();
    if (s.main) g.main = { ...newMain(), ...s.main }; else migrateStory(g);   // saves from before the main questline
    storyLevels(g);
    if (!s.hunger) g.lastAte = Math.max(g.lastAte ?? 0, g.turn - 200);   // saves from before the hunger clock (v0.7.1) start fed
    if (s.v === 1 && s.poison > 0) p.effects.push({ id: 'poisoned', turns: s.poison, mag: 1 });   // v1 migration
    g.map = g.maps.get(s.mapId)!;
    g.checkTiers(true);
    g.log('Game loaded.', '#80c0ff');
    g.computeFov();
    return g;
  }

  // ---- travel ----
  private getLevel(entId: string, depth: number): GameMap {
    const id = levelId(entId, depth);
    let lvl = this.maps.get(id);
    if (!lvl) {
      const ent = this.continent.entrances.find(e => e.id === entId)!;
      lvl = generateLevel(this.seed, ent, depth, this.map.continentId, this.continent.history);
      this.maps.set(id, lvl);
      storyLevels(this);
      onLevel(this, lvl);   // v5: a lost person may be waiting here
    }
    return lvl;
  }

  private moveTo(m: GameMap, x: number, y: number) {
    for (const e of [...this.map.entities, ...m.entities]) delete e.provoked;   // provocation lasts until you leave the map
    const p = this.player, old = this.map;   // v5: followers within 3 tiles come along
    const fol = old === m ? [] : old.entities.filter(e => e.follower && e.hp > 0 && Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) <= 3);
    this.map = m; this.player.x = x; this.player.y = y;
    // nudge anything standing on the arrival tile
    const e = this.entityAt(x, y);
    if (e) for (const [dx, dy] of DIRS8) if (walkable(this.tileAt(x + dx, y + dy)) && !this.entityAt(x + dx, y + dy)) { e.x = x + dx; e.y = y + dy; break; }
    for (const f of fol) {
      const spot = DIRS8.find(([dx, dy]) => walkable(this.tileAt(x + dx, y + dy)) && !this.entityAt(x + dx, y + dy));
      if (!spot) continue;   // no room: they stay behind
      old.entities = old.entities.filter(o => o !== f);
      f.x = x + spot[0]; f.y = y + spot[1]; m.entities.push(f);
    }
    this.computeFov();
  }

  descend(): boolean {
    const p = this.player, m = this.map, idx = p.y * m.w + p.x;
    if (m.theme === 'overworld') {
      const entId = m.links.get(idx);
      if (!entId) { this.log('There is no way down here.', '#808080'); return false; }
      if (!mayEnter(this, entId)) return false;
      const lvl = this.getLevel(entId, 1);
      lvl.exitUp = { mapId: m.id, x: p.x, y: p.y };
      this.moveTo(lvl, lvl.up![0], lvl.up![1]);
      this.log(`You descend into ${lvl.name} (depth 1).`, '#c0a0ff');
      return true;
    }
    if (m.tiles[idx] !== 'stairs_down' || m.depth >= MAX_DEPTH) { this.log('There are no stairs down here.', '#808080'); return false; }
    const entId = m.id.split(':')[0];
    const lvl = this.getLevel(entId, m.depth + 1);
    lvl.exitUp = { mapId: m.id, x: p.x, y: p.y };
    this.moveTo(lvl, lvl.up![0], lvl.up![1]);
    this.log(`You descend to depth ${lvl.depth}.${lvl.depth === MAX_DEPTH ? ' This is the bottom.' : ''}`, '#c0a0ff');
    return true;
  }

  ascend(): boolean {
    const p = this.player, m = this.map;
    if (m.theme === 'overworld' || m.tiles[p.y * m.w + p.x] !== 'stairs_up' || !m.exitUp) { this.log('There are no stairs up here.', '#808080'); return false; }
    const to = this.maps.get(m.exitUp.mapId)!;
    this.moveTo(to, m.exitUp.x, m.exitUp.y);
    this.log(to.theme === 'overworld' ? 'You climb back into the daylight.' : `You climb to depth ${to.depth}.`, '#c0a0ff');
    return true;
  }

  // ---- items ----
  private pickup(): boolean {
    const p = this.player, m = this.map;
    const here = m.items.filter(i => i.x === p.x && i.y === p.y);
    if (!here.length && m.tiles[p.y * m.w + p.x] === 'sewer_sludge') {   // v6: bottle the sludge
      if (this.inv.length >= 26 && !this.inv.some(s => s.id === 'slop_jar')) { this.log('Your pack is full.', '#ff8080'); return false; }
      const slot = this.inv.find(s => s.id === 'slop_jar'); if (slot) slot.qty++; else this.inv.push({ id: 'slop_jar', qty: 1 });
      m.tiles[p.y * m.w + p.x] = 'sewer_floor';
      this.log('You scoop the sludge into a jar. It is warm.', '#8fdc5a');
      return true;
    }
    if (!here.length) { this.log('Nothing here to pick up.', '#808080'); return false; }
    for (const it of here) {
      if (it.id === 'gold') this.gold += it.qty;
      else {
        if (this.inv.length >= 26 && !this.inv.find(s => s.id === it.id)) { this.log('Your pack is full.', '#ff8080'); continue; }
        const slot = this.inv.find(s => s.id === it.id);
        if (slot) slot.qty += it.qty; else this.inv.push({ id: it.id, qty: it.qty });
      }
      m.items.splice(m.items.indexOf(it), 1);
      const rid = ITEMS[it.id].relic;
      if (rid !== undefined && this.continent.history) this.read({ text: `You hold ${ITEMS[it.id].name}. ${relicLine(this.hist, this.continent.cities, rid)}`, facts: [`r${rid}:relic`] }, '#ffd060');
      else this.log(`You pick up ${it.id === 'gold' ? it.qty + ' ' : ''}${this.itemName(it.id)}.`, '#e0e0a0');
      storyPickup(this, it.id);
      const kind = ITEMS[it.id].kind;   // v6: herbalism knows potions, tomb-lore knows scrolls
      if ((kind === 'potion' && this.skill('herbalism')) || (kind === 'scroll' && this.skill('tomblore'))) this.identify(it.id);
    }
    return true;
  }

  useItem(index: number): boolean {
    const slot = this.inv[index];
    if (!slot) return false;
    const d = ITEMS[slot.id], p = this.player;
    const consume = () => { if (--slot.qty <= 0) this.inv.splice(index, 1); };
    switch (d.kind) {
      case 'potion': case 'food': {
        const heal = d.kind === 'potion' && this.skill('herbalism') ? Math.floor((d.heal ?? 0) * 1.5) : d.heal ?? 0;   // v6 herbalism
        const h = Math.min(heal, p.maxHp - p.hp); p.hp += h;
        if (slot.id === 'potion_green' && this.hasEffect(p, 'poisoned')) { this.removeEffect(p, 'poisoned', true); this.log('The poison is purged.', '#80ff80'); }
        for (const c of d.cures ?? []) if (this.hasEffect(p, c)) { this.removeEffect(p, c, true); this.log(`You are no longer ${EFFECTS[c]?.name ?? c}.`, '#80ff80'); }
        if (d.kind === 'food') this.lastAte = this.turn;
        this.log(`You ${d.kind === 'food' ? 'eat' : 'quaff'} the ${this.itemName(slot.id)}.${d.heal ? ` (+${h} HP)` : ''}`, '#80ff80');
        const id = slot.id; consume(); d.use?.(this); this.identify(id); return true;
      }
      case 'weapon':
        this.weapon = slot.id; this.log(`You wield ${the(d.name, d.relic)}${d.twoHanded ? ' in both hands' : ''}.`);
        if (d.twoHanded && this.shield && !this.muts().some(m => m.shield2h)) { this.shield = null; this.log('You sling your shield on your back.', '#a0a0a0'); }
        return true;
      case 'armor': this.armor = slot.id; this.log(`You wear ${the(d.name, d.relic)}.`); return true;
      case 'amulet': this.amulet = slot.id; this.log(`You put on ${d.name}.`, '#ffd060'); return true;
      case 'book': if (d.lore && this.continent.history) this.read(bookLore(this.hist, this.continent.cities, d.lore[0], d.lore[1])); return true;   // kept, not consumed
      case 'shield':
        if (this.weapon && ITEMS[this.weapon].twoHanded && !this.muts().some(m => m.shield2h)) { this.log(`Your ${ITEMS[this.weapon].name} needs both hands.`, '#808080'); return false; }
        this.shield = slot.id; this.log(`You strap on ${the(d.name, d.relic)}.`); return true;
      case 'torch':
        this.torchTurns = d.light ?? 400; if (d.glow) this.addEffect(p, 'glowing', this.torchTurns);
        this.log(`You light the ${d.name}. (+3 sight underground)`, '#ffb040'); consume(); return true;
      case 'scroll': {
        if (d.use) { const id = slot.id; this.log(`You read the ${this.itemName(id)}.`, '#f0e0c0'); consume(); this.identify(id); d.use(this); return true; }
        const m = this.map; this.identify(slot.id);
        if (m.theme === 'overworld') { this.log('The scroll shows only a crude map of what you already know.'); return false; }
        for (let i = 0; i < m.tiles.length; i++) if (m.tiles[i] !== THEME[m.theme].wall || neighbourFloor(m, i)) m.seen[i] = 1;
        this.log('The scroll reveals the layout of this level!', '#c0c0ff'); consume(); return true;
      }
      default: this.log(`You can't think of a use for the ${d.name} here.`, '#808080'); return false;
    }
  }

  // ---- monsters: ROT.Scheduler.Speed decides who acts; the player's turn ends the run ----
  private actorFor(e: Entity): Actor {
    let a = this.actors.get(e);
    if (!a) { a = { ent: e, getSpeed: () => this.speedOf(e) }; this.actors.set(e, a); }
    return a;
  }
  private runScheduler() {
    const m = this.map;
    if (this.schedMap !== m) {
      this.sched.clear(); this.actors.clear(); this.schedMap = m;
      this.sched.add(this.actorFor(this.player), true);
      for (const e of m.entities) if (e.hp > 0) this.sched.add(this.actorFor(e), true);
    }
    for (let guard = 0; guard < 100000; guard++) {
      const a = this.sched.next();
      if (!a || a.ent === this.player || this.dead) return;
      if (a.ent.hp <= 0 || !m.entities.includes(a.ent)) { this.sched.remove(a); this.actors.delete(a.ent); continue; }
      this.monsterTurn(a.ent);
    }
  }

  private monsterTurn(e: Entity) {
    const p = this.player, m = this.map, cd = CREATURES[e.kind];
    if (e.effects?.length) { this.tickEffects(e); if (e.hp <= 0) return; }
    const dist = Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y));
    if (!this.isHostile(e)) {
      if (e.follower) { if (dist > 1) this.stepToward(e, p.x, p.y); }   // v5: followers keep up
      else if (!e.lost && !e.captain && chance(0.4)) this.wander(e);                // the lost wait to be found
      return;
    }
    if (dist > 1) {   // v5: anything hostile next to a follower (and not to you) goes for them
      const f = m.entities.find(o => o.follower && o.hp > 0 && Math.max(Math.abs(o.x - e.x), Math.abs(o.y - e.y)) === 1);
      if (f) { this.attack(e, f); return; }
    }
    const seen = this.visible.has(e.y * m.w + e.x) && dist <= 9 + this.mod(p, 'wake');
    if (seen) e.awake = true;
    if (!e.awake || (cd.erratic && chance(cd.erratic)) || chance(this.mod(e, 'misdirect'))) { if (chance(e.awake ? 1 : 0.3)) this.wander(e); return; }
    if (dist === 1) { this.attack(e, p); return; }
    if (dist > 14) { e.awake = false; return; }
    this.stepToward(e, p.x, p.y);
  }

  private canEnter(e: Entity, x: number, y: number) {
    const t = this.tileAt(x, y);
    if (!walkable(t) || this.entityAt(x, y) || (x === this.player.x && y === this.player.y)) return false;
    if (e.home) { const r = e.home; if (x <= r.x || y <= r.y || x >= r.x + r.w - 1 || y >= r.y + r.h - 1) return false; }
    if (this.map.theme === 'overworld' && !e.home && this.map.links.has(y * this.map.w + x)) return false;
    return true;
  }

  private wander(e: Entity) {
    const [dx, dy] = DIRS8[int(0, 7)];
    if (this.canEnter(e, e.x + dx, e.y + dy)) { e.x += dx; e.y += dy; if (this.tileAt(e.x, e.y) === 'door_closed') this.map.tiles[e.y * this.map.w + e.x] = 'door_open'; }
  }

  private stepToward(e: Entity, tx: number, ty: number) {
    const m = this.map;
    const pass = (x: number, y: number) => {
      if (Math.abs(x - tx) > 16 || Math.abs(y - ty) > 16) return false;
      if (x === e.x && y === e.y) return true;
      if (x === tx && y === ty) return true;
      return walkable(this.tileAt(x, y)) && !this.entityAt(x, y);
    };
    const astar = new ROT.Path.AStar(tx, ty, pass, { topology: 8 });
    const path: [number, number][] = [];
    astar.compute(e.x, e.y, (x, y) => { path.push([x, y]); });
    if (path.length >= 2) {
      const [nx, ny] = path[1];
      if (this.canEnter(e, nx, ny)) { e.x = nx; e.y = ny; if (this.tileAt(nx, ny) === 'door_closed') m.tiles[ny * m.w + nx] = 'door_open'; }
    } else this.wander(e);
  }
}

/** v6: potion appearances and scroll labels for a seed (own hashSeed stream: world RNG untouched). */
function rollLooks(seed: number): Record<string, string> {
  return withSeed(hashSeed(seed, 'ident'), () => {
    const out: Record<string, string> = {}, ids = Object.keys(ITEMS).filter(id => ITEMS[id].ident);
    const cols = RNG.shuffle(Object.keys(POTION_LOOKS));
    ids.filter(id => ITEMS[id].kind === 'potion').forEach((id, k) => { out[id] = cols[k % cols.length]; });
    const used = new Set<string>();
    for (const id of ids.filter(id => ITEMS[id].kind === 'scroll')) {
      let l = '';
      do l = [0, 1].map(() => Array.from({ length: int(1, 2) }, () => pick(LABEL_SYLLABLES)).join('').toUpperCase()).join(' '); while (used.has(l));
      used.add(l); out[id] = l;
    }
    return out;
  });
}
const ROMAN = ['', '', ' II', ' III'];
const skillName = (id: string, rank: number) => `${SKILLS[id]?.name ?? id}${SKILLS[id]?.ranks > 1 ? ROMAN[rank] ?? ` ${rank}` : ''}`;

/** 'the sword', but just "Osric's blade" for relics. */
const the = (name: string, relic?: number) => relic === undefined ? `the ${name}` : name;

function neighbourFloor(m: GameMap, i: number): boolean {
  const x = i % m.w, y = (i / m.w) | 0;
  return DIRS8.some(([dx, dy]) => { const nx = x + dx, ny = y + dy; return nx >= 0 && ny >= 0 && nx < m.w && ny < m.h && TILES[m.tiles[ny * m.w + nx]]?.walk; });
}

const LINES: Record<string, string[]> = {
  townsfolk: ['mutters about the rats in the sewers.', 'says the catacombs are no place for the living.', 'nods at you.', 'complains about the slop prices.'],
  guard: ['says: "Wolves and bandits roam away from the roads."', 'grunts: "Move along."', 'says: "They say a king rules the Great Cave. A king of... axolotls."'],
  merchant: ['says: "Finest slop in the land!"', 'says: "Come back when you have gold."'],
  priest: ['says: "The crypt stairs lead to the catacombs. Go with care."', 'blesses you.'],
};
function pickLine(e: Entity) { const l = LINES[e.kind] ?? (e.faction && factionDef(e.faction)?.lines) ?? ['ignores you.']; return l[int(0, l.length - 1)]; }

// ---- compact save helpers: palette + base64 index string; seen as a base64 bitset ----
function b64(bytes: Uint8Array): string { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(s: string): Uint8Array { const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
function packTiles(tiles: string[]) {
  const palette: string[] = [], index = new Map<string, number>(), idx = new Uint8Array(tiles.length);
  tiles.forEach((t, i) => { let k = index.get(t); if (k === undefined) { k = palette.push(t) - 1; index.set(t, k); } idx[i] = k; });
  return { palette, data: b64(idx) };
}
function unpackTiles(p: { palette: string[]; data: string }): string[] { return Array.from(unb64(p.data), k => p.palette[k]); }
function packBits(a: Uint8Array): string { const out = new Uint8Array((a.length + 7) >> 3); a.forEach((v, i) => { if (v) out[i >> 3] |= 1 << (i & 7); }); return b64(out); }
function unpackBits(s: string, n: number): Uint8Array { const b = unb64(s), out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = (b[i >> 3] >> (i & 7)) & 1; return out; }
