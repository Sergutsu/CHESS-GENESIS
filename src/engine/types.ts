// ============================================================================
//  CHESS GENESIS — Core Engine Types & Constants
//  Self-contained, library-free chess + Chess960 rules engine.
// ============================================================================

export type Color = "w" | "b";
export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";

export interface Piece {
  color: Color;
  type: PieceType;
}

// Square indexing: 0..63, little-endian rank-file (LERF).
//   file = sq % 8   (0=a .. 7=h)
//   rank = sq / 8   (0=rank1 .. 7=rank8)
// White home rank = rank index 0; Black home rank = rank index 7.
export type Square = number; // 0..63

export const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
export const RANKS = ["1", "2", "3", "4", "5", "6", "7", "8"];

export function fileOf(sq: Square): number {
  return sq & 7;
}
export function rankOf(sq: Square): number {
  return sq >> 3;
}
export function makeSquare(file: number, rank: number): Square {
  return rank * 8 + file;
}
export function squareName(sq: Square): string {
  return FILES[fileOf(sq)] + RANKS[rankOf(sq)];
}
export function parseSquare(name: string): Square {
  const f = FILES.indexOf(name[0]);
  const r = RANKS.indexOf(name[1]);
  return makeSquare(f, r);
}

export type CastlingSide = "k" | "q";

export interface CastlingInfo {
  kingFile: number; // file where the king started
  qRookFile: number; // file of the queenside (a-side) rook start
  kRookFile: number; // file of the kingside (h-side) rook start
  k: boolean; // kingside right still available
  q: boolean; // queenside right still available
}

export interface PositionState {
  board: (Piece | null)[]; // length 64
  turn: Color;
  castling: { w: CastlingInfo; b: CastlingInfo };
  enPassant: Square | null; // target square (behind a pawn that just double-pushed)
  halfmove: number; // halfmove clock (for 50-move rule)
  fullmove: number;
}

export type MoveFlag =
  | "normal"
  | "doublePush"
  | "enPassant"
  | "kingCastle"
  | "queenCastle"
  | "promotion";

export interface Move {
  from: Square;
  to: Square;
  piece: PieceType;
  color: Color;
  captured?: PieceType; // type of captured piece (on `to` or ep target)
  promotion?: PieceType; // 'q'|'r'|'b'|'n'
  flag: MoveFlag;
  // For castling, from=king origin, to=king destination (g/c file).
  rookFrom?: Square;
  rookTo?: Square;
  san?: string; // filled by notation generator when needed
}

export type GameResult =
  | { kind: "checkmate"; winner: Color }
  | { kind: "stalemate" }
  | { kind: "timeout"; winner: Color; loser: Color }
  | { kind: "agreement" }
  | { kind: "fifty-move" }
  | { kind: "threefold" }
  | { kind: "insufficient" }
  | { kind: "resign"; winner: Color; loser: Color }
  | null;

export interface MoveRecord {
  move: Move;
  prev: PositionState; // state BEFORE the move
  capturedPiece: Piece | null; // the actual piece captured (incl. ep)
  isCheck: boolean;
  isCheckmate: boolean;
  san: string;
  // snapshot metadata for repetition & status
}

export const STARTING_FEN =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

// Dark back-rank squares (a,c,e,g => files 0,2,4,6) and light (b,d,f,h => 1,3,5,7)
export const DARK_FILES = [0, 2, 4, 6];
export const LIGHT_FILES = [1, 3, 5, 7];
