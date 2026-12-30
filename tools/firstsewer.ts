// Opening-quest survival: the autoplayer walks to the capital's sewer and breaks the nest. `npx tsx tools/firstsewer.ts [first seed] [last seed] [careless]`
import { CREATURES } from '../src/defs';
import { Game } from '../src/game';
import { NEST } from '../src/story';
import { install } from './autoplay';

declare const process: { argv: string[] };
const [A, B] = [Number(process.argv[2] ?? 1), Number(process.argv[3] ?? 50)], careless = process.argv[4] === 'careless', N = B - A + 1;
const by: Record<string, number> = {}; let won = 0, died = 0, stuck = 0, turns = 0, left = 0;
for (let seed = A; seed <= B; seed++) {
  const g = new Game(seed), ap = install(g, careless), cap = g.continent.cities.findIndex(c => c.capital);
  const e = g.continent.entrances.filter(x => x.id.startsWith(`sewer_${cap}_`)).sort((a, b) => Math.hypot(a.x - g.player.x, a.y - g.player.y) - Math.hypot(b.x - g.player.x, b.y - g.player.y))[0];
  g.player.x = e.x; g.player.y = e.y; g.act({ t: 'down' });   // start at the grate: the walk there is not what this measures
  for (let k = 0; k < 60 && !g.dead && g.main.kills < NEST; k++) {
    const m = g.map; const foe = m.entities.filter(x => x.hp > 0 && g.isHostile(x) && CREATURES[x.kind]).sort((a, b) => Math.hypot(a.x - g.player.x, a.y - g.player.y) - Math.hypot(b.x - g.player.x, b.y - g.player.y)).find(x => ap.bfs(x.x, x.y));
    if (!foe && m.down && g.player.x === m.down[0] && g.player.y === m.down[1]) { g.act({ t: 'down' }); continue; }
    ap.run(() => foe ? [foe.x, foe.y] : m.down, 50, () => g.main.kills >= NEST || (!foe && !!m.down && g.player.x === m.down[0] && g.player.y === m.down[1]));
  }
  if (g.dead) { died++; console.log(`  seed ${seed} died: ${g.map.id} by ${g.killedBy}, kills ${g.main.kills}, turn ${g.turn}`); by[g.killedBy] = (by[g.killedBy] ?? 0) + 1; } else if (g.main.kills >= NEST) { won++; turns += g.turn; left += g.inv.filter(i => ['potion_red', 'salve'].includes(i.id)).reduce((n, i) => n + i.qty, 0); } else { stuck++; console.log(`  seed ${seed} unfinished: ${g.map.id} kills ${g.main.kills} hp ${g.player.hp} turn ${g.turn}`); }
}
console.log(`first sewer, ${N} worlds: cleared ${won}, died ${died} ${JSON.stringify(by)}, unfinished ${stuck}; mean ${Math.round(turns / Math.max(1, won))} turns, ${(left / Math.max(1, won)).toFixed(1)} healing items left`);
