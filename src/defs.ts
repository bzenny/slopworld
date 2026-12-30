// Data-driven definitions keyed by CONTRACT.md IDs. Every ID has a glyph+colour fallback.
// No DOM here: imported by the headless sim.
import type { Game } from './game';
import type { History } from './history';

export interface TileDef { name: string; glyph: string; fg: string; bg: string; walk: boolean; opaque: boolean; under?: string; }
export interface CreatureDef { name: string; glyph: string; fg: string; hp: number; atk: number; def: number; xp: number; faction?: string; speed?: number; erratic?: number; slopHit?: number; }
export type ItemKind = 'potion' | 'weapon' | 'armor' | 'shield' | 'amulet' | 'gold' | 'food' | 'scroll' | 'torch' | 'book' | 'misc';
export interface ItemDef {
  name: string; glyph: string; fg: string; kind: ItemKind; atk?: number; def?: number; heal?: number; twoHanded?: boolean;
  sprite?: string;            // sprite id when it differs from the item id (relics, books)
  relic?: number;             // ruler id: a unique relic (registered at world generation, see history.ts)
  powers?: string[];          // RELIC_POWERS ids, live while equipped
  lore?: [number, number];    // book: (ruler id, event index)
  price?: number;             // shop price (CONTRACT-v5 §2); relics, gold and keys have none
  ident?: boolean;            // v6: shuffled appearance (potions) or label (scrolls) until identified
  light?: number; glow?: boolean;   // torch: turns of light; slop lantern also glows
  cures?: string[];           // effects removed when quaffed
  use?(g: Game): boolean | void;    // v6 potions/scrolls: false = not used up (no turn)
}

const T = (name: string, glyph: string, fg: string, bg: string, walk: boolean, opaque: boolean, under?: string): TileDef =>
  ({ name, glyph, fg, bg, walk, opaque, under });

