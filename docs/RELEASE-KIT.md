# SlopWorld release kit

*Prepared 2026-12-23. This kit covers everything needed to put SlopWorld on a games site. The account, the upload, and the final "publish" click are yours.*

## 1. Where to release

| site | fit | AI policy (as reported in Dec 2026) | effort |
|---|---|---|---|
| **itch.io** *(recommended first)* | The home of indie and roguelike browser games. It hosts HTML5 games for free, has a game-jam culture and comment threads. | Allowed, with a disclosure form on the project page. Players can hide AI-disclosed games with a "No AI" filter. In Nov 2026 it deleted low-effort "AI slop" (games made mostly by AI with little human design). | Low: upload a zip. |
| **GitHub Pages** *(done)* | The tester link: [bzenny.github.io/slopworld](https://bzenny.github.io/slopworld/). | No policy issue. | None: every push deploys it. |
| **Newer AI-friendly directories** (for example Nimble Fox, Foundplay, Vibe1Up) | Free listings aimed at AI-assisted games. | Built for AI-made and AI-assisted games. | Low, but small audiences. Use them as extra listings that link back to itch. |
| **CrazyGames / Poki** *(later)* | Big casual web audiences, with revenue share. | Reported as open to AI-assisted games that a human has edited and tested. | Higher: both want mouse or touch play, quick sessions and their SDK. SlopWorld is keyboard-only for now. |

**Recommendation:** testers on GitHub Pages now, then itch.io once the playtest fixes and Stage A are in. Disclose honestly. SlopWorld is clearly not "slop" in itch's sense: it has human direction, hand-chosen design, human-made art, and real testing. Being upfront about the AI-written code fits the game's own theme.

Policies change, so re-read itch.io's current AI disclosure wording on the upload page before submitting.

## 2. itch.io page, ready to paste

**Title:** SlopWorld

**Short description (tagline):** A procedural roguelike. Sewers under cities, tombs in the wilds, and a world with its own buried history.

**Classification:** Game · **Kind:** HTML · **Release status:** In development

**Pricing:** Free (or "No payments")

**Genre:** Role Playing

**Tags** (itch allows 10): `roguelike`, `procedural-generation`, `pixel-art`, `turn-based`, `dungeon-crawler`, `open-world`, `fantasy`, `mutations`, `browser`, `singleplayer`

**Embed options:**
- Viewport 1280 × 720.
- Turn on "Fullscreen button".
- Turn on "Click to launch in fullscreen" only if the embed feels cramped.
- Mobile-friendly: **no** (it needs a keyboard).

**AI disclosure:** answer **yes**, and tick only what applies.
- **Code:** written by Claude Code (an AI coding agent), directed and play-tested by a human.
- **Text:** the help text, dialogue and the Tracery grammars that generate lore were written with the same tooling. The lore itself is assembled by a classic procedural grammar, not generated live by AI.
- **Graphics: none.** All art is DawnLike by DragonDePlatino and DawnBringer (CC-BY 4.0), made by humans.
- **Sound:** the game has none.

**Description:**

> **SlopWorld** is a turn-based roguelike you play in your browser. It's built for depth that's easy to pick up: one key to move, bump to fight, and a world that rewards poking at it.
>
> Every run generates a new continent. There are four to six walled cities with sewers beneath them, catacombs under two of their churches, and barrows, tunnels and mountain caves out in the wilds. Somewhere in the Great Cave waits the Axolotl King.
>
> - **Slop:** the sludge gets into you. Every 20% you mutate. Pick one of three, and later take darker deals that come with defects. A priest can scrub you clean, for a price.
> - **A world with a past:** each world writes its own history of rulers, betrayals and burials. Gravestones, statues and books point to real tombs and real relics.
> - **Factions:** townsfolk, the Crown, the Restless Dead, the Gutter Kin, the Slop Cult and more remember what you've done.
> - **Talk and trade:** chat with people, take jobs, rescue people who then follow you home, buy and sell at shops, or share a potion in the slop ritual.
> - **Old-school depth:** unidentified potions and scrolls, a skill at each level, crafting, hunger, and speed-based turns.
>
> **Controls:** arrows, WASD, vi keys or the numpad to move · bump to attack · `c` talk · `i` inventory · `?` help
>
> *A Last Star Shining Studio (LS³) production. Programmed by Claude Code. Driven by Thomas Hogan. Initiated under Kitworth.Studio.*
> *Art: DawnLike by DragonDePlatino, palette by DawnBringer (CC-BY 4.0).*

**Images:**
- Cover: `media/cover-630x500.png`.
- Screenshots: `media/shots/01` to `09`. itch shows up to 5 well; use 02, 04, 05, 06 and 09.

## 3. Build the upload

```bash
npm run build
cd dist && zip -r ../slopworld-web.zip . && cd ..
```

On the itch upload, tick "This file will be played in the browser". The zip has `index.html` at its root, and the build uses relative paths, so it works inside itch's iframe.

## 4. Before you press publish

- [ ] Playtest fixes from your notes are in.
- [ ] Stage A basics: a title screen (New / Continue / Seed) and a run summary on death or victory. Itch players bounce off a game that drops them straight into a world with no framing.
- [ ] The credits screen is in the game (done: Shift+C).
- [ ] The AI disclosure is filled in honestly, as in section 2.
- [ ] Test the uploaded build in itch's preview. Click into the frame, check the keys reach the game, and check that saving works across a reload.
- [ ] Set the GitHub repo's social preview. Repo **Settings → General → Social preview → Upload** `media/social-1280x640.png`. GitHub has no API for this, so it has to be done in the web UI.
- [ ] Optional: a devlog post on itch ("Made in two days with an AI agent team: how SlopWorld was built"). The creation notes in the README are the outline.
