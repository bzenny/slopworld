// Game state + turn loop (player acts, then monsters act). No DOM: the sim drives this headless.
import * as ROT from 'rot-js';
import { CREATURES, Entity, GameMap, ITEMS, LOOT, opaque, THEME, TILES, walkable, World } from './defs';
import { generateLevel, levelId, MAX_DEPTH } from './dungeon';
import { chance, DIRS8, int, RNG, weighted } from './rng';
import { generateWorld } from './world';

export type Cmd =
  | { t: 'move'; dx: number; dy: number } | { t: 'wait' } | { t: 'down' } | { t: 'up' }
  | { t: 'pickup' } | { t: 'use'; index: number };

export interface InvItem { id: string; qty: number; }
export interface Msg { text: string; color: string; }

const BONY = new Set(['skeleton', 'zombie', 'ghoul', 'wraith']);
const SPLAT = new Set(['bat', 'slime', 'green_ooze', 'spider']);

export class Game {
  world: World;
  maps = new Map<string, GameMap>();
  map: GameMap;
  player: Entity;
  level = 1; xp = 0; gold = 0; turn = 0;
  inv: InvItem[] = [];
  weapon: string | null = null; armor: string | null = null; shield: string | null = null;
  torchTurns = 0;
  messages: Msg[] = [];
  visible = new Set<number>();
  dead = false; killedBy = '';
  kills = 0;
  poison = 0;
  fx: number[] = [];   // tile indices hit this turn (render flashes them)

  constructor(public seed: number) {
    RNG.setSeed(seed);
    this.world = generateWorld(seed);
    const cont = this.world.continents[0];
    this.map = cont.overworld;
    this.maps.set(this.map.id, this.map);
    const cap = cont.cities.find(c => c.capital)!;
    const pd = CREATURES.player;
    this.player = { uid: 0, kind: 'player', x: cap.center[0], y: cap.center[1], hp: pd.hp, maxHp: pd.hp, atk: pd.atk, def: pd.def, xp: 0, hostile: false, awake: true };
    this.inv.push({ id: 'dagger', qty: 1 }, { id: 'leather_armor', qty: 1 }, { id: 'potion_red', qty: 2 }, { id: 'torch', qty: 1 });
    this.weapon = 'dagger'; this.armor = 'leather_armor';
    this.log(`Welcome to SlopWorld. You stand in ${cap.name}, capital of ${cont.name}.`, '#ffd060');
    this.log('Sewers lie beneath the grates, catacombs below the church. Press ? for help.', '#c0c0c0');
    this.computeFov();
  }

  get continent() { return this.world.continents[this.map.continentId]; }
  get atk() { return this.player.atk + (this.weapon ? ITEMS[this.weapon].atk ?? 0 : 0); }
  get def() { return this.player.def + (this.armor ? ITEMS[this.armor].def ?? 0 : 0) + (this.shield ? ITEMS[this.shield].def ?? 0 : 0); }
  get xpNext() { return 15 * this.level + 5 * this.level * this.level; }

  log(text: string, color = '#d0d0d0') { this.messages.push({ text, color }); if (this.messages.length > 200) this.messages.shift(); }

  tileAt(x: number, y: number, m = this.map) { return x < 0 || y < 0 || x >= m.w || y >= m.h ? 'void' : m.tiles[y * m.w + x]; }
  entityAt(x: number, y: number, m = this.map) { return m.entities.find(e => e.x === x && e.y === y && e.hp > 0); }

  locationName(): string {
    const m = this.map;
    if (m.theme !== 'overworld') return `${m.name}`;
    const c = this.continent.cities.find(c => this.player.x >= c.rect.x && this.player.y >= c.rect.y && this.player.x < c.rect.x + c.rect.w && this.player.y < c.rect.y + c.rect.h);
    return c ? `${c.name}${c.capital ? ' (capital)' : ''}` : `Wilds of ${this.continent.name}`;
  }

