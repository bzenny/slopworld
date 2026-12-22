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
- **Next:** rot.js scheduler for creature speeds, compact the save, then Qud-depth layers (factions, mutations, lore).
