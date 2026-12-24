// ============================================================================
//  CHESS GENESIS — GameController: orchestrates engine, clocks, captures,
//  draw ceremony state and event emission for the UI + netplay layers.
// ============================================================================

import {
  Color,
  GameResult,
  Move,
  MoveRecord,
  Piece,
  PieceType,
  PositionState,
  Square,
  STARTING_FEN,
  squareName,
} from "../engine/types";
import { cloneState, createPosition, parseFen, stateToFen } from "../engine/chess";
import { Game } from "../engine/game";
import {
  GeneratedPosition,
  SystemId,
  generatePosition,
  positionFromSeed,
} from "../engine/variants";
import { ChessClock, TimeControl, TIME_CONTROLS } from "./clock";

export type GamePhase =
  | "lobby" // pre-game: variant selection + draw ceremony
  | "draft" // interactive drafting (Pre-Chess / Bronstein / Sittuyin / Custom)
  | "playing"
  | "over";

export interface DrawStep {
  title: string;
  detail: string;
}

export interface CapturedSummary {
  byWhite: Piece[]; // pieces White has captured (black pieces)
  byBlack: Piece[];
  materialDiff: number; // positive => White ahead
}

export interface ControllerEvents {
  change: () => void; // generic re-render trigger
  move: (rec: MoveRecord) => void;
  result: (res: GameResult) => void;
  ceremonyStep: (step: number) => void;
  promotionNeeded: (from: Square, to: Square, color: Color) => void;
  flag: (color: Color) => void;
}

