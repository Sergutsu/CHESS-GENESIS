// ============================================================================
//  CHESS GENESIS — Game state machine, SAN, history/replay, result detection
// ============================================================================

import {
  Color,
  GameResult,
  Move,
  MoveRecord,
  Piece,
  PositionState,
  Square,
  fileOf,
  rankOf,
  squareName,
  FILES,
  RANKS,
} from "./types";
import {
  castlingField,
  cloneState,
  findKingSquare,
  generateLegal,
  isSquareAttacked,
  makeMoveState,
  stateToFen,
  boardToPlacement,
} from "./chess";

export function computeSan(state: PositionState, move: Move): string {
  if (move.flag === "kingCastle") return "O-O";
  if (move.flag === "queenCastle") return "O-O-O";

  const legal = generateLegal(state);
  const to = squareName(move.to);
  let san = "";

  if (move.piece === "p") {
    if (move.flag === "enPassant" || move.captured) {
      san += FILES[fileOf(move.from)] + "x";
    }
    san += to;
    if (move.promotion) san += "=" + move.promotion.toUpperCase();
  } else {
    san += move.piece.toUpperCase();
    const others = legal.filter(
      (m) =>
        m.piece === move.piece &&
        m.to === move.to &&
        m.from !== move.from
    );
    if (others.length > 0) {
      const sameFile = others.some((m) => fileOf(m.from) === fileOf(move.from));
      const sameRank = others.some((m) => rankOf(m.from) === rankOf(move.from));
      if (!sameFile) san += FILES[fileOf(move.from)];
      else if (!sameRank) san += RANKS[rankOf(move.from)];
      else san += squareName(move.from);
    }
    if (move.captured) san += "x";
    san += to;
  }

  // check / checkmate suffix
  const after = makeMoveState(state, move);
  const moverColor = state.turn;
  const enemy: Color = moverColor === "w" ? "b" : "w";
  const ks = findKingSquare(after.board, enemy);
  const givesCheck = ks >= 0 && isSquareAttacked(after.board, ks, moverColor);
  if (givesCheck) {
    const enemyLegal = generateLegal(after);
    san += enemyLegal.length === 0 ? "#" : "+";
  }
  return san;
}

function positionKey(state: PositionState): string {
  const ep = state.enPassant === null ? "-" : squareName(state.enPassant);
  return `${boardToPlacement(state.board)} ${state.turn} ${castlingField(
    state
  )} ${ep}`;
}

export function insufficientMaterial(board: (Piece | null)[]): boolean {
  const material: Record<Color, Record<string, number>> = {
    w: { n: 0, b: 0, r: 0, q: 0, p: 0 },
    b: { n: 0, b: 0, r: 0, q: 0, p: 0 },
  };
  const bishops: Record<Color, number[]> = { w: [], b: [] };
  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!p || p.type === "k") continue;
    if (p.type === "b") bishops[p.color].push(sq);
    else material[p.color][p.type]++;
  }
  const wCount =
    material.w.n + material.w.b + material.w.r + material.w.q + material.w.p;
  const bCount =
    material.b.n + material.b.b + material.b.r + material.b.q + material.b.p;
  // No pawns/rooks/queens on either side.
  const onlyMinors =
    wCount + bCount === bishops.w.length + bishops.b.length;
  if (!onlyMinors) return false;
  const totalMinor = bishops.w.length + bishops.b.length + material.w.n + material.b.n;
  if (totalMinor === 0) return true; // K vs K
  if (totalMinor === 1) return true; // K + single minor vs K
  // KB vs KB with bishops on same color
  if (
    bishops.w.length === 1 &&
    bishops.b.length === 1 &&
    material.w.n === 0 &&
    material.b.n === 0
  ) {
    const cw = (bishops.w[0] & 1) === 0 ? "dark" : "light";
    const cb = (bishops.b[0] & 1) === 0 ? "dark" : "light";
    return cw === cb;
  }
  return false;
}

export class Game {
  startState: PositionState;
  startFen: string;
  line: Move[] = [];
  viewIndex = 0; // how many moves applied for the *viewed* position
  forcedResult: GameResult = null;

  constructor(state: PositionState, startFen?: string) {
    this.startState = cloneState(state);
    this.startFen = startFen ?? stateToFen(state);
  }

  // Replay start state + first viewIndex moves.
  currentState(): PositionState {
    let s = cloneState(this.startState);
    for (let i = 0; i < this.viewIndex; i++) {
      s = makeMoveState(s, this.line[i]);
    }
    return s;
  }

  // The actual game position = end of the line.
  gameState(): PositionState {
    let s = cloneState(this.startState);
    for (const m of this.line) s = makeMoveState(s, m);
    return s;
  }

