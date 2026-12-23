# SlopWorld — CONTRACT v5: Phase 4, Talk, Shops & Quests

This builds on v0.5 (HEAD 4a8faf7), and the ownership rules from CONTRACT.md still apply. No new art is needed: quest markers are drawn as text.

The goal is to give cities a reason to come back to: people you can talk to, merchants who trade, and jobs that send you into the dungeons the world already has.

## 1. Dialogue (data table `DIALOGUE` in a new file, `src/talk.ts`)

- **Opening a conversation:** use `c` plus a direction, as now. Bumping into a peaceful **merchant, priest or quest-giver** also opens it. Bumping ordinary townsfolk still swaps places with them.
  - Opening a conversation sets `pendingChoice` to `{kind:'talk', uid, options}`. The overlay shows the speaker's line on top and lettered options below it (a, b, c…).
  - The conversation takes no game time.
- **Options** come from data. Each option has `{ label, when?(game, e), run(game, e) }`.
  - Choosing an option either runs it and closes the conversation, or opens a sub-overlay (for trading).
  - `Bye` is always the last option, and Esc does the same thing.

| role | options (each shown only when its `when` condition is true) |
|---|---|
| any talker | **Rumour** (the existing Phase 3 rumour; also adds lore), **Share a potion** (the existing ritual, when it can be done), **Bye** |
| merchant | **Trade** (§2) |
| priest | **Cleanse** (the existing rite, moved here; bumping no longer triggers it directly) |
| quest-giver | **Work?** (offer, §3), **About the job** (progress text), **Turn in** (when complete) |
| any, if the player has `rat_speech` | rats can be talked to: they give a rumour about the nearest sewer entrance |
| cultist at Favored or above | **Join the rite**: +10 slop and +5 cult rep, once per cultist |

- **Gates:**
  - If the speaker's faction is **Disliked**, the menu is only `Bye`, and the speaker says "Get away from me, mutant." or "We don't serve your kind." (chosen from data).
  - If it is **Hated**, the speaker is hostile, so no conversation is possible.

## 2. Shops

- **Prices:** `ItemDef` gets a `price` for every buyable item. For example: potions 30 and 15, scroll 40, food 8, torch 10, dagger 20, sword 60, axe 80, leather 30, chain 120, shield 40, book 25. Relics, gold and keys cannot be traded.
- **Stock:** each merchant has 4–7 entries, generated deterministically from `hashSeed(worldSeed, 'shop', merchant uid)`. A capital merchant's stock includes one of chain mail, sword or axe.
  - Bought items are removed from the stock.
  - Each merchant restocks to its generated list every 500 turns.
- **Rep multiplier** on the buy price, by the merchant's town tier:
  - Disliked: no trade
  - Neutral: ×1.0
  - Favored: ×0.85
  - Revered: ×0.7
- **Selling:** the merchant pays floor(price × 0.4), or × 0.5 at Favored and above. Equipped items cannot be sold.
- **Trade overlay:**
  - Tab switches between Buy and Sell.
  - Press a letter to buy or sell 1 of that item.
  - Each row shows its price, and the player's gold is shown at the top. A row the player can't afford is shown greyed out.
  - Esc returns to the conversation menu.
  - Trading costs no game time.

## 3. Quests

**Quest-givers**
- One `townsfolk` per city is the quest-giver. Choose them deterministically, nearest to the city centre, and give them the entity flag `giver: true`.
- Draw a marker above the giver's tile:
  - a yellow `!` when the giver has a quest to offer
  - a green `?` when the player's quest from this giver is ready to turn in
- **Offers:** each giver offers **one quest at a time**. The quest comes from a deterministic sequence, `hashSeed(seed, 'quest', city, n)`, where n is the number of quests completed for that city. The player can have at most 3 quests active.
- **Accepting:** the target entrance is marked `seen`, so it shows on the map. The quest is logged with the entrance name and its compass direction.

**Templates (data table `QUESTS`)**

