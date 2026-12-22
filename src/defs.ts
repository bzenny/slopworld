// Data-driven definitions keyed by CONTRACT.md IDs. Every ID has a glyph+colour fallback.
// No DOM here: imported by the headless sim.

export interface TileDef { name: string; glyph: string; fg: string; bg: string; walk: boolean; opaque: boolean; under?: string; }
export interface CreatureDef { name: string; glyph: string; fg: string; hp: number; atk: number; def: number; xp: number; hostile: boolean; speed?: number; erratic?: number; }
export type ItemKind = 'potion' | 'weapon' | 'armor' | 'shield' | 'gold' | 'food' | 'scroll' | 'torch' | 'misc';
export interface ItemDef { name: string; glyph: string; fg: string; kind: ItemKind; atk?: number; def?: number; heal?: number; }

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
  player: { name: 'you', glyph: '@', fg: '#ffffff', hp: 30, atk: 3, def: 0, xp: 0, hostile: false },
  townsfolk: { name: 'townsperson', glyph: 't', fg: '#d0b090', hp: 10, atk: 1, def: 0, xp: 0, hostile: false },
  guard: { name: 'guard', glyph: 'G', fg: '#8090ff', hp: 40, atk: 8, def: 4, xp: 0, hostile: false },
  merchant: { name: 'merchant', glyph: 'm', fg: '#ffd040', hp: 12, atk: 1, def: 0, xp: 0, hostile: false },
  priest: { name: 'priest', glyph: 'p', fg: '#f0f0ff', hp: 12, atk: 1, def: 0, xp: 0, hostile: false },
  rat: { name: 'rat', glyph: 'r', fg: '#a08060', hp: 4, atk: 2, def: 0, xp: 2, hostile: true },
  giant_rat: { name: 'giant rat', glyph: 'R', fg: '#c09070', hp: 8, atk: 3, def: 0, xp: 4, hostile: true },
  bat: { name: 'bat', glyph: 'b', fg: '#a070a0', hp: 5, atk: 2, def: 0, xp: 3, hostile: true, speed: 2, erratic: 0.5 },
  slime: { name: 'slime', glyph: 's', fg: '#60d060', hp: 10, atk: 2, def: 1, xp: 4, hostile: true },
  green_ooze: { name: 'green ooze', glyph: 'O', fg: '#40ff40', hp: 14, atk: 4, def: 1, xp: 7, hostile: true },
  spider: { name: 'spider', glyph: 'x', fg: '#c04040', hp: 8, atk: 4, def: 0, xp: 5, hostile: true },
  skeleton: { name: 'skeleton', glyph: 'z', fg: '#e0e0e0', hp: 12, atk: 4, def: 1, xp: 7, hostile: true },
  zombie: { name: 'zombie', glyph: 'Z', fg: '#80a060', hp: 18, atk: 4, def: 1, xp: 8, hostile: true },
  ghoul: { name: 'ghoul', glyph: 'g', fg: '#a0c080', hp: 20, atk: 6, def: 2, xp: 12, hostile: true },
  wraith: { name: 'wraith', glyph: 'W', fg: '#b0b0ff', hp: 22, atk: 7, def: 2, xp: 15, hostile: true },
  goblin: { name: 'goblin', glyph: 'k', fg: '#60c040', hp: 9, atk: 3, def: 1, xp: 5, hostile: true },
  bandit: { name: 'bandit', glyph: 'B', fg: '#d06030', hp: 14, atk: 5, def: 1, xp: 9, hostile: true },
  wolf: { name: 'wolf', glyph: 'w', fg: '#a0a0a0', hp: 10, atk: 4, def: 0, xp: 6, hostile: true },
  cave_troll: { name: 'cave troll', glyph: 'T', fg: '#80a080', hp: 35, atk: 8, def: 3, xp: 25, hostile: true },
  axolotl_king: { name: 'Axolotl King', glyph: 'A', fg: '#ff80c0', hp: 80, atk: 10, def: 4, xp: 120, hostile: true },
};

export const ITEMS: Record<string, ItemDef> = {
  potion_red: { name: 'red potion', glyph: '!', fg: '#ff4040', kind: 'potion', heal: 20 },
  potion_green: { name: 'green potion', glyph: '!', fg: '#40ff40', kind: 'potion', heal: 8 },
  scroll: { name: 'scroll of mapping', glyph: '?', fg: '#f0e0c0', kind: 'scroll' },
  dagger: { name: 'dagger', glyph: ')', fg: '#c0c0d0', kind: 'weapon', atk: 2 },
  sword: { name: 'sword', glyph: ')', fg: '#e0e0f0', kind: 'weapon', atk: 4 },
  axe: { name: 'axe', glyph: ')', fg: '#d0b090', kind: 'weapon', atk: 5 },
  mace: { name: 'mace', glyph: ')', fg: '#b0b0b0', kind: 'weapon', atk: 4 },
  spear: { name: 'spear', glyph: '/', fg: '#c0a070', kind: 'weapon', atk: 3 },
  leather_armor: { name: 'leather armor', glyph: '[', fg: '#a07040', kind: 'armor', def: 1 },
  chain_armor: { name: 'chain mail', glyph: '[', fg: '#c0c0d0', kind: 'armor', def: 3 },
  shield: { name: 'shield', glyph: ']', fg: '#c0a060', kind: 'shield', def: 1 },
  gold: { name: 'gold', glyph: '$', fg: '#ffd700', kind: 'gold' },
  food: { name: 'ration', glyph: '%', fg: '#d0a060', kind: 'food', heal: 6 },
  key: { name: 'old key', glyph: '-', fg: '#ffd040', kind: 'misc' },
  torch: { name: 'torch', glyph: '|', fg: '#ffa030', kind: 'torch' },
};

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
  ['potion_red', 1, 5], ['potion_green', 1, 2], ['food', 1, 3], ['gold', 1, 6], ['scroll', 1, 1], ['torch', 1, 1], ['key', 1, 1],
  ['dagger', 1, 1], ['spear', 1, 1], ['mace', 2, 1], ['sword', 2, 1], ['axe', 3, 1],
  ['leather_armor', 1, 1], ['shield', 1, 1], ['chain_armor', 2, 1],
];

// ---- runtime data model (shared by world/dungeon/game) ----
export interface Entity { uid: number; kind: string; x: number; y: number; hp: number; maxHp: number; atk: number; def: number; xp: number; hostile: boolean; awake: boolean; home?: Rect; }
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
}
export interface Continent { id: number; name: string; overworld: GameMap; cities: City[]; entrances: Entrance[]; }
export interface World { seed: number; continents: Continent[]; }

export const walkable = (id: string) => TILES[id]?.walk ?? false;
export const opaque = (id: string) => TILES[id]?.opaque ?? true;
