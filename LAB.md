---
id: slopworld
title: SlopWorld — procedural open-world roguelite
state: lab
created: 2026-12-23
expires: 2027-03-23
tests: Shortest path from idea to minimal playable game using rot.js + open-licensed sprites and parallel art/game agents
hypothesis: A TS+Vite+rot.js browser roguelite with CC0/CC-BY tiles can reach a playable overworld (several cities, wilds, mountains) with sewers/catacombs, tombs/tunnels and caves in one session
on_expiry: decide
---

# SlopWorld — procedural open-world roguelite

This lab is disposable: it may be deleted with no loss beyond what has been promoted.
Nothing here may be cited as authority by a project. Findings leave only through the `promote` workflow.

## What it tests

Shortest path from idea to minimal playable game using rot.js + open-licensed sprites and parallel art/game agents

## Hypothesis

A TS+Vite+rot.js browser roguelite with CC0/CC-BY tiles can reach a playable overworld (several cities, wilds, mountains) with sewers/catacombs, tombs/tunnels and caves in one session

## Findings

None yet.

- **2026-12-23 (v0.1 MPG reached, one session):** Contract-first build: `CONTRACT.md` (100 shared IDs + sprites.json format) → parallel Art agent (DawnLike 16×16, CC-BY 4.0, all 100 IDs, contact-sheet verified) + Game agent (TS/Vite/rot.js; 200×140 continent, capital + 5 cities, sewers/catacombs/tombs/tunnels/caves ×3 depths, FOV, bump combat, XP, items, minimap, death→new seed). `npm run sim` passes on 3 seeds + 2000-turn bot. Coordinator play-tested in browser: overworld, world map, sewer, cave, combat OK; fixed cobble sprite. Run: `npm run dev` → http://127.0.0.1:5317/?seed=42.
- **2026-12-23 (v0.2 polish):** corpses/bones/blood decals + hit flash, generated names for wild dungeons ("Tomb of King Hamund", "Mossholt Mine"), sewer sludge poisons (green potion cures, shown in sidebar), autosave to localStorage (world regenerates from seed; only changed map state saved, ~0.5 MB) — no seed in URL resumes the run, death clears it. Sim adds a save/load round-trip check; check/sim/build pass; browser-verified.
- **2026-12-23 (v0.3 Qud layer, Phase 0+1, per `CONTRACT-v2.md`):** rot.js Speed scheduler (bat 2.0×, zombie 0.6× measured), data-driven EFFECTS table (poisoned, bleeding, slowed, hasted, confused, glowing), entity parts fields, save v2 (palette+base64, ~55–75 KB vs 526 KB, v1 migrates). Slop meter + 12 data-driven mutations with 1-of-3 picks at 20/40/60/80/100 (DEAL offers from 40), acid spit `f`, tinted player sprite, priest cleanse. Browser-verified: sludge → slop → two picks → acid spit hits + bleeds + cooldown. Fixed: DEAL label overlap, boot messages piling up in saves.
- **v0.4 (Phase 2, factions & reputation):**
  - Built from `CONTRACT-v3.md`. There are 8 faction types and 11 factions in play, including one per city. Hostility now comes from reputation, and the fixed `hostile` flag is gone.
  - Slop changes standing: Rat speech calms the Gutter Kin, slop raises the Cult's opinion, and cities shun you.
  - Attacking someone provokes their group. If the Crown's rep drops below 0, the player is Wanted.
  - `c` chat leads to the slop ritual, which raises reputation and reveals an entrance (or adds slop with the Cult).
  - New sewer cultists. The `v` key opens a reputation overlay, and the sidebar shows the top factions met.
  - Save v3, with a migration chain from v1 and v2.
  - The sim passes all 9 Phase 2 checks. In the browser, chat → ritual → Favored and the whispered entrance worked, with no console errors.
  - Coordinator tuning:
    - Cities shun at −10 when slop is 60 (wary) and −30 at 80 (hunted).
    - Priests never turn hostile from reputation alone, so cleansing stays reachable.
    - Tier-change messages appear only for factions the player has met.
  - Shift+direction makes a deliberate attack that hits anyone, peaceful or not. Bumping into a peaceful creature still swaps places, and swinging at an empty square costs no turn. The sim check P2-5b covers it.
