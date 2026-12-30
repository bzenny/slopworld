// Boot + input. Seed from ?seed=N (random otherwise, written back to the URL so it is reproducible).
import { Cmd, Game } from './game';
import { loadAtlas, Renderer } from './render';
import { closeTip } from './tips';

const params = new URLSearchParams(location.search);
const SAVE_KEY = 'slopworld_save';
const saved = localStorage.getItem(SAVE_KEY);
let savedSeed = 0;
try { savedSeed = saved ? JSON.parse(saved).seed : 0; } catch { localStorage.removeItem(SAVE_KEY); }
let seed = Number(params.get('seed'));
if (!Number.isFinite(seed) || seed <= 0) {
  seed = savedSeed || Math.floor(Math.random() * 1e9) + 1;   // no seed in URL: continue the saved run
  history.replaceState(null, '', `?seed=${seed}`);
}

const canvas = document.getElementById('game') as HTMLCanvasElement;
const r = new Renderer(canvas);
let game: Game, fresh = false;
try { game = saved && savedSeed === seed ? Game.fromSave(saved) : (fresh = true, new Game(seed)); }
catch { localStorage.removeItem(SAVE_KEY); game = new Game(seed); fresh = true; }
const INTRO_KEY = 'slopworld_intro';   // the opening plays once per browser; help (?) then o shows it again
if (fresh && !localStorage.getItem(INTRO_KEY)) r.overlay = 'intro';
const save = () => { if (game.dead || game.won) localStorage.removeItem(SAVE_KEY); else localStorage.setItem(SAVE_KEY, game.toSave()); };
addEventListener('beforeunload', save);
(window as any).game = game; (window as any).renderer = r; // handy for play-testing and screenshots in the console
if (import.meta.env.DEV) {   // dev only: shot('name') saves the current screen to media/shots/name.png (see vite.config.ts)
  (window as any).shot = async (name: string) => { r.draw(game); const res = await fetch(`/__shot?name=${encodeURIComponent(name)}`, { method: 'POST', body: canvas.toDataURL('image/png') }); return res.ok ? `saved media/shots/${name}.png` : 'failed'; };
}

// Studio card: covers the sprite download. Any key or click skips it, and that key does nothing else.
const card = document.getElementById('studio');
let cardUp = !!card;
const dropCard = () => { if (!cardUp) return; cardUp = false; card!.classList.add('out'); setTimeout(() => card!.remove(), 600); };
addEventListener('keydown', ev => { if (cardUp && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { ev.stopImmediatePropagation(); ev.preventDefault(); dropCard(); } });
card?.addEventListener('click', dropCard);
setTimeout(dropCard, 2800);

const MOVES: Record<string, [number, number]> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0], y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1],
  Numpad8: [0, -1], Numpad2: [0, 1], Numpad4: [-1, 0], Numpad6: [1, 0], Numpad7: [-1, -1], Numpad9: [1, -1], Numpad1: [-1, 1], Numpad3: [1, 1],
  Home: [-1, -1], PageUp: [1, -1], End: [-1, 1], PageDown: [1, 1],
};

