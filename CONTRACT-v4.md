# SlopWorld — CONTRACT v4: Phase 3, Generated History & Lore

Builds on v0.4 (HEAD dad25ef). The ownership rules from CONTRACT.md still apply.

The coordinator has already mapped two new sprites:
- `book` (DawnLike Book.png)
- `relic_amulet` (Amulet.png)

The idea, scaled down from Qud's "Sultans": each world has a short, generated history. Every piece of lore text is built from that history and points at a real place. The reward at the end is a relic you can hold.

## 1. History (new file `src/history.ts`, no DOM)

`generateHistory(seed, continent): History` runs once per continent at world generation.

- **Separate random stream:** it uses its own seed stream, `hashSeed(seed, 'history', continentId)`. The world layout, entrance positions and creature spawns must stay byte-identical to v0.4. Renaming tombs is the only change allowed (see below).
- **Rulers:** generate 4–8, but no more than the number of `tomb` entrances on the continent. Each ruler has:
  - `id`, `name` and `title` (King/Queen)
  - `epithet` ("the Pale", "the Drowned", "Slopmother"…)
  - `city` (a city index; the first ruler founds the capital)
  - `from` and `to` (years; reigns run in sequence)
  - `events: HistEvent[]` (2–4 each)
  - `death` (a cause)
  - `tomb` (an entrance id)
  - `relic` (an item id)
- **Event types:**
  - `founding` (of their city)
  - `war` (against another city's ruler)
  - `plague` (the slop rose)
  - `betrayal` (by a named person)
  - `pact` (with the Slop Cult or the Restless Dead)
  - `building` (a church, a sewer or a wall)
  - `flood`
- **Death causes:** battle, slop, poison, betrayal, old age, or "vanished".
- **Coherence rules:**
  - A war names a real other ruler, or that ruler's city.
  - A ruler who made a pact with the cult dies of slop or vanishes.
- **Tombs:** each ruler is buried in one tomb entrance, and that entrance is **renamed** `Tomb of <Title> <Name> <Epithet>`. Tombs not used for a ruler keep their names.

## 2. Text (Tracery)

- **Library:** use **`tracery-grammar`** from npm (ISC licence). It must be deterministic: if the package exposes `setRng`, wire it to rot's `RNG.getUniform`. If not, write a tiny `#symbol#` expander yourself instead (about 30 lines, also using rot's RNG). Say in your report which route you took.
- **Grammars:** they live as data in `src/lore.ts`. Expanding a grammar must never leave a `#symbol#` in the output, and the sim checks for this.
- **Where lore shows up** (each piece of text references a ruler and at least one event):

| source | trigger | example |
|---|---|---|
| **Gravestone** (overworld `ow_gravestone` near tombs) | step onto it | "Here lies Osric the Drowned, who broke the walls of Saltmarsh." |
| **Statue** (city `statue`) | bump it | "A statue of Queen Morwen Slopmother, founder of Dunmoor. Someone has scratched 'TRAITOR' on the plinth." |
| **Book** (new item `book`, kind `book`) | use it from the inventory | A 2–3 sentence chronicle passage about one event. The book is kept, not consumed. |
| **Rumour** | `c` chat with townsfolk or a merchant: 50% chance the line is a rumour instead of a greeting | "They say Queen Ysolde's amulet still lies in the Tomb of Queen Ysolde the Pale, far to the south-east." (real direction) |

- **Book spawns:** 1–2 per catacomb and tomb level, plus 1 in each city's church. Each book is assigned a fixed `(ruler, event)` pair at spawn time.
- **Rumour targets:** prefer a ruler whose relic the player hasn't found yet.
- **Text is deterministic per source:** seed each expansion from `hashSeed(worldSeed, sourceKey)`, so reading the same gravestone twice gives the same words.

## 3. Relics

- Each ruler has one unique relic. At world generation, register it as a dynamic `ITEMS[relicId]` entry.
- **Registration happens before a save loads**, because equipment is stored by id. Its name is `<Name>'s <noun>`.
- **Relic kinds:**
  - **weapon:** sword or axe as the base
  - **armor:** chain as the base
  - **shield**
  - **amulet:** a new kind with a new `amulet` slot; it uses the `relic_amulet` sprite