- **v0.5 (Phase 3, history & lore):**
  - Built from `CONTRACT-v4.md`. `src/history.ts` generates rulers, events, deaths and tombs on its own RNG stream. The seed-42 overworld hash `7e929f514c1c` is unchanged, and tombs are renamed after their rulers.
  - `tracery-grammar` (ISC) is seeded via `setRng`, and the text comes from 4 sources:
    - gravestones and statues (read by bumping them)
    - books
    - 50% of townsfolk chats are rumours that give the real direction to a tomb
  - Each ruler has a relic on depth 3 of their tomb, with powers taken from their history. The journal is on `q` (the agent had taken `j`; the coordinator moved it back so `j` stays vi-down), and the sidebar shows a lore count.
  - Save v4.
  - Sim: 223 texts, 0 bad, and all 10 checks pass.
  - Coordinator fixes: the journal key, and the message log now word-wraps (long lore lines were being cut off).
  - **Gaps:**
    - v0.4 places only 3 tombs, so there are 3 rulers per world rather than 4–8. Adding tombs would change the layout.
    - The journal isn't paged.
    - The bot never reads lore.
- **v0.6 (Phase 4, talk, shops & quests):**
  - Built from `CONTRACT-v5.md`, with the logic in `src/talk.ts`.
  - **Dialogue:** a data-driven lettered menu, opened by `c` or by bumping a merchant, priest or quest-giver. Options are gated by rep: Disliked towns only say Bye, and Hated towns turn hostile. Town factions now go hostile only at Hated.
  - **Shops:** stock is deterministic and restocks every 500 turns. Rep discounts are 0.85× at Favored and 0.7× at Revered. Tab switches between buy and sell.
  - **Quests:** one quest-giver per city, marked `!` or `?`. There are 4 templates:
    - clear the sewer nest
    - recover a relic (hand it over, or keep it)
    - rescue a lost person, who follows you across maps
    - bring 2 green potions as a cure
  - A Quests tab in the journal, and save v5.
  - All 10 sim checks pass, and the world hash is unchanged.
  - Browser: took a quest from Gytha in Oldcastle; the sidebar showed `► Clear nest 0/7` and the entrance was revealed. Bought a sword for 60 gold, and the sell tab marks equipped items.
  - **Gaps:**
    - Duplicate shop stock lists as separate rows.
    - Followers don't fight.
    - A follower killed by poison counts as the player's kill.
- **v0.6.1 (balance pass):**
  - New `npm run balance` (`tools/balance.ts`) runs 400 duels per matchup through the real `attack()` and `gainXp()`. It also reports XP, gold and potions per theme and depth, and the level a full clear of each dungeon reaches.
  - **Targets:**
    - Depth d is designed for player level about 2d−1.
    - At the designed level, ordinary monsters cost 5–30% HP and elites (ghoul, wraith, troll, bandit) cost 30–60%.
    - Clearing one full dungeon is worth about +3 levels; clearing every theme reaches about level 8.
    - The boss is the final fight: a level-7 player without potions wins under half the time.
  - **Baseline problems found:**
    - Depth-2 elites were nearly unbeatable (ghoul 4%, wraith 1%, troll 0% win at L1), but by L5 with an axe and chain, everything except the boss was trivial.
    - Leveling was too fast: clearing every theme reached level 9.
    - The boss was too easy: 100% win at L7 for 49% HP.
  - **Changes:**
    - Per-depth monster scaling raised: HP and XP +35%/depth (was 25), attack +25%/depth (was 15).
    - Level-up gives +5 HP (was 6) and +1 def every 3rd level (was every 2nd).
    - XP to next level is now 20L+6L² (was 15L+5L²).
    - Monster stats:
      - ghoul atk 5
      - wraith 18 HP, atk 6
      - cave troll 30 HP, atk 7
      - bandit atk 4
      - Axolotl King 100 HP, atk 11
  - **After the changes:**
    - At the designed level, elites cost 29–39% HP (L3 at depth 2) and 25–57% (L5 at depth 3), and ordinary monsters cost 2–17%.
    - Clearing every theme reaches level 8.
    - The boss at L7 without potions: 38% win, 86% HP lost.
  - Sim and build pass. The world hash is unchanged.
