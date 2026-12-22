# SlopWorld — CONTRACT v3: Phase 2, Factions & Reputation

Builds on v0.3 (commit d2f1f83). The ownership rules from CONTRACT.md still apply. The game agent owns `src/**`, `tools/**` and `index.html`. The coordinator has already added the `cultist` sprite (the priest sprite tinted `#70e050`).

## 1. Factions (data table `FACTIONS` in defs.ts)

| id | name | members | starting rep |
|---|---|---|---|
| `town:<i>` | `<City name> folk` | townsfolk, merchant, priest of city *i* | +10 |
| `crown` | The Crown | guard (any city) | +10 |
| `dead` | Restless Dead | skeleton, zombie, ghoul, wraith | −100 |
| `gutter` | Gutter Kin | rat, giant_rat, slime, green_ooze | −30 |
| `goblins` | Deep Goblins | goblin | −30 |
| `cult` | Slop Cult | cultist (new) | −10 |
| `beasts` | Beasts | bat, spider, wolf, cave_troll | −20 |
| `bandits` | Bandits | bandit | −40 |

- `CreatureDef` gets `faction`. Town NPCs get `town:<index of the city they spawned in>` on the entity at spawn time.
- `axolotl_king` has no faction and is always hostile.
- **Drop the `hostile` field** from both CreatureDef and Entity. Hostility is now derived from reputation (see §2).

## 2. Reputation

- `game.rep: Record<factionId, number>` holds the base reputation, clamped to −100..100.
- `effRep(f)` is the base plus modifiers, computed live and never stored:
  - `gutter`: +40 if the player has `rat_speech`. This replaces the `calms` mechanism; remove `calms`.
  - `cult`: +floor(slop / 2).
  - every `town:*` and `crown`: −20 at slop ≥ 60 and −40 at slop ≥ 80 (cities shun heavy mutants).
- **Tiers** (Qud-style): Hated ≤ −50, Disliked −49…−1, Neutral 0…24, Favored 25…74, Revered ≥ 75.
- `isHostile(e) = e.provoked || effRep(e.faction) < 0`. Boss: always hostile.
- **Wanted:** if `effRep('crown') < 0`, guards are hostile in every city. Townsfolk follow their own `town:*` rep.

## 3. Reputation changes

| event | change |
|---|---|
| kill a member of faction F | F −10 (town/crown −25) |
| kill a townsperson/merchant/priest | additionally crown −20 |
| first attack on a non-hostile creature | F −5; it **and** every member of F within 8 tiles on this map become `provoked`. For a town member, guards within 8 also become provoked. |
| kill a hostile member of dead, gutter, goblins, beasts or bandits | crown +1 (bandits +3), capped so it can't take crown above +50 |
| slop ritual (§4) | F +15 |

- Log a message on every tier change, for example "The Gutter Kin now regard you as Neutral."
- `provoked` lasts until you leave that map. The flag is cleared when a level is re-entered, but since you re-enter only through `levels` restore, simply clear `provoked` for all entities on map change.

## 4. Talk and the slop ritual (key `c` + a direction)

- **Chat** with an adjacent creature that is not hostile:
  - It speaks a line: the existing TALK lines, or generic lines per faction for non-town creatures (rat: "squeaks something about the drains").
  - The log shows its faction tier, for example "(Gutter Kin: Neutral)".
- If the player carries any potion and this entity hasn't done a ritual yet (`entity.ritual = true` once done), open a `pendingChoice` of kind `'ritual'`: **y)** share a potion, **n)** decline. Re-use the existing choice overlay.
  - **Sharing** consumes one potion (red first, then green) and gives F +15. Then pick one secret:
    - **Town, crown or gutter:** reveal the nearest entrance the player hasn't visited. Mark it in `seen` and log its name and compass direction ("They whisper of the Ossuary of Vel, far to the north-east.").
    - **Cult:** gain +10 slop instead of a secret. This can trigger the mutation pick. Message: "You drink from the communal cup."
    - **Anything else:** no secret, just the reputation.
- Chatting with a hostile creature, or with empty space, costs no turn and logs "No one to talk to."

## 5. Cultists

- `cultist`: name "slop cultist", glyph `c`, fg `#70e050`, hp 12, atk 4, def 1, xp 8, speed 100, faction `cult`, `slopHit: 3`.
- Spawn 1–3 per sewer level, at depth 1 and below. They are hostile at the start (−10), and become neutral once slop is ≥ 20.
- **Neutral cultists** at Favored or above bump-swap like townsfolk.

## 6. Interface

- **Sidebar:** under the Slop meter, show the 3 factions with the largest absolute effRep that the player has met (killed, chatted with, or provoked). Format: `Gutter Kin  Neutral`, coloured by tier (Hated #ff4040, Disliked #ff9040, Neutral #c0c0c0, Favored #80e080, Revered #60c0ff).
- **Key `v`:** a reputation overlay listing every met faction with its tier and number (effRep, with base in brackets if it differs).
- **Help overlay:** add `c` Chat and `v` Reputation.
- **Look/hover:** if a look or hover text already exists, add the tier there. Skip this if it doesn't exist.

## 7. Save

- Save **v3** adds `rep` (base) and `met` (a list of faction ids).
- Entities serialise `faction`, `ritual` and `provoked`; they drop `hostile`.
- **Migrating from v2:** any town or guard entity that had `hostile: true` gets `provoked: true`. Set rep to the defaults.
- The migration from v1 must still work through the chain v1 → v2 → v3.

## 8. Sim checks (tools/sim.ts; all must print and pass)

1. Killing 3 rats gives gutter −30, and its tier changes from Disliked to Hated.
2. With `rat_speech` added, `effRep('gutter') ≥ 0` at the default rep, so rats are not hostile.
3. A cultist is hostile at slop 0 and not hostile at slop 20.
4. At slop 60, effRep for the towns and crown is base −20.
5. Attacking a townsperson provokes the townsfolk and guards within 8 tiles; crown and town rep both drop.
6. A ritual uses up a potion, gives +15, and is refused the second time on the same entity. On a town NPC it reveals an entrance in `seen`.
7. Setting crown rep to −60 makes guards hostile in a non-capital city.
8. Save round trip: rep, met, ritual and provoked survive. The v2 → v3 and v1 → v3 migrations both work.
9. The bot run still completes; print the final rep table.

## 9. Out of scope

Shops and prices, quests, dialogue trees and generated lore are Phase 3 and 4. Do not add new art.
