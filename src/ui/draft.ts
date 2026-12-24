// ============================================================================
//  CHESS GENESIS — DraftController: interactive pre-move placement systems.
//  Handles Pre-Chess (Benko), Bronstein Hidden Placement (with privacy
//  curtain + SHA-256 commit-reveal online), Sittuyin-Inspired Rearguard and
//  the Custom Architect / X-FEN Studio.
// ============================================================================

import {
  Color,
  Piece,
  PieceType,
  PositionState,
  Square,
  FILES,
  makeSquare,
} from "../engine/types";
import {
  createPosition,
  emptyBoard,
  isSquareAttacked,
  findKingSquare,
  StartSpec,
  stateToFen,
  parseFen,
} from "../engine/chess";
import { SystemId } from "../engine/variants";
import { decode960, encode960 } from "../engine/scharnagl";
import { randomHex, sha256Hex } from "../net/session";

export type DraftMode = "prechess" | "bronstein" | "sittuyin" | "custom";

export interface DraftState {
  mode: DraftMode;
  turn: Color; // whose placement turn
  tray: Record<Color, PieceType[]>; // remaining pieces to place
  placed: Record<Color, Piece[]>;
  placedSquares: Record<Color, Square[]>;
  twoRank: boolean; // sittuyin: pieces may go on first two ranks
  pawnRank3: boolean; // sittuyin makruk toggle
  fischerConstrained: boolean; // pre-chess placement rule
  curtain: "none" | "handoff" | "wait"; // bronstein local privacy curtain
  curtainTarget: Color;
  bronsteinLocal: { locked: Record<Color, boolean> };
  bronsteinOnline: {
    myRank: string | null; // my 8-char rank once I press "Seal my army"
    mySalt: string | null;
    myCommit: string | null;
    theirCommit: string | null;
    theirRank: string | null;
    theirSalt: string | null;
    verified: boolean | null; // commit-reveal verification result
    revealed: boolean;
  };
  selectedTrayPiece: PieceType | null;
  message: string;
}

const FULL_ARMY: PieceType[] = ["R", "N", "B", "Q", "K", "B", "N", "R"].map((c) =>
  c.toLowerCase()
) as PieceType[];

export function modeForSystem(id: SystemId): DraftMode | null {
  switch (id) {
    case "prechess":
      return "prechess";
    case "bronstein":
      return "bronstein";
    case "sittuyin":
      return "sittuyin";
    case "custom":
      return "custom";
    default:
      return null;
  }
}

export function newDraftState(mode: DraftMode): DraftState {
  return {
    mode,
    turn: "w",
    tray: {
      w: [...FULL_ARMY],
      b: [...FULL_ARMY],
    },
    placed: { w: [], b: [] },
    placedSquares: { w: [], b: [] },
    twoRank: mode === "sittuyin",
    pawnRank3: false,
    fischerConstrained: mode === "prechess",
    curtain: "none",
    curtainTarget: "b",
    bronsteinLocal: { locked: { w: false, b: false } },
    bronsteinOnline: {
      myRank: null,
      mySalt: null,
      myCommit: null,
      theirCommit: null,
      theirRank: null,
      theirSalt: null,
      verified: null,
      revealed: false,
    },
    selectedTrayPiece: null,
    message: "",
  };
}

// Which squares may `color` place a piece on right now?
export function draftTargets(d: DraftState, color: Color): Square[] {
  const homeRank = color === "w" ? 0 : 7;
  const ranks = d.twoRank ? (color === "w" ? [0, 1] : [7, 6]) : [homeRank];
  // Custom architect handles placement directly on its own board model.
  if (d.mode === "custom") return [];
  const out: Square[] = [];
  for (const r of ranks) {
    for (let f = 0; f < 8; f++) {
      const sq = makeSquare(f, r);
      if (!d.placedSquares[color].includes(sq)) out.push(sq);
    }
  }
  return out;
}