- **v0.7 (Phase 5: unknown items, skills, crafting):**
  - Built from `CONTRACT-v6.md`.
  - **Potions:** 6 new kinds (haste, slop, purity, confusion, poison, might). Their colours are shuffled per seed; red and green stay known.
  - **Scrolls:** 4 new kinds (teleport, identify, fire, lore) with nonsense labels.
  - **Identifying:** a kind is identified by using it, by a scroll, or by Herbalism or Tomb-lore. Every name goes through `itemName`.
  - **Skills:** a pick of 1 from 3 at each level-up, from 8 skills (Cleave, Dodge, Lockpick, Swim, Herbalism, Tomb-lore, Toughness, Weapon training). They stack on top of the v0.6.1 stat gains.
  - **Crafting (`x`):** `g` on sludge gives a slop jar, and cultists drop jars 30% of the time. Recipes: Mutagen (instant mutation pick), Salve, Slop lantern.
  - **Save:** save v6.
  - **Checks:** the sim passes all 10 checks. The world hash is unchanged. The L5 balance lines without skills are identical to v0.6.1.
  - **Coordinator fixes:**
    - Raised the loot weight for red potions from 5 to 7 and for gold from 6 to 8. The 10 new LOOT entries had cut red potions per level from 1.3 to 0.9 and gold by about a third.
    - Shops now stock haste, purity, teleport and identify, which appear once identified.
    - Shortened the crafting title, which overflowed its panel.
  - **Browser:** an ochre potion identified as haste, then ration + green potion made a salve.
  - **Gaps:**
    - Mutagen uses the first potion in the pack.
    - Merchants won't touch unknown items.
- **v0.7.1 (final play pass for this stage):**
  - **Tooling:** new `tools/autoplay.ts`, an in-browser autoplayer that drives the real game.
    - It fights, loots, rests, eats, equips better gear and heals at 40% HP.
    - Loading it: `(await import('/tools/autoplay.ts')).install(game)`.
  - **Runs:** I played full campaigns (sewer → tunnel → catacomb → tomb → Great Cave) on several seeds, plus many sewer-only runs.
  - **Findings and fixes:**
    1. **First quest too hard:** the first job offered was "recover a relic" (depth-3 tomb) at level 1. A city's first job is now clear_nest or cure.
    2. **Slop too fast:** slop went 0 → 100% inside sewer depth 1, so all 5 mutations came before level 2. Changes:
       - Sludge is now 1 slop at a 15% chance per turn (was 3 every turn).
       - Slimy hits add slop 30% of the time; slime and ooze add 1 (was 2) and cultists add 2 (was 3).
       - Result: a full sewer now leaves the player at 23–87% slop (median about 62), depending on how much they fight slimes.
    3. **Kill drops stacked:** non-gold kill drops came in stacks of 2–8 (6 chain mails, 5 potions from a slime). This bug dates back to v0.1. Only gold stacks now.
    4. **Disliked lockout:** at Disliked (for example from slop 80) the town offered only Bye. That meant no quest turn-in and, worse, no priest cleanse. Turn-in, hand-over, keep and cleanse are now available whatever the tier.
    5. **Blocking talkers:** merchants, priests and quest-givers blocked lanes, because bumping them talks. A second bump on the same person now swaps places.
    6. **Resting was free:** potions piled up (9 unused at the boss). Added a hunger clock:
       - Hungry after 1,500 turns without food: no natural healing.
       - Starving after 2,500: lose 1 HP every 20 turns.
       - Rations reset it. You start with 2.
       - The sidebar shows the state, and the help screen explains it.
       - Old saves load as fed.
  - **Campaign results:**
    - The boss was slain at L7–8 around turn 8,000–11,000.
    - Level curve: sewer about L4, tunnel L5–6, catacomb/tomb L6–7, Great Cave L8.
    - Gold builds up unspent (about 250–350 by the end).
  - **Checks:** sim has 3 new checks (hunger, second bump swaps, first job is easy). Sim and build pass, and the world hash is unchanged.
  - **Still open:**
    - The same lore book can spawn several times on one level.
    - Gold has no late-game use.
    - The sim's random bot now dies more often, because the drop fix removed free potion stacks.
- **Next:** see `ROADMAP.md`.
