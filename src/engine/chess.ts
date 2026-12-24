// ============================================================================
//  CHESS GENESIS — Pure Rules Engine (move generation, castling, FEN/X-FEN)
// ============================================================================

import {
  Color,
  Piece,
  PieceType,
  PositionState,
  Square,
  Move,
  CastlingInfo,
  FILES,
  fileOf,
  rankOf,
  makeSquare,
  squareName,
  parseSquare,
  DARK_FILES,
} from "./types";

const WHITE = "w";
const BLACK = "b";

export function emptyBoard(): (Piece | null)[] {
  return new Array(64).fill(null);
}

export function cloneBoard(board: (Piece | null)[]): (Piece | null)[] {
  return board.slice();
}

export function cloneState(s: PositionState): PositionState {
  return {
    board: s.board.slice(),
    turn: s.turn,
    castling: {
      w: { ...s.castling.w },
      b: { ...s.castling.b },
    },
    enPassant: s.enPassant,
    halfmove: s.halfmove,
    fullmove: s.fullmove,
  };
}

// ---------------------------------------------------------------------------
//  FEN / X-FEN parsing & serialization
// ---------------------------------------------------------------------------

function isUpper(c: string): boolean {
  return c >= "A" && c <= "Z";
}
// `charToPiece` with explicit color: back-rank strings are written in
// uppercase ("RNBQKBNR") for BOTH sides, so color must be given explicitly.
function charToPiece(c: string, color?: Color): Piece {
  const col: Color = color ?? (isUpper(c) ? "w" : "b");
  const type = c.toLowerCase() as PieceType;
  return { color: col, type };
}

export interface StartSpec {
  whiteRank: string; // 8 chars a1..h1
  blackRank: string; // 8 chars a8..h8
  whitePawnRank?: number; // rank index (0..7), default 1
  blackPawnRank?: number; // rank index, default 6
  noCastling?: boolean;
}

export function createPosition(spec: StartSpec): PositionState {
  const board = emptyBoard();
  const wRank = spec.whitePawnRank ?? 1;
  const bRank = spec.blackPawnRank ?? 6;
  for (let f = 0; f < 8; f++) {
    if (spec.whiteRank[f] !== ".")
      board[makeSquare(f, 0)] = charToPiece(spec.whiteRank[f], "w");
    if (spec.blackRank[f] !== ".")
      board[makeSquare(f, 7)] = charToPiece(spec.blackRank[f], "b");
    board[makeSquare(f, wRank)] = { color: "w", type: "p" };
    board[makeSquare(f, bRank)] = { color: "b", type: "p" };
  }
  const w = deriveCastling(board, "w", spec.noCastling);
  const b = deriveCastling(board, "b", spec.noCastling);
  return {
    board,
    turn: "w",
    castling: { w, b },
    enPassant: null,
    halfmove: 0,
    fullmove: 1,
  };
}

function deriveCastling(
  board: (Piece | null)[],
  color: Color,
  noCastling?: boolean
): CastlingInfo {
  const rank = color === "w" ? 0 : 7;
  let kingFile = -1;
  const rookFiles: number[] = [];
  for (let f = 0; f < 8; f++) {
    const p = board[makeSquare(f, rank)];
    if (p && p.color === color) {
      if (p.type === "k") kingFile = f;
      else if (p.type === "r") rookFiles.push(f);
    }
  }
  const qRookFile = rookFiles.filter((f) => f < kingFile).sort((a, b) => a - b)[0] ?? -1;
  const kRookFile = rookFiles.filter((f) => f > kingFile).sort((a, b) => a - b)[0] ?? -1;
  return {
    kingFile,
    qRookFile,
    kRookFile,
    k: !noCastling && kRookFile >= 0,
    q: !noCastling && qRookFile >= 0,
  };
}