const PIECE_VALUE: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export class GameController {
  game: Game;
  clock: ChessClock;
  position: GeneratedPosition;
  phase: GamePhase = "lobby";
  systemId: SystemId = "c960";
  timeControl: TimeControl = TIME_CONTROLS[0];
  noCastling = false;
  autoFlip = false;
  flipped = false;
  seat: Color = "w"; // which side the local user sits on (online)
  annotationsClearTick = 0;
  lastMoveSquares: [Square, Square] | null = null;
  drawStepIndex = -1; // -1 = ceremony not running, 0..4 steps, 5 = sealed
  drawSeed: number | null = null;
  bronsteinLocked: Record<Color, boolean> = { w: false, b: false };
  pendingPromotion: { from: Square; to: Square; color: Color } | null = null;
  autoFlipSeat: Color | null = null;

  private events: Partial<ControllerEvents> = {};

  constructor() {
    this.position = generatePosition("c960");
    this.game = new Game(createPosition(this.position.spec));
    this.clock = new ChessClock(this.timeControl, {
      onTick: () => this.events.change?.(),
      onFlag: (c) => this.handleFlag(c),
    });
  }

  on<K extends keyof ControllerEvents>(ev: K, fn: ControllerEvents[K]): void {
    this.events[ev] = fn;
  }
  private emit<K extends keyof ControllerEvents>(ev: K, ...args: Parameters<ControllerEvents[K]>): void {
    const fn = this.events[ev] as ((...a: unknown[]) => void) | undefined;
    fn?.(...args);
  }

  // ---------------- Position / variant management ----------------

  selectSystem(id: SystemId): void {
    this.systemId = id;
    this.phase = "lobby";
    this.drawStepIndex = -1;
    this.bronsteinLocked = { w: false, b: false };
    this.customStartState = null;
    this.newDraw();
  }

  newDraw(seed?: number): GeneratedPosition {
    this.position =
      seed !== undefined && this.systemId === "c960"
        ? positionFromSeed(seed)
        : generatePosition(this.systemId);
    if (this.noCastling) this.position.spec.noCastling = true;
    this.drawSeed = this.position.seed ?? null;
    if (!this.customStartState) {
      this.game = new Game(createPosition(this.position.spec), undefined);
    } else {
      this.game = new Game(cloneState(this.customStartState), undefined);
    }
    this.lastMoveSquares = null;
    this.pendingPromotion = null;
    this.emit("change");
    return this.position;
  }

  // Custom starting position (drafted / architected / imported X-FEN). When
  // set, beginMatch and rematch(same) use it instead of the generated spec.
  customStartState: PositionState | null = null;

  loadPositionState(state: PositionState, fen?: string): void {
    this.customStartState = cloneState(state);
    this.game = new Game(state, fen ?? stateToFen(state));
    this.lastMoveSquares = null;
    this.emit("change");
  }

  // Instant deal: skip ceremony, go straight to sealed position.
  instantDeal(): void {
    if (this.position.drawStyle === "draft") {
      this.phase = "draft";
    } else {
      this.drawStepIndex = 5;
    }
    this.emit("change");
  }

  beginCeremony(): void {
    this.drawStepIndex = 0;
    this.emit("ceremonyStep", 0);
    this.emit("change");
  }

  advanceCeremony(): number {
    if (this.drawStepIndex >= 5) return this.drawStepIndex;
    this.drawStepIndex++;
    this.emit("ceremonyStep", this.drawStepIndex);
    this.emit("change");
    return this.drawStepIndex;
  }

  beginMatch(): void {
    let state: PositionState;
    if (this.customStartState) {
      state = cloneState(this.customStartState);
      if (this.noCastling) {
        state.castling = {
          w: { ...state.castling.w, k: false, q: false },
          b: { ...state.castling.b, k: false, q: false },
        };
      }
    } else {
      const spec = { ...this.position.spec };
      if (this.noCastling) spec.noCastling = true;
      state = createPosition(spec);
    }
    this.game = new Game(state);
    this.phase = "playing";
    this.lastMoveSquares = null;
    this.drawStepIndex = 5;
    this.clock.setControl(this.timeControl);
    if (this.timeControl.baseMs > 0) this.clock.start("w");
    this.emit("change");
  }

  setTimeControl(tc: TimeControl): void {
    this.timeControl = tc;
    this.clock.setControl(tc);
    this.emit("change");
  }

  setNoCastling(v: boolean): void {
    this.noCastling = v;
    this.emit("change");
  }

  // ---------------- Moves ----------------

  tryMove(from: Square, to: Square): MoveRecord | "promotion" | null {
    if (this.phase !== "playing") return null;
    if (this.game.result()) return null;
    const state = this.game.currentState();
    const legal = this.game.legalMoves().filter((m) => m.from === from && m.to === to);
    if (legal.length === 0) return null;
    if (legal.some((m) => m.promotion) && !legal.every((m) => !m.promotion)) {
      this.pendingPromotion = { from, to, color: state.turn };
      this.emit("promotionNeeded", from, to, state.turn);
      return "promotion";
    }
    return this.playMove(legal[0]);
  }

  promote(piece: "q" | "r" | "b" | "n"): MoveRecord | null {
    if (!this.pendingPromotion) return null;
    const { from, to } = this.pendingPromotion;
    this.pendingPromotion = null;
    const m = this.game.findMove(from, to, piece);
    if (!m) return null;
    return this.playMove(m);
  }

  cancelPromotion(): void {
    this.pendingPromotion = null;
    this.emit("change");
  }

  playMove(move: Move): MoveRecord {
    const mover = move.color;
    const rec = this.game.play(move);
    this.lastMoveSquares = [move.from, move.to];
    if (this.timeControl.baseMs > 0) this.clock.moveDone(mover);
    if (this.autoFlip && this.phase === "playing") {
      this.flipped = !this.flipped;
    }
    this.emit("move", rec);
    const res = this.game.result();
    if (res) {
      this.phase = "over";
      this.clock.pause();
      this.emit("result", res);
    }
    this.emit("change");
    return rec;
  }

  // Apply a network-received move identified by from/to/promotion (the netplay
  // layer has already validated turn ownership).
  applyRemoteMove(from: Square, to: Square, promotion?: string): MoveRecord | null {
    const m = this.game.findMove(from, to, promotion);
    if (!m) return null;
    return this.playMove(m);
  }

  undoMove(): boolean {
    if (this.phase !== "playing" && this.phase !== "over") return false;
    const had = this.game.canUndo();
    if (!had) return false;
    // In a finished game, undo re-opens play.
    if (this.phase === "over") {
      this.phase = "playing";
      this.game.forcedResult = null;
    }
    this.game.undo();
    this.game.line = this.game.line.slice(0, this.game.viewIndex);
    this.lastMoveSquares =
      this.game.line.length > 0
        ? [
            this.game.line[this.game.line.length - 1].from,
            this.game.line[this.game.line.length - 1].to,
          ]
        : null;
    this.annotationsClearTick++;
    this.emit("change");
    return true;
  }

  jumpTo(index: number): void {
    this.game.jumpTo(index);
    if (this.game.viewIndex > 0) {
      const m = this.game.line[this.game.viewIndex - 1];
      this.lastMoveSquares = [m.from, m.to];
    } else {
      this.lastMoveSquares = null;
    }
    this.emit("change");
  }

  // ---------------- Game end by agreement / resignation ----------------

  resign(color: Color): void {
    if (this.phase !== "playing") return;
    this.game.forcedResult = {
      kind: "resign",
      winner: color === "w" ? "b" : "w",
      loser: color,
    };
    this.phase = "over";
    this.clock.pause();
    this.emit("result", this.game.forcedResult);
    this.emit("change");
  }

  agreeDraw(): void {
    if (this.phase !== "playing") return;
    this.game.forcedResult = { kind: "agreement" };
    this.phase = "over";
    this.clock.pause();
    this.emit("result", this.game.forcedResult);
    this.emit("change");
  }

  declareTimeout(loser: Color): void {
    if (this.phase !== "playing") return;
    this.game.forcedResult = { kind: "timeout", winner: loser === "w" ? "b" : "w", loser };
    this.phase = "over";
    this.clock.pause();
    this.emit("result", this.game.forcedResult);
    this.emit("change");
  }

  private handleFlag(color: Color): void {
    if (this.phase !== "playing") return;
    // Opponent may have insufficient mating material -> draw.
    const state = this.game.currentState();
    const winner: Color = color === "w" ? "b" : "w";
    const winnerPieces = state.board.filter(
      (p) => p && p.color === winner && p.type !== "k"
    );
    if (winnerPieces.length === 0) {
      this.game.forcedResult = { kind: "insufficient" };
      this.phase = "over";
      this.emit("result", this.game.forcedResult);
      this.emit("change");
      return;
    }
    this.declareTimeout(color);
  }

  rematch(samePosition: boolean): void {
    if (samePosition) {
      let state: PositionState;
      if (this.customStartState) {
        state = cloneState(this.customStartState);
      } else {
        state = createPosition(this.position.spec);
      }
      this.game = new Game(state);
      this.phase = "playing";
      this.lastMoveSquares = null;
      this.game.forcedResult = null;
      this.clock.setControl(this.timeControl);
      if (this.timeControl.baseMs > 0) this.clock.start("w");
    } else {
      this.phase = "lobby";
      this.drawStepIndex = -1;
      this.customStartState = null;
      this.newDraw();
    }
    this.emit("change");
  }

  backToLobby(): void {
    this.phase = "lobby";
    this.drawStepIndex = -1;
    this.clock.pause();
    this.emit("change");
  }

  // ---------------- Derived data ----------------

  captured(): CapturedSummary {
    const byWhite: Piece[] = [];
    const byBlack: Piece[] = [];
    let diff = 0;
    const line = this.game.line.slice(0, this.game.viewIndex);
    for (const move of line) {
      if (!move.captured && move.flag !== "enPassant") continue;
      const capColor: Color = move.color === "w" ? "b" : "w";
      const piece: Piece = { color: capColor, type: move.captured ?? "p" };
      if (move.color === "w") {
        byWhite.push(piece);
        diff += PIECE_VALUE[piece.type];
      } else {
        byBlack.push(piece);
        diff -= PIECE_VALUE[piece.type];
      }
    }
    return { byWhite, byBlack, materialDiff: diff };
  }

  turn(): Color {
    return this.game.currentState().turn;
  }

  positionState(): PositionState {
    return this.game.currentState();
  }

  // King squares for check rendering (viewed position).
  checkedKingSquare(): Square | null {
    if (!this.game.isInCheck()) return null;
    const s = this.game.currentState();
    for (let sq = 0; sq < 64; sq++) {
      const p = s.board[sq];
      if (p && p.type === "k" && p.color === s.turn) return sq;
    }
    return null;
  }

  fenNow(): string {
    return this.game.xfen();
  }

  startFenNow(): string {
    return this.game.startFen;
  }

  sanList(): string[] {
    return this.computeAllSans();
  }

  private sanCache: { key: string; sans: string[] } = { key: "", sans: [] };

  computeAllSans(): string[] {
    const key =
      this.game.startFen +
      "|" +
      this.game.line
        .map((m) => squareName(m.from) + squareName(m.to) + (m.promotion ?? ""))
        .join(",");
    if (this.sanCache.key === key) return this.sanCache.sans;
    const out: string[] = [];
    const tmp = new Game(this.game.startState);
    for (const m of this.game.line) {
      out.push(_computeSan(tmp.currentState(), m));
      tmp.line.push(m);
      tmp.viewIndex = tmp.line.length;
    }
    this.sanCache = { key, sans: out };
    return out;
  }
}

// Local SAN helper import (avoids circular-import surprises).
import { computeSan as _computeSan } from "../engine/game";

export { STARTING_FEN, parseFen };
export type { GameResult };