- **Sprites:** `ItemDef` gets an optional `sprite?: string`. The renderer uses it as the sprite id when there is one, so relic weapons can reuse the `sword` sprite and so on. Relic names are drawn in gold, `#ffd060`.
- **Powers come from the ruler's history** (`RELIC_POWERS` table in data; while the relic is equipped, apply them in the same live way mutation stats are computed):

| history | power |
|---|---|
| death by battle, or a war | +2 atk |
| founding or building | +2 def |
| plague, or death by slop | slop gain halved |
| poison or betrayal | immune to `poisoned` |
| pact with the cult | Cult effRep +25 |
| pact with the dead | Restless Dead effRep +40 (they stop attacking at ≥ 0) |
| flood | the gills effect (walk in water) |

  A relic takes its two strongest matches, with base stats on top.
- **Placement:** the relic lies on the **bottom level** (depth 3) of its ruler's tomb.
  - It sits in the farthest room from the stairs, guarded by 2 extra undead.
  - On that level, also put a `chest` next to it holding 20–50 gold.
- **Finding a relic:** picking one up logs "You hold <Name>'s <noun>. <one line of its history>". It also adds a journal entry, and the ruler becomes "met".

## 4. Journal (key `j`)

- An overlay with a list of **known rulers** in reign order. For each ruler it shows their name, years, and the facts discovered so far: event lines, death, tomb name, and the relic (✓ once found).
- **Unknown rulers** appear as "??? (years) ???" so the player can see how many there are.
- **What makes a fact known:** reading any gravestone, statue, book or rumour about it, or finding the relic. Store known facts as keys like `r2:e1`, `r2:death`, `r2:tomb` and `r2:relic`.
- **Help screen:** add `j` Journal.
- **Sidebar:** add one line, `Lore 7/23`, showing facts known out of the total.

## 5. Save v4

- Adds `lore` (the list of known fact keys).
- History, relic definitions and texts are **not** saved; they are regenerated from the seed.
- **Migration:** a v3 save gains `lore: []`. The v1 → v2 → v3 → v4 chain must still work.
- **Renamed tombs:** these come from the regenerated world. Make sure a v3 save loads even though entrance names differ. Names are cosmetic, and ids are unchanged.

## 6. Sim checks (all must print and pass)

1. **Determinism:** history from the same seed run twice is identical (compare JSON). Across 3 seeds there are 4–8 rulers each, and their reigns are in sequence.
2. Every ruler's tomb is a real tomb entrance named after them. Every relic id is in `ITEMS`.
3. **Relic placement:** generate the depth-3 level of ruler 0's tomb. The relic is on the floor there, and extra undead are present.
4. **No leftover symbols:** across 200 generated texts (gravestones, statues, books, rumours) there are no leftover `#…#` and no `undefined`. Print 4 samples, one of each kind.
5. **Rumours point the right way:** for a rumour, the compass direction matches the real direction from the speaker to the tomb.
6. **Powers apply:** equip a relic from a ruler with a battle death and its atk goes up. A relic with the dead pact makes skeletons non-hostile.
7. **Journal:** reading a book adds that fact key, and the fact count goes up.
8. **v0.4 unchanged:** the world layout is unchanged from v0.4 for seed 42. Compare a hash of the overworld tiles with entrance names excluded; the expected hash is `7e929f514c1c`. You may instead show that `generateWorld` is untouched apart from the renaming step.
9. **Save:** the v4 round trip keeps lore and an equipped relic. Migrations from v3 and v1 work.
10. The bot run completes and prints the lore count.

## 7. Out of scope

Dialogue trees, quests and shops belong to Phase 4. No new art beyond the 2 sprites already mapped. There is only one continent, but keep the API per continent.

**Hash recipe for check 8:**
- Take seed 42 and `w.continents[0]`.
- Hash with `sha1(overworld.tiles.join(',') + '#' + entrances.map(e => `${e.id}:${e.theme}:${e.x},${e.y}`).join('|'))`.
- Keep the first 12 hex characters. The expected value is `7e929f514c1c`.