export const TILES: Record<string, TileDef> = {
  // overworld
  ow_grass: T('grass', '.', '#5a9a3a', '#1d3315', true, false),
  ow_grass2: T('grass', '"', '#6fae46', '#1d3315', true, false),
  ow_flowers: T('flowers', '*', '#e0d050', '#1d3315', true, false, 'ow_grass'),
  ow_tree: T('tree', '♣', '#3f8a2a', '#1d3315', false, true, 'ow_grass'),
  ow_forest: T('forest', '♠', '#2f7a2a', '#132a10', true, false, 'ow_grass'),
  ow_water: T('water', '~', '#5aa0e8', '#1a3a6a', false, false),
  ow_deep_water: T('deep water', '≈', '#3a70c8', '#0c1f45', false, false),
  ow_sand: T('sand', '.', '#e0d090', '#4a4020', true, false),
  ow_road: T('road', '·', '#c0a070', '#3a2c1a', true, false),
  ow_bridge: T('bridge', '=', '#b08050', '#1a3a6a', true, false),
  ow_hill: T('hills', 'n', '#a09050', '#2a2a15', true, false),
  ow_mountain: T('mountain', '^', '#a0a0a0', '#303030', false, true),
  ow_snow: T('snowy peak', '^', '#ffffff', '#505060', false, true),
  ow_rock: T('boulder', 'o', '#909090', '#2a2a15', false, false, 'ow_hill'),
  ow_ruins: T('ruins', '#', '#8a7a6a', '#1d3315', false, false, 'ow_grass'),
  ow_gravestone: T('gravestone', '+', '#b0b0b0', '#1d3315', false, false, 'ow_grass'),
  // city
  city_wall: T('city wall', '#', '#c8c0b0', '#4a4440', false, true),
  city_gate: T('city gate', '∏', '#d0a060', '#3a3028', true, false),
  cobble: T('cobblestone', '.', '#9a9088', '#2a2826', true, false),
  house_wall: T('house wall', '#', '#b08860', '#4a3420', false, true),
  house_floor: T('wooden floor', '.', '#a07850', '#2e2014', true, false),
  house_door: T('door', '+', '#d0a060', '#2e2014', true, false),
  church_wall: T('church wall', '#', '#e0e0f0', '#505068', false, true),
  church_floor: T('church floor', '.', '#c0c0d8', '#2a2a3a', true, false),
  fountain: T('fountain', '{', '#70c0ff', '#2a2826', false, false, 'cobble'),
  market_stall: T('market stall', 'π', '#e07040', '#2a2826', false, false, 'cobble'),
  statue: T('statue', '&', '#d0d0d0', '#2a2826', false, false, 'cobble'),
  sewer_grate: T('sewer grate', '▒', '#808070', '#2a2826', true, false, 'cobble'),
  crypt_stairs: T('crypt stairs', '>', '#c0a0ff', '#2a2a3a', true, false, 'church_floor'),
  // wild entrances
  tomb_entrance: T('tomb entrance', 'Π', '#d0c090', '#1d3315', true, false, 'ow_grass'),
  tunnel_entrance: T('tunnel entrance', 'Ω', '#c09060', '#2a2a15', true, false, 'ow_hill'),
  cave_entrance: T('cave mouth', 'O', '#e0e0e0', '#303030', true, false, 'ow_hill'),
  // sewer
  sewer_wall: T('sewer wall', '#', '#6a7a5a', '#2a3020', false, true),
  sewer_floor: T('sewer floor', '.', '#7a8a6a', '#151a10', true, false),
  sewer_sludge: T('sludge', '~', '#8ab040', '#253010', true, false),
  pipe: T('pipe', '║', '#a0a090', '#2a3020', false, true),
  // catacomb
  crypt_wall: T('crypt wall', '#', '#9a8aa0', '#302838', false, true),
  crypt_floor: T('crypt floor', '.', '#8a7a90', '#161218', true, false),
  bone_pile: T('bone pile', '%', '#e0e0d0', '#161218', true, false, 'crypt_floor'),
  skull_niche: T('skull niche', '☻', '#e0e0d0', '#302838', false, true),
  coffin: T('coffin', '▬', '#906040', '#161218', false, false, 'crypt_floor'),
  // tomb
  tomb_wall: T('tomb wall', '#', '#c0a870', '#403420', false, true),
  tomb_floor: T('tomb floor', '.', '#a09060', '#1e180c', true, false),
  sarcophagus: T('sarcophagus', '▭', '#e0c060', '#1e180c', false, false, 'tomb_floor'),
  brazier: T('brazier', 'Ψ', '#ff9030', '#1e180c', false, false, 'tomb_floor'),
  // tunnel
  dirt_wall: T('dirt wall', '#', '#8a6a4a', '#3a2818', false, true),
  dirt_floor: T('dirt floor', '.', '#8a7050', '#1a120a', true, false),
  support_beam: T('support beam', 'Ħ', '#c09060', '#3a2818', false, true),
  // cave
  cave_wall: T('cave wall', '#', '#7a7a8a', '#2a2a32', false, true),
  cave_floor: T('cave floor', '.', '#6a6a78', '#121216', true, false),
  crystal: T('crystal', '♦', '#80ffff', '#2a2a32', false, true),
  cave_water: T('underground pool', '~', '#4090d0', '#0c1a30', true, false),
  mushroom: T('mushroom', '♠', '#e070c0', '#121216', true, false, 'cave_floor'),
  // shared
  door_closed: T('closed door', '+', '#d0a060', '#2a1a0a', true, true),
  door_open: T('open door', "'", '#d0a060', '#1a120a', true, false),
  stairs_down: T('stairs down', '>', '#ffffff', '#202020', true, false),
  stairs_up: T('stairs up', '<', '#ffffff', '#202020', true, false),
  torch_wall: T('wall torch', '¡', '#ffb040', '#302820', false, true),
  chest_closed: T('chest', '■', '#d0a040', '#151515', false, false),
  chest_open: T('open chest', '□', '#a08040', '#151515', true, false),
};

