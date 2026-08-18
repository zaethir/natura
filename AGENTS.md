# Natura — agent notes

This git repo is `C:\Users\Jasper\RPG Natura` (`https://github.com/zaethir/natura.git`). Vite + TypeScript. Dev server is usually `http://localhost:5173/`.

## Source of truth

1. **Live TypeScript wins** if a canvas, comment, or chat disagrees. Combat: `src/game/combat/math.ts`. Meters: `src/data/stats.ts` `statSoftCap`. Coin: `src/data/currency.ts`.
2. **Design locks live in Cursor canvases**, not in this git tree. They are next to the Cursor project, not on GitHub.

## Find the canvases

Default folder on this machine:

`C:\Users\Jasper\.cursor\projects\c-Users-Jasper-RPG-Natura\canvases\`

If that path is missing, glob `**/*.canvas.tsx` under the Cursor project directory (sibling of `agent-transcripts`). Open the matching file; do not invent a second style guide.

| File | Use it for |
|---|---|
| `natura-prototype-plan.canvas.tsx` | Numbered prototype steps and later Exilus / Renessa work |
| `natura-panel-style-guide.canvas.tsx` | Carved Bark chrome, title bar, meters, satchel, slots |
| `natura-panel-redesigns.canvas.tsx` | Locked Expedition Journal mix for each game panel and the shop |
| `natura-combat-formulas.canvas.tsx` | Hit, damage, initiative, XP, Luck |
| `natura-combat-layouts.canvas.tsx` | Battle window options; **player-strip** is what ships |
| `event-system-catalogue.canvas.tsx` | Event types |
| `moss-clearing-interactables.canvas.tsx` | Clearing props and gather nodes |
| `exilian-arc.canvas.tsx` | Arc / arclight lore and 10c = 1s, 10s = 1g, 100g = 1 al |
| `natura-backend-for-dummies.canvas.tsx` | Social backend is **after** the prototype |
| `natura-social-backend.canvas.tsx` | Vendor pick (Supabase vs others) |

## Locked panel mix (Expedition Journal)

Chrome stays **Carved Bark**. Contents:

- **Character:** sprite well (not class emoji). Location, XP bar, ranks. Coins at the bottom centre as `g` / `s` / `c` / `al`. No year, Landed, unclassed line, or “purse” label.
- **Log:** last-fight recap, kind chips, dark terminal well.
- **Bag:** All / Gear / Mats / Quest. Click then Use / Equip / Cook / Examine / Drop. Drag onto equipment slots. Footer purse + pile count + Tidy.
- **Equipment:** Field Ledger grid, worn bonus line, Doll paperdoll toggle.
- **Quests:** Main / Side / Errand.
- **Shop:** side stall, portrait on the shop (later shared with talk NPCs), honeycomb cells with **no overlap**, Buy 1 / Buy X. Arclight is shown and **cannot** be spent at town stalls.

## Combat (live)

- Hit: d20 + AGI vs evade. Nat 1 miss, nat 20 crit. Player evade = `10 + floor(AGI / 2)`.
- Damage: dice + `floor(STR / 2)`, crit doubles **dice only**, then keep `12 / (12 + TOU)`, round, floor 1.
- Initiative: each queued action is `SPD + d6`. Ties go to the player.
- XP to next level: `20 × level`. Luck: `round(base × (100 + Luk) / 100)`.
- Variants: Luck adds `floor(Luk / 4)` to the first d20. There is no Dexterity.

## Other conventions

- Player marker is a **gold diamond** with a facing notch, not an emoji.
- Purse is stored as **copper**. Old saves used `gold` as copper.
- Inspiration: Nestalgia, classic Final Fantasy / Dragon Quest, nature flare. Depth from double borders and wells, not shadows or gradients.
- Numbered prototype steps: see `.cursor/rules/prototype-step-commits.mdc`. UI polish and docs are **not** auto-committed unless the user asks.
