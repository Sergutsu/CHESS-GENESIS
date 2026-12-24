# CHESS GENESIS

A 2-player chess app (Local & Online) built around the Fischer–Polgár
**Chess960 draw experiment** and every documented 8×8, 32-piece
starting-position system in chess history.

Four switchable design themes — each with its own hand-drawn SVG piece
set — selected in **Settings** and remembered across visits:

- **TOP-DOWN** (default) — pieces drawn as seen from above: pawns are
  concentric discs, rooks are crenellated squares, knights are heads from
  above, queen/king are crowns from above. Slate & bone squares.
- **NOIR** — flat graphite, slate & bone squares, amber accent.
- **BLANC** — warm paper, limestone & oak squares, oxblood accent, porcelain pieces.
- **SWISS** — deep green & bone colour blocks, signal-orange accent, chunky poster pieces.

## ♔ Play it on GitHub Pages

This repo ships a ready-made **GitHub Actions deployment workflow**
(`.github/workflows/deploy.yml`).

**One-time setup (repo owner):**

1. In your repository go to **Settings → Pages → Build and deployment → Source**
   and select **GitHub Actions** (if a first workflow run already failed with
   "Pages site not found", this step is the fix — then re-run the workflow from
   the **Actions** tab).
2. Push to `main` (or run the workflow manually from the **Actions** tab →
   *Deploy CHESS GENESIS to GitHub Pages* → **Run workflow**).

The salon will then be live at:

```
https://sergutsu.github.io/CHESS-GENESIS/
```

The production build uses relative asset paths (`base: "./"`), so it works from
any sub-path — including `user.github.io/REPO-NAME/`. Invite links (`?room=XXXXXX`)
also work from the Pages URL.

**Local development:**

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/ (relative paths, sub-path safe)
npm run preview    # serve the production build locally
```

## What's inside

- **Self-contained TypeScript rules engine** (`src/engine/`) — full FIDE rules:
  exact legal move generation, en-passant edge cases, promotion, checkmate,
  stalemate, 50-move, threefold repetition, insufficient material, and **exact
  FIDE Chess960 castling** (independent rook tracking, king/rook relocation
  order, adjacent K/R swaps, no-op castling). No external chess library.
- **Exact Scharnagl `#0–#959` bijection** (`src/engine/scharnagl.ts`) — verified
  round-trip for all 960 numbers; `518 → RNBQKBNR` (Classical).
- **The Draw Ceremony** — the five-step Fischer–Polgár lot performed on the
  board, with an *Instant Deal* toggle and a *Select Position ID* input.
- **Position Atlas** — searchable catalogue of 21 starting systems: Chess960,
  Chess480, Chess18, Symmetric-24, Chess2880, Chess5040, Double Fischer Random,
  Transcendental Chess, Double Shuffle, Rotational, Pre-Chess (Benko), Bronstein
  Hidden Placement, Sittuyin-Inspired Rearguard, Classical + displacement
  presets (Reversed Royalty, Knight–Bishop Swap, Cornered Kings, Upside-Down,
  Rank-3 Pawns, Shatranj Tabiyat) and a Custom Architect / X-FEN Studio.
- **Best-in-class board UX** — drag-and-drop + click-to-move, Chess960 castling
  UX with gilded crown badges on both destination and rook squares, right-click
  highlights and tactical arrows, coordinate flip, captured-material trays,
  precision clocks with Fischer increment, SAN ledger with replay and keyboard
  shortcuts (`←/→` step, `↑/↓` jump, `F` flip).
- **Serverless online play** (`src/net/`) — PeerJS room codes (`BARQ-7K`),
  **2-Tab Instant Test** over `BroadcastChannel` (fully sandbox-testable), and a
  **Manual WebRTC offer/answer** code-exchange fallback. Bronstein online uses a
  **SHA-256 commit-reveal** handshake with tamper detection.
- **Synthesized tactile audio** — pure Web Audio: wood clicks, capture thuds,
  brass check chimes, ceremony ticks. No external files.

## Tests

```bash
npx esbuild engine-test.ts        --bundle --platform=node --format=esm --outfile=/tmp/t.mjs && node /tmp/t.mjs   # rules engine
npx esbuild board-sizing-test.ts  --bundle --platform=node --format=esm --outfile=/tmp/t.mjs --external:jsdom --loader:.css=empty && node /tmp/t.mjs   # board layout & orientation
npx esbuild smoke-test.ts         --bundle --platform=node --format=esm --outfile=/tmp/t.mjs --external:jsdom --loader:.css=empty && node /tmp/t.mjs   # app boot & flows
npx esbuild integration-test.ts   --bundle --platform=node --format=esm --outfile=/tmp/t.mjs --external:jsdom --loader:.css=empty && node /tmp/t.mjs   # gameplay E2E
npx esbuild netplay-test.ts       --bundle --platform=node --format=esm --outfile=/tmp/t.mjs && node /tmp/t.mjs   # netplay protocol
npx esbuild twotab-test.ts        --bundle --platform=node --format=esm --outfile=/tmp/t.mjs --external:jsdom --loader:.css=empty && node /tmp/t.mjs   # 2-tab live game
```

All suites must print **PASSED**.