export const CREATURES: Record<string, CreatureDef> = {
  player: { name: 'you', glyph: '@', fg: '#ffffff', hp: 30, atk: 3, def: 0, xp: 0, speed: 100 },
  townsfolk: { name: 'townsperson', glyph: 't', fg: '#d0b090', hp: 10, atk: 1, def: 0, xp: 0, faction: 'town' },
  guard: { name: 'guard', glyph: 'G', fg: '#8090ff', hp: 40, atk: 8, def: 4, xp: 0, faction: 'crown' },
  merchant: { name: 'merchant', glyph: 'm', fg: '#ffd040', hp: 12, atk: 1, def: 0, xp: 0, faction: 'town' },
  priest: { name: 'priest', glyph: 'p', fg: '#f0f0ff', hp: 12, atk: 1, def: 0, xp: 0, faction: 'town' },
  rat: { name: 'rat', glyph: 'r', fg: '#a08060', hp: 4, atk: 2, def: 0, xp: 2, faction: 'gutter', speed: 120 },
  giant_rat: { name: 'giant rat', glyph: 'R', fg: '#c09070', hp: 8, atk: 3, def: 0, xp: 4, faction: 'gutter' },
  bat: { name: 'bat', glyph: 'b', fg: '#a070a0', hp: 5, atk: 2, def: 0, xp: 3, faction: 'beasts', speed: 200, erratic: 0.5 },
  slime: { name: 'slime', glyph: 's', fg: '#60d060', hp: 10, atk: 2, def: 1, xp: 4, faction: 'gutter', speed: 70, slopHit: 1 },
  green_ooze: { name: 'green ooze', glyph: 'O', fg: '#40ff40', hp: 14, atk: 4, def: 1, xp: 7, faction: 'gutter', speed: 60, slopHit: 1 },
  spider: { name: 'spider', glyph: 'x', fg: '#c04040', hp: 8, atk: 4, def: 0, xp: 5, faction: 'beasts' },
  skeleton: { name: 'skeleton', glyph: 'z', fg: '#e0e0e0', hp: 12, atk: 4, def: 1, xp: 7, faction: 'dead' },
  zombie: { name: 'zombie', glyph: 'Z', fg: '#80a060', hp: 18, atk: 4, def: 1, xp: 8, faction: 'dead', speed: 60 },
  ghoul: { name: 'ghoul', glyph: 'g', fg: '#a0c080', hp: 20, atk: 5, def: 2, xp: 12, faction: 'dead' },
  wraith: { name: 'wraith', glyph: 'W', fg: '#b0b0ff', hp: 18, atk: 6, def: 2, xp: 15, faction: 'dead' },
  goblin: { name: 'goblin', glyph: 'k', fg: '#60c040', hp: 9, atk: 3, def: 1, xp: 5, faction: 'goblins' },
  bandit: { name: 'bandit', glyph: 'B', fg: '#d06030', hp: 14, atk: 4, def: 1, xp: 9, faction: 'bandits' },
  wolf: { name: 'wolf', glyph: 'w', fg: '#a0a0a0', hp: 10, atk: 4, def: 0, xp: 6, faction: 'beasts', speed: 130 },
  cave_troll: { name: 'cave troll', glyph: 'T', fg: '#80a080', hp: 30, atk: 7, def: 3, xp: 25, faction: 'beasts', speed: 80 },
  cultist: { name: 'slop cultist', glyph: 'c', fg: '#70e050', hp: 12, atk: 4, def: 1, xp: 8, faction: 'cult', speed: 100, slopHit: 2 },
  axolotl_king: { name: 'Axolotl King', glyph: 'A', fg: '#ff80c0', hp: 100, atk: 11, def: 4, xp: 120 },   // no faction: always hostile
};

// ---- factions + reputation (CONTRACT-v3) ----
export interface FactionDef {
  name: string; rep: number;          // display name ('{city}' filled in for town:<i>), starting reputation
  kill: number;                       // rep change when the player kills a member
  bounty?: number;                    // crown rep for killing a hostile member (crown capped at +50)
  slop?: (slop: number) => number;    // live effRep modifier from the player's slop
  secret?: 'entrance' | 'slop';       // what a shared potion buys
  swapFrom?: number;                  // non-hostile members only bump-swap from this effRep (default: always)
  lines?: string[];                   // chat lines for kinds without their own TALK lines
  hostileBelow?: number;              // non-provoked members turn hostile when effRep < this (default 0)
}
const shun = (s: number) => s >= 80 ? -30 : s >= 60 ? -10 : 0;   // cities shun heavy mutants: wary at 60, hunted at 80
export const FACTIONS: Record<string, FactionDef> = {
  town: { name: '{city} folk', rep: 10, kill: -25, slop: shun, secret: 'entrance', hostileBelow: -49 },   // Disliked towns only refuse to talk (v5); Hated ones attack   // template for town:<city index>
  crown: { name: 'The Crown', rep: 10, kill: -25, slop: shun, secret: 'entrance' },
  dead: { name: 'Restless Dead', rep: -100, kill: -10, bounty: 1, lines: ['rattles something about the cold.', 'stares through you with empty sockets.'] },
  gutter: { name: 'Gutter Kin', rep: -30, kill: -10, bounty: 1, secret: 'entrance', lines: ['squeaks something about the drains.', 'burbles contentedly.', 'sniffs at your boots.'] },
  goblins: { name: 'Deep Goblins', rep: -30, kill: -10, bounty: 1, lines: ['jabbers about shiny things deep down.', 'grins with too many teeth.'] },
  cult: { name: 'Slop Cult', rep: -10, kill: -10, slop: s => Math.floor(s / 2), secret: 'slop', swapFrom: 25, lines: ['murmurs: "All flesh returns to the slop."', 'hums a gurgling hymn.', 'eyes your mutations approvingly.'] },
  beasts: { name: 'Beasts', rep: -20, kill: -10, bounty: 1, lines: ['regards you warily.', 'sniffs the air.'] },
  bandits: { name: 'Bandits', rep: -40, kill: -10, bounty: 3, lines: ['says: "Roads are dangerous. For some."', 'spits on the ground.'] },
};
export const factionDef = (f: string): FactionDef | undefined => FACTIONS[f.startsWith('town:') ? 'town' : f];
/** Qud-style tiers, highest threshold first. */
export const REP_TIERS: { name: string; min: number; color: string }[] = [
  { name: 'Revered', min: 75, color: '#60c0ff' }, { name: 'Favored', min: 25, color: '#80e080' }, { name: 'Neutral', min: 0, color: '#c0c0c0' },
  { name: 'Disliked', min: -49, color: '#ff9040' }, { name: 'Hated', min: -Infinity, color: '#ff4040' },
];
export const repTier = (n: number) => REP_TIERS.find(t => n >= t.min)!;

