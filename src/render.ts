// Canvas 2D renderer: sprite atlas from /assets/sprites.json with per-ID glyph fallback.
import { CREATURES, EFFECTS, FX, ITEMS, MUTATIONS, RECIPES, SKILLS, TILES } from './defs';
import { Game } from './game';
import { factLine, rulerFacts } from './lore';
import { currentTip } from './tips';
import { mainGoal, mainRows, wrap } from './story';
import { activeQuests, buyList, giverMarker, optionLabel, QUESTS, questProgress, sellList, targetText, who } from './talk';

const TS = 16, SCALE = 2, CELL = TS * SCALE;
const SIDEBAR = 270, LOG_LINES = 7, LINE_H = 18;

type Frame = HTMLCanvasElement;
const atlas = new Map<string, Frame[]>();
const tinted = new Map<string, Frame[]>();   // `${id}|${tint}` -> multiplied frames

function tintFrames(id: string, tint: string): Frame[] | undefined {
  const key = `${id}|${tint}`;
  let out = tinted.get(key);
  if (!out) {
    const src = atlas.get(id); if (!src) return undefined;
    out = src.map(f => {
      const c = document.createElement('canvas'); c.width = f.width; c.height = f.height;
      const g = c.getContext('2d')!;
      g.drawImage(f, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'destination-in'; g.drawImage(f, 0, 0);
      return c;
    });
    tinted.set(key, out);
  }
  return out;
}

export async function loadAtlas(): Promise<number> {
  try {
    const res = await fetch('assets/sprites.json');
    if (!res.ok) return 0;
    const j = await res.json() as { tileSize: number; sheets: Record<string, string>; sprites: Record<string, { sheet: string; x: number; y: number; tint?: string; frames?: { sheet: string; x: number; y: number }[] }> };
    const ts = j.tileSize || TS;
    const imgs = new Map<string, HTMLImageElement>();
    const needed = new Set<string>();
    for (const s of Object.values(j.sprites)) { needed.add(s.sheet); for (const f of s.frames ?? []) needed.add(f.sheet); }
    await Promise.all([...needed].map(key => new Promise<void>(resolve => {
      const path = j.sheets[key]; if (!path) return resolve();
      const img = new Image(); img.onload = () => { imgs.set(key, img); resolve(); }; img.onerror = () => resolve(); img.src = path;
    })));
    const cut = (sheet: string, x: number, y: number, tint?: string): Frame | null => {
      const img = imgs.get(sheet); if (!img) return null;
      const c = document.createElement('canvas'); c.width = ts; c.height = ts;
      const g = c.getContext('2d')!;
      g.drawImage(img, x * ts, y * ts, ts, ts, 0, 0, ts, ts);
      if (tint) { g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, 0, ts, ts); g.globalCompositeOperation = 'destination-in'; g.drawImage(img, x * ts, y * ts, ts, ts, 0, 0, ts, ts); }
      return c;
    };
    for (const [id, s] of Object.entries(j.sprites)) {
      const frames = [cut(s.sheet, s.x, s.y, s.tint), ...(s.frames ?? []).map(f => cut(f.sheet, f.x, f.y, s.tint))].filter((f): f is Frame => !!f);
      if (frames.length) atlas.set(id, frames);
    }
    return atlas.size;
  } catch { return 0; }
}

export type Overlay = null | 'intro' | 'inv' | 'help' | 'map' | 'rep' | 'journal' | 'craft' | 'credits';
const GOLD = '#ffd060';   // relic names

export class Renderer {
  ctx: CanvasRenderingContext2D;
  useSprites = true;
  frame = 0;
  fxFrame = -1;   // hit flash shows only until the next animation tick
  overlay: Overlay = null;
  hint: string | null = null;   // prompt line (e.g. aiming acid spit)
  journalTab: 'main' | 'quests' | 'lore' = 'main';   // Tab switches inside the journal
  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  private resize() {
    const dpr = 1;
    if (this.canvas.width !== innerWidth * dpr || this.canvas.height !== innerHeight * dpr) { this.canvas.width = innerWidth; this.canvas.height = innerHeight; }
    this.ctx.imageSmoothingEnabled = false;
  }

  private glyph(ch: string, fg: string, bg: string | null, px: number, py: number) {
    const c = this.ctx;
    if (bg) { c.fillStyle = bg; c.fillRect(px, py, CELL, CELL); }
    c.fillStyle = fg; c.font = `bold ${CELL - 8}px monospace`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(ch, px + CELL / 2, py + CELL / 2 + 1);
  }

  /** draw a sprite if available; returns false if caller should fall back to glyph */
  private sprite(id: string, px: number, py: number, tint?: string): boolean {
    if (!this.useSprites) return false;
    const f = tint ? tintFrames(id, tint) : atlas.get(id); if (!f) return false;
    this.ctx.drawImage(f[this.frame % f.length], px, py, CELL, CELL);
    return true;
  }

  private tile(id: string, px: number, py: number) {
    const d = TILES[id];
    if (!d) { this.glyph('?', '#f0f', '#000', px, py); return; }
    if (this.useSprites && atlas.has(id)) {
      if (d.under) { if (!this.sprite(d.under, px, py)) { this.ctx.fillStyle = TILES[d.under]?.bg ?? d.bg; this.ctx.fillRect(px, py, CELL, CELL); } }
      this.sprite(id, px, py);
    } else this.glyph(d.glyph, d.fg, d.bg, px, py);
  }

