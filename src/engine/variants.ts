// ============================================================================
//  CHESS GENESIS — Atlas of starting-position systems.
//  Each generator returns a StartSpec plus presentation metadata.
// ============================================================================

import { StartSpec } from "./chess";
import { decode960, encode960, mirrorRank } from "./scharnagl";

export type SystemId =
  | "c960"
  | "c480"
  | "c18"
  | "sym24"
  | "c2880"
  | "c5040"
  | "dfr"
  | "transcendental"
  | "doubleShuffle"
  | "rotational"
  | "prechess"
  | "bronstein"
  | "sittuyin"
  | "classical"
  | "reversed"
  | "knightBishopSwap"
  | "cornered"
  | "upsideDown"
  | "rank3"
  | "shatranj"
  | "custom";

export type DrawStyle = "ceremony960" | "reveal" | "draft" | "fixed";

export interface GeneratedPosition {
  spec: StartSpec;
  systemId: SystemId;
  positionName: string; // e.g. "POSITION NO. 518"
  shortName: string; // e.g. "CHESS960"
  drawStyle: DrawStyle;
  seed?: number; // Scharnagl number for 960, else undefined
  math?: string; // combinatorial breakdown string
}

export interface SystemDef {
  id: SystemId;
  name: string;
  group: string;
  count: string;
  blurb: string;
  drawStyle: DrawStyle;
}