export const ITEMS: Record<string, ItemDef> = {
  potion_red: { name: 'red potion', glyph: '!', fg: '#ff4040', kind: 'potion', heal: 20, price: 30 },
  potion_green: { name: 'green potion', glyph: '!', fg: '#40ff40', kind: 'potion', heal: 8, price: 15 },
  scroll: { name: 'scroll of mapping', glyph: '?', fg: '#f0e0c0', kind: 'scroll', price: 40, ident: true },
  dagger: { name: 'dagger', glyph: ')', fg: '#c0c0d0', kind: 'weapon', atk: 2, price: 20 },
  sword: { name: 'sword', glyph: ')', fg: '#e0e0f0', kind: 'weapon', atk: 4, price: 60 },
  axe: { name: 'axe', glyph: ')', fg: '#d0b090', kind: 'weapon', atk: 5, twoHanded: true, price: 80 },
  mace: { name: 'mace', glyph: ')', fg: '#b0b0b0', kind: 'weapon', atk: 4, twoHanded: true, price: 60 },
  spear: { name: 'spear', glyph: '/', fg: '#c0a070', kind: 'weapon', atk: 3, twoHanded: true, price: 35 },
  leather_armor: { name: 'leather armor', glyph: '[', fg: '#a07040', kind: 'armor', def: 1, price: 30 },
  chain_armor: { name: 'chain mail', glyph: '[', fg: '#c0c0d0', kind: 'armor', def: 3, price: 120 },
  shield: { name: 'shield', glyph: ']', fg: '#c0a060', kind: 'shield', def: 1, price: 40 },
  gold: { name: 'gold', glyph: '$', fg: '#ffd700', kind: 'gold' },
  food: { name: 'ration', glyph: '%', fg: '#d0a060', kind: 'food', heal: 6, price: 8 },
  key: { name: 'old key', glyph: '-', fg: '#ffd040', kind: 'misc' },
  torch: { name: 'torch', glyph: '|', fg: '#ffa030', kind: 'torch', price: 10, light: 400 },
  // v6 (CONTRACT-v6 §1): shuffled potions and scrolls; behaviour lives in Game (drink / readScroll helpers)
  potion_haste: { name: 'potion of haste', glyph: '!', fg: '#c0c0c0', kind: 'potion', price: 40, ident: true, use: g => g.addEffect(g.player, 'hasted', 20) },
  potion_slop: { name: 'potion of slop', glyph: '!', fg: '#c0c0c0', kind: 'potion', price: 20, ident: true, use: g => g.addSlop(15) },
  potion_purity: { name: 'potion of purity', glyph: '!', fg: '#c0c0c0', kind: 'potion', price: 50, ident: true, use: g => g.purify(15) },
  potion_confusion: { name: 'potion of confusion', glyph: '!', fg: '#c0c0c0', kind: 'potion', price: 10, ident: true, use: g => g.addEffect(g.player, 'confused', 10) },
  potion_poison: { name: 'potion of poison', glyph: '!', fg: '#c0c0c0', kind: 'potion', price: 10, ident: true, use: g => g.addEffect(g.player, 'poisoned', 8, 2) },
  potion_might: { name: 'potion of might', glyph: '!', fg: '#c0c0c0', kind: 'potion', price: 150, ident: true, use: g => { g.player.atk += 1; g.log('You feel mighty. (+1 atk)', '#ffd060'); } },
  scroll_teleport: { name: 'scroll of teleportation', glyph: '?', fg: '#f0e0c0', kind: 'scroll', sprite: 'scroll', price: 30, ident: true, use: g => g.teleport() },
  scroll_identify: { name: 'scroll of identify', glyph: '?', fg: '#f0e0c0', kind: 'scroll', sprite: 'scroll', price: 40, ident: true, use: g => g.identifyPick() },
  scroll_fire: { name: 'scroll of fire', glyph: '?', fg: '#f0e0c0', kind: 'scroll', sprite: 'scroll', price: 50, ident: true, use: g => g.fireScroll() },
  scroll_lore: { name: 'scroll of lore', glyph: '?', fg: '#f0e0c0', kind: 'scroll', sprite: 'scroll', price: 30, ident: true, use: g => g.loreScroll() },
  // v6 §3: crafting
  slop_jar: { name: 'slop jar', glyph: '!', fg: '#8ab040', kind: 'misc' },
  mutagen: { name: 'mutagen', glyph: '!', fg: '#c0ff40', kind: 'potion', price: 60, use: g => g.mutagen() },
  salve: { name: 'salve', glyph: '!', fg: '#f0c0a0', kind: 'potion', heal: 12, price: 25, cures: ['bleeding', 'poisoned'] },
  slop_lantern: { name: 'slop lantern', glyph: '|', fg: '#a0ff80', kind: 'torch', price: 40, light: 800, glow: true },
};

