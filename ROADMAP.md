# SlopWorld: Roadmap after v0.7.1

*Written 2026-12-23, after the final play pass for the Qud-layer stage.*

## Where it stands

v0.7.1 is a complete, winnable roguelike. It runs in the browser, uses about 4,200 lines of TypeScript, and has 9 commits in the lab repo.

**The world**
- One generated continent with 4–6 cities, one of them the capital.
- Under it are sewers, catacombs, tunnels, tombs and caves, each 3 levels deep, with the Axolotl King at the bottom of the Great Cave.
- Every world has its own short generated history, with rulers, tombs, relics and lore.

**The systems**
- Speed-based turns and status effects.
- Slop and mutations.
- Factions and reputation.
- Dialogue, shops, and quests with followers.
- Unidentified potions and scrolls, skills, crafting, and hunger.

**The tools**
- `npm run sim`: about 60 checks.
- `npm run balance`: a duel and economy harness.
- `tools/autoplay.ts`: an in-browser autoplayer.

**Pacing** (measured by the autoplayer across full campaigns)

| point in the run | player level | turn |
|---|---|---|
| after the sewer | about 4 | |
| after a tunnel | 5–6 | |
| after a catacomb or tomb | 6–7 | |
| boss slain | 7–8 | 8,000–11,000 |

Slop after one full sewer comes out at a median of about 60%.

**Not yet tested by a human.** Every number above comes from bots. A person playing for an hour is still the most valuable test.

## Open issues carried forward

| issue | size |
|---|---|
| Only 3 tombs are generated, so each world has 3 rulers instead of 4–8 | S, but it changes world generation, so it needs a world-version bump |
| The same lore book can spawn several times on one level | S |
| Gold has no late-game use (players end with 250–350 unspent) | M (see B3) |
| Followers never fight back; a follower killed by poison counts as the player's kill | S |
| Duplicate shop stock is listed as separate rows; Mutagen always uses the first potion | S |
| The `key` item and the trap and door art are unused | M (see B2) |
| `game.ts` is 950 lines and `sim.ts` is 900 | M (see D1) |
| DawnLike is CC-BY and needs **visible in-game credit**; it is currently only in CREDITS.md | **must-fix before anyone else plays it** |

## Stages

### A. Get it in front of players *(recommended next)*

This is the shortest path to real feedback, and it's mostly small work.

1. **Credits and licences screen:** DawnLike (CC-BY 4.0, DragonDePlatino and DawnBringer), rot.js (BSD) and tracery-grammar (ISC). Required for distribution.
2. **Title screen:** New game, Continue (from the save) and Seed entry. Today the game starts straight into a world.
3. **Morgue on death or victory:** level, turns, kills, mutations, relics, lore found, and the cause of death. Show it on screen and make it copyable. Roguelike players share these.
4. **First-run hints:** about 6 one-time tips (bump to attack, `c` to talk, Slop, `q` journal, eating, `x` crafting).
5. **Static build:** `npm run build` already produces `dist/`. Host it on itch.io (free and private-link capable) or on Kitworth.Studio. Either one is an outward-facing step, and you choose.
6. **Hand-play session:** you play 2–3 runs and note what felt wrong. We fix the top 5.

### B. Depth for the existing world

1. **World v2 generation:** 4–8 tombs, so the full history is used. This bumps a world-version field so old saves get a clear "made with an older world" message instead of silently loading a different map.
2. **Keys, locked doors and traps:** these use art that's already mapped. Tomb doors lock, keys come from lore and chests, and Lockpick gains a second purpose.
3. **Gold sinks:** donate to the church for town reputation, hire a mercenary follower (followers then need combat AI), have a smith upgrade a weapon by +1, and pay a sage to identify items.
4. **More monsters per theme:** 2 more each, plus one named mini-boss per dungeon type (for example "the Ratking under Dunmoor").
5. **Lore book de-duplication**, plus more Tracery grammar so texts repeat less.

### C. The meta world: continents afar

This is the addon you named at the start.

1. **Port city and ship travel:** the capital (or a coastal city) gets a harbour, and paying passage takes you to a new continent. The code is already keyed per continent (`continentId` and per-continent history).
2. **Each continent has its own history, factions and boss.** Difficulty grows with each continent: depth scaling continues, and monster sets change.
3. **Legacy between runs (Qud style):** a dead character's tomb appears in the next world on the same save slot, with their gear as a relic and their story as lore. This is cheap to build on the existing history and relic systems.
4. **A real win condition:** defeat the boss of every continent, or cleanse or embrace the Slop at its source. This needs a design decision from you.

### D. Engineering

1. **Split the big files:** `game.ts` becomes combat, inventory and save modules; `sim.ts` becomes one file per phase. Do this before stage B grows the code further.
2. **Headless autoplayer:** move `tools/autoplay.ts` logic into node, so `npm run balance` can run 50 full campaigns and report death rates per dungeon.
3. **CI:** check, sim and build on every push, once the lab has a remote.

## Decisions for you

1. **Lab or project?** The lab expires on 2027-03-23 with `on_expiry: decide`. If SlopWorld continues past stage A, graduate it to a MasterSys project, so it gets its own lanes, decisions and a remote repository.
2. **Where it's published:** itch.io, Kitworth.Studio, or private only for now.
3. **The win condition for stage C:** a boss on every continent, or a Slop-source ending.

## Recommended order

**A1–A4 → A6 (your hand-play) → D1 → B1–B3 → C1–C3.**

Stage A is a day of work and puts the game in front of you and others. Your hand-play notes should decide the details of B. C is the large addon and is cheaper once D1 has split the code.