export function parseFen(fen: string): PositionState {
  const parts = fen.trim().split(/\s+/);
  const placement = parts[0];
  const turn: Color = (parts[1] as Color) ?? "w";
  const castlingField = parts[2] ?? "-";
  const epStr = parts[3] ?? "-";
  const halfmove = parts[4] ? parseInt(parts[4], 10) : 0;
  const fullmove = parts[5] ? parseInt(parts[5], 10) : 1;

  const board = emptyBoard();
  const rows = placement.split("/");
  // rows[0] is rank 8 (top), rows[7] is rank 1.
  for (let r = 0; r < 8; r++) {
    const rank = 7 - r;
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= "1" && ch <= "8") {
        f += parseInt(ch, 10);
      } else {
        board[makeSquare(f, rank)] = charToPiece(ch);
        f++;
      }
    }
  }

  const w: CastlingInfo = { kingFile: -1, qRookFile: -1, kRookFile: -1, k: false, q: false };
  const b: CastlingInfo = { kingFile: -1, qRookFile: -1, kRookFile: -1, k: false, q: false };

  const findKing = (color: Color): number => {
    for (let sq = 0; sq < 64; sq++) {
      const p = board[sq];
      if (p && p.color === color && p.type === "k") return sq;
    }
    return -1;
  };
  w.kingFile = fileOf(findKing("w"));
  b.kingFile = fileOf(findKing("b"));

  if (castlingField && castlingField !== "-") {
    for (const ch of castlingField) {
      if (ch === "K") {
        w.kRookFile = 7;
        w.k = true;
      } else if (ch === "Q") {
        w.qRookFile = 0;
        w.q = true;
      } else if (ch === "k") {
        b.kRookFile = 7;
        b.k = true;
      } else if (ch === "q") {
        b.qRookFile = 0;
        b.q = true;
      } else {
        const file = FILES.indexOf(ch.toLowerCase());
        const color: Color = isUpper(ch) ? "w" : "b";
        const ci = color === "w" ? w : b;
        if (file < ci.kingFile) {
          ci.qRookFile = file;
          ci.q = true;
        } else {
          ci.kRookFile = file;
          ci.k = true;
        }
      }
    }
  }

  const enPassant =
    epStr && epStr !== "-" ? parseSquare(epStr) : null;

  return { board, turn, castling: { w, b }, enPassant, halfmove, fullmove };
}

export function castlingField(state: PositionState): string {
  const w = state.castling.w;
  const b = state.castling.b;
  let s = "";
  if (w.q) s += FILES[w.qRookFile].toUpperCase();
  if (w.k) s += FILES[w.kRookFile].toUpperCase();
  if (b.q) s += FILES[b.qRookFile];
  if (b.k) s += FILES[b.kRookFile];
  return s === "" ? "-" : s;
}

export function boardToPlacement(board: (Piece | null)[]): string {
  let rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let row = "";
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = board[makeSquare(f, r)];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          row += empty;
          empty = 0;
        }
        const c = p.type;
        row += p.color === "w" ? c.toUpperCase() : c.toLowerCase();
      }
    }
    if (empty > 0) row += empty;
    rows.push(row);
  }
  return rows.join("/");
}

export function stateToFen(state: PositionState): string {
  const ep = state.enPassant === null ? "-" : squareName(state.enPassant);
  return `${boardToPlacement(state.board)} ${state.turn} ${castlingField(
    state
  )} ${ep} ${state.halfmove} ${state.fullmove}`;
}

// ---------------------------------------------------------------------------
//  Attack detection
// ---------------------------------------------------------------------------