/** v6 §1: potion appearances (sprite pot_<id>) and scroll-label syllables; shuffled per seed by hashSeed(seed, 'ident'). */
export const POTION_LOOKS: Record<string, string> = { amber: '#ffb030', cobalt: '#3050e0', sky: '#80c8ff', black: '#505050', ochre: '#c09030', pearl: '#f0ecd8' };
export const LABEL_SYLLABLES = ['xoth', 'vurm', 'zed', 'ka', 'lum', 'brin', 'oth', 'nax', 'ghu', 'mor', 'ith', 'pla', 'skri', 'vel', 'dun', 'aar', 'qua', 'tep'];

/** v6 §3: crafting. A need is an item id, or 'kind:<kind>' for any item of that kind (never the recipe's own product). */
export interface RecipeDef { name: string; needs: string[]; makes: string; msg: string; }
export const RECIPES: RecipeDef[] = [
  { name: 'Mutagen', needs: ['kind:potion', 'slop_jar'], makes: 'mutagen', msg: 'You stir the potion into the warm slop. It writhes.' },
  { name: 'Salve', needs: ['food', 'potion_green'], makes: 'salve', msg: 'You mash the ration into the green potion: a thick salve.' },
  { name: 'Slop lantern', needs: ['torch', 'slop_jar'], makes: 'slop_lantern', msg: 'You smear the slop over the torch head. It glows sickly green.' },
];

export const FX: Record<string, { glyph: string; fg: string }> = {
  blood: { glyph: '.', fg: '#a01010' },
  corpse: { glyph: '%', fg: '#a04040' },
  bones: { glyph: '%', fg: '#d0d0c0' },
  fx_hit: { glyph: '*', fg: '#ff4040' },
  cursor: { glyph: 'X', fg: '#ffff00' },
};

export type Theme = 'sewer' | 'catacomb' | 'tomb' | 'tunnel' | 'cave';

export const THEME: Record<Theme, { wall: string; floor: string; label: string }> = {
  sewer: { wall: 'sewer_wall', floor: 'sewer_floor', label: 'Sewers' },
  catacomb: { wall: 'crypt_wall', floor: 'crypt_floor', label: 'Catacombs' },
  tomb: { wall: 'tomb_wall', floor: 'tomb_floor', label: 'Tomb' },
  tunnel: { wall: 'dirt_wall', floor: 'dirt_floor', label: 'Tunnels' },
  cave: { wall: 'cave_wall', floor: 'cave_floor', label: 'Caves' },
};

