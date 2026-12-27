# Diagnostic: Tile Tremor bugs

## Fix 1 — Mid-round joiners miss tile crumble warnings (commit 315cd7a)
`currentRoundState()` in `js/net.js` did not include `G.tileT`, so a guest joining
mid-round saw no red "about to crumble" tint on warned tiles. Added a `tw` field
(index → remaining seconds) to the round snapshot, and restored it in the guest
`guestData` handler (`G.tileT[k]` / `G.tileW[k]` for still-alive tiles only).

## Fix 2 — Clip-back bug (commit 4b84a2f)

### Symptom
During a Tile Tremor round, a player who falls through a crumbled tile and ends up
*underneath* the platform level gets snapped back onto the platform ("clips back")
instead of continuing to fall to elimination.

### Root Cause
Two landing paths lacked a "coming from above" check:

1. `js/world.js` → `groundAt(mode,x,y,z)` (tile branch)
   - Returned `0` (standable ground) whenever `G.tiles[k]` was truthy, regardless of
     the player's Y position.
   - Guests receive `G.tiles` via host snapshots, which can lag the host's crumble
     event by one tick. A guest already falling through the hole would have their
     stale `alive` flag land and instantly treat y=0 as solid ground.

2. `js/sim.js` → `stepPlayer()` landing test
   - `if(g!==null && p.y<=g+.001 && p.vy<=0)` — no check that the player was above
     the surface on the previous frame, so any downward-crossing (or already-below)
     state re-attached the player to the platform.

### Fix
Added a `prevY` one-way gate:

- `groundAt()` now takes `prevY`; the tile branch only returns support when
  `prevY == null || prevY >= -.001` (player was at/above tile level last frame).
- `stepPlayer()` captures `var prevY = p.y;` before integration and requires
  `prevY >= g - .05` in the landing test. The small epsilon tolerates floating-point
  jitter / resting contact without allowing catch-up from below.
- Obstacle platforms in freeze/lava/tag branches use a swept test
  (`prevY >= o.h && y <= o.h`) with the same intent.

Net effect: a player below the platform plane keeps falling; crumbled tiles can no
longer resurrect a falling guest even if the tile-alive snapshot arrives late.

### Verification
- `node --check` on all modified modules.
- Headless sim harness: player seeded at y=-0.5 under an alive tile with vy<0 stays
  falling (no snap to y=0); player descending from y>0 onto the tile still lands.

## Still Outstanding (from initial scan, awaiting go-ahead)
1. Guests stuck in countdown — make host's `go` authoritative; fix fragile tempo-scaled fallback.
2. Lava-mode elimination cause mislabeled "fell" instead of "lava" for off-map falls.
3. `ensureTurnCreds` interval leak — store handle and clear on shutdown.
4. Null-`prev` guard in lava platform generator (`lavaPlatforms`).
5. No-op delete in `relay.js`.