  private thing(id: string, px: number, py: number, under?: string, tint?: string, look?: { sprite: string; fg: string }) {
    if (this.sprite(look?.sprite ?? ITEMS[id]?.sprite ?? id, px, py, tint)) return;
    const d = CREATURES[id] ?? ITEMS[id] ?? FX[id];
    const bg = this.useSprites ? null : (under && TILES[under]?.bg) || '#000';
    this.glyph(d?.glyph ?? '?', tint ?? look?.fg ?? d?.fg ?? '#f0f', bg, px, py);
  }

  draw(g: Game) {
    this.resize();
    const c = this.ctx, W = this.canvas.width, H = this.canvas.height;
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    const viewW = W - SIDEBAR, viewH = H - LOG_LINES * LINE_H - 8;
    const cols = Math.ceil(viewW / CELL), rows = Math.ceil(viewH / CELL);
    const m = g.map, p = g.player;
    let cx = p.x - (cols >> 1), cy = p.y - (rows >> 1);
    cx = Math.max(0, Math.min(cx, m.w - cols)); cy = Math.max(0, Math.min(cy, m.h - rows));
    if (m.w < cols) cx = -((cols - m.w) >> 1);
    if (m.h < rows) cy = -((rows - m.h) >> 1);
    c.save(); c.beginPath(); c.rect(0, 0, viewW, viewH); c.clip();
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const mx = cx + x, my = cy + y;
      if (mx < 0 || my < 0 || mx >= m.w || my >= m.h) continue;
      const i = my * m.w + mx;
      if (!m.seen[i]) continue;
      const px = x * CELL, py = y * CELL;
      this.tile(m.tiles[i], px, py);
      if (!g.visible.has(i)) { c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(px, py, CELL, CELL); }
    }
    const vis = (x: number, y: number) => g.visible.has(y * m.w + x);
    if (m.decals) for (const k in m.decals) {
      const i = +k, x = i % m.w - cx, y = ((i / m.w) | 0) - cy;
      if (x < 0 || y < 0 || x >= cols || y >= rows || !m.seen[i]) continue;
      c.globalAlpha = g.visible.has(i) ? 0.85 : 0.35; this.thing(m.decals[k], x * CELL, y * CELL, m.tiles[i]); c.globalAlpha = 1;
    }
    for (const it of m.items) if (vis(it.x, it.y)) this.thing(it.id, (it.x - cx) * CELL, (it.y - cy) * CELL, m.tiles[it.y * m.w + it.x], undefined, g.itemLook(it.id));
    const st = g.ridgeStatue;
    if (m === g.continent.overworld && st >= 0 && m.seen[st]) { c.globalAlpha = g.visible.has(st) ? 1 : 0.4; this.figure((st % m.w - cx) * CELL, (((st / m.w) | 0) - cy) * CELL); c.globalAlpha = 1; }
    for (const e of m.entities) if (!vis(e.x, e.y) && g.senses(e)) { c.globalAlpha = 0.5; this.thing(e.kind, (e.x - cx) * CELL, (e.y - cy) * CELL); c.globalAlpha = 1; }
    for (const e of m.entities) if (vis(e.x, e.y)) {
      this.thing(e.kind, (e.x - cx) * CELL, (e.y - cy) * CELL, m.tiles[e.y * m.w + e.x]);
      const mk = giverMarker(g, e);   // v5 quest marker, drawn as text on the tile above
      if (mk) this.text(mk, (e.x - cx) * CELL + CELL / 2, (e.y - cy - 1) * CELL + 4, mk === '!' ? '#ffe030' : '#40ff60', CELL - 6, 'center');
      if ((g.isHostile(e) || e.follower) && e.hp < e.maxHp) { c.fillStyle = '#400'; c.fillRect((e.x - cx) * CELL + 2, (e.y - cy) * CELL, CELL - 4, 3); c.fillStyle = '#f33'; c.fillRect((e.x - cx) * CELL + 2, (e.y - cy) * CELL, (CELL - 4) * e.hp / e.maxHp, 3); }
    }
    if (!g.dead) this.thing('player', (p.x - cx) * CELL, (p.y - cy) * CELL, m.tiles[p.y * m.w + p.x], g.playerTint());
    if (this.frame === this.fxFrame) { c.globalAlpha = 0.7; for (const i of g.fx) this.thing('fx_hit', (i % m.w - cx) * CELL, (((i / m.w) | 0) - cy) * CELL); c.globalAlpha = 1; }
    c.restore();
    this.sidebar(g, viewW, H);
    this.log(g, viewH, viewW);
    if (!this.overlay && !g.pendingChoice && !g.dead && !g.won) this.tipBox(g, viewW);
    if (this.overlay === 'intro') this.intro(g);
    if (this.overlay === 'inv') this.inventory(g);
    if (this.overlay === 'help') this.help();
    if (this.overlay === 'credits') this.credits();
    if (this.overlay === 'map') this.minimap(g);
    if (this.overlay === 'rep') this.reputation(g);
    if (this.overlay === 'journal') this.journal(g);
    if (this.overlay === 'craft') this.crafting(g);
    if (this.hint) { c.fillStyle = 'rgba(0,0,0,0.75)'; c.fillRect(0, 0, viewW, 26); this.text(this.hint, viewW / 2, 6, '#d0ff40', 15, 'center'); }
    if (g.pendingChoice) this.choice(g);
    if (g.dead) this.death(g);
    else if (g.won) this.victory(g);
  }

  /** The old statue on the ridge: a hooded stone figure on a plinth, holding a star. */
  private figure(px: number, py: number) {
    const c = this.ctx, u = CELL / 24;
    const shape = (col: string, pts: number[][]) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], k) => k ? c.lineTo(px + x * u, py + y * u) : c.moveTo(px + x * u, py + y * u)); c.closePath(); c.fill(); };
    shape('#030d1d', [[11, 1], [17, 6], [18, 18], [20, 18], [20, 24], [3, 24], [3, 18], [5, 18], [7, 8]]);   // outline
    shape('#8d8f94', [[4, 19], [19, 19], [19, 23], [4, 23]]);                                              // plinth
    shape('#b9b7b0', [[11, 2], [14, 5], [11, 9], [10, 18], [6, 18], [8, 8]]);                               // cloak, lit side
    shape('#5f6b78', [[11, 9], [15, 7], [17, 18], [10, 18]]);                                               // cloak, shaded side
    shape('#030d1d', [[12, 4], [15, 6], [14.5, 8.5], [11.5, 8.5]]);                                         // empty hood
    shape('#8d8f94', [[14, 10], [20, 8], [20, 10], [15, 12]]);                                              // arm
    this.star(px + 20.5 * u, py + 4.5 * u, 3.5 * u);
  }
  private star(x: number, y: number, r: number, color = '#ffb743') {
    const c = this.ctx, k = r * 0.12; c.fillStyle = color; c.beginPath(); c.moveTo(x, y - r);
    for (const [cx, cy, ex, ey] of [[k, -k, r, 0], [k, k, 0, r], [-k, k, -r, 0], [-k, -k, 0, -r]]) c.quadraticCurveTo(x + cx, y + cy, x + ex, y + ey);
    c.fill();
  }

  private tipBox(g: Game, viewW: number) {
    const t = currentTip(g); if (!t) return;
    const rows = wrap(t, 74), w = Math.min(viewW - 20, 650), h = 34 + rows.length * 19, x = (viewW - w) >> 1, y = this.hint ? 34 : 10, c = this.ctx;
    c.fillStyle = 'rgba(3,13,29,0.94)'; c.fillRect(x, y, w, h); c.strokeStyle = '#ffb743'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w, h);
    rows.forEach((l, k) => this.text(l, x + 14, y + 10 + k * 19, '#fff2d8', 14));
    this.text('Enter closes', x + w - 12, y + h - 17, '#8a93a0', 11, 'right');
  }

  introPage = 0;
  static readonly INTRO_PAGES = 4;
  /** The opening: three story pages and the first job, with this world's own names. */
  private intro(g: Game) {
    const c = this.ctx, W = this.canvas.width, H = this.canvas.height, cap = g.continent.cities.find(x => x.capital)!, chief = g.continent.overworld.entities.find(e => e.captain)?.name ?? 'The captain';
    const n = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'][g.continent.cities.length] ?? 'Many';
    const pages: { art: string[]; lines: string[] }[] = [
      { art: ['city_wall', 'statue', 'city_wall'], lines: [`${n} walled cities stand on ${g.continent.name}.`, 'Under every one of them, something green is rising.'] },
      { art: ['slime', 'giant_rat', 'cultist'], lines: ['People call it slop.', 'It gets into the drains, then the rats, then whoever goes down there.', 'It changes what it touches. It will change you.'] },
      { art: ['player', 'guard'], lines: [`You came to ${cap.name} this morning with a dagger, two rations and no work.`, `${chief} of the city guard is hiring. Nobody else wants the job.`] },
      { art: ['guard', 'sewer_grate', 'rat'], lines: ['YOUR FIRST JOB', `1. Walk into ${chief}, right beside you, to talk.`, '2. Follow the gold star on your map (m) to the sewer grate, and step on it.', '3. Kill five of the things living down there. Walk into them to attack.', `4. Hurt or poisoned? Press i and use a salve. ${chief} has more.`, '5. Climb back up and report to be paid.'] },
    ];
    const p = pages[Math.min(this.introPage, pages.length - 1)], s = 96;
    c.fillStyle = '#030d1d'; c.fillRect(0, 0, W, H);
    const list = p.lines.length > 4, y0 = (H >> 1) - (list ? 210 : 150), x0 = (W - p.art.length * (s + 24) + 24) / 2;
    p.art.forEach((id, k) => {
      const f = atlas.get(id), x = x0 + k * (s + 24);
      if (f) c.drawImage(f[this.frame % f.length], x, y0, s, s);
      else this.text((CREATURES[id] ?? TILES[id])?.glyph ?? '', x + s / 2, y0 + 10, '#8fdc5a', 64, 'center');
    });
    let y = y0 + s + 44;
    for (const l of p.lines) for (const r of wrap(l, Math.max(30, Math.floor((W - 80) / 10.5)))) {
      const head = l === 'YOUR FIRST JOB';
      this.text(r, list && !head ? Math.max(30, W / 2 - 350) : W / 2, y, head ? '#ffb743' : '#fff2d8', head ? 20 : 17, list && !head ? 'left' : 'center'); y += 32;
    }
    this.text(`${this.introPage + 1}/${pages.length}   ${this.introPage + 1 < pages.length ? 'Any key: next      Esc: skip' : 'Any key: begin'}`, W / 2, H - 50, '#8a93a0', 14, 'center');
  }

  private victory(g: Game) {
    const names = (ids: string[]) => ids.length ? ids.join(', ') : 'none';
    const rows: [string, string][] = [
      ['The Axolotl King is dead. The slop has no spring.', '#ff80c0'], ['', ''],
      [`Level ${g.level}, ${g.kills} kills, ${g.turn} turns, ${g.gold} gold`, '#ddd'],
      ...wrap(`Mutations: ${names((g.player.mutations ?? []).map(id => MUTATIONS[id]?.name ?? id))}`, 66).map((l): [string, string] => [l, '#8fdc5a']),
      ...wrap(`Skills: ${g.skillLine() || 'none'}`, 66).map((l): [string, string] => [l, '#80d0ff']),
      ...wrap(`Relics: ${names(g.inv.filter(s => ITEMS[s.id]?.relic !== undefined).map(s => ITEMS[s.id].name))}`, 66).map((l): [string, string] => [l, GOLD]),
      [`Jobs done: ${g.quests.filter(q => q.status === 'done').length}    Lore: ${g.lore.size}/${g.loreTotal()}`, '#c0a870'],
      [`${g.continent.name}, seed ${g.seed}`, '#888'],
    ];
    const h = 190 + rows.length * 22, [x, y] = this.panel(620, h, 'Victory');
    rows.forEach(([t, col], k) => this.text(t, x + 310, y + 48 + k * 22, col, 14, 'center'));
    const by = y + 62 + rows.length * 22;
    this.star(x + 310, by + 16, 11);
    this.text('Somewhere above, a lantern dims. One point of gold remains.', x + 310, by + 40, '#fff2d8', 13, 'center');
    this.text('Press Enter for a new world', x + 310, by + 80, '#8fdc5a', 15, 'center');
  }

  private text(s: string, x: number, y: number, color = '#ddd', size = 14, align: CanvasTextAlign = 'left') {
    const c = this.ctx; c.fillStyle = color; c.font = `${size}px monospace`; c.textAlign = align; c.textBaseline = 'top'; c.fillText(s, x, y);
  }

  private sidebar(g: Game, x0: number, H: number) {
    const c = this.ctx, p = g.player;
    c.fillStyle = '#111018'; c.fillRect(x0, 0, SIDEBAR, H);
    c.fillStyle = '#333'; c.fillRect(x0, 0, 2, H);
    let y = 12; const x = x0 + 14;
    const line = (s: string, col = '#ddd', size = 14) => { this.text(s, x, y, col, size); y += size + 6; };
    line('SLOPWORLD', '#8fdc5a', 22);
    line(`seed ${g.seed}`, '#888', 12);
    y += 6;
    line(`HP ${p.hp}/${p.maxHp}`, p.hp < p.maxHp * 0.3 ? '#ff5050' : '#f0f0f0');
    c.fillStyle = '#400'; c.fillRect(x, y - 4, SIDEBAR - 30, 8); c.fillStyle = '#d33'; c.fillRect(x, y - 4, (SIDEBAR - 30) * Math.max(0, p.hp) / p.maxHp, 8); y += 12;
    line(`Level ${g.level}   XP ${g.xp}/${g.xpNext}`);
    line(`Atk ${g.atk}   Def ${g.def}`);
    line(`Gold ${g.gold}`, '#ffd700');
    line(`Slop ${p.slop ?? 0}%`, '#8fdc5a', 12);
    c.fillStyle = '#132a10'; c.fillRect(x, y - 4, SIDEBAR - 30, 6); c.fillStyle = '#8fdc5a'; c.fillRect(x, y - 4, (SIDEBAR - 30) * (p.slop ?? 0) / 100, 6); y += 8;
    for (const f of [...g.met].sort((a, b) => Math.abs(g.effRep(b)) - Math.abs(g.effRep(a))).slice(0, 3)) { const t = g.tier(f); line(`${g.factionName(f)}  ${t.name}`, t.color, 12); }
    for (const f of p.effects ?? []) line(`${EFFECTS[f.id]?.name ?? f.id} (${f.turns})`, EFFECTS[f.id]?.color ?? '#ddd', 12);
    const hs = g.hungerState(); if (hs !== 'fed') line(hs === 'hungry' ? 'Hungry (no healing)' : 'Starving!', hs === 'hungry' ? '#ffb060' : '#ff5050', 12);
    for (const id of p.mutations ?? []) {
      const d = MUTATIONS[id]; const cd = g.cooldowns[id] ?? 0;
      line(`${d?.kind === 'defect' ? '-' : '+'} ${d?.name ?? id}${d?.ability ? (cd > 0 ? ` (${cd})` : ' [f]') : ''}`, d?.kind === 'defect' ? '#d08080' : d?.tint ?? '#a0d0ff', 12);
    }
    const sk = g.skillLine(); if (sk) line(sk.slice(0, 34), '#80d0ff', 12);
    y += 6;
    line(g.locationName(), '#c0a0ff');
    line(g.map.theme === 'overworld' ? 'Surface' : `Depth ${g.map.depth}`, '#c0a0ff');
    line(`Turn ${g.turn}`, '#888', 12);
    line(`Lore ${g.lore.size}/${g.loreTotal()}`, '#c0a870', 12);
    y += 6;
    for (const [k, id] of [['Wpn', g.weapon], ['Arm', g.armor], ['Shd', g.shield], ['Amu', g.amulet]] as const) {
      if (k !== 'Amu' || id) line(`${k}: ${id ? ITEMS[id].name : '-'}`, id && ITEMS[id].relic !== undefined ? GOLD : '#aaa', 12);
    }
    if (g.torchTurns > 0) line(`Torch: ${g.torchTurns}`, '#ffb040', 12);
    for (const f of g.map.entities) if (f.follower && f.hp > 0) line(`Following: ${f.name ?? 'someone'} (${f.hp})`, '#e0d0a0', 12);
    const goal = mainGoal(g);
    if (goal) wrap(`\u25b8 ${goal.text}`, 33).forEach(l => line(l, '#ffb743', 12));
    for (const q of activeQuests(g)) line(`\u25ba ${QUESTS[q.tpl].short(g, q)}`.slice(0, 32), '#ffe080', 12);
    y += 10;
    line('i inv  g get  m map  q journal', '#777', 12);
    line('> < stairs  x craft  ? help', '#777', 12);
    line('C credits', '#777', 12);
    line(`t ${this.useSprites ? 'glyphs' : 'sprites'}`, '#777', 12);
  }

  private log(g: Game, y0: number, w: number) {
    const c = this.ctx;
    c.fillStyle = '#0a0a0e'; c.fillRect(0, y0, w, this.canvas.height - y0);
    c.font = '14px monospace';
    const rows: { s: string; color: string; last: boolean }[] = [];   // word-wrap so long lore lines aren't cut off
    g.messages.slice(-LOG_LINES).forEach((m, k, all) => {
      let line = '';
      for (const word of m.text.split(' ')) {
        const next = line ? `${line} ${word}` : word;
        if (line && c.measureText(next).width > w - 20) { rows.push({ s: line, color: m.color, last: k === all.length - 1 }); line = '  ' + word; }
        else line = next;
      }
      rows.push({ s: line, color: m.color, last: k === all.length - 1 });
    });
    rows.slice(-LOG_LINES).forEach((r, k) => this.text(r.s, 10, y0 + 6 + k * LINE_H, r.last ? r.color : shade(r.color), 14));
  }

  private panel(w: number, h: number, title: string) {
    const c = this.ctx, x = (this.canvas.width - w) >> 1, y = (this.canvas.height - h) >> 1;
    c.fillStyle = 'rgba(10,10,20,0.95)'; c.fillRect(x, y, w, h);
    c.strokeStyle = '#8fdc5a'; c.lineWidth = 2; c.strokeRect(x, y, w, h);
    this.text(title, x + w / 2, y + 10, '#8fdc5a', 18, 'center');
    return [x, y] as const;
  }

  private inventory(g: Game) {
    const [x, y] = this.panel(460, 80 + Math.max(1, g.inv.length) * 22, 'Inventory  (letter = use, Esc = close)');
    if (!g.inv.length) this.text('(empty)', x + 20, y + 50, '#888');
    g.inv.forEach((s, k) => {
      const d = ITEMS[s.id];
      const eq = s.id === g.weapon || s.id === g.armor || s.id === g.shield || s.id === g.amulet ? ' (equipped)' : '';
      const verb = { potion: 'quaff', food: 'eat', weapon: 'wield', armor: 'wear', shield: 'wear', amulet: 'wear', scroll: 'read', book: 'read', torch: 'light', gold: '', misc: '' }[d.kind];
      const look = g.itemLook(s.id), py = y + 46 + k * 22, sid = look?.sprite ?? d.sprite ?? s.id;
      if (this.useSprites && atlas.has(sid)) this.ctx.drawImage(atlas.get(sid)![0], x + 44, py - 2, 20, 20);
      else this.text(d.glyph, x + 54, py, look?.fg ?? d.fg, 16, 'center');
      this.text(`${String.fromCharCode(97 + k)})`, x + 20, py, '#ddd', 15);
      this.text(`${g.itemName(s.id)}${s.qty > 1 ? ' x' + s.qty : ''}${eq}`, x + 72, py, d.relic !== undefined ? GOLD : '#ddd', 15);
      this.text(verb, x + 440, py, '#777', 13, 'right');
    });
  }

  private help() {
    const lines = [
      'Move: arrows / WASD / hkl yubn / numpad (8 directions)',
      'Attack: bump an enemy. Shift+direction attacks anyone (even friends).',
      'Wait: . or numpad 5        Pick up: g',
      'Food: eat rations (i). Hungry = no natural healing; starving hurts.',
      'Stairs: > down, < up. Step onto an entrance to enter it.',
      'Inventory: i, then a letter to quaff / wield / wear / read',
      'World map: m        Sprites/glyphs: t        Help: ?',
      'Fire (acid spit mutation): f, then a direction',
      'Talk: c, then a direction; bumping a merchant, priest or quest-',
      '  giver (yellow !) talks too. Pick a lettered option, Esc = bye.',
      'Trade: talk to a merchant. Tab = Buy/Sell, letter = 1 item, Esc back.',
      'Reputation: v   (factions you have met, by tier)',
      'Journal: q   (Tab: Main / Jobs / Lore). Up to 3 jobs; green ? = done.',
      'Craft: x   (letter = make a recipe; g on sludge bottles a slop jar)',
      'Skills: each level from 2 offers 1 of 3 skills (a/b/c).',
      'Unknown potions and scrolls are learned by use or identify.',
      '',
      'SLUDGE can poison you at each step. Cross fast, rest on clean floor.',
      'A salve or green potion cures it; g scoops up the sludge under you.',
      'SLOP: sludge, slimes and cave mushrooms fill your slop meter.',
      'Every 20% you mutate: pick one of three (a/b/c). From 40%',
      'on, one offer is a stronger deal that comes with a defect.',
      'A priest can cleanse you (talk to them) - for 10 gold per slop.',
      '',
      'Sewers lie under city grates; catacombs under church crypts.',
      'Barrows and tunnels dot the wilds; caves hide in the mountains.',
      'Gold line in the sidebar, gold star on the map: your current goal.',
      '',
      'Credits: c (here) or Shift+C anywhere. o (here): the opening again.',
    ];
    const [x, y] = this.panel(620, 56 + lines.length * 19, 'Help');
    lines.forEach((l, k) => this.text(l, x + 20, y + 42 + k * 19, '#ddd', 14));
  }

  private credits() {
    const rows: [string, string, number][] = [
      ['SlopWorld', GOLD, 18],
      ['A Last Star Shining Studio (LS\u00b3) production', '#ffb743', 15],
      ['Everything is connected. Unfortunately.', '#fff2d8', 13],
      ['Code: github.com/bzenny/slopworld', '#aaa', 13],
      ['', '', 0],
      ['Art', '#8fdc5a', 15],
      ['DawnLike 16x16 Universal Rogue-like Tileset v1.81', '#ddd', 14],
      ['by DragonDePlatino, palette by DawnBringer', '#ddd', 14],
      ['Licensed CC-BY 4.0  (creativecommons.org/licenses/by/4.0)', '#aaa', 13],
      ['opengameart.org/content/dawnlike-16x16-universal-rogue-like-tileset-v181', '#aaa', 12],
      ['', '', 0],
      ['Libraries', '#8fdc5a', 15],
      ['rot.js by Ondrej Zara and contributors (BSD-3-Clause)', '#ddd', 14],
      ['tracery-grammar by Kate Compton (ISC)', '#ddd', 14],
      ['', '', 0],
      ['Programmed by Claude Code', '#ddd', 14],
      ['Driven by Thomas Hogan', '#ddd', 14],
      ['Initiated under Kitworth.Studio', '#ddd', 14],
      ['', '', 0],
      ['Creation notes', '#8fdc5a', 15],
      ['Made December 22-23, 2026, from a one-paragraph pitch to v0.7.1.', '#aaa', 13],
      ['A coordinator wrote a contract for each phase; agent teams built them.', '#aaa', 13],
      ['Phases: playable core, polish, speed and effects, factions, generated', '#aaa', 13],
      ['history, talk and quests, identify, skills and crafting.', '#aaa', 13],
      ['Open art and libraries were borrowed instead of reinvented.', '#aaa', 13],
      ['Tested by a headless sim, a balance harness and an autoplayer,', '#aaa', 13],
      ['then hand-played. The first game made in MasterSys.', '#aaa', 13],
      ['', '', 0],
      ['Esc closes', '#777', 12],
    ];
    const [x, y] = this.panel(620, 60 + rows.length * 20, 'Credits');
    rows.forEach(([t, c, s], k) => { if (t) this.text(t, x + 310, y + 44 + k * 20, c, s, 'center'); });
  }

  private choice(g: Game) {
    const ch = g.pendingChoice!;
    if (ch.kind === 'talk' || ch.kind === 'trade') { this.talk(g, ch); return; }
    if (ch.kind === 'ritual') {
      const [x, y] = this.panel(460, 130, 'Slop ritual');
      this.text(`Share a potion with the ${ch.who}?`, x + 230, y + 50, '#ddd', 14, 'center');
      this.text('y = share      n = decline', x + 230, y + 90, '#8fdc5a', 15, 'center');
      return;
    }
    if (ch.kind === 'cleanse') {
      const [x, y] = this.panel(460, 150, 'Cleansing rite');
      this.text(`Pay ${ch.cost} gold (you have ${g.gold}) to purge slop`, x + 230, y + 48, '#ddd', 14, 'center');
      this.text('and lose your most recent mutation?', x + 230, y + 70, '#ddd', 14, 'center');
      this.text('y = pay      n = refuse', x + 230, y + 108, '#8fdc5a', 15, 'center');
      return;
    }
    if (ch.kind === 'skill' || ch.kind === 'identify') {
      const sk = ch.kind === 'skill';
      const [x, y] = this.panel(560, 70 + ch.options.length * (sk ? 40 : 24), sk ? `Level ${ch.level}: learn a skill (choose a/b/c)` : 'Identify which? (letter)');
      ch.options.forEach((id, k) => {
        const py = y + 46 + k * (sk ? 40 : 24), d = SKILLS[id];
        this.text(`${String.fromCharCode(97 + k)})`, x + 20, py, '#ddd', 15);
        if (!sk) { this.text(g.itemName(id), x + 60, py, '#ddd', 15); return; }
        const r = g.skill(id);
        this.text(`${d.name}${d.ranks > 1 ? `  (rank ${r + 1}/${d.ranks})` : ''}`, x + 60, py, '#80d0ff', 15);
        this.text(d.desc, x + 60, py + 18, '#999', 13);
      });
      return;
    }
    const rows = ch.options.map(o => o.ids.map(id => MUTATIONS[id]));
    const h = 70 + rows.reduce((n, r) => n + 14 + r.length * 38, 0);
    const [x, y] = this.panel(560, h, `Slop ${ch.threshold}%: you mutate! (choose a/b/c)`);
    let py = y + 46;
    rows.forEach((r, k) => {
      this.text(`${String.fromCharCode(97 + k)})`, x + 20, py, ch.options[k].deal ? '#ffd060' : '#ddd', 15);
      if (ch.options[k].deal) this.text('DEAL', x + 20, py + 18, '#ffd060', 12);
      for (const d of r) {
        const col = d.kind === 'defect' ? '#ff8080' : d.tint ?? '#a0d0ff';
        this.text(`${d.name}  [${d.kind}]`, x + 90, py, col, 15);
        this.text(d.desc, x + 90, py + 18, '#999', 13);
        py += 38;
      }
      py += 14;
    });
  }

  private talk(g: Game, ch: { kind: 'talk' | 'trade'; uid: number; line?: string; options?: string[]; mode?: 'buy' | 'sell' }) {
    const e = g.map.entities.find(x => x.uid === ch.uid);
    const head = e ? `${who(e, true)}${e.faction ? `  (${g.factionName(e.faction)}: ${g.tier(e.faction).name})` : ''}` : 'Conversation';
    if (ch.kind === 'talk') {
      const opts = ch.options ?? [];
      const [x, y] = this.panel(700, 110 + opts.length * 22, head);
      const ln = ch.line ?? '', spk = e ? who(e, true) : 'They';
      this.text(clip(ln.startsWith('"') ? `${spk} says: ${ln}` : `${spk} ${ln}`, 72), x + 20, y + 44, '#e0d0a0', 14);
      opts.forEach((id, k) => this.text(clip(`${String.fromCharCode(97 + k)}) ${optionLabel(g, e, id)}`, 70), x + 20, y + 76 + k * 22, id === 'bye' ? '#999' : '#ddd', 15));
      return;
    }
    if (!e) return;
    const buying = ch.mode === 'buy';
    const rows = buying ? buyList(g, e).map(r => ({ name: g.itemName(r.id), price: r.price, ok: g.gold >= r.price, note: '', mystery: false }))
      : sellList(g, e).map(r => ({ name: `${g.itemName(r.id)}${r.qty > 1 ? ' x' + r.qty : ''}`, price: r.price, ok: !r.equipped && !r.mystery, note: r.equipped ? ' (equipped)' : '', mystery: r.mystery }));
    const [x, y] = this.panel(520, 120 + Math.max(1, rows.length) * 22, `${head}`);
    this.text(`Gold: ${g.gold}`, x + 20, y + 40, '#ffd700', 15);
    this.text(buying ? '[BUY]  sell' : ' buy  [SELL]', x + 500, y + 40, '#8fdc5a', 15, 'right');
    if (!rows.length) this.text(buying ? '(sold out)' : '(nothing they want)', x + 20, y + 70, '#888');
    rows.forEach((r, k) => {
      const col = r.ok ? '#ddd' : '#666', py = y + 70 + k * 22;
      this.text(`${String.fromCharCode(97 + k)}) ${r.name}${r.note}`, x + 20, py, col, 15);
      if (!r.mystery) this.text(`${r.price} g`, x + 500, py, r.ok ? '#ffd700' : '#666', 15, 'right');
    });
    this.text('letter = 1 item   Tab = buy/sell   Esc = back', x + 260, y + 90 + Math.max(1, rows.length) * 22, '#777', 13, 'center');
  }

  private crafting(g: Game) {
    const [x, y] = this.panel(560, 80 + RECIPES.length * 40, 'Crafting  (letter = make, 1 turn; Esc)');
    RECIPES.forEach((r, k) => {
      const ok = !!g.recipeSlots(k), py = y + 46 + k * 40;
      const needs = r.needs.map(n => n.startsWith('kind:') ? `any ${n.slice(5)}` : g.itemName(n)).join(' + ');
      this.text(`${ok ? String.fromCharCode(97 + k) + ')' : '  '} ${r.name}`, x + 20, py, ok ? '#c0ff80' : '#666', 15);
      this.text(`${needs}  ->  ${g.itemName(r.makes)}`, x + 50, py + 18, ok ? '#999' : '#555', 13);
    });
  }

  private reputation(g: Game) {
    const fs = [...g.met].sort((a, b) => g.effRep(b) - g.effRep(a));
    const [x, y] = this.panel(460, 70 + Math.max(1, fs.length) * 22, 'Reputation  (v / Esc to close)');
    if (!fs.length) this.text('You have met no one yet.', x + 20, y + 46, '#888');
    fs.forEach((f, k) => {
      const t = g.tier(f), eff = g.effRep(f), base = g.baseRep(f), py = y + 46 + k * 22;
      this.text(g.factionName(f), x + 20, py, '#ddd', 15);
      this.text(t.name, x + 260, py, t.color, 15);
      this.text(`${eff}${eff !== base ? ` (${base})` : ''}`, x + 440, py, '#999', 14, 'right');
    });
  }

  private journal(g: Game) {
    if (this.journalTab === 'main') { this.mainLog(g); return; }
    if (this.journalTab === 'quests') { this.questLog(g); return; }
    const h = g.continent.history, c = g.continent;
    const rows: [string, string, number][] = [];   // text, colour, indent
    for (const r of h?.rulers ?? []) {
      const keys = rulerFacts(r).filter(k => g.lore.has(k));
      if (!keys.length) { rows.push([`??? (${r.from}-${r.to}) ???`, '#777', 0]); continue; }
      rows.push([`${r.title} ${r.name} ${r.epithet} (${r.from}-${r.to})`, '#e0d0a0', 0]);
      for (const k of keys) rows.push([factLine(h!, c.cities, c.entrances, k), k.endsWith(':relic') ? GOLD : '#bbb', 1]);
    }
    const lh = 18, hgt = Math.min(this.canvas.height - 20, 70 + Math.max(1, rows.length) * lh);
    const [x, y] = this.panel(620, hgt, `Journal: rulers of ${c.name}  ${g.lore.size}/${g.loreTotal()}  (Tab: main, q / Esc)`);
    if (!rows.length) this.text('No history is known.', x + 20, y + 46, '#888');
    rows.slice(0, Math.floor((hgt - 60) / lh)).forEach(([t, col, ind], k) => this.text(t, x + 20 + ind * 20, y + 44 + k * lh, col, ind ? 13 : 15));
  }

  private mainLog(g: Game) {
    const rows = mainRows(g), lh = 20, hgt = 70 + rows.length * lh;
    const [x, y] = this.panel(620, hgt, 'Journal: main quest  (Tab: jobs, q / Esc)');
    rows.forEach(([t, col, ind], k) => this.text(t, x + 20 + ind * 16, y + 46 + k * lh, col, ind ? 12 : 15));
  }

  private questLog(g: Game) {
    const rows: [string, string, number][] = [];
    const act = activeQuests(g), old = g.quests.filter(q => q.status !== 'active');
    for (const q of act) {
      rows.push([clip(QUESTS[q.tpl].goal(g, q), 66), '#ffe080', 0]);
      const prog = questProgress(g, q), tgt = targetText(g, q);
      rows.push([`for ${g.continent.cities[q.city]?.name}${prog ? ': ' + prog : ''}`, '#bbb', 1]);
      if (tgt) rows.push([clip(tgt[0].toUpperCase() + tgt.slice(1), 70), '#bbb', 1]);
    }
    for (const q of old) rows.push([clip(`${q.status === 'done' ? 'Done' : 'Failed'}: ${QUESTS[q.tpl].goal(g, q)}`, 66), '#666', 0]);
    const lh = 18, hgt = Math.min(this.canvas.height - 20, 70 + Math.max(1, rows.length) * lh);
    const [x, y] = this.panel(620, hgt, `Journal: quests  ${act.length}/3 active  (Tab: lore, q / Esc)`);
    if (!rows.length) this.text('No jobs yet. Look for a yellow ! above a townsperson.', x + 20, y + 46, '#888');
    rows.slice(0, Math.floor((hgt - 60) / lh)).forEach(([t, col, ind], k) => this.text(t, x + 20 + ind * 20, y + 44 + k * lh, col, ind ? 13 : 15));
  }

  private minimap(g: Game) {
    const cont = g.continent, m = cont.overworld;
    const s = Math.max(1, Math.floor(Math.min((this.canvas.width - 60) / m.w, (this.canvas.height - 100) / m.h)));
    const [x0, y0] = this.panel(m.w * s + 20, m.h * s + 60, `${cont.name} — world map (m / Esc to close)`);
    const c = this.ctx, ox = x0 + 10, oy = y0 + 44;
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      const i = y * m.w + x, t = TILES[m.tiles[i]];
      c.fillStyle = t ? (t.walk && !['ow_road', 'ow_bridge', 'cobble', 'ow_sand', 'ow_hill'].includes(m.tiles[i]) ? t.bg : t.fg) : '#f0f';
      if (m.tiles[i] === 'ow_grass' || m.tiles[i] === 'ow_grass2') c.fillStyle = '#3a6a2a';
      if (m.tiles[i] === 'ow_forest') c.fillStyle = '#1f5018';
      c.globalAlpha = m.seen[i] ? 1 : 0.45;
      c.fillRect(ox + x * s, oy + y * s, s, s);
    }
    c.globalAlpha = 1;
    for (const e of cont.entrances) if (m.seen[e.y * m.w + e.x] && !e.id.startsWith('sewer') && !e.id.startsWith('crypt')) { c.fillStyle = '#ff60ff'; c.fillRect(ox + e.x * s - 1, oy + e.y * s - 1, s + 2, s + 2); }
    for (const city of cont.cities) this.text(city.name + (city.capital ? ' ★' : ''), ox + (city.rect.x + city.rect.w / 2) * s, oy + (city.rect.y - 4) * s, '#fff', 12, 'center');
    const goal = mainGoal(g);   // current step of the main quest
    if (goal) { this.star(ox + goal.x * s, oy + goal.y * s, Math.max(9, s * 3), '#000'); this.star(ox + goal.x * s, oy + goal.y * s, Math.max(7, s * 2.4)); }
    let px = g.player.x, py = g.player.y;
    if (g.map !== m) { const root = g.maps.get(g.map.id.split(':')[0] + ':1'); if (root?.exitUp) { px = root.exitUp.x; py = root.exitUp.y; } }
    c.fillStyle = this.frame % 2 ? '#ff2020' : '#ffff40'; c.fillRect(ox + px * s - 2, oy + py * s - 2, s + 4, s + 4);
  }

  private death(g: Game) {
    const [x, y] = this.panel(460, 200, 'You have died');
    this.text(`Killed by ${g.killedBy} on turn ${g.turn}`, x + 230, y + 50, '#ff8080', 15, 'center');
    this.text(`Level ${g.level}, ${g.kills} kills, ${g.gold} gold`, x + 230, y + 80, '#ddd', 15, 'center');
    this.text(`in ${g.locationName()}`, x + 230, y + 106, '#c0a0ff', 14, 'center');
    this.text('Press Enter for a new world', x + 230, y + 150, '#8fdc5a', 15, 'center');
  }
}

const clip = (s: string, n: number) => s.length > n ? s.slice(0, n - 1) + '…' : s;
function shade(col: string) { return col.length === 7 ? col + '99' : col; }