/** [creatureId, minDepth, weight] */
export const SPAWNS: Record<Theme | 'overworld', [string, number, number][]> = {
  sewer: [['rat', 1, 5], ['giant_rat', 1, 3], ['slime', 1, 3], ['green_ooze', 2, 3]],
  catacomb: [['skeleton', 1, 4], ['zombie', 1, 3], ['ghoul', 2, 2], ['wraith', 3, 2]],
  tomb: [['skeleton', 1, 4], ['spider', 1, 3], ['wraith', 2, 2]],
  tunnel: [['goblin', 1, 5], ['bat', 1, 3], ['spider', 1, 3]],
  cave: [['bat', 1, 4], ['spider', 1, 3], ['cave_troll', 2, 2]],
  overworld: [['wolf', 1, 3], ['bandit', 1, 2]],
};

/** [itemId, minDepth, weight] */
export const LOOT: [string, number, number][] = [
  ['potion_red', 1, 7], ['potion_green', 1, 2], ['food', 1, 3], ['gold', 1, 8], ['scroll', 1, 1], ['torch', 1, 1], ['key', 1, 1],
  ['dagger', 1, 1], ['spear', 1, 1], ['mace', 2, 1], ['sword', 2, 1], ['axe', 3, 1],
  ['leather_armor', 1, 1], ['shield', 1, 1], ['chain_armor', 2, 1],
  // v6: unidentified potions and scrolls
  ['potion_haste', 1, 1], ['potion_slop', 1, 1], ['potion_purity', 1, 1], ['potion_confusion', 1, 1], ['potion_poison', 1, 1], ['potion_might', 2, 1],
  ['scroll_teleport', 1, 1], ['scroll_identify', 1, 1], ['scroll_fire', 2, 1], ['scroll_lore', 1, 1],
];

// ---- runtime data model (shared by world/dungeon/game) ----
export interface Effect { id: string; turns: number; mag: number; }
export interface Entity {
  uid: number; kind: string; x: number; y: number; hp: number; maxHp: number; atk: number; def: number; xp: number; awake: boolean; home?: Rect;
  effects?: Effect[];
  faction?: string; mutations?: string[]; slop?: number; talk?: string; lore?: string;   // Qud-layer parts (talk/lore unused yet)
  provoked?: boolean;   // attacked by the player (or near a provoked kin): hostile until the player leaves the map
  ritual?: boolean;     // already shared a potion with the player
  name?: string;        // v5: quest-givers and lost people have names
  giver?: boolean; lost?: boolean; follower?: boolean;   // v5 quest flags
  joined?: boolean;     // v5: joined this cultist's rite
  captain?: boolean;    // main questline: the capital's captain (story.ts)
}
export interface FloorItem { id: string; x: number; y: number; qty: number; }
export interface Rect { x: number; y: number; w: number; h: number; }
export interface Pos { mapId: string; x: number; y: number; }
export interface Entrance { id: string; theme: Theme; x: number; y: number; name: string; big?: boolean; }
export interface City { name: string; rect: Rect; capital: boolean; center: [number, number]; }

export interface GameMap {
  id: string; continentId: number; name: string; theme: Theme | 'overworld'; depth: number;
  w: number; h: number; tiles: string[]; seen: Uint8Array;
  entities: Entity[]; items: FloorItem[];
  links: Map<number, string>;   // tile index -> entrance id (overworld)
  up?: [number, number]; down?: [number, number]; exitUp?: Pos;
  decals?: Record<number, string>;  // corpses, blood, bones (drawn on seen tiles)
  chestLoot?: Record<number, { id: string; qty: number }>;   // fixed chest contents (regenerated, not saved)
}
export interface Continent { id: number; name: string; overworld: GameMap; cities: City[]; entrances: Entrance[]; history?: History; }
export interface World { seed: number; continents: Continent[]; }

export const walkable = (id: string) => TILES[id]?.walk ?? false;
export const opaque = (id: string) => TILES[id]?.opaque ?? true;