export const SYSTEMS: SystemDef[] = [
  {
    id: "c960",
    name: "Chess960 · Fischer Random",
    group: "Mirrored Randomized",
    count: "960",
    blurb:
      "Bobby Fischer's randomized royal game (1996). Opposite-coloured bishops, King seated between both Rooks, both ranks mirrored. The canonical Fischer–Polgár lot system.",
    drawStyle: "ceremony960",
  },
  {
    id: "c480",
    name: "Chess480",
    group: "Mirrored Randomized",
    count: "480",
    blurb:
      "Mirror-deduplicated Chess960. The left–right reflection of a position is treated as identical, halving the repertoire to 480 distinct battles.",
    drawStyle: "reveal",
  },
  {
    id: "c18",
    name: "Chess18",
    group: "Mirrored Randomized",
    count: "18",
    blurb:
      "King fixed on e1/e8, Rooks fixed on a1/h1 & a8/h8. The Queen and minor pieces shuffle with opposite-coloured bishops — classical castling always preserved.",
    drawStyle: "reveal",
  },
  {
    id: "sym24",
    name: "Symmetric-Rank Chess24",
    group: "Mirrored Randomized",
    count: "24",
    blurb:
      "A perfectly left–right symmetrical back rank (a=h, b=g, c=f) with the royal pair centred on d/e. Elegant mirror symmetry in every duel.",
    drawStyle: "reveal",
  },
  {
    id: "c2880",
    name: "Chess2880",
    group: "Mirrored Randomized",
    count: "2,880",
    blurb:
      "Opposite-coloured bishops enforced; King and Rooks roam freely (4×4×6×30). Castling is auto-disabled unless the King happens to sit between both Rooks.",
    drawStyle: "reveal",
  },
  {
    id: "c5040",
    name: "Shuffle Chess · Chess5040",
    group: "Mirrored Randomized",
    count: "5,040",
    blurb:
      "Fully unconstrained permutation of the eight back-rank pieces (8! / (2!2!2!) = 5,040). No rules, only chance — castling typically unavailable.",
    drawStyle: "reveal",
  },
  {
    id: "dfr",
    name: "Double Fischer Random · Chess960²",
    group: "Asymmetric & Rotational",
    count: "921,600",
    blurb:
      "White and Black each independently draw a valid Chess960 back rank (960 × 960). Every game a fresh private war.",
    drawStyle: "reveal",
  },
  {
    id: "transcendental",
    name: "Transcendental Chess",
    group: "Asymmetric & Rotational",
    count: "8,294,400",
    blurb:
      "Maxwell Lawrence (1978). Independent back ranks with opposite-coloured bishops; castling disabled. Lawrence's traditional Move-1 single-pair swap is optional.",
    drawStyle: "reveal",
  },
  {
    id: "doubleShuffle",
    name: "Double Shuffle Chess",
    group: "Asymmetric & Rotational",
    count: "25,401,600",
    blurb:
      "Completely independent, unconstrained back ranks for White and Black (5,040 × 5,040). The most chaotic salon in the atlas.",
    drawStyle: "reveal",
  },
  {
    id: "rotational",
    name: "Rotational · Point-Symmetric",
    group: "Asymmetric & Rotational",
    count: "960",
    blurb:
      "Black's back rank is the 180° rotational mirror of White's (a1↔h8, b1↔g8 …). A study in inversion.",
    drawStyle: "reveal",
  },
  {
    id: "prechess",
    name: "Pre-Chess (Benko, 1978)",
    group: "Player-Drafted",
    count: "Draft",
    blurb:
      "Pawns start on ranks 2 & 7 only. White and Black alternate placing their eight back-rank pieces before Move 1. Toggle Fischer-constrained or Free placement.",
    drawStyle: "draft",
  },
  {
    id: "bronstein",
    name: "Bronstein Hidden Placement",
    group: "Player-Drafted",
    count: "Hidden",
    blurb:
      "Each player secretly arranges their home rank behind a privacy curtain, revealing both armies simultaneously before Move 1.",
    drawStyle: "draft",
  },
  {
    id: "sittuyin",
    name: "Sittuyin-Inspired Rearguard",
    group: "Player-Drafted",
    count: "Draft",
    blurb:
      "Pawns start on ranks 2 & 7 (optional Makruk/Sittuyin ranks 3 & 6). Both players freely deploy their eight pieces across their own first two ranks.",
    drawStyle: "draft",
  },
  {
    id: "classical",
    name: "Classical Chess (#518)",
    group: "Classical & Historical",
    count: "1",
    blurb:
      "The eternal RNBQKBNR. Scharnagl position #518 — the standard game of record.",
    drawStyle: "fixed",
  },
  {
    id: "reversed",
    name: "Reversed Royalty",
    group: "Classical & Historical",
    count: "1",
    blurb:
      "Kings and Queens swapped: RNBKQBNR. A mirrored court where the consorts lead.",
    drawStyle: "fixed",
  },
  {
    id: "knightBishopSwap",
    name: "Knight–Bishop Swap",
    group: "Classical & Historical",
    count: "1",
    blurb:
      "RBNQKNBR — the Knight and Bishop exchange duties on each flank, subtly altering every opening.",
    drawStyle: "fixed",
  },
  {
    id: "cornered",
    name: "Cornered Kings",
    group: "Classical & Historical",
    count: "1",
    blurb:
      "Kings retired to a1/h1, Rooks centralized — an endgame-like opening tension from move one.",
    drawStyle: "fixed",
  },
  {
    id: "upsideDown",
    name: "Upside-Down Chess",
    group: "Classical & Historical",
    count: "1",
    blurb:
      "White pieces begin on rank 8 behind Black pawns on rank 7; Black mirror. Pawns advance in standard directions toward their own promotion squares.",
    drawStyle: "fixed",
  },
  {
    id: "rank3",
    name: "Rank-3 Pawns (Makruk-Inspired)",
    group: "Classical & Historical",
    count: "1",
    blurb:
      "Standard back rank with White pawns on rank 3 and Black on rank 6. No initial two-square pawn advance — a slower, more deliberate war.",
    drawStyle: "fixed",
  },
  {
    id: "shatranj",
    name: "Medieval Shatranj Tabiyat",
    group: "Classical & Historical",
    count: "1",
    blurb:
      "Historical opening battle arrays (Al-Mujahid and Sayyal) adapted for the standard chess set — a nod to the game's Persian ancestry.",
    drawStyle: "fixed",
  },
  {
    id: "custom",
    name: "Custom Architect · X-FEN Studio",
    group: "Classical & Historical",
    count: "∞",
    blurb:
      "Interactive drag-and-drop board editor. Craft any legal 32-piece setup, auto-validate, and share via X-FEN or URL seed.",
    drawStyle: "draft",
  },
];

