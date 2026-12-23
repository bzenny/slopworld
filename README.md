# SlopWorld

A procedural top-down roguelike for the browser. It aims to be as deep as Caves of Qud while staying as simple to pick up as a top-down roguelite.

## The world

Each run generates a continent with a capital and five other cities.

- **Under the cities** are sewers and catacombs.
- **Out in the wilds** are tunnels, tombs and caves.
- **At the bottom of the Great Cave** waits the Axolotl King.

Every world also generates its own history, and its rulers, tombs, relics and lore come from it.

## Systems

- **Slop and mutations:** sludge, slimes and cultists raise your Slop. At each 20% you choose one of three mutations.
- **Factions and reputation:** townsfolk of each city, the Crown, the Restless Dead, the Gutter Kin, Deep Goblins, the Slop Cult, beasts and bandits.
- **Talking:** you can chat with people, share a potion with them in the "slop ritual", trade at shops, and take quests. Some quests send you to rescue someone, who then follows you home.
- **Generated history:** gravestones, statues, books and rumours (written with Tracery) all point to real tombs and relics.
- **Items:** potions and scrolls are unidentified until you learn them. You also pick a skill at each level-up and can craft a few items.
- **Survival:** creatures act at different speeds, status effects run on their own timers, and you need to eat.

## Run it

```bash
npm install
npm run dev        # http://127.0.0.1:5317/?seed=42
```

| command | what it does |
|---|---|
| `npm run check` | type-check |
| `npm run sim` | headless test suite (deterministic world generation, every game system, save migrations, bot run) |
| `npm run balance` | duel matrix plus dungeon economy and progression report |
| `npm run build` | static build into `dist/` |

**In-browser autoplayer** for play-testing. Run this in the dev console:

```js
(await import('/tools/autoplay.ts')).install(game)
```

## Controls

| key | action |
|---|---|
| arrows / WASD / hjklyubn / numpad | move; bumping an enemy attacks it |
| Shift + direction | attack anyone |
| `c` + direction | talk |
| `i` | inventory |
| `g` | pick up |
| `>` `<` | stairs |
| `.` | wait |
| `f` | fire a mutation ability |
| `x` | craft |
| `q` | journal and quests |
| `v` | reputation |
| `m` | world map |
| `t` | switch between sprites and letter symbols |
| `?` | help |
| `Shift+C` | credits (or `c` from the help screen) |

## Docs in this repo

- `CONTRACT*.md`: build contracts for each phase.
- `PLAN-QUD-LAYER.md`: the plan for the Qud-depth layers.
- `ROADMAP.md`: what comes next.
- `LAB.md`: the build log from the lab stage.

## Credits and licences

- **Art:** DawnLike 16x16 Universal Rogue-like Tileset v1.81 by **DragonDePlatino**, palette by **DawnBringer**. Licensed CC-BY 4.0. Full details are in [`public/assets/CREDITS.md`](public/assets/CREDITS.md).
- **Libraries:** [rot.js](https://github.com/ondras/rot.js) (BSD-3-Clause) and [tracery-grammar](https://github.com/v21/tracery) (ISC).
- **Programmed by** Claude Code. **Driven by** Thomas Hogan. **Initiated under** Kitworth.Studio.

## Creation notes

SlopWorld went from a one-paragraph pitch to v0.7.1 on December 22–23, 2026.

- **How it was built:** a coordinator wrote a contract for each phase, and agent teams built them.
- **The phases, in order:**
  1. a minimal playable core, then a polish pass
  2. speed-based turns and status effects
  3. factions and reputation
  4. generated history and lore
  5. talking, shops and quests
  6. unidentified items, skills and crafting
- **Borrowed, not reinvented:** the art (DawnLike) and the engine pieces (rot.js, Tracery) come from open projects.
- **Testing:** each phase was checked by a headless test suite, a balance harness and an in-browser autoplayer. After the autoplayer's final pass, it was played by hand.

It is the first game made in the MasterSys workspace.