// ---- Qud layer: effects + mutations (data-driven: new rows, not new code paths) ----
/** Stat modifiers shared by effects and mutations. speed multiplies; everything else adds (regenEvery: lowest wins). */
export interface Mods {
  atk?: number; def?: number; fov?: number; fovUnder?: number; wake?: number;
  speed?: number; speedAdd?: number; misdirect?: number; regenEvery?: number;
}
export interface EffectDef extends Mods {
  name: string; color: string;
  onApply?(g: Game, e: Entity, eff: Effect): void;
  onTick?(g: Game, e: Entity, eff: Effect): void;
  onExpire?(g: Game, e: Entity, eff: Effect): void;
}
export const EFFECTS: Record<string, EffectDef> = {
  poisoned: { name: 'poisoned', color: '#80ff40', onTick: (g, e, f) => g.hurt(e, f.mag, 'poison') },
  bleeding: { name: 'bleeding', color: '#ff4040', onTick: (g, e, f) => g.hurt(e, f.mag, 'blood loss') },
  slowed: { name: 'slowed', color: '#8080c0', speed: 0.5 },
  hasted: { name: 'hasted', color: '#ffff60', speed: 2 },
  confused: { name: 'confused', color: '#ff80ff', misdirect: 0.3 },
  glowing: { name: 'glowing', color: '#c0ff80', fov: 2, wake: 3 },
};

export type MutationKind = 'physical' | 'mental' | 'defect';
export interface MutationDef extends Mods {
  id: string; name: string; kind: MutationKind; desc: string; msg: string; tint?: string;
  walk?: string[];          // extra tiles the player may walk on
  rep?: Record<string, number>;   // faction id -> effective reputation bonus
  senses?: { kinds: string[]; range: number };   // seen through walls
  shunnedBy?: string[];     // creature kinds that refuse to talk
  shield2h?: boolean;       // shield usable with two-handed weapons
  ability?: { cmd: 'fire'; range: number; cooldown: number; effect: string; turns: number };
  apply?(g: Game): void;    // once, on gain
  remove?(g: Game): void;   // once, on cleanse
  onTurn?(g: Game): void;   // every player turn
}
const UNDEAD = ['skeleton', 'zombie', 'ghoul', 'wraith'];
export const MUTATIONS: Record<string, MutationDef> = {
  ooze_skin: { id: 'ooze_skin', name: 'Ooze skin', kind: 'physical', desc: '+2 def, -10 speed', msg: 'Your skin turns to ooze.', tint: '#80ff80', def: 2, speedAdd: -10 },
  extra_arm: { id: 'extra_arm', name: 'Extra arm', kind: 'physical', desc: '+1 atk; shield with two-handed weapons', msg: 'A third arm bursts from your side.', tint: '#ffc0a0', atk: 1, shield2h: true,
    remove: g => { if (g.shield && g.weapon && ITEMS[g.weapon].twoHanded) { g.shield = null; g.log('With one arm fewer, you sling your shield on your back.', '#a0a0a0'); } } },
  gills: { id: 'gills', name: 'Gills', kind: 'physical', desc: 'swim shallow water', msg: 'Gills open along your neck.', tint: '#80c0ff', walk: ['ow_water', 'cave_water'] },
  acid_spit: { id: 'acid_spit', name: 'Acid spit', kind: 'physical', desc: 'f: ranged acid (5), bleeds, 10-turn cooldown', msg: 'Your spit sizzles on the ground.', tint: '#d0ff40',
    ability: { cmd: 'fire', range: 5, cooldown: 10, effect: 'bleeding', turns: 4 } },
  night_eyes: { id: 'night_eyes', name: 'Night eyes', kind: 'physical', desc: '+3 sight underground', msg: 'Your pupils swell into black pools.', tint: '#c090ff', fovUnder: 3 },
  regrowth: { id: 'regrowth', name: 'Regrowth', kind: 'physical', desc: 'regenerate 3x faster', msg: 'Your wounds itch as they knit.', tint: '#ff9090', regenEvery: 4 },
  rat_speech: { id: 'rat_speech', name: 'Rat speech', kind: 'mental', desc: 'Gutter Kin +40 rep (rats, slimes leave you be)', msg: 'The squeaking in the walls starts to make sense.', rep: { gutter: 40 } },
  bone_sense: { id: 'bone_sense', name: 'Bone sense', kind: 'mental', desc: 'sense undead through walls (10)', msg: 'You feel the dead rattle in their graves.', senses: { kinds: UNDEAD, range: 10 } },
  dread: { id: 'dread', name: 'Dread', kind: 'mental', desc: 'adjacent foes may become confused', msg: 'An aura of dread seeps from you.',
    onTurn: g => { for (const e of g.adjacentFoes()) if (g.roll(0.25)) g.addEffect(e, 'confused', 2); } },
  brittle: { id: 'brittle', name: 'Brittle bones', kind: 'defect', desc: '-2 def', msg: 'Your bones grow thin and brittle.', def: -2 },
  stench: { id: 'stench', name: 'Stench', kind: 'defect', desc: 'townsfolk shun you; monsters smell you', msg: 'You reek of the sewers. Permanently.', shunnedBy: ['townsfolk', 'merchant'], wake: 3 },
  hunger: { id: 'hunger', name: 'Hunger', kind: 'defect', desc: 'lose HP unless you ate in the last 150 turns', msg: 'A gnawing hunger takes root in you.',
    apply: g => { g.lastAte = g.turn; },
    onTurn: g => { if (g.turn - g.lastAte > 150 && g.turn % 30 === 0) { g.log('Your hunger gnaws at you.', '#ff8080'); g.hurt(g.player, 1, 'hunger'); } } },
};

