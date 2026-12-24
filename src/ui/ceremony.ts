// ============================================================================
//  CHESS GENESIS — The Classic "Draw" Ceremony (Fischer–Polgár Lot System).
//  Pure derivation of the 5 ceremonial steps from a Scharnagl seed, so both
//  local play and synchronized online play drive the exact same choreography.
// ============================================================================

import { Square, makeSquare, DARK_FILES, LIGHT_FILES } from "../engine/types";
import { decode960 } from "../engine/scharnagl";

export interface CeremonyStepDef {
  index: number; // 0..4
  numeral: string;
  title: string;
  detail: string;
  math: string;
  // squares to illuminate as candidates for this step
  candidates: Square[];
  // squares newly locked this step, with seal color
  locks: { square: Square; seal: "gold" | "crimson" }[];
  // pieces placed this step (sq -> piece char for white / mirrored black)
  placed: { square: Square; piece: string; color: "w" | "b" }[];
}

export interface CeremonyPlan {
  seed: number;
  rank: string; // 8-char a1..h1
  steps: CeremonyStepDef[];
}

// Derive the five Fischer–Polgár steps for a given Scharnagl number so the
// animation visually enforces: opposite-colour bishops, queen, knight pair,
// forced R-K-R.
export function buildCeremonyPlan(seed: number): CeremonyPlan {
  const rank = decode960(seed);
  const files = (piece: string): number[] => {
    const out: number[] = [];
    for (let f = 0; f < 8; f++) if (rank[f] === piece) out.push(f);
    return out;
  };

  const bishops = files("B");
  const darkBishop = bishops.find((f) => f % 2 === 0)!;
  const lightBishop = bishops.find((f) => f % 2 === 1)!;
  const queen = files("Q")[0];
  const knights = files("N");
  const rooks = files("R");
  const king = files("K")[0];

  const placed: number[] = [];

  const place = (
    f: number,
    piece: string
  ): { square: Square; piece: string; color: "w" | "b" }[] => [
    { square: makeSquare(f, 0), piece, color: "w" },
    { square: makeSquare(f, 7), piece: piece.toLowerCase(), color: "b" },
  ];

  const steps: CeremonyStepDef[] = [];

  // Step 1 — Light-squared bishop (1 of 4)
  steps.push({
    index: 0,
    numeral: "I",
    title: "Light-Squared Bishop",
    detail:
      "The first Bishop is drawn by lot onto one of the four light home squares — b1, d1, f1 or h1.",
    math: "1 of 4",
    candidates: LIGHT_FILES.map((f) => makeSquare(f, 0)),
    locks: [{ square: makeSquare(lightBishop, 0), seal: "gold" }],
    placed: place(lightBishop, "B"),
  });
  placed.push(lightBishop);

  // Step 2 — Dark-squared bishop (1 of 4)
  steps.push({
    index: 1,
    numeral: "II",
    title: "Dark-Squared Bishop",
    detail:
      "The second Bishop is drawn onto one of the four dark home squares — a1, c1, e1 or g1. The Opposite-Colour Bishops rule is confirmed.",
    math: "1 of 4",
    candidates: DARK_FILES.map((f) => makeSquare(f, 0)),
    locks: [{ square: makeSquare(darkBishop, 0), seal: "crimson" }],
    placed: place(darkBishop, "B"),
  });
  placed.push(darkBishop);

  // Step 3 — Queen (1 of 6)
  const afterBishops = [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => !placed.includes(f));
  steps.push({
    index: 2,
    numeral: "III",
    title: "The Queen",
    detail:
      "Her Majesty is drawn onto one of the six remaining empty home squares.",
    math: "1 of 6",
    candidates: afterBishops.map((f) => makeSquare(f, 0)),
    locks: [{ square: makeSquare(queen, 0), seal: "gold" }],
    placed: place(queen, "Q"),
  });
  placed.push(queen);

  // Step 4 — Pair of Knights (1 of 10)
  const afterQueen = [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => !placed.includes(f));
  steps.push({
    index: 3,
    numeral: "IV",
    title: "Pair of Knights",
    detail:
      "Both Knights are drawn together — one of the ten possible pairs — onto two of the five remaining squares.",
    math: "1 of 10",
    candidates: afterQueen.map((f) => makeSquare(f, 0)),
    locks: knights.map((f) => ({ square: makeSquare(f, 0), seal: "gold" as const })),
    placed: knights.flatMap((f) => place(f, "N")),
  });
  placed.push(...knights);

  // Step 5 — Rook · King · Rook (forced)
  const rkr = [rooks[0], king, rooks[1]];
  steps.push({
    index: 4,
    numeral: "V",
    title: "Rook · King · Rook",
    detail:
      "The final three squares are filled in strict R – K – R order. The King is guaranteed to stand between both Rooks, and castling remains lawful.",
    math: "Forced",
    candidates: rkr.map((f) => makeSquare(f, 0)),
    locks: rkr.map((f) => ({ square: makeSquare(f, 0), seal: "gold" as const })),
    placed: [
      ...place(rooks[0], "R"),
      ...place(king, "K"),
      ...place(rooks[1], "R"),
    ],
  });

  return { seed, rank, steps };
}
