// One-time tips, shown in a box over the play area as each thing first happens. Enter closes one early. No DOM.
import type { Game } from './game';

export interface Tips { seen: string[]; queue: string[]; since: number; }
export const newTips = (): Tips => ({ seen: [], queue: ['move'], since: 0 });
const KEEP = 25, NEXT = 8;   // turns a tip stays up: alone, or with another waiting

export const TIPS: Record<string, (g: Game) => string> = {
  move: g => `Move with the arrow keys, WASD or the numpad. Walk into someone to talk: try ${g.continent.overworld.entities.find(e => e.captain)?.name ?? 'the captain'}, beside you.`,
  goal: () => 'The gold line on the right is your current goal. Press m for the map: the gold star marks where to go. Press q for your journal.',
  grate: () => 'That is a sewer grate. Step onto it to climb down.',
  dark: () => 'Your sight is short down here. Press i for your pack, then the letter beside the torch to light it. To leave, stand on the stairs up and press <.',
  fight: () => 'Walk into an enemy to attack it. Fight in a doorway or corridor, so only one can reach you at a time.',
  sludge: () => 'Sludge: each step can poison you (1 HP a turn for 6 turns) and it slowly fills your Slop. Cross it quickly; fight and rest on clean floor. A salve or green potion cures the poison. g scoops the sludge from under you, for good.',
  hurt: () => 'You are badly hurt. Press i, then the letter beside a red potion or salve. You also heal by waiting (.) somewhere quiet, unless you are poisoned or hungry.',
  item: () => 'Something is on the floor here. Press g to pick it up.',
  slop: () => 'The green bar is your Slop. Every 20% you mutate, and pick one of three changes. A priest can wash it out of you.',
  hungry: () => 'You are hungry and will not heal. Press i, then the letter beside a ration to eat.',
};
/** Someone who was already playing before tips existed only gets the ones that are news to them. */
export const veteranTips = (): Tips => ({ seen: Object.keys(TIPS).filter(k => k !== 'sludge'), queue: [], since: 0 });

export function tip(g: Game, id: string, urgent = false) {
  const t = g.tips; if (t.seen.includes(id) || t.queue.includes(id)) return;
  if (urgent && t.queue.length) { t.seen.push(t.queue.shift()!); t.queue.unshift(id); } else t.queue.push(id);
  if (t.queue[0] === id) t.since = g.turn;
}
export function closeTip(g: Game): boolean {
  const id = g.tips.queue.shift(); if (!id) return false;
  g.tips.seen.push(id); g.tips.since = g.turn; return true;
}
export const currentTip = (g: Game): string | null => g.tips.queue[0] ? TIPS[g.tips.queue[0]](g) : null;

export function tipsUpdate(g: Game) {
  const t = g.tips, p = g.player, m = g.map;
  if (t.queue.length && g.turn - t.since >= (t.queue.length > 1 ? NEXT : KEEP)) closeTip(g);
  if (Object.keys(TIPS).length === t.seen.length) return;
  if (g.turn >= 5) tip(g, 'goal');
  if (m === g.continent.overworld && g.continent.entrances.some(e => e.theme === 'sewer' && Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) <= 3)) tip(g, 'grate');
  if (m !== g.continent.overworld) tip(g, 'dark');
  if (m.entities.some(e => e.hp > 0 && g.isHostile(e) && g.visible.has(e.y * m.w + e.x) && Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) <= 5)) tip(g, 'fight', true);
  if (g.tileAt(p.x, p.y) === 'sewer_sludge') tip(g, 'sludge', true);
  if (p.hp <= p.maxHp / 2) tip(g, 'hurt', true);
  if (m.items.some(i => i.x === p.x && i.y === p.y && i.id !== 'gold')) tip(g, 'item');
  if ((p.slop ?? 0) > 0) tip(g, 'slop');
  if (g.hungerState() !== 'fed') tip(g, 'hungry', true);
}