// ---- Phase 3: relic powers, matched against the ruler's history (CONTRACT-v4 §3) ----
/** score = 2 per matching death + 1 per matching event ('pact:cult' etc.); a relic takes its two best. */
export interface RelicPower extends Mods {
  desc: string; deaths?: string[]; events?: string[];
  slopMult?: number;          // multiplies slop gains
  immune?: string[];          // effect ids that cannot be applied to the wearer
  rep?: Record<string, number>; walk?: string[];
}
export const RELIC_POWERS: Record<string, RelicPower> = {
  might: { desc: '+2 atk', atk: 2, deaths: ['battle'], events: ['war'] },
  ward: { desc: '+2 def', def: 2, events: ['founding', 'building'] },
  purity: { desc: 'slop gain halved', slopMult: 0.5, deaths: ['slop'], events: ['plague'] },
  antidote: { desc: 'immune to poison', immune: ['poisoned'], deaths: ['poison', 'betrayal'], events: ['betrayal'] },
  cult_pact: { desc: 'Slop Cult +25', rep: { cult: 25 }, events: ['pact:cult'] },
  dead_pact: { desc: 'Restless Dead +100 (undead leave you be)', rep: { dead: 100 }, events: ['pact:dead'] },
  flood: { desc: 'walk in shallow water', walk: ['ow_water', 'cave_water'], events: ['flood'] },
};

// ---- v6 §2: skills (one pick per level-up from 2; Mods per rank, applied live like mutations) ----
export interface SkillDef extends Mods {
  name: string; ranks: number; desc: string;
  dodge?: number;           // chance to avoid a melee hit, per rank
  walk?: string[];
  apply?(g: Game): void;    // once per rank gained
}
export const SKILLS: Record<string, SkillDef> = {
  cleave: { name: 'Cleave', ranks: 1, desc: 'after a kill, a free attack on another adjacent foe' },
  dodge: { name: 'Dodge', ranks: 2, desc: '10% chance per rank to avoid a melee hit', dodge: 0.1 },
  lockpick: { name: 'Lockpick', ranks: 1, desc: 'chests give double gold and an extra item' },
  swim: { name: 'Swim', ranks: 1, desc: 'swim through water', walk: ['ow_water', 'cave_water'] },
  herbalism: { name: 'Herbalism', ranks: 1, desc: 'potions known on pickup; healing potions +50%' },
  tomblore: { name: 'Tomb-lore', ranks: 1, desc: '+2 damage vs the Restless Dead; scrolls known on pickup' },
  tough: { name: 'Toughness', ranks: 3, desc: '+8 max HP per rank', apply: g => { g.player.maxHp += 8; g.player.hp += 8; } },
  weapons: { name: 'Weapon training', ranks: 3, desc: '+1 atk per rank', atk: 1 },
};

/** Slop: crossing a threshold opens a mutation choice. */
export const SLOP_THRESHOLDS = [20, 40, 60, 80, 100];
export const SLOP_HIT_CHANCE = 0.3;   // play-test v0.7.1: a slimy hit doesn't always get into you
export const SLOP_DEAL_FROM = 40;   // from here, one offer is a stronger good+good+defect deal
/** Tiles that feed slop. perTurn: while standing on it; step: once when entered (consume replaces the tile). */
export const TILE_SLOP: Record<string, { perTurn?: number; perTurnChance?: number; step?: number; effect?: [string, number]; consume?: string; msg?: string }> = {
  sewer_sludge: { perTurn: 1, perTurnChance: 0.15 },   // play-test v0.7.1: was 3/turn (0 -> 100% slop inside one sewer level)
  mushroom: { step: 5, effect: ['glowing', 40], consume: 'cave_floor', msg: 'You eat the strange mushroom. You begin to glow.' },
};