  fovRadius() { return this.map.theme === 'overworld' ? 14 : 7 + (this.torchTurns > 0 ? 3 : 0); }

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
    if (this.dead) return false;
    this.fx = [];
    let took = false;
    switch (cmd.t) {
      case 'move': took = this.tryMove(cmd.dx, cmd.dy); break;
      case 'wait': took = true; break;
      case 'down': took = this.descend(); break;
      case 'up': took = this.ascend(); break;
      case 'pickup': took = this.pickup(); break;
      case 'use': took = this.useItem(cmd.index); break;
    }
    if (took) this.endTurn();
    return took;
  }

  private endTurn() {
    this.turn++;
    if (this.torchTurns > 0 && --this.torchTurns === 0) this.log('Your torch gutters out.', '#a08060');
    if (this.poison > 0) {
      this.poison--; this.player.hp--;
      if (this.player.hp <= 0) { this.dead = true; this.killedBy = 'poison'; this.log('The poison finishes you...', '#ff2020'); return; }
      if (this.poison === 0) this.log('The poison wears off.', '#80ff80');
    } else if (this.turn % 12 === 0 && this.player.hp < this.player.maxHp) this.player.hp++;
    this.computeFov();
    this.monstersAct();
    this.computeFov();
  }

  private tryMove(dx: number, dy: number): boolean {
    const p = this.player, m = this.map;
    const nx = p.x + dx, ny = p.y + dy;
    const target = this.entityAt(nx, ny);
    if (target) {
      if (target.hostile) { this.attack(p, target); return true; }
      if (target.home || !CREATURES[target.kind].hostile) { // peaceful: swap places
        target.x = p.x; target.y = p.y; p.x = nx; p.y = ny;
        if (chance(0.3)) this.log(`The ${CREATURES[target.kind].name} ${pickLine(target.kind)}`, '#a0a0c0');
        return true;
      }
    }
    const t = this.tileAt(nx, ny);
    if (t === 'chest_closed') {
      m.tiles[ny * m.w + nx] = 'chest_open';
      const id = weighted(LOOT, Math.max(1, m.depth));
      m.items.push({ id, x: nx, y: ny, qty: id === 'gold' ? int(10, 30) : 1 });
      this.log(`You open the chest: ${ITEMS[id].name}!`, '#ffd060');
      return true;
    }
    if (!walkable(t)) { return false; }
    if (t === 'door_closed') { m.tiles[ny * m.w + nx] = 'door_open'; this.log('You open the door.'); }
    p.x = nx; p.y = ny;
    if (t === 'sewer_sludge' && this.poison === 0 && chance(0.3)) { this.poison = 6; this.log('The sludge burns! You are poisoned. (green potion cures)', '#80ff40'); }
    // auto-pickup gold
    const gi = m.items.findIndex(i => i.x === nx && i.y === ny && i.id === 'gold');
    if (gi >= 0) { this.gold += m.items[gi].qty; this.log(`You pick up ${m.items[gi].qty} gold.`, '#ffd700'); m.items.splice(gi, 1); }
    const here = m.items.filter(i => i.x === nx && i.y === ny);
    if (here.length) this.log(`You see here: ${here.map(i => ITEMS[i.id].name).join(', ')}. (g to pick up)`, '#a0a0a0');
    if (m.links.has(ny * m.w + nx)) this.descend();
    return true;
  }

  attack(a: Entity, d: Entity) {
    const aAtk = a === this.player ? this.atk : a.atk;
    const dDef = d === this.player ? this.def : d.def;
    const an = a === this.player ? 'You' : `The ${CREATURES[a.kind].name}`;
    const dn = d === this.player ? 'you' : `the ${CREATURES[d.kind].name}`;
    if (!chance(0.85)) { this.log(`${an} miss${a === this.player ? '' : 'es'} ${dn}.`, '#808080'); return; }
    const dmg = Math.max(1, int(Math.ceil(aAtk / 2), aAtk) - Math.floor(dDef / 2) - int(0, Math.ceil(dDef / 2)));
    d.hp -= dmg;
    this.fx.push(d.y * this.map.w + d.x);
    if (chance(0.3)) this.decal(d.x, d.y, 'blood');
    this.log(`${an} hit${a === this.player ? '' : 's'} ${dn} for ${dmg}.`, a === this.player ? '#e0e0e0' : '#ff8080');
    if (d.hp <= 0) {
      if (d === this.player) { this.dead = true; this.killedBy = CREATURES[a.kind].name; this.log('You die...', '#ff2020'); return; }
      this.log(`${CREATURES[d.kind].name[0].toUpperCase() + CREATURES[d.kind].name.slice(1)} dies!`, '#ffa040');
      this.map.entities = this.map.entities.filter(e => e !== d);
      this.decal(d.x, d.y, BONY.has(d.kind) ? 'bones' : SPLAT.has(d.kind) ? 'blood' : 'corpse');
      this.kills++;
      if (chance(0.25)) this.map.items.push({ id: chance(0.5) ? 'gold' : weighted(LOOT, Math.max(1, this.map.depth)), x: d.x, y: d.y, qty: int(2, 8) });
      if (d.kind === 'axolotl_king') this.log('The Axolotl King is slain! The caves fall silent.', '#ff80c0');
      this.gainXp(d.xp);
    }
  }

  decal(x: number, y: number, id: string) {
    const m = this.map; (m.decals ??= {})[y * m.w + x] = id;
  }

  private gainXp(n: number) {
    this.xp += n;
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext; this.level++;
      this.player.maxHp += 6; this.player.atk += 1; if (this.level % 2 === 0) this.player.def += 1;
      this.player.hp = this.player.maxHp;
      this.log(`You reach level ${this.level}! (+HP, +atk)`, '#80ff80');
    }
  }

  // ---- save / load: the world regenerates from the seed; only changed state is stored ----
  toSave(): string {
    const maps = [...this.maps.values()].map(m => ({ id: m.id, tiles: m.tiles, seen: Array.from(m.seen), entities: m.entities, items: m.items, decals: m.decals, exitUp: m.exitUp }));
    const { seed, level, xp, gold, turn, inv, weapon, armor, shield, torchTurns, poison, kills, player } = this;
    return JSON.stringify({ v: 1, seed, mapId: this.map.id, player, level, xp, gold, turn, inv, weapon, armor, shield, torchTurns, poison, kills, messages: this.messages.slice(-30), maps });
  }

  static fromSave(json: string): Game {
    const s = JSON.parse(json);
    if (s.v !== 1) throw new Error('unknown save version');
    const g = new Game(s.seed);
    for (const sm of s.maps) {
      const [entId, depth] = sm.id.split(':');
      const m = g.maps.get(sm.id) ?? g.getLevel(entId, +depth);
      Object.assign(m, { tiles: sm.tiles, seen: Uint8Array.from(sm.seen), entities: sm.entities, items: sm.items, decals: sm.decals, exitUp: sm.exitUp });
    }
    for (const k of ['player', 'level', 'xp', 'gold', 'turn', 'inv', 'weapon', 'armor', 'shield', 'torchTurns', 'poison', 'kills', 'messages'] as const) (g as any)[k] = s[k];
    g.map = g.maps.get(s.mapId)!;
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
      lvl = generateLevel(this.seed, ent, depth, this.map.continentId);
      this.maps.set(id, lvl);
    }
    return lvl;
  }

  private moveTo(m: GameMap, x: number, y: number) {
    this.map = m; this.player.x = x; this.player.y = y;
    // nudge anything standing on the arrival tile
    const e = this.entityAt(x, y);
    if (e) for (const [dx, dy] of DIRS8) if (walkable(this.tileAt(x + dx, y + dy)) && !this.entityAt(x + dx, y + dy)) { e.x = x + dx; e.y = y + dy; break; }
    this.computeFov();
  }

  descend(): boolean {
    const p = this.player, m = this.map, idx = p.y * m.w + p.x;
    if (m.theme === 'overworld') {
      const entId = m.links.get(idx);
      if (!entId) { this.log('There is no way down here.', '#808080'); return false; }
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
    if (!here.length) { this.log('Nothing here to pick up.', '#808080'); return false; }
    for (const it of here) {
      if (it.id === 'gold') this.gold += it.qty;
      else {
        if (this.inv.length >= 26 && !this.inv.find(s => s.id === it.id)) { this.log('Your pack is full.', '#ff8080'); continue; }
        const slot = this.inv.find(s => s.id === it.id);
        if (slot) slot.qty += it.qty; else this.inv.push({ id: it.id, qty: it.qty });
      }
      m.items.splice(m.items.indexOf(it), 1);
      this.log(`You pick up ${it.id === 'gold' ? it.qty + ' ' : ''}${ITEMS[it.id].name}.`, '#e0e0a0');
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
        const h = Math.min(d.heal ?? 0, p.maxHp - p.hp); p.hp += h;
        if (slot.id === 'potion_green' && this.poison > 0) { this.poison = 0; this.log('The poison is purged.', '#80ff80'); }
        this.log(`You ${d.kind === 'food' ? 'eat' : 'quaff'} the ${d.name}. (+${h} HP)`, '#80ff80'); consume(); return true;
      }
      case 'weapon': this.weapon = slot.id; this.log(`You wield the ${d.name}.`); return true;
      case 'armor': this.armor = slot.id; this.log(`You wear the ${d.name}.`); return true;
      case 'shield': this.shield = slot.id; this.log(`You strap on the ${d.name}.`); return true;
      case 'torch': this.torchTurns = 400; this.log('You light a torch. (+3 sight underground)', '#ffb040'); consume(); return true;
      case 'scroll': {
        const m = this.map;
        if (m.theme === 'overworld') { this.log('The scroll shows only a crude map of what you already know.'); return false; }
        for (let i = 0; i < m.tiles.length; i++) if (m.tiles[i] !== THEME[m.theme].wall || neighbourFloor(m, i)) m.seen[i] = 1;
        this.log('The scroll reveals the layout of this level!', '#c0c0ff'); consume(); return true;
      }
      default: this.log(`You can't think of a use for the ${d.name} here.`, '#808080'); return false;
    }
  }

  // ---- monsters ----
  private monstersAct() {
    const p = this.player, m = this.map;
    for (const e of m.entities.slice()) {
      if (this.dead) return;
      if (e.hp <= 0) continue;
      const cd = CREATURES[e.kind];
      for (let s = 0; s < (cd.speed ?? 1); s++) {
        if (!e.hostile) { if (chance(0.4)) this.wander(e); break; }
        const seen = this.visible.has(e.y * m.w + e.x) && Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) <= 9;
        if (seen) e.awake = true;
        if (!e.awake || (cd.erratic && chance(cd.erratic))) { if (chance(e.awake ? 1 : 0.3)) this.wander(e); continue; }
        const dist = Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y));
        if (dist === 1) { this.attack(e, p); continue; }
        if (dist > 14) { e.awake = false; continue; }
        this.stepToward(e, p.x, p.y);
      }
    }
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
function pickLine(kind: string) { const l = LINES[kind] ?? ['ignores you.']; return l[int(0, l.length - 1)]; }