// (fileDelta, rankDelta) pairs — immune to board-edge wraparound.
const KNIGHT_DELTAS: [number, number][] = [
  [1, 2], [2, 1], [2, -1], [1, -2],
  [-1, -2], [-2, -1], [-2, 1], [-1, 2],
];
const KING_DELTAS: [number, number][] = [
  [1, 0], [1, 1], [0, 1], [-1, 1],
  [-1, 0], [-1, -1], [0, -1], [1, -1],
];
const BISHOP_DIRS: [number, number][] = [
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];
const ROOK_DIRS: [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

function onBoard(sq: Square): boolean {
  return sq >= 0 && sq < 64;
}

function inBounds(f: number, r: number): boolean {
  return f >= 0 && f < 8 && r >= 0 && r < 8;
}

export function isSquareAttacked(
  board: (Piece | null)[],
  target: Square,
  byColor: Color
): boolean {
  const tf = fileOf(target);
  const tr = rankOf(target);

  // Pawns
  if (byColor === "w") {
    // white pawn attacks upward; attacker sits one rank below
    if (tr >= 1) {
      if (tf >= 1) {
        const p = board[target - 9];
        if (p && p.color === "w" && p.type === "p") return true;
      }
      if (tf <= 6) {
        const p = board[target - 7];
        if (p && p.color === "w" && p.type === "p") return true;
      }
    }
  } else {
    if (tr <= 6) {
      if (tf >= 1) {
        const p = board[target + 7];
        if (p && p.color === "b" && p.type === "p") return true;
      }
      if (tf <= 6) {
        const p = board[target + 9];
        if (p && p.color === "b" && p.type === "p") return true;
      }
    }
  }

  // Knights
  for (const [df, dr] of KNIGHT_DELTAS) {
    const f = tf + df;
    const r = tr + dr;
    if (!inBounds(f, r)) continue;
    const p = board[makeSquare(f, r)];
    if (p && p.color === byColor && p.type === "n") return true;
  }

  // King
  for (const [df, dr] of KING_DELTAS) {
    const f = tf + df;
    const r = tr + dr;
    if (!inBounds(f, r)) continue;
    const p = board[makeSquare(f, r)];
    if (p && p.color === byColor && p.type === "k") return true;
  }

  // Sliding: bishop/queen diagonals
  for (const [df, dr] of BISHOP_DIRS) {
    let f = tf + df;
    let r = tr + dr;
    while (inBounds(f, r)) {
      const p = board[makeSquare(f, r)];
      if (p) {
        if (p.color === byColor && (p.type === "b" || p.type === "q")) return true;
        break;
      }
      f += df;
      r += dr;
    }
  }
  // Sliding: rook/queen orthogonals
  for (const [df, dr] of ROOK_DIRS) {
    let f = tf + df;
    let r = tr + dr;
    while (inBounds(f, r)) {
      const p = board[makeSquare(f, r)];
      if (p) {
        if (p.color === byColor && (p.type === "r" || p.type === "q")) return true;
        break;
      }
      f += df;
      r += dr;
    }
  }

  return false;
}

export function findKingSquare(board: (Piece | null)[], color: Color): Square {
  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (p && p.color === color && p.type === "k") return sq;
  }
  return -1;
}

export function kingInCheck(state: PositionState): boolean {
  const ks = findKingSquare(state.board, state.turn);
  if (ks < 0) return false;
  return isSquareAttacked(state.board, ks, state.turn === "w" ? "b" : "w");
}

// ---------------------------------------------------------------------------
//  Move generation
// ---------------------------------------------------------------------------

function addPawnMove(
  moves: Move[],
  from: Square,
  to: Square,
  color: Color,
  board: (Piece | null)[],
  ep: Square | null,
  promoRank: number
) {
  const isPromo = rankOf(to) === promoRank;
  if (isPromo) {
    for (const pt of ["q", "r", "b", "n"] as PieceType[]) {
      moves.push({
        from,
        to,
        piece: "p",
        color,
        promotion: pt,
        flag: "promotion",
        captured: board[to] ? board[to]!.type : undefined,
      });
    }
  } else {
    const captured = board[to] ? board[to]!.type : undefined;
    const flag =
      to === ep && board[to] === null && fileOf(to) !== fileOf(from)
        ? "enPassant"
        : "normal";
    moves.push({
      from,
      to,
      piece: "p",
      color,
      captured,
      flag,
    });
  }
}

