// In-browser autoplayer for play-testing (dev only). In the console of `npm run dev`:
//   const AP = (await import('/tools/autoplay.ts')).install(game);
//   AP.dive(3, 900)            // go down to depth 3, fighting, looting, healing on the way
//   AP.goto(x, y, 300)         // walk somewhere (e.g. an entrance on the overworld)
//   AP.status()                // compact JSON snapshot plus notable log lines since the last call
// Choices: mutation/skill picks take option 0, talk closes with Bye, cleanse/ritual decline.
import type { Game } from '../src/game';

const D8 = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];
const NOTABLE = /level|dies!|die\.\.\.|Quest|slop in you|It was|regard|You hold|depth|descend|climb|angered|equip|wield|wear/i;

export function install(g: Game, careless = false) {   // careless: never rests, like an impatient new player
  const ev: string[] = [];
  let logIdx = g.messages.length;
  const seen = (x: number, y: number) => g.map.seen[y * g.map.w + x];
  const cheb = (x: number, y: number) => Math.max(Math.abs(x - g.player.x), Math.abs(y - g.player.y));

  function bfs(tx: number, ty: number, maxN = 200000): [number, number][] | null {
    const m = g.map, p = g.player, W = m.w, key = (x: number, y: number) => y * W + x;
    const prev = new Map<number, number>([[key(p.x, p.y), -1]]);
    const q: [number, number][] = [[p.x, p.y]];
    for (let h = 0; h < q.length && prev.size < maxN; h++) {
      const [x, y] = q[h];
      if (x === tx && y === ty) {
        const path: [number, number][] = []; let k = key(tx, ty);
        while (prev.get(k) !== -1) { path.push([k % W, (k / W) | 0]); k = prev.get(k)!; }
        return path.reverse();
      }
      for (const [dx, dy] of D8) {
        const nx = x + dx, ny = y + dy, k = key(nx, ny);
        if (prev.has(k) || nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue;
        const t = g.tileAt(nx, ny);
        if (!(nx === tx && ny === ty) && !g.playerCanWalk(t) && t !== 'door_closed') continue;
        prev.set(k, key(x, y)); q.push([nx, ny]);
      }
    }
    return null;
  }
  const stepTo = (tx: number, ty: number) => {
    const path = bfs(tx, ty); if (!path?.length) return false;
    return g.act({ t: 'move', dx: path[0][0] - g.player.x, dy: path[0][1] - g.player.y });
  };
  const foes = (r: number) => g.map.entities.filter(e => e.hp > 0 && g.isHostile(e) && cheb(e.x, e.y) <= r && seen(e.x, e.y));

  function choose(): boolean {
    const c: any = g.pendingChoice; if (!c) return false;
    if (c.kind === 'talk') g.act({ t: 'choose', index: c.options.length - 1 });
    else if (c.kind === 'cleanse' || c.kind === 'ritual') g.act({ t: 'choose', index: 1 });
    else { ev.push(`T${g.turn} ${c.kind}: ${JSON.stringify((c.options ?? []).map((o: any) => o.ids ?? o.id ?? o.label ?? o)).slice(0, 120)} -> a`); g.act({ t: 'choose', index: 0 }); }
    return true;
  }
  function heal(): boolean {
    const p = g.player; if (p.hp > p.maxHp * 0.4) return false;
    const i = g.inv.findIndex(s => s.id === 'potion_red' || s.id === 'salve');
    if (i < 0) return false;
    ev.push(`T${g.turn} quaff ${g.itemName(g.inv[i].id)} at ${p.hp}/${p.maxHp}`); return g.act({ t: 'use', index: i }) || true;
  }
  /** Wear/wield anything strictly better than what's on (by the item's own atk/def). */
  function gear(): boolean {
    const I = (id: string | null) => (id ? (g as any).constructor && ITEMS_OF(g)[id] : null);
    for (let i = 0; i < g.inv.length; i++) {
      const d: any = ITEMS_OF(g)[g.inv[i].id]; if (!d) continue;
      const cur: any = d.kind === 'weapon' ? I(g.weapon) : d.kind === 'armor' ? I(g.armor) : d.kind === 'shield' ? I(g.shield) : undefined;
      if (cur === undefined) continue;
      const better = d.kind === 'weapon' ? (d.atk ?? 0) > (cur?.atk ?? 0) : (d.def ?? 0) > (cur?.def ?? 0);
      if (better && (d.kind !== 'shield' || !(g.weapon && ITEMS_OF(g)[g.weapon].twoHanded))) { ev.push(`T${g.turn} equip ${g.itemName(g.inv[i].id)}`); g.act({ t: 'use', index: i }); return true; }
    }
    return false;
  }
  function tick(goal: [number, number] | undefined): string {
    if (g.dead) return 'dead';
    if (choose()) return 'choice';
    if (heal()) return 'heal';
    const adj = foes(1)[0];
    if (adj) { g.act({ t: 'move', dx: adj.x - g.player.x, dy: adj.y - g.player.y }); return 'fight'; }
    if (gear()) return 'gear';
    if (g.hungerState() !== 'fed') { const f = g.inv.findIndex(s => s.id === 'food'); if (f >= 0) { ev.push(`T${g.turn} eat (${g.hungerState()})`); g.act({ t: 'use', index: f }); return 'eat'; } }
    // rest like a player: nothing hostile in view and below 75% -> wait it out (off sludge)
    if (!careless && g.hungerState() === 'fed' && g.player.hp < g.player.maxHp * 0.75 && !foes(9).length && g.tileAt(g.player.x, g.player.y) !== 'sewer_sludge' && !g.player.effects?.some(f => f.id === 'poisoned' && f.turns > 6)) { g.act({ t: 'wait' }); return 'rest'; }
    const near = foes(5).sort((a, b) => cheb(a.x, a.y) - cheb(b.x, b.y))[0];
    if (near && stepTo(near.x, near.y)) return 'hunt';
    if (g.map.items.some(i => i.x === g.player.x && i.y === g.player.y)) { g.act({ t: 'pickup' }); return 'pickup'; }
    const loot = g.map.items.find(i => cheb(i.x, i.y) <= 4 && seen(i.x, i.y));
    if (loot && stepTo(loot.x, loot.y)) return 'loot';
    if (goal && stepTo(goal[0], goal[1])) return 'walk';
    g.act({ t: 'wait' }); return 'wait';
  }
  function run(goal: () => [number, number] | undefined, max: number, until: () => boolean = () => false) {
    const counts: Record<string, number> = {}; let n = 0;
    for (; n < max && !until(); n++) { const r = tick(goal()); counts[r] = (counts[r] ?? 0) + 1; if (r === 'dead') break; }
    return counts;
  }
  function status(extra = '') {
    const p = g.player;
    const log = g.messages.slice(logIdx).map(m => m.text).filter(t => NOTABLE.test(t)); logIdx = g.messages.length;
    return JSON.stringify({ extra, dead: g.dead, killedBy: (g as any).killedBy, turn: g.turn, map: `${g.map.name} d${g.map.depth}`, hp: `${p.hp}/${p.maxHp}`, L: g.level, xp: `${g.xp}/${g.xpNext}`, atk: g.atk, def: g.def, gold: g.gold, slop: p.slop, kills: g.kills,
      gear: [g.weapon, g.armor, g.shield].filter(Boolean), inv: g.inv.map(x => g.itemName(x.id) + (x.qty > 1 ? 'x' + x.qty : '')), skills: (g as any).skills, muts: p.mutations,
      quests: ((g as any).quests ?? []).map((q: any) => `${q.tpl}:${q.status}:${q.count}/${q.need}`), events: ev.splice(0), log: log.slice(-16) });
  }
  /** Walk to the down stairs and take them, level by level, until `maxDepth`; then clear what's left in view. */
  function dive(maxDepth: number, ticks: number) {
    const counts: Record<string, number> = {};
    for (let left = ticks; left > 0 && !g.dead;) {
      const d = g.map.down, p = g.player;
      if (d && p.x === d[0] && p.y === d[1] && !foes(1).length && g.map.depth < maxDepth) { g.act({ t: 'down' }); continue; }
      const goal = g.map.depth >= maxDepth || !d ? nearestFoe() : d;
      const c = run(() => goal, 50); left -= 50;
      for (const k in c) counts[k] = (counts[k] ?? 0) + c[k];
      if (!goal && !foes(8).length && g.map.depth >= maxDepth) break;
    }
    return status(`dive ${JSON.stringify(counts)}`);
  }
  /** Nearest living hostile on the level that can be reached (sniffs them out). */
  function nearestFoe(): [number, number] | undefined {
    const list = g.map.entities.filter(e => e.hp > 0 && g.isHostile(e)).sort((a, b) => cheb(a.x, a.y) - cheb(b.x, b.y));
    for (const e of list.slice(0, 5)) if (bfs(e.x, e.y)) return [e.x, e.y];
    return undefined;
  }
  const goto = (x: number, y: number, max = 400) => status(`goto ${JSON.stringify(run(() => [x, y], max, () => g.player.x === x && g.player.y === y))}`);
  const climb = (max = 600) => status(`climb ${JSON.stringify(run(() => g.map.up, max, () => g.map.theme === 'overworld' || (g.player.x === g.map.up?.[0] && g.player.y === g.map.up?.[1] && (g.act({ t: 'up' }), false))))}`);
  return { g, bfs, tick, run, status, dive, goto, climb, foes, stepTo };
}

// item table without importing defs twice in the browser (game already loaded it)
import { ITEMS } from '../src/defs';
const ITEMS_OF = (_g: Game) => ITEMS as Record<string, any>;