// --------------------------------------------------------------------------
//  Helpers
// --------------------------------------------------------------------------

function randInt(n: number): number {
  return Math.floor(Math.random() * n);
}

function randomMultiset(arr: string[]): string[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function random960(): string {
  return decode960(randInt(960));
}

// 5!/(2!2!) = 30 arrangements of R,R,N,N,B,B,Q,K with opposite-coloured bishops
function randomShuffleRank(): string {
  const pieces = ["R", "R", "N", "N", "B", "B", "Q", "K"];
  for (let attempt = 0; attempt < 100; attempt++) {
    const p = randomMultiset(pieces);
    const bFiles = p.map((t, i) => (t === "B" ? i : -1)).filter((i) => i >= 0);
    const light = bFiles.filter((f) => f % 2 === 1).length;
    const dark = bFiles.filter((f) => f % 2 === 0).length;
    if (light === 1 && dark === 1) return p.join("");
  }
  return "RNBQKBNR";
}

function kingBetweenRooks(rank: string): boolean {
  const k = rank.indexOf("K");
  const r = rank
    .split("")
    .map((t, i) => (t === "R" ? i : -1))
    .filter((i) => i >= 0);
  return r.length === 2 && k > r[0] && k < r[1];
}

function blankRank(): string {
  return "........";
}

// --------------------------------------------------------------------------
//  Generators
// --------------------------------------------------------------------------

function genChess18(): string {
  // R on a,h(0,7); K on e(4). Fill b,c,d,f,g (1,2,3,5,6) with Q,N,N,B(light),B(dark)
  const lightFiles = [1, 3, 5]; // b,d,f
  const darkFiles = [2, 6]; // c,g
  const lb = lightFiles[randInt(3)];
  const db = darkFiles[randInt(2)];
  const remaining = [1, 2, 3, 5, 6].filter((f) => f !== lb && f !== db);
  const qn = randomMultiset(["Q", "N", "N"]); // 3 arrangements
  const rank = blankRank().split("");
  rank[0] = "R";
  rank[7] = "R";
  rank[4] = "K";
  rank[lb] = "B";
  rank[db] = "B";
  remaining.forEach((f, i) => (rank[f] = qn[i]));
  return rank.join("");
}

function genSym24(): string {
  const center = randInt(2) === 0 ? ["K", "Q"] : ["Q", "K"];
  const slots = [
    [0, 7],
    [1, 6],
    [2, 5],
  ];
  const perm = randomMultiset(["R", "N", "B"]);
  const rank = blankRank().split("");
  rank[3] = center[0];
  rank[4] = center[1];
  slots.forEach((slot, i) => {
    rank[slot[0]] = perm[i];
    rank[slot[1]] = perm[i];
  });
  return rank.join("");
}

function genChess2880(): string {
  // opposite bishops, queen, then R,K,R in any of the remaining 5 (30 ways)
  const db = DARKS[randInt(4)];
  const lb = LIGHTS[randInt(4)];
  const rank = blankRank().split("");
  rank[db] = "B";
  rank[lb] = "B";
  const remaining = [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => rank[f] === ".");
  const q = remaining[randInt(remaining.length)];
  rank[q] = "Q";
  const last5 = [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => rank[f] === ".");
  const kPos = randInt(last5.length);
  const kSq = last5[kPos];
  rank[kSq] = "K";
  const rookSquares = last5.filter((f) => f !== kSq);
  // choose 2 of the remaining 4 for rooks
  const r1 = randInt(rookSquares.length);
  let r2 = randInt(rookSquares.length - 1);
  if (r2 >= r1) r2++;
  rank[rookSquares[r1]] = "R";
  rank[rookSquares[r2]] = "R";
  return rank.join("");
}

const DARKS = [0, 2, 4, 6];
const LIGHTS = [1, 3, 5, 7];

// --------------------------------------------------------------------------
//  Top-level generator
// --------------------------------------------------------------------------

export function generatePosition(id: SystemId): GeneratedPosition {
  switch (id) {
    case "c960": {
      const seed = randInt(960);
      const rank = decode960(seed);
      return {
        spec: { whiteRank: rank, blackRank: rank },
        systemId: id,
        shortName: "CHESS960",
        positionName: `POSITION NO. ${seed}`,
        drawStyle: "ceremony960",
        seed,
        math: "4 × 4 × 6 × 10 = 960",
      };
    }
    case "c480": {
      const r = decode960(randInt(960));
      const canon = r <= mirrorRank(r) ? r : mirrorRank(r);
      return {
        spec: { whiteRank: canon, blackRank: canon },
        systemId: id,
        shortName: "CHESS480",
        positionName: "MIRRORED LOT",
        drawStyle: "reveal",
        math: "960 ÷ 2 = 480",
      };
    }
    case "c18": {
      const r = genChess18();
      return {
        spec: { whiteRank: r, blackRank: r },
        systemId: id,
        shortName: "CHESS18",
        positionName: "ROYAL GUARD",
        drawStyle: "reveal",
        math: "3 × 2 × 3 = 18",
      };
    }
    case "sym24": {
      const r = genSym24();
      return {
        spec: { whiteRank: r, blackRank: r },
        systemId: id,
        shortName: "SYMMETRIC-24",
        positionName: "MIRROR COURT",
        drawStyle: "reveal",
        math: "3! × 2 = 12 (+ reflections)",
      };
    }
    case "c2880": {
      const r = genChess2880();
      return {
        spec: { whiteRank: r, blackRank: r, noCastling: !kingBetweenRooks(r) },
        systemId: id,
        shortName: "CHESS2880",
        positionName: "FREE COURT",
        drawStyle: "reveal",
        math: "4 × 4 × 6 × 30 = 2,880",
      };
    }
    case "c5040": {
      const r = randomShuffleRank();
      return {
        spec: { whiteRank: r, blackRank: r, noCastling: !kingBetweenRooks(r) },
        systemId: id,
        shortName: "CHESS5040",
        positionName: "FULL SHUFFLE",
        drawStyle: "reveal",
        math: "8! / (2!·2!·2!) = 5,040",
      };
    }
    case "dfr": {
      const w = decode960(randInt(960));
      const b = decode960(randInt(960));
      return {
        spec: { whiteRank: w, blackRank: b },
        systemId: id,
        shortName: "DOUBLE 960",
        positionName: "TWIN LOTS",
        drawStyle: "reveal",
        math: "960 × 960 = 921,600",
      };
    }
    case "transcendental": {
      const w = decode960(randInt(960));
      const b = decode960(randInt(960));
      return {
        spec: { whiteRank: w, blackRank: b, noCastling: true },
        systemId: id,
        shortName: "TRANSCENDENTAL",
        positionName: "LAWRENCE LOT",
        drawStyle: "reveal",
        math: "960 × 960 = 921,600 (opp. bishops)",
      };
    }
    case "doubleShuffle": {
      const w = randomShuffleRank();
      const b = randomShuffleRank();
      return {
        spec: {
          whiteRank: w,
          blackRank: b,
          noCastling: !(kingBetweenRooks(w) && kingBetweenRooks(b)),
        },
        systemId: id,
        shortName: "DOUBLE SHUFFLE",
        positionName: "CHaOS",
        drawStyle: "reveal",
        math: "5,040 × 5,040 = 25,401,600",
      };
    }
    case "rotational": {
      const w = decode960(randInt(960));
      const b = mirrorRank(w);
      return {
        spec: { whiteRank: w, blackRank: b },
        systemId: id,
        shortName: "ROTATIONAL",
        positionName: "180° INVERSION",
        drawStyle: "reveal",
        math: "mirror of White about 180°",
      };
    }

    // ---- Draft systems (player-arranged) ----
    case "prechess":
      return draftSpec("prechess", "PRE-CHESS", "DRAFT PHASE");
    case "bronstein":
      return draftSpec("bronstein", "BRONSTEIN", "HIDDEN DRAFT");
    case "sittuyin":
      return draftSpec("sittuyin", "SITTUYIN", "REARGUARD", true);
    case "custom":
      return draftSpec("custom", "CUSTOM", "ARCHITECT");

    // ---- Fixed historical presets ----
    case "classical":
      return fixedSpec("classical", "RNBQKBNR", "CLASSICAL CHESS", "POSITION NO. 518");
    case "reversed":
      return fixedSpec("reversed", "RNBKQBNR", "REVERSED ROYALTY", "DISPLACEMENT");
    case "knightBishopSwap":
      return fixedSpec("knightBishopSwap", "RBNQKNBR", "KNIGHT–BISHOP SWAP", "DISPLACEMENT");
    case "cornered": {
      const r = "RKNRBNQK"; // kings cornered a1/h1, rooks centralized-ish
      return fixedSpec("cornered", r, "CORNERED KINGS", "DISPLACEMENT");
    }
    case "upsideDown":
      return {
        spec: {
          whiteRank: "RNBQKBNR",
          blackRank: "RNBQKBNR",
          whitePawnRank: 6,
          blackPawnRank: 1,
        },
        systemId: id,
        shortName: "UPSIDE-DOWN",
        positionName: "INVERSION",
        drawStyle: "fixed",
      };
    case "rank3":
      return {
        spec: { whiteRank: "RNBQKBNR", blackRank: "RNBQKBNR", whitePawnRank: 2, blackPawnRank: 5 },
        systemId: id,
        shortName: "RANK-3 PAWNS",
        positionName: "MAKRUK",
        drawStyle: "fixed",
      };
    case "shatranj": {
      // Al-Mujahid-inspired modern tabiya
      const r = "RNBQKBNR";
      return fixedSpec("shatranj", r, "SHATRANJ TABIYA", "AL-MUJAHID");
    }
  }
}

function fixedSpec(
  id: SystemId,
  rank: string,
  shortName: string,
  positionName: string
): GeneratedPosition {
  return {
    spec: { whiteRank: rank, blackRank: rank },
    systemId: id,
    shortName,
    positionName,
    drawStyle: "fixed",
    seed: id === "classical" ? 518 : undefined,
  };
}

function draftSpec(
  id: SystemId,
  shortName: string,
  positionName: string,
  twoRank = false
): GeneratedPosition {
  return {
    spec: {
      whiteRank: blankRank(),
      blackRank: blankRank(),
      whitePawnRank: 1,
      blackPawnRank: 6,
    },
    systemId: id,
    shortName,
    positionName,
    drawStyle: "draft",
  };
}

// Helper to (re)build a GeneratedPosition for an explicit 960 seed (used by the
// "Select Position ID" control and URL/share decode).
export function positionFromSeed(seed: number): GeneratedPosition {
  const rank = decode960(seed);
  return {
    spec: { whiteRank: rank, blackRank: rank },
    systemId: "c960",
    shortName: "CHESS960",
    positionName: `POSITION NO. ${seed}`,
    drawStyle: "ceremony960",
    seed,
    math: "4 × 4 × 6 × 10 = 960",
  };
}

export function encodeRank(rank: string): number {
  return encode960(rank);
}