// Attempt to place the selected (or given) tray piece on `sq`.
export function placePiece(
  d: DraftState,
  color: Color,
  type: PieceType,
  sq: Square
): boolean {
  const targets = draftTargets(d, color);
  if (!targets.includes(sq)) {
    d.message = "That square is not available for placement.";
    return false;
  }
  const idx = d.tray[color].indexOf(type);
  if (idx < 0) {
    d.message = "That piece has already been deployed.";
    return false;
  }
  d.tray[color].splice(idx, 1);
  d.placed[color].push({ color, type });
  d.placedSquares[color].push(sq);
  d.selectedTrayPiece = null;
  d.message = "";
  return true;
}

export function removePieceAt(d: DraftState, color: Color, sq: Square): boolean {
  const i = d.placedSquares[color].indexOf(sq);
  if (i < 0) return false;
  const piece = d.placed[color][i];
  d.placed[color].splice(i, 1);
  d.placedSquares[color].splice(i, 1);
  d.tray[color].push(piece.type);
  return true;
}

// Build the PositionState from the drafted layout (pawns included).
export function draftToPosition(d: DraftState): PositionState | null {
  if (d.tray.w.length !== 0 || d.tray.b.length !== 0) return null;
  if (d.mode === "sittuyin" && !validSittuyin(d)) return null;

  const board = emptyBoard();
  const wPawnRank = d.mode === "sittuyin" && d.pawnRank3 ? 2 : 1;
  const bPawnRank = d.mode === "sittuyin" && d.pawnRank3 ? 5 : 6;
  for (let f = 0; f < 8; f++) {
    board[makeSquare(f, wPawnRank)] = { color: "w", type: "p" };
    board[makeSquare(f, bPawnRank)] = { color: "b", type: "p" };
  }
  (["w", "b"] as Color[]).forEach((c) => {
    d.placed[c].forEach((p, i) => {
      board[d.placedSquares[c][i]] = p;
    });
  });
  // kings must exist on both sides
  const wk = findKingSquare(board, "w");
  const bk = findKingSquare(board, "b");
  if (wk < 0 || bk < 0) return null;

  const spec: StartSpec = { whiteRank: "........", blackRank: "........" };
  const state = createPosition(spec);
  state.board = board;
  // derive castling from actual placement
  const derive = (color: Color) => {
    const rank = color === "w" ? 0 : 7;
    let kingFile = -1;
    const rooks: number[] = [];
    for (let f = 0; f < 8; f++) {
      const p = board[makeSquare(f, rank)];
      if (p && p.color === color) {
        if (p.type === "k") kingFile = f;
        if (p.type === "r") rooks.push(f);
      }
    }
    return {
      kingFile,
      qRookFile: rooks.filter((f) => f < kingFile)[0] ?? -1,
      kRookFile: rooks.filter((f) => f > kingFile)[0] ?? -1,
      k: rooks.some((f) => f > kingFile),
      q: rooks.some((f) => f < kingFile),
    };
  };
  state.castling = { w: derive("w"), b: derive("b") };
  // Sittuyin two-rank deployment: castling only when all back rank on home rank
  if (d.twoRank) {
    state.castling = {
      w: { ...state.castling.w, k: false, q: false },
      b: { ...state.castling.b, k: false, q: false },
    };
  }
  return state;
}

function validSittuyin(d: DraftState): boolean {
  // Each side: king must be on home rank between the two rooks if castling is
  // desired; keep it simple & legal: king must be on the home rank (Makruk law).
  for (const c of ["w", "b"] as Color[]) {
    const homeRank = c === "w" ? 0 : 7;
    const kingIdx = d.placed[c].findIndex((p) => p.type === "k");
    if (kingIdx < 0) return false;
    const sq = d.placedSquares[c][kingIdx];
    if (Math.floor(sq / 8) !== homeRank) return false;
  }
  return true;
}

// Fischer constraint check for Pre-Chess: king between rooks, opposite bishops
export function fischerValid(placed: Piece[], squares: Square[]): boolean {
  const homeRank = Math.floor(squares[0] / 8);
  const backRank = new Array<string>(8).fill(".");
  placed.forEach((p, i) => {
    if (Math.floor(squares[i] / 8) === homeRank) {
      backRank[squares[i] % 8] = p.type.toUpperCase();
    }
  });
  const rank = backRank.join("");
  return isFischerRank(rank);
}

