# SlopWorld — CONTRACT v6: Phase 5, Unknown Items, Skills & Light Crafting

This contract builds on v0.6.1 (HEAD 33e569c), and the ownership rules from CONTRACT.md still apply.

The coordinator has already mapped these sprites:
- the potion appearances `pot_amber`, `pot_cobalt`, `pot_sky`, `pot_black`, `pot_ochre` and `pot_pearl`
- `slop_jar`, `mutagen`, `salve` and `slop_lantern`

Unknown scrolls reuse the `scroll` sprite.

## 1. Unidentified items (Brogue/DCSS style)

**Potions.** Each potion has a fixed id, and the appearance shown in brackets is what the player sees before identifying it.

| id | effect | appearance |
|---|---|---|
| `potion_red` | heal 20 (existing) | always "crimson potion", **known from the start** |
| `potion_green` | heal 8 and cure poison (existing) | always "murky green potion", **known from the start** |
| `potion_haste` | `hasted` 20 turns | shuffled |
| `potion_slop` | +15 slop | shuffled |
| `potion_purity` | −15 slop (never drops below the last threshold reached, so it can't undo a mutation) | shuffled |
| `potion_confusion` | `confused` 10 turns | shuffled |
| `potion_poison` | `poisoned` 8 turns, 2 damage each | shuffled |
| `potion_might` | +1 atk permanently (`player.atk`) | shuffled |

- **Shuffled appearances:** the 6 shuffled potions are spread across the 6 `pot_*` colours (amber, cobalt, sky, black, ochre, pearl). The shuffle is deterministic, from `hashSeed(seed, 'ident')`.
- **Display:** the renderer draws an unknown potion with its appearance sprite.
- **Fixed names:** the crimson and murky green potions keep their current display names ("red potion" and "green potion"), so quests and shops are unchanged.

**Scrolls.** Each scroll has an id and an effect, and its label is the name it shows until identified.

| id | effect | label |
|---|---|---|
| `scroll` | mapping (existing) | shuffled |
| `scroll_teleport` | move to a random reachable floor tile on this level | shuffled |
| `scroll_identify` | identify one unknown kind; if more than one is unknown, use `pendingChoice` to pick it | shuffled |
| `scroll_fire` | every visible hostile takes `level + 4` damage, which counts as your kill | shuffled |
| `scroll_lore` | learn one unknown history fact (`lore` key) about a random ruler | shuffled |

- **Labels:** each label is two nonsense words, such as "scroll labelled XOTH VURM", built from syllables with the same `ident` stream.

**Identifying and naming**
- **Identifying:** a kind becomes known when it is used, when it is identified by a scroll, or when a skill identifies it (§2). Known kinds are stored in `game.known: Set<string>` and saved.
- **Logging:** identifying an item logs "It was a potion of haste!".
- **Unknown names:** an unknown item shows as "amber potion" or "scroll labelled XOTH VURM".
- **Known names:** a known item shows as "potion of haste (amber)".
- **One naming function:** all names go through `game.itemName(id)`. Use it everywhere an item name is shown: the inventory, pickup messages, shop rows and the floor.

**Where they appear**
- **Loot:** the new potions and scrolls are added to `LOOT`, and their weights are given to the agent.
- **Shops:** shops sell only known kinds plus red and green potions. Merchants won't buy unknown items ("I don't trade in mysteries."), and no price is shown for them.

## 2. Skills (`SKILLS` table in data, Mods computed live like mutations)

On every level-up from level 2, a `pendingChoice` of kind `'skill'` offers **1 of 3** skills. The 3 are chosen from the skills not yet at max rank, deterministically by `hashSeed(seed, 'skill', level)`.

**Stat gains stay as tuned in v0.6.1.** Skills are added on top of them. The v0.6.1 balance pass relies on those flat gains, so don't remove them.

| id | name | ranks | effect per rank |
|---|---|---|---|
| `cleave` | Cleave | 1 | after a kill, one free attack on another adjacent hostile |
| `dodge` | Dodge | 2 | 10% chance to avoid a melee hit (20% at rank 2) |
| `lockpick` | Lockpick | 1 | chests give double gold and one extra `LOOT` roll |
| `swim` | Swim | 1 | can walk in deep water (same mod as the gills mutation) |
| `herbalism` | Herbalism | 1 | potions are identified when picked up; healing potions heal +50% |
| `tomblore` | Tomb-lore | 1 | +2 damage against the Restless Dead; scrolls are identified when picked up |
| `tough` | Toughness | 3 | +8 max HP |
| `weapons` | Weapon training | 3 | +1 atk |

- **Taken skills** are listed in the sidebar under the mutations, for example `Dodge II, Swim`. They are also saved.
- **Balance harness:** in `tools/balance.ts`, add one profile line, "L5 axe+chain +weapons2 +tough1", so you can see the effect. Do not retune anything.

## 3. Light crafting (key `x`)

**Gathering**
- **Slop jars:** press `g` on a `sewer_sludge` tile with nothing on the floor there. This bottles the sludge into a `slop_jar` (kind `misc`), and the tile becomes sewer floor. Log "You scoop the sludge into a jar. It is warm."
- **Cultists:** each cultist has a 30% chance to drop a `slop_jar`.

**Recipes** (`RECIPES` table in data)

| recipe | needs | makes |
|---|---|---|
| **Mutagen** | any potion + slop_jar | `mutagen` (kind potion): drinking it gives +10 slop **and** opens a mutation pick right away (3 offers, the same as reaching a threshold) |
| **Salve** | food + potion_green | `salve` (kind potion): heal 12, cures bleeding and poisoned |
| **Slop lantern** | torch + slop_jar | `slop_lantern` (kind torch): `torchTurns` 800 and `glowing` while lit; using it lights it |

- **Using a known potion** in the Mutagen recipe identifies nothing new. An unknown potion is consumed without being identified.
- **The overlay:** `x` opens a crafting overlay that lists every recipe. Recipes the player can make are lettered and the rest are greyed out. Pressing a letter crafts the recipe, which takes 1 turn and logs a message.

## 4. Save v6

- **Adds:** `known` (a list of ids) and `skills` (a map from id to rank).
- **Not saved:** appearances and labels are regenerated from the seed.
- **Migrating a v5 save:** start with `known` = red and green potions only, and `skills` = {}. If the save's level is above 1, do not offer catch-up skill picks.
- **Migration chain:** v1 → v6 must still work.

## 5. Interface

- **Inventory:** shows names from `itemName`, and the sprite of an unknown potion is its appearance.
- **Help screen:** add `x` Craft and a line on skills.
- **Sidebar:** shows the skills line from §2.

## 6. Sim checks (all must print and pass)

1. **Appearances:** they are deterministic for the same seed and differ across seeds. The 6 shuffled potions use 6 distinct colours, and all scroll labels are unique. Red and green are known at the start.
2. **Learning by use:** drinking an unknown potion identifies it, and the name changes from "amber potion" to "potion of X (amber)". Every potion's effect applies: haste, slop ±, confusion, poison and might each work. Purity can't drop slop below the last threshold reached.
3. **Scrolls:** teleport moves you to a walkable tile, identify identifies something (with a choice when 2 or more kinds are unknown), fire damages visible hostiles and gives kill credit, and lore adds a lore key.
4. **Shops:** they don't list or buy unknown kinds. Once a kind is identified it can be sold.
5. **Skills:** the level-2 pick offers 3 skills that aren't at max rank.
   - Toughness adds 8 max HP, and taking all 3 ranks removes it from future offers.
   - Dodge 2 gives about 20% dodges in 1,000 monster attacks.
   - Cleave gets its free attack.
   - Herbalism identifies a potion when it's picked up.
   - Swim makes water walkable.
6. **Lockpick:** across 50 chests, Lockpick gives roughly twice the gold and an extra item.
7. **Crafting:**
   - `g` on sludge gives a jar and turns the tile into floor.
   - Mutagen opens a mutation pick and adds +10 slop.
   - Salve cures poison and bleeding.
   - The lantern gives 800 torch turns and the glowing effect.
   - An unmakeable recipe is refused.
8. **Save:** the v6 round trip keeps `known`, `skills` and a crafted item. Migrations from v5 and v1 work.
9. **No layout drift:** P3-8's world hash still matches. `npm run balance` runs, and its L5 numbers without skills are unchanged from v0.6.1, within ±3 points.
10. **Bot:** the bot run completes. Picking the first skill offer automatically is fine.

## 7. Out of scope

New monsters, new art beyond the sprites already mapped, throwing, cursed equipment, and multiple continents.
