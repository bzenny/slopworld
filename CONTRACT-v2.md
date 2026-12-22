# SlopWorld — Contract v2 addendum (Phase 0 + 1)

Extends `CONTRACT.md` (still binding). Source plan: `PLAN-QUD-LAYER.md` phases 0–1.
Principle: **data-driven**. New effects or mutations = new table rows, not new code paths.

## Phase 0 — Foundations
1. **Speed scheduler.** Replace the monster loop with `ROT.Scheduler.Speed`. Creature defs gain `speed` (player 100; bat 200, rat 120, wolf 130, zombie 60, slime 70, green_ooze 60, cave_troll 80, everything else 100). Remove the bat double-move hack. Player actions still drive the game: the scheduler runs creatures until it is the player's turn again. Speed effects (hasted/slowed) change effective speed.
2. **Effects system.** `Entity.effects?: Effect[]` with `{ id, turns, mag }`. Table `EFFECTS` in defs with hooks: `onTick(game, ent, eff)`, `onApply`, `onExpire`, optional modifiers `atk`, `def`, `speed`, `fov`. MPG ships: `poisoned` (1 dmg/turn; migrates the current `game.poison`), `bleeding`, `slowed` (×0.5 speed), `hasted` (×2), `confused` (30% random move), `glowing` (+2 FOV, monsters wake from farther). Effects work on player and monsters alike. Sidebar lists active effects with turns left.
3. **Entity parts.** Optional fields on Entity: `faction?: string`, `mutations?: string[]`, `slop?: number`, `talk?: string`, `lore?: string`. Only `mutations`/`slop` are used now; the others just exist (Phase 2–4 fill them).
4. **Save v2.** `v: 2`. Migrate v1 saves (poison → poisoned effect, no slop). Compact tiles: store each map's tiles as a palette (`string[]`) + `Uint8Array`/base64 index string. Target: overworld save < 120 KB.

## Phase 1 — Slop mutations
**Slop meter** (player `slop`, 0–100, shown as a green bar under HP).
Sources: standing in `sewer_sludge` (+3/turn), hit by `slime`/`green_ooze` (+2), eating/stepping on `mushroom` in caves (+5, gives `glowing`), new item `potion_green` stays antidote, new item use of **slop**: nothing else for now.
Thresholds **20, 40, 60, 80, 100**: crossing one opens a **mutation choice overlay**: 3 random un-owned mutations (at least 1 physical, at most 1 defect is forced into the pool: from 40 up, one of the 3 offers is a *paired* good+defect "deal" that is stronger). Pick with `a`/`b`/`c`. Game time pauses while open.
**Cleansing:** bump a `priest` with slop > 0 → offer: pay `10 × slop` gold to reset slop to the last threshold below and remove the most recent mutation (y/n). Purity route.

**Mutations table** (`MUTATIONS` in defs: `{ id, name, kind: 'physical'|'mental'|'defect', desc, tint?, apply(game), hooks? }`) — ship these 12:
| id | kind | effect |
|---|---|---|
| ooze_skin | physical | +2 def, −10 speed |
| extra_arm | physical | can use shield while wielding two-handed (axe/spear/mace) and +1 atk |
| gills | physical | `cave_water`/`ow_water` walkable for you (not deep water) |
| acid_spit | physical | `f` + direction: ranged acid (range 5, dmg = level+2, applies `bleeding`), 10-turn cooldown |
| night_eyes | physical | +3 FOV underground |
| regrowth | physical | regen every 4 turns instead of 12 |
| rat_speech | mental | rats, giant_rats are non-hostile unless attacked |
| bone_sense | mental | undead (skeleton/zombie/ghoul/wraith) visible through walls within 10 |
| dread | mental | adjacent enemies 25%/turn gain `confused` 2 |
| brittle | defect | −2 def |
| stench | defect | townsfolk/merchants refuse to talk ("holds their nose"); monsters wake from farther |
| hunger | defect | lose 1 HP every 30 turns unless you ate in the last 150 turns |
Player sprite gets the newest physical mutation's `tint` (sprites.json `tint` mechanism, apply in render as a multiply overlay). Sidebar lists mutations; `?` help gains `f` fire, and a short Slop explanation. Message on gaining one (`Your skin turns to ooze.`).

## Verification (extend `tools/sim.ts`)
- Speed: over 1000 scheduler ticks a bat acts ~2× a normal monster, a zombie ~0.6×.
- Effects: poisoned ticks down and damages; slowed halves actions; confused occasionally misdirects.
- Slop: driving slop to 100 offers 5 choice overlays; picking applies each mutation's effect (assert def change for ooze_skin, water walkable with gills, rats non-hostile with rat_speech).
- Cleanse path works (gold deducted, mutation removed).
- Save v2 round-trip incl. effects + mutations; v1 save migrates; overworld save size < 120 KB (print it).
- Bot (2000 turns) still runs clean; give the bot random mutation picks.
