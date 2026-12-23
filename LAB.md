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
- **Next:** Phase 5, unidentified items, skills and light crafting (see `PLAN-QUD-LAYER.md`), or a balance and content pass.