export function generatePseudoLegal(state: PositionState): Move[] {
  const board = state.board;
  const color = state.turn;
  const enemy: Color = color === "w" ? "b" : "w";
  const moves: Move[] = [];
  const promoRank = color === "w" ? 7 : 0;
  const startRank = color === "w" ? 1 : 6;
  const fwd = color === "w" ? 8 : -8;

  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!p || p.color !== color) continue;
    const f = fileOf(sq);
    const r = rankOf(sq);

    if (p.type === "p") {
      const one = sq + fwd;
      if (onBoard(one) && board[one] === null) {
        addPawnMove(moves, sq, one, color, board, state.enPassant, promoRank);
        // double push
        const two = one + fwd;
        if (r === startRank && board[two] === null) {
          moves.push({
            from: sq,
            to: two,
            piece: "p",
            color,
            flag: "doublePush",
          });
        }
      }
      // captures
      for (const df of [-1, 1]) {
        const tf = f + df;
        if (tf < 0 || tf > 7) continue;
        const cap = sq + fwd + df;
        if (!onBoard(cap)) continue;
        const tp = board[cap];
        if (tp && tp.color === enemy) {
          addPawnMove(moves, sq, cap, color, board, state.enPassant, promoRank);
        } else if (cap === state.enPassant) {
          addPawnMove(moves, sq, cap, color, board, state.enPassant, promoRank);
        }
      }
    } else if (p.type === "n") {
      for (const [df, dr] of KNIGHT_DELTAS) {
        const tf = f + df;
        const tr = r + dr;
        if (!inBounds(tf, tr)) continue;
        const to = makeSquare(tf, tr);
        const tp = board[to];
        if (!tp || tp.color === enemy) {
          moves.push({
            from: sq,
            to,
            piece: "n",
            color,
            captured: tp ? tp.type : undefined,
            flag: "normal",
          });
        }
      }
    } else if (p.type === "k") {
      for (const [df, dr] of KING_DELTAS) {
        const tf = f + df;
        const tr = r + dr;
        if (!inBounds(tf, tr)) continue;
        const to = makeSquare(tf, tr);
        const tp = board[to];
        if (!tp || tp.color === enemy) {
          moves.push({
            from: sq,
            to,
            piece: "k",
            color,
            captured: tp ? tp.type : undefined,
            flag: "normal",
          });
        }
      }
      // castling handled below
    } else {
      // sliding pieces
      const dirs =
        p.type === "b"
          ? BISHOP_DIRS
          : p.type === "r"
          ? ROOK_DIRS
          : [...BISHOP_DIRS, ...ROOK_DIRS];
      for (const [df, dr] of dirs) {
        let tf = f + df;
        let tr = r + dr;
        while (inBounds(tf, tr)) {
          const to = makeSquare(tf, tr);
          const tp = board[to];
          if (!tp) {
            moves.push({ from: sq, to, piece: p.type, color, flag: "normal" });
          } else {
            if (tp.color === enemy) {
              moves.push({
                from: sq,
                to,
                piece: p.type,
                color,
                captured: tp.type,
                flag: "normal",
              });
            }
            break;
          }
          tf += df;
          tr += dr;
        }
      }
    }
  }

  // Castling (exact FIDE Chess960)
  addCastlingMoves(moves, state, color);
  return moves;
}

function castlingRookSquares(
  state: PositionState,
  color: Color,
  side: "k" | "q"
): { kingFrom: Square; kingTo: Square; rookFrom: Square; rookTo: Square } | null {
  const ci = state.castling[color];
  if (side === "k" && !ci.k) return null;
  if (side === "q" && !ci.q) return null;
  const rank = color === "w" ? 0 : 7;
  const kingFrom = makeSquare(ci.kingFile, rank);
  const kingTo = makeSquare(side === "k" ? 6 : 2, rank);
  const rookFrom = makeSquare(side === "k" ? ci.kRookFile : ci.qRookFile, rank);
  const rookTo = makeSquare(side === "k" ? 5 : 3, rank);
  return { kingFrom, kingTo, rookFrom, rookTo };
}