export function isFischerRank(rank: string): boolean {
  if (rank.length !== 8) return false;
  if (rank.indexOf("K") < 0) return false;
  const r1 = rank.indexOf("R");
  const r2 = rank.lastIndexOf("R");
  const k = rank.indexOf("K");
  if (!(r1 >= 0 && r2 >= 0 && k > r1 && k < r2)) return false;
  const bishopFiles = [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => rank[f] === "B");
  if (bishopFiles.length !== 2) return false;
  const a = bishopFiles[0] % 2;
  const b = bishopFiles[1] % 2;
  return a !== b;
}

export function placedBackRank(d: DraftState, color: Color): string {
  const homeRank = color === "w" ? 0 : 7;
  const rank = new Array<string>(8).fill(".");
  d.placed[color].forEach((p, i) => {
    if (Math.floor(d.placedSquares[color][i] / 8) === homeRank) {
      rank[d.placedSquares[color][i] % 8] = p.type.toUpperCase();
    }
  });
  return rank.join("");
}

// Bronstein online helpers ---------------------------------------------------

export async function bronsteinMakeCommit(
  d: DraftState,
  rank: string
): Promise<{ hash: string; salt: string }> {
  const salt = randomHex(16);
  const hash = await sha256Hex(salt + "|" + rank);
  d.bronsteinOnline.myRank = rank;
  d.bronsteinOnline.mySalt = salt;
  d.bronsteinOnline.myCommit = hash;
  return { hash, salt };
}

export async function bronsteinVerifyReveal(d: DraftState): Promise<boolean> {
  const o = d.bronsteinOnline;
  if (!o.theirCommit || !o.theirRank || !o.theirSalt) return false;
  const expect = await sha256Hex(o.theirSalt + "|" + o.theirRank);
  o.verified = expect === o.theirCommit;
  return o.verified;
}

export function rankToValidState(
  whiteRank: string,
  blackRank: string
): PositionState | null {
  if (
    !/^[KQRBNPkqrbnp]{8}$/.test(whiteRank.replace(/\./g, "")) ||
    !/^[KQRBNPkqrbnp]{8}$/.test(blackRank.replace(/\./g, ""))
  )
    return null;
  const spec: StartSpec = {
    whiteRank: whiteRank.toUpperCase(),
    blackRank: blackRank.toUpperCase(),
  };
  const state = createPosition(spec);
  const wk = findKingSquare(state.board, "w");
  const bk = findKingSquare(state.board, "b");
  if (wk < 0 || bk < 0) return null;
  // legality: exactly one king per side, neither king capturable immediately
  const wKings = state.board.filter((p) => p && p.color === "w" && p.type === "k");
  const bKings = state.board.filter((p) => p && p.color === "b" && p.type === "k");
  if (wKings.length !== 1 || bKings.length !== 1) return null;
  if (isSquareAttacked(state.board, bk, "w")) return null; // black king in check on move 1
  if (isSquareAttacked(state.board, wk, "b")) return null;
  return state;
}

// ---------------------------------------------------------------------------
//  Custom Architect: full 32-piece free board editor with legality validation.
// ---------------------------------------------------------------------------

export interface ArchitectState {
  board: (Piece | null)[];
  palette: PieceType[]; // pieces available in palette
  selected: { color: Color; type: PieceType } | "erase" | null;
  message: string;
  valid: boolean;
  fen: string;
}

export function newArchitectState(): ArchitectState {
  const spec: StartSpec = { whiteRank: "RNBQKBNR", blackRank: "RNBQKBNR" };
  const s = createPosition(spec);
  return {
    board: s.board,
    palette: ["k", "q", "r", "b", "n", "p"] as PieceType[],
    selected: null,
    message: "",
    valid: true,
    fen: stateToFen(s),
  };
}