  legalMoves(): Move[] {
    return generateLegal(this.currentState());
  }

  // Find a legal move matching from/to (+ optional promotion). Returns null if
  // the move is illegal from the current view.
  findMove(from: Square, to: Square, promotion?: string): Move | null {
    const legal = this.legalMoves();
    const candidates = legal.filter((m) => m.from === from && m.to === to);
    if (candidates.length === 0) return null;
    if (promotion) {
      const p = candidates.find((m) => m.promotion === promotion);
      if (p) return p;
    }
    // default to queen promotion when ambiguous
    return candidates.find((m) => m.promotion === "q") ?? candidates[0];
  }

  // Play a move at the current view (truncates any redo branch).
  play(move: Move): MoveRecord {
    const state = this.currentState();
    const san = computeSan(state, move);
    const next = makeMoveState(state, move);
    const enemyColor: Color = state.turn === "w" ? "b" : "w";
    const ks = findKingSquare(next.board, enemyColor);
    const givesCheck =
      ks >= 0 && isSquareAttacked(next.board, ks, state.turn);
    const enemyLegal = givesCheck ? generateLegal(next) : [];
    const givesMate = givesCheck && enemyLegal.length === 0;

    const record: MoveRecord = {
      move,
      prev: cloneState(state),
      capturedPiece:
        move.flag === "enPassant"
          ? { color: enemyColor, type: "p" }
          : state.board[move.to],
      isCheck: givesCheck,
      isCheckmate: givesMate,
      san,
    };

    // truncate redo branch
    this.line = this.line.slice(0, this.viewIndex);
    this.line.push(move);
    this.viewIndex = this.line.length;
    return record;
  }

  canUndo(): boolean {
    return this.viewIndex > 0;
  }
  canRedo(): boolean {
    return this.viewIndex < this.line.length;
  }
  undo(): boolean {
    if (this.viewIndex > 0) {
      this.viewIndex--;
      return true;
    }
    return false;
  }
  redo(): boolean {
    if (this.viewIndex < this.line.length) {
      this.viewIndex++;
      return true;
    }
    return false;
  }
  jumpTo(index: number): void {
    this.viewIndex = Math.max(0, Math.min(this.line.length, index));
  }
  reset(newState?: PositionState, startFen?: string): void {
    if (newState) {
      this.startState = cloneState(newState);
      this.startFen = startFen ?? stateToFen(newState);
    }
    this.line = [];
    this.viewIndex = 0;
    this.forcedResult = null;
  }

  // ---- Result detection (on the actual game position) ----
  private repetitionCount(): number {
    const keys: string[] = [positionKey(this.startState)];
    let s = cloneState(this.startState);
    for (const m of this.line) {
      s = makeMoveState(s, m);
      keys.push(positionKey(s));
    }
    const target = keys[keys.length - 1];
    return keys.filter((k) => k === target).length;
  }

  result(): GameResult {
    if (this.forcedResult) return this.forcedResult;
    const state = this.gameState();
    const legal = generateLegal(state);
    const inCheck = isSquareAttacked(
      state.board,
      findKingSquare(state.board, state.turn),
      state.turn === "w" ? "b" : "w"
    );
    if (legal.length === 0) {
      if (inCheck)
        return { kind: "checkmate", winner: state.turn === "w" ? "b" : "w" };
      return { kind: "stalemate" };
    }
    if (state.halfmove >= 100) return { kind: "fifty-move" };
    if (this.repetitionCount() >= 3) return { kind: "threefold" };
    if (insufficientMaterial(state.board)) return { kind: "insufficient" };
    return null;
  }

  isInCheck(): boolean {
    const state = this.currentState();
    const ks = findKingSquare(state.board, state.turn);
    return ks >= 0 && isSquareAttacked(state.board, ks, state.turn === "w" ? "b" : "w");
  }

  // PGN export (minimal but valid).
  toPgn(): string {
    let pgn = "";
    for (let i = 0; i < this.line.length; i++) {
      const moveNo = Math.floor(i / 2) + 1;
      if (i % 2 === 0) pgn += `${moveNo}. `;
      pgn += this.sanFor(i) + " ";
    }
    const res = this.result();
    if (res) {
      if (res.kind === "checkmate")
        pgn += res.winner === "w" ? "1-0" : "0-1";
      else pgn += "1/2-1/2";
    }
    return pgn.trim();
  }

  private sanFor(index: number): string {
    let state = cloneState(this.startState);
    for (let i = 0; i < index; i++) state = makeMoveState(state, this.line[i]);
    return computeSan(state, this.line[index]);
  }

  xfen(): string {
    return stateToFen(this.gameState());
  }
}
