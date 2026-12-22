# SlopWorld — Qud-depth layer plan (draft, 2026-12-23)

Goal: Caves of Qud–style depth (systems that interact and a world with a history) while keeping play simple: bump, a few keys, one choice at a time.
Rule: each phase ships playable, with `npm run sim` extended to check it. Borrow proven designs (Qud, DCSS, Brogue); write only SlopWorld-specific content.

## Phase 0 — Foundations (small, unlocks everything)
- **Speed scheduler:** rot.js `Scheduler.Speed`, replacing the plain monster loop. Creatures get a speed stat (bats fast, zombies slow).
- **Effects system:** generalise poison into `effects[] {id, turns, magnitude}` with hooks on tick, on hit and on move. These effects get added: poisoned, bleeding, slowed, hasted, confused, glowing.
- **Entity parts (Qud's "parts" pattern, light version):** optional data blocks on entities (`faction`, `mutations`, `dialogue`, `lore`), with no full ECS.
- **Save v2:** a version field, a migration from v1, and smaller tile storage.

## Phase 1 — Slop mutations (the hook: the name is the mechanic)
- **Corruption meter:** sludge, slime hits and glowing mushrooms add *Slop*. Each threshold offers a pick of 1 from 3 mutations, Qud-style.
- **About 12 mutations, data-driven:**
  - Physical: Ooze Skin (+def, slow), Extra Arm (shield + weapon), Gills (walk cave water), Acid Spit (ranged), Night Eyes (+FOV underground), Regrowth.
  - Mental: Rat Speech (rats neutral), Bone Sense (see undead through walls), Dread (adjacent foes flee).
  - Defects: Brittle, Stench (townsfolk avoid you), Hunger.
- **Visible effects:** mutations show on the sprite as a tint, or as an icon on the sidebar.
- **Purity route:** the priests in cities can cleanse Slop for gold, which reduces your mutations. This is a real trade-off.

## Phase 2 — Factions & reputation
- **Factions:**
  - Each city's townsfolk (one per city)
  - the Crown, held by the capital's guards
  - the Restless Dead (catacombs and tombs)
  - Gutter Kin (rats and slimes)
  - Deep Goblins (tunnels)
  - the Slop Cult (found in the sewers, it loves mutants)
  - Beasts
- **Reputation** runs from -100 to +100 per faction, and hostility is derived from it (no fixed `hostile` flag). Killing faction members lowers it; quests and gifts raise it. Rat Speech and Slop level change it too.
- **Consequences:** guards attack anyone wanted by the Crown, and at high Gutter Kin reputation sewer creatures stay neutral. The Slop Cult welcomes heavy mutants, while the cities shun them.
- **Borrow:** Qud's reputation thresholds (Hated, Disliked, Neutral, Favored, Revered). Its "water ritual" becomes a **slop ritual**: share a potion to gain reputation, or learn a secret.

## Phase 3 — Generated history and lore (the Qud "Sultan" idea, scaled down)
- **History per continent:** at world generation, build a short timeline of 4–8 rulers with events such as a founding, a war, a plague of slop, or a betrayal. Each ruler belongs to a city and is buried in a named tomb (the tomb names already point the right way: "Tomb of King Hamund").
- **Text grammar:** use **Tracery** (Apache-2.0 JS) for inscriptions, books, gravestones and NPC rumours. Every line is built from the generated history.
- **Pay-off:** rumours point to real sites. A tomb's bottom level holds that king's relic, a named artifact with an effect taken from their history. Collecting lore fills in a journal (`j`).

## Phase 4 — Talk & quests
- **Dialogue:** small trees in data (greet / rumour / trade / quest), with options gated by reputation and mutations.
- **Quest templates:**
  - clear the sewer nest for this city
  - recover King X's relic
  - escort or rescue someone from a tunnel
  - bring a cure for slop sickness
- Rewards are reputation, gold and items.
- **Shops:** merchants buy and sell, and prices depend on reputation.

## Phase 5 — Unknown items & skills
- **Unidentified items:** potion colours and scroll names are shuffled per seed (borrowed from Brogue/DCSS). You learn them by using them or through lore.
- **Skill picks:** level-ups offer a choice of 1 from 3 skills (Cleave, Dodge, Lockpick, Swim, Herbalism, Tomb-lore) instead of flat stat gains.
- **Light crafting:** combine slop with a potion to make a mutagen.

## How it runs (same team pattern as the MPG)
- **Contract first:** a `CONTRACT-v2` adds new IDs and data formats (factions, mutation and history schemas).
- **Game agent:** one per phase. Phases 0 and 1 go together; after that, one phase per run.
- **Art agent:** only when new sprites are needed (mutation icons, NPC variants, relics). It reuses DawnLike or uses tints.
- **Coordinator:** play-tests each phase and adds simulation checks: effects, reputation logic, history consistency (every ruler's tomb exists), and quests that can actually be finished.

## Suggested order
0+1 together: the foundation plus the signature mechanic, giving the most "this is SlopWorld" for the cost. Then 2 → 3 → 4 → 5.