let aiming: null | 'fire' | 'chat' = null;   // waiting for a direction
addEventListener('keydown', ev => {
  const key = ev.key, code = ev.code;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (game.dead || game.won) {
    if (key === 'Enter') localStorage.removeItem(SAVE_KEY), location.search = `?seed=${Math.floor(Math.random() * 1e9) + 1}`;
    return;
  }
  if (game.pendingChoice) {   // mutation / cleanse / talk / trade overlay: game time paused until resolved
    const ch = game.pendingChoice;
    const letter = /^[a-z]$/.test(key) ? key.charCodeAt(0) - 97 : -1;
    if (ch.kind === 'mutation' && /^[a-c]$/.test(key)) game.act({ t: 'choose', index: letter });
    else if (ch.kind === 'skill' || ch.kind === 'identify') { if (letter >= 0) game.act({ t: 'choose', index: letter }); }   // v6: must pick
    else if (ch.kind === 'talk') { if (letter >= 0) game.act({ t: 'choose', index: letter }); else if (key === 'Escape') game.act({ t: 'choose', index: ch.options.length - 1 }); }   // Esc = Bye
    else if (ch.kind === 'trade') { if (letter >= 0) game.act({ t: 'choose', index: letter }); else if (key === 'Tab') game.act({ t: 'choose', index: -2 }); else if (key === 'Escape') game.act({ t: 'choose', index: -1 }); }
    else if (ch.kind !== 'mutation' && (key === 'y' || key === 'n' || key === 'Escape')) game.act({ t: 'choose', index: key === 'y' ? 0 : 1 });
    ev.preventDefault(); r.draw(game); return;
  }
  if (aiming) {   // acid spit / chat: next movement key gives the direction
    const mv = code.startsWith('Numpad') && MOVES[code] ? MOVES[code] : MOVES[key];
    if (mv || key === 'Escape') {
      const t = aiming; aiming = null; r.hint = null;
      if (mv && game.act({ t, dx: mv[0], dy: mv[1] })) { r.fxFrame = r.frame; if (game.dead) save(); }
    }
    ev.preventDefault(); r.draw(game); return;
  }
  if (r.overlay === 'intro') {
    if (['Shift', 'CapsLock'].includes(key)) return;
    if (key === 'Escape' || ++r.introPage >= Renderer.INTRO_PAGES) { r.overlay = null; r.introPage = 0; localStorage.setItem(INTRO_KEY, '1'); }
    ev.preventDefault(); r.draw(game); return;
  }
  if (key === 'Enter' && !r.overlay) { closeTip(game); ev.preventDefault(); r.draw(game); return; }
  if (r.overlay) {
    if (r.overlay === 'journal' && key === 'Tab') r.journalTab = r.journalTab === 'main' ? 'quests' : r.journalTab === 'quests' ? 'lore' : 'main';
    else if (r.overlay === 'inv' && /^[a-z]$/.test(key)) { game.act({ t: 'use', index: key.charCodeAt(0) - 97 }); r.overlay = null; }
    else if (r.overlay === 'craft' && /^[a-w]$/.test(key)) { if (game.act({ t: 'craft', index: key.charCodeAt(0) - 97 })) { r.fxFrame = r.frame; r.overlay = null; } }
    else if (r.overlay === 'help' && key === 'c') r.overlay = 'credits';
    else if (r.overlay === 'help' && key === 'o') { r.overlay = 'intro'; r.introPage = 0; }
    else if (key === 'Escape' || key === r.overlay[0] || key === '?' || key === 'i' || key === 'm' || key === 'v' || key === 'q' || key === 'x') r.overlay = null;
    ev.preventDefault(); r.draw(game); return;
  }
  let cmd: Cmd | null = null;
  const mv = code.startsWith('Numpad') && MOVES[code] ? MOVES[code] : MOVES[key];
  const smv = ev.shiftKey ? (code.startsWith('Numpad') && MOVES[code] ? MOVES[code] : MOVES[key.length === 1 ? key.toLowerCase() : key]) : undefined;
  if (smv) cmd = { t: 'attack', dx: smv[0], dy: smv[1] };   // Shift+direction: deliberate attack
  else if (mv) cmd = { t: 'move', dx: mv[0], dy: mv[1] };
  else if (key === '.' || code === 'Numpad5' || key === 'Clear') cmd = { t: 'wait' };
  else if (key === '>') cmd = { t: 'down' };
  else if (key === '<') cmd = { t: 'up' };
  else if (key === 'g' || key === ',') cmd = { t: 'pickup' };
  else if (key === 'f') {
    const m = game.muts().find(x => x.ability?.cmd === 'fire');
    if (!m) game.log('You have nothing to fire.', '#808080');
    else if ((game.cooldowns[m.id] ?? 0) > 0) game.log(`${m.name} needs ${game.cooldowns[m.id]} more turns.`, '#808080');
    else { aiming = 'fire'; r.hint = `${m.name}: which direction? (Esc cancels)`; }
  }
  else if (key === 'C' || (key === 'c' && ev.shiftKey)) r.overlay = 'credits';
  else if (key === 'c') { aiming = 'chat'; r.hint = 'Talk: which direction? (Esc cancels)'; }
  else if (key === 'v') r.overlay = 'rep';
  else if (key === 'q') r.overlay = 'journal';   // q: journal (Tab: lore / quests); j stays vi-down
  else if (key === 'i') r.overlay = 'inv';
  else if (key === 'x') r.overlay = 'craft';   // v6
  else if (key === 'm') r.overlay = 'map';
  else if (key === '?') r.overlay = 'help';
  else if (key === 't') r.useSprites = !r.useSprites;
  else return;
  ev.preventDefault();
  if (cmd) {
    const before = game.map;
    if (game.act(cmd)) {
      r.fxFrame = r.frame;
      if (game.dead || game.won || game.map !== before || game.turn % 25 === 0) save();
    }
  }
  r.draw(game);
});

addEventListener('resize', () => r.draw(game));
setInterval(() => { r.frame++; r.draw(game); }, 500);
r.draw(game);
loadAtlas().then(n => { game.log(n ? `Art: DawnLike by DragonDePlatino & DawnBringer (CC-BY 4.0). Shift+C for credits.` : 'No sprite atlas found: using glyphs.', '#777'); r.draw(game); });