export function architectValidate(a: ArchitectState): void {
  let wk = 0;
  let bk = 0;
  let wp = 0;
  let bp = 0;
  let others = 0;
  let ok = true;
  let msg = "";
  for (let sq = 0; sq < 64; sq++) {
    const p = a.board[sq];
    if (!p) continue;
    if (p.type === "k") {
      if (p.color === "w") wk++;
      else bk++;
    } else if (p.type === "p") {
      if (p.color === "w") wp++;
      else bp++;
      const r = Math.floor(sq / 8);
      if (r === 0 || r === 7) {
        ok = false;
        msg = "Pawns may not stand on the first or eighth rank.";
      }
    } else others++;
  }
  if (wk !== 1 || bk !== 1) {
    ok = false;
    msg = "Exactly one King per side is required.";
  }
  const wCount = a.board.filter((p) => p && p.color === "w").length;
  const bCount = a.board.filter((p) => p && p.color === "b").length;
  // Full 32-piece armies are the studio's guideline; imported studies and
  // composed endgames are also permitted (any legal position may be played).
  let countNote = "";
  if (wCount !== 16 || bCount !== 16) {
    countNote = ` (armies: White ${wCount}, Black ${bCount} — not a full 32-piece set)`;
  }
  const material: Record<Color, Record<string, number>> = {
    w: { q: 0, r: 0, b: 0, n: 0 },
    b: { q: 0, r: 0, b: 0, n: 0 },
  };
  for (const p of a.board) {
    if (p && p.type !== "k" && p.type !== "p") material[p.color][p.type]++;
  }
  if (
    material.w.q > 9 || material.w.r > 10 || material.w.b > 10 || material.w.n > 10 ||
    material.b.q > 9 || material.b.r > 10 || material.b.b > 10 || material.b.n > 10
  ) {
    ok = false;
    msg = "Promotion material exceeds a legal set.";
  }
  if (ok) {
    const bkSq = findKingSquare(a.board, "b");
    const wkSq = findKingSquare(a.board, "w");
    if (bkSq >= 0 && isSquareAttacked(a.board, bkSq, "w")) {
      ok = false;
      msg = "The Black King stands in check on move 1 — illegal.";
    } else if (wkSq >= 0 && isSquareAttacked(a.board, wkSq, "b")) {
      ok = false;
      msg = "The White King stands in check from Black — illegal.";
    }
  }
  void wp;
  void bp;
  void others;
  a.valid = ok;
  a.message = ok
    ? "Position legal — ready for the salon." + countNote
    : msg;
  if (ok) {
    const state: PositionState = {
      board: a.board.slice(),
      turn: "w",
      castling: deriveCastlingFromBoard(a.board),
      enPassant: null,
      halfmove: 0,
      fullmove: 1,
    };
    a.fen = stateToFen(state);
  }
}

function deriveCastlingFromBoard(board: (Piece | null)[]): {
  w: { kingFile: number; qRookFile: number; kRookFile: number; k: boolean; q: boolean };
  b: { kingFile: number; qRookFile: number; kRookFile: number; k: boolean; q: boolean };
} {
  const derive = (color: Color) => {
    const rank = color === "w" ? 0 : 7;
    let kingFile = -1;
    const rooks: number[] = [];
    for (let f = 0; f < 8; f++) {
      const p = board[makeSquare(f, rank)];
      if (p && p.color === color) {
        if (p.type === "k") kingFile = f;
        if (p.type === "r") rooks.push(f);
      }
    }
    return {
      kingFile,
      qRookFile: rooks.filter((f) => f < kingFile)[0] ?? -1,
      kRookFile: rooks.filter((f) => f > kingFile)[0] ?? -1,
      k: kingFile >= 0 && rooks.some((f) => f > kingFile),
      q: kingFile >= 0 && rooks.some((f) => f < kingFile),
    };
  };
  return { w: derive("w"), b: derive("b") };
}

export function architectToState(a: ArchitectState): PositionState | null {
  architectValidate(a);
  if (!a.valid) return null;
  return parseFen(a.fen);
}

// Export helpers shared with UI --------------------------------------------

export { decode960, encode960, FILES };