function addCastlingMoves(
  moves: Move[],
  state: PositionState,
  color: Color
) {
  const enemy: Color = color === "w" ? "b" : "w";
  for (const side of ["k", "q"] as const) {
    const info = castlingRookSquares(state, color, side);
    if (!info) continue;
    const { kingFrom, kingTo, rookFrom, rookTo } = info;

    // King must not be in check.
    if (isSquareAttacked(state.board, kingFrom, enemy)) continue;

    // Squares between king start/end and rook start/end must be empty except
    // for the castling king and the castling rook themselves.
    const kingMin = Math.min(fileOf(kingFrom), fileOf(kingTo));
    const kingMax = Math.max(fileOf(kingFrom), fileOf(kingTo));
    const rookMin = Math.min(fileOf(rookFrom), fileOf(rookTo));
    const rookMax = Math.max(fileOf(rookFrom), fileOf(rookTo));
    const rank = color === "w" ? 0 : 7;
    let blocked = false;
    for (let f = kingMin; f <= kingMax; f++) {
      const sq = makeSquare(f, rank);
      const p = state.board[sq];
      if (p && sq !== kingFrom && sq !== rookFrom) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      for (let f = rookMin; f <= rookMax; f++) {
        const sq = makeSquare(f, rank);
        const p = state.board[sq];
        if (p && sq !== kingFrom && sq !== rookFrom) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) continue;

    // The king's start, crossing, and destination squares must not be attacked.
    let attacked = false;
    for (let f = kingMin; f <= kingMax; f++) {
      const sq = makeSquare(f, rank);
      if (isSquareAttacked(state.board, sq, enemy)) {
        attacked = true;
        break;
      }
    }
    if (attacked) continue;

    moves.push({
      from: kingFrom,
      to: kingTo,
      piece: "k",
      color,
      flag: side === "k" ? "kingCastle" : "queenCastle",
      rookFrom,
      rookTo,
    });
  }
}

// Apply a move to a copy of the state; returns the new state.
export function makeMoveState(state: PositionState, move: Move): PositionState {
  const next = cloneState(state);
  const board = next.board;
  const color = move.color;
  const mover = board[move.from]!;

  // Captured en-passant pawn sits behind the destination.
  if (move.flag === "enPassant") {
    const capSq = makeSquare(fileOf(move.to), rankOf(move.from));
    board[capSq] = null;
  }

  // Move the piece (with promotion). For castling, capture the rook BEFORE
  // anything is written: in the adjacent K/R swap case (Kf1, Rg1 -> Kg1, Rf1)
  // the king's destination is the rook's origin.
  let castlingRook: Piece | null = null;
  if (move.flag === "kingCastle" || move.flag === "queenCastle") {
    castlingRook = board[move.rookFrom!]!;
  }

  board[move.from] = null;
  const moved: Piece = {
    color: mover.color,
    type: move.promotion ?? mover.type,
  };
  board[move.to] = moved;

  // Castling rook relocation — FIDE: both the king and the rook vacate their
  // starting squares before either lands. Required for the adjacent K/R swap
  // case (e.g. Kf1, Rg1 -> Kg1, Rf1), where writing the rook after the king
  // would overwrite the just-placed king.
  if (move.flag === "kingCastle" || move.flag === "queenCastle") {
    board[move.from] = null;
    board[move.rookFrom!] = null;
    board[move.to] = moved;
    board[move.rookTo!] = castlingRook;
  }

  // Update castling rights
  const ci = next.castling[color];
  if (mover.type === "k") {
    ci.k = false;
    ci.q = false;
  } else if (mover.type === "r") {
    if (fileOf(move.from) === ci.kRookFile) ci.k = false;
    if (fileOf(move.from) === ci.qRookFile) ci.q = false;
  }
  // Capturing a rook on its start square removes the opponent's right.
  const enemy: Color = color === "w" ? "b" : "w";
  const eci = next.castling[enemy];
  if (move.to !== move.from) {
    if (fileOf(move.to) === eci.kRookFile) eci.k = false;
    if (fileOf(move.to) === eci.qRookFile) eci.q = false;
  }

  // En passant target
  if (move.flag === "doublePush") {
    next.enPassant = makeSquare(fileOf(move.from), (rankOf(move.from) + rankOf(move.to)) / 2);
  } else {
    next.enPassant = null;
  }

  // Halfmove clock
  if (mover.type === "p" || move.captured) next.halfmove = 0;
  else next.halfmove = state.halfmove + 1;

  // Turn & fullmove
  if (color === "b") next.fullmove = state.fullmove + 1;
  next.turn = enemy;

  return next;
}

// Generate only legal moves (filtering out those leaving own king in check).
export function generateLegal(state: PositionState): Move[] {
  const pseudo = generatePseudoLegal(state);
  const legal: Move[] = [];
  const color = state.turn;
  for (const m of pseudo) {
    const after = makeMoveState(state, m);
    const ks = findKingSquare(after.board, color);
    if (ks < 0) continue;
    if (!isSquareAttacked(after.board, ks, color === "w" ? "b" : "w")) {
      legal.push(m);
    }
  }
  return legal;
}

// Does this move capture the enemy king? (only relevant if generating for a
// side with no king — not used here, kept for completeness)
export function isCapture(move: Move): boolean {
  return !!move.captured || move.flag === "enPassant";
}

export { WHITE, BLACK, DARK_FILES };