| id | goal | progress | turn in |
|---|---|---|---|
| `clear_nest` | "Clear the nest in the Sewers of <City>": kill N (5–8) Gutter Kin on any level of that city's sewer (`sewer_<city>_*`) | kills counted | talk to the giver |
| `recover_relic` | "Recover <Ruler>'s <noun> from <tomb>": pick a ruler whose relic the player hasn't found | the relic is in the inventory | Turn in offers two choices. **a) Hand it over:** the relic is removed; large reward and town +20. **b) Keep it:** the quest fails; town −10; the player keeps the relic. |
| `rescue` | "Find <Name>, lost in <entrance>": put a named `townsfolk` (with `lost: true`, faction = that town) on depth 2 of a catacomb, tunnel or cave | reaching the lost person makes them **follow** (§4) | the follower is inside the giver's city rect; the giver thanks the player and the follower is removed |
| `cure` | "Bring a cure for the slop sickness": deliver 2 green potions | the potions are in the inventory | the potions are removed |

**Rewards** (data per template)
- gold: clear_nest 60–100, relic 200, rescue 120, cure 50
- town rep +15 (relic +20) and crown +5
- 30% chance of an item from the shop table

**Log messages:** each step logs a message, such as "Quest complete: return to Oswin in Dunmoor."

**Failing:** a quest fails if a lost person dies, or if the player kills the giver. Failing costs town rep −10.

## 4. Followers

- An entity with `follower: true` moves towards the player whenever it is more than 1 tile away. It uses the existing A* pathing, and acts on its normal scheduler turn.
- Monsters may attack followers. To keep the code simple, any hostile creature adjacent to a follower and not adjacent to the player attacks the follower.
- **Changing maps:** when the player changes map by stairs, an entrance or leaving a dungeon, a follower within 3 tiles comes along. It is placed on a free tile next to the player on the new map.
- **Display:** followers show in the sidebar as `Following: <Name> (hp)`.

## 5. Interface

- **Journal (`q`):** Tab switches between **Lore** (the existing page) and **Quests**. The Quests page lists active quests (goal, progress like `kills 3/6`, and the target with its direction) and completed or failed quests (greyed out).
- **Sidebar:** one line per active quest, shortened, for example `► Clear nest 3/6`.
- **Help:** update the descriptions of `c`, bump-to-talk, trade and the Quests tab.

## 6. Save v5

- Adds `quests` (active, completed and failed, each with its template, params and progress) and `questCounts` (per city).
- Merchant stock is not saved directly; instead, `shopState` stores, per merchant uid, the items bought since the last restock and the turn of the last restock.
- Entity flags `giver`, `lost` and `follower` are saved.
- **Migration:** v4 saves load with empty quests. The full chain v1 → v5 must work, and when an older save loads, givers are chosen again.

## 7. Sim checks (all must print and pass)

1. **Dialogue gating:** at the default rep, a merchant offers Trade, a priest offers Cleanse and a giver offers Work. At Disliked the menu is only Bye. At Hated the speaker is hostile.
2. **Shop prices:** for the same item, buying costs ×1.0 at Neutral, ×0.85 at Favored and ×0.7 at Revered. Buying takes off the right gold and adds the item; selling adds the right gold. Equipped items can't be sold, and Disliked merchants won't trade.
3. **Stock:** stock is deterministic for the same seed and merchant. A bought item disappears from the stock and comes back after 500 turns.
4. **clear_nest:** accept → kill N gutter in that city's sewer (kills elsewhere don't count) → turn in. Gold and rep go up, and the next offer from that giver is a new quest.
5. **recover_relic:** both endings work. Hand it over: the relic is removed, with gold +200 and town +20. Keep it: the relic stays, the quest fails and town −10.
6. **rescue:** the lost person is on depth 2 of the target. They become a follower when the player reaches them. They follow up the stairs and out to the overworld, then into the city, and turning in completes the quest. A second run where the lost person dies fails the quest.
7. **cure:** 2 green potions are removed and the reward is paid.
8. **Limits:** a 4th quest can't be accepted. The giver marker state (`!`, `?`, none) is correct across the quest lifecycle.
9. **Save:** the v5 round trip keeps an active quest mid-progress, a follower, and shop purchases. Migrations from v4 and v1 work.
10. **Bot:** the bot run completes. Let the bot accept a quest when it is next to a giver, if that's easy to add. Otherwise print "bot: quests n/a".

## 8. Out of scope

New art, multiple continents, crafting and identification (Phase 5), and a full dialogue editor.
