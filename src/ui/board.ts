// ============================================================================
//  CHESS GENESIS — BoardView: the 64-square marquetry board with full dual
//  input (drag-and-drop + click-to-move), Chess960 castling UX, tactical
//  annotations (right-click highlight / arrows), coordinates and clocks.
// ============================================================================

import { Color, Piece, Square, FILES, RANKS } from "../engine/types";
import { pieceSvg } from "./pieces";

export interface AnnotationArrow {
  from: Square;
  to: Square;
  color: "gold" | "crimson";
}

export interface BoardState {
  board: (Piece | null)[];
  flipped: boolean;
  lastMove: [Square, Square] | null;
  checkedKing: Square | null;
  selected: Square | null;
  legalTargets: Map<Square, { capture: boolean; castle: "k" | "q" | null }>;
  highlights: Map<Square, "gold" | "crimson">;
  arrows: AnnotationArrow[];
  ceremonyGlow: Square[]; // squares illuminated during the Draw ceremony
  ceremonyLocks: Map<Square, "gold" | "crimson">; // locked pieces during ceremony
  mirrorLines: boolean; // subtle gold vertical lines verifying mirrored ranks
  draftSquares: Square[]; // interactive draft targets
  draftActive: boolean;
  interactionLocked: boolean; // e.g. waiting for opponent in online play
}

export interface BoardCallbacks {
  onSquareClick: (sq: Square, ev: MouseEvent) => void;
  onDrop: (from: Square, to: Square) => void;
  onRightClickSquare: (sq: Square) => void;
  onRightDrag: (from: Square, to: Square) => void;
  onClearAnnotations: () => void;
  onDragStartPiece: (sq: Square) => boolean; // return false to cancel drag
}

export class BoardView {
  root: HTMLElement;
  private squares: HTMLElement[] = [];
  private pieceLayer: HTMLElement;
  private svgOverlay: SVGSVGElement;
  private coordFileTop: HTMLElement;
  private coordFileBottom: HTMLElement;
  private coordRankLeft: HTMLElement;
  private coordRankRight: HTMLElement;
  private state: BoardState;
  private cb: BoardCallbacks;
  private mountObserver: ResizeObserver | null = null;
  private lastFitSize = 0;

  // drag state
  private dragging: {
    from: Square;
    ghost: HTMLElement;
    over: Square | null;
    moved: boolean;
  } | null = null;
  private rightDrag: { from: Square; cur: { x: number; y: number } } | null = null;
  private pointerStart: { x: number; y: number } | null = null;

  constructor(container: HTMLElement, cb: BoardCallbacks) {
    this.cb = cb;
    this.state = {
      board: new Array(64).fill(null),
      flipped: false,
      lastMove: null,
      checkedKing: null,
      selected: null,
      legalTargets: new Map(),
      highlights: new Map(),
      arrows: [],
      ceremonyGlow: [],
      ceremonyLocks: new Map(),
      mirrorLines: false,
      draftSquares: [],
      draftActive: false,
      interactionLocked: false,
    };

    container.innerHTML = "";
    this.root = el("div", "board-root");

    const frame = el("div", "board-frame");
    this.root.appendChild(frame);

    // Baroque corner fleurons (purely decorative SVG, outside the 64 squares)
    frame.appendChild(fleuron("tl"));
    frame.appendChild(fleuron("tr"));
    frame.appendChild(fleuron("bl"));
    frame.appendChild(fleuron("br"));

    const inner = el("div", "board-inner");
    frame.appendChild(inner);

    this.coordFileTop = el("div", "coords coords-files coords-top");
    this.coordFileBottom = el("div", "coords coords-files coords-bottom");
    this.coordRankLeft = el("div", "coords coords-ranks coords-left");
    this.coordRankRight = el("div", "coords coords-ranks coords-right");
    frame.append(
      this.coordFileTop,
      this.coordFileBottom,
      this.coordRankLeft,
      this.coordRankRight
    );

    const grid = el("div", "board-grid");
    inner.appendChild(grid);
    for (let i = 0; i < 64; i++) {
      const sqEl = el("div", "square");
      sqEl.dataset.index = String(i);
      grid.appendChild(sqEl);
      this.squares.push(sqEl);
    }
    this.pieceLayer = el("div", "piece-layer");
    inner.appendChild(this.pieceLayer);

    this.svgOverlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.svgOverlay.setAttribute("class", "arrow-overlay");
    this.svgOverlay.setAttribute("viewBox", "0 0 8 8");
    inner.appendChild(this.svgOverlay);

    container.appendChild(this.root);
    this.bindInput();
    this.render();
    this.installSizing();
  }

  // ------------------------------------------------------------------
  //  Bulletproof square sizing: measure the mount and set explicit px.
  // ------------------------------------------------------------------

  private installSizing(): void {
    this.fitBoard();
    window.addEventListener("resize", () => this.fitBoard());
    if (typeof ResizeObserver !== "undefined" && this.root.parentElement) {
      this.mountObserver = new ResizeObserver(() => this.fitBoard());
      this.mountObserver.observe(this.root.parentElement);
    }
  }

  // Public: App calls this after layout-affecting renders (plate swaps,
  // banner strips, panel changes).
  refit(): void {
    this.fitBoard();
  }

  private fitBoard(): void {
    const mount = this.root.parentElement;
    if (!mount) return;
    let availW = mount.clientWidth;
    let availH = mount.clientHeight;
    // If the mount height has collapsed (very short viewports / first paint),
    // derive a sane square from the viewport instead of rendering a 0px board.
    if (availH < 60) {
      const vh = window.innerHeight || 640;
      availH = Math.max(availW * 0.92, Math.min(vh * 0.62, 720));
    }
    if (availW < 60) {
      const vw = window.innerWidth || 640;
      availW = Math.max(200, Math.min(vw * 0.92, 720));
    }
    const size = Math.max(220, Math.floor(Math.min(availW, availH)));
    if (size !== this.lastFitSize) {
      this.lastFitSize = size;
      this.root.style.width = size + "px";
      this.root.style.height = size + "px";
      // Publish the size so surrounding chrome (player plates) can align
      // exactly with the board edges.
      const col = mount.parentElement;
      if (col) col.style.setProperty("--board-size", size + "px");
    }
  }

  setState(patch: Partial<BoardState>): void {
    Object.assign(this.state, patch);
    this.render();
  }

  getState(): BoardState {
    return this.state;
  }

  clearAnnotations(): void {
    this.state.highlights.clear();
    this.state.arrows = [];
    this.renderOverlay();
    this.renderSquares();
  }

  // Map DOM grid index (visual position) to engine square.
  private visualToSquare(visualIndex: number): Square {
    if (!this.state.flipped) return visualIndex;
    const f = 7 - (visualIndex % 8);
    const r = 7 - Math.floor(visualIndex / 8);
    return r * 8 + f;
  }

  // The DOM grid renders children left->right, TOP->BOTTOM. This maps a DOM
  // child index to the engine square that belongs at that pixel position,
  // keeping square colours, highlights and pieces in exact agreement with
  // squareFromPoint() click resolution.
  private domIndexToSquare(domIndex: number): Square {
    const col = domIndex % 8; // 0..7 from left
    const rowFromTop = Math.floor(domIndex / 8); // 0..7 from top
    if (!this.state.flipped) {
      // White at the bottom: top row is rank 8.
      return (7 - rowFromTop) * 8 + col;
    }
    // Black at the bottom (board rotated 180°): top row is rank 1, files reversed.
    return rowFromTop * 8 + (7 - col);
  }
  private squareToVisual(sq: Square): number {
    if (!this.state.flipped) return sq;
    const f = 7 - (sq % 8);
    const r = 7 - Math.floor(sq / 8);
    return r * 8 + f;
  }

  squareFromPoint(x: number, y: number): Square | null {
    const rect = this.pieceLayer.getBoundingClientRect();
    const fx = (x - rect.left) / rect.width;
    const fy = (y - rect.top) / rect.height;
    if (fx < 0 || fx >= 1 || fy < 0 || fy >= 1) return null;
    const vf = Math.floor(fx * 8);
    const vr = 7 - Math.floor(fy * 8);
    const visual = vr * 8 + vf;
    return this.visualToSquare(visual);
  }

  // ---------------- Input ----------------

  private bindInput(): void {
    const layer = this.root;

    layer.addEventListener("pointerdown", (ev) => {
      const sq = this.squareFromPoint(ev.clientX, ev.clientY);
      if (sq === null) return;
      if (ev.button === 2) {
        ev.preventDefault();
        this.rightDrag = { from: sq, cur: { x: ev.clientX, y: ev.clientY } };
        return;
      }
      if (ev.button !== 0) return;
      this.pointerStart = { x: ev.clientX, y: ev.clientY };
      const piece = this.state.board[sq];
      if (piece && !this.state.interactionLocked && this.cb.onDragStartPiece(sq)) {
        this.beginDrag(sq, ev);
      } else if (piece && this.state.draftActive && !this.state.interactionLocked) {
        if (this.cb.onDragStartPiece(sq)) this.beginDrag(sq, ev);
      }
    });

    window.addEventListener("pointermove", (ev) => {
      if (this.dragging) this.moveDrag(ev);
      if (this.rightDrag) {
        this.rightDrag.cur = { x: ev.clientX, y: ev.clientY };
        this.renderOverlay();
      }
    });

    window.addEventListener("pointerup", (ev) => {
      if (ev.button === 2 && this.rightDrag) {
        const from = this.rightDrag.from;
        const to = this.squareFromPoint(ev.clientX, ev.clientY);
        this.rightDrag = null;
        this.renderOverlay();
        if (to !== null && to !== from) this.cb.onRightDrag(from, to);
        else this.cb.onRightClickSquare(from);
        return;
      }
      if (ev.button !== 0) return;
      if (this.dragging) {
        const { from, moved } = this.dragging;
        const to = this.squareFromPoint(ev.clientX, ev.clientY);
        this.endDrag();
        if (moved && to !== null && to !== from) {
          this.cb.onDrop(from, to);
          return;
        }
        if (moved && to === null) {
          this.renderPieces();
          return;
        }
        // no meaningful drag: treat as click
        const clickSq = this.squareFromPoint(ev.clientX, ev.clientY);
        if (clickSq !== null) this.cb.onSquareClick(clickSq, ev as unknown as MouseEvent);
        return;
      }
      // plain click (no drag begun)
      if (this.pointerStart) {
        const dx = Math.abs(ev.clientX - this.pointerStart.x);
        const dy = Math.abs(ev.clientY - this.pointerStart.y);
        this.pointerStart = null;
        if (dx < 6 && dy < 6) {
          const sq = this.squareFromPoint(ev.clientX, ev.clientY);
          if (sq !== null) this.cb.onSquareClick(sq, ev as unknown as MouseEvent);
        }
      }
    });

    layer.addEventListener("contextmenu", (ev) => ev.preventDefault());
    layer.addEventListener("dragstart", (ev) => ev.preventDefault());
  }

  private beginDrag(sq: Square, ev: PointerEvent): void {
    const piece = this.state.board[sq];
    if (!piece) return;
    const ghost = el("div", "drag-ghost");
    ghost.innerHTML = pieceSvg(piece.color, piece.type);
    document.body.appendChild(ghost);
    const size = this.pieceLayer.getBoundingClientRect().width / 8;
    ghost.style.width = size * 0.95 + "px";
    ghost.style.height = size * 0.95 + "px";
    this.dragging = { from: sq, ghost, over: null, moved: false };
    this.moveDrag(ev);
    this.renderPieces();
  }

  private moveDrag(ev: PointerEvent): void {
    if (!this.dragging) return;
    const { ghost } = this.dragging;
    ghost.style.left = ev.clientX + "px";
    ghost.style.top = ev.clientY + "px";
    if (this.pointerStart) {
      const dx = Math.abs(ev.clientX - this.pointerStart.x);
      const dy = Math.abs(ev.clientY - this.pointerStart.y);
      if (dx > 4 || dy > 4) this.dragging.moved = true;
    }
    const over = this.squareFromPoint(ev.clientX, ev.clientY);
    if (over !== this.dragging.over) {
      this.dragging.over = over;
      this.renderSquares();
    }
  }

  private endDrag(): void {
    if (!this.dragging) return;
    this.dragging.ghost.remove();
    this.dragging = null;
    this.pointerStart = null;
    this.renderSquares();
  }

  // ---------------- Rendering ----------------

  render(): void {
    this.renderSquares();
    this.renderPieces();
    this.renderCoords();
    this.renderOverlay();
  }

  private renderCoords(): void {
    // Non-flipped (White at the bottom): ranks run 8..1 top->bottom.
    // Flipped (Black at the bottom): ranks run 1..8 top->bottom, files h..a.
    const files = this.state.flipped ? [...FILES].reverse() : FILES;
    const ranks = this.state.flipped ? RANKS : [...RANKS].reverse();
    this.coordFileTop.innerHTML = files.map((f) => `<span>${f}</span>`).join("");
    this.coordFileBottom.innerHTML = files.map((f) => `<span>${f}</span>`).join("");
    this.coordRankLeft.innerHTML = ranks.map((r) => `<span>${r}</span>`).join("");
    this.coordRankRight.innerHTML = ranks.map((r) => `<span>${r}</span>`).join("");
  }

  private renderSquares(): void {
    const s = this.state;
    for (let visual = 0; visual < 64; visual++) {
      const elSq = this.squares[visual];
      const sq = this.domIndexToSquare(visual);
      const f = sq % 8;
      const r = Math.floor(sq / 8);
      const light = (f + r) % 2 === 1;
      let cls = "square " + (light ? "sq-light" : "sq-dark");
      if (s.lastMove && (s.lastMove[0] === sq || s.lastMove[1] === sq))
        cls += " sq-last";
      if (s.selected === sq) cls += " sq-selected";
      if (s.checkedKing === sq) cls += " sq-check";
      const target = s.legalTargets.get(sq);
      if (target) {
        cls += target.capture ? " sq-capture" : " sq-dot";
        if (target.castle) cls += " sq-castle";
      }
      const hl = s.highlights.get(sq);
      if (hl) cls += hl === "gold" ? " sq-hl-gold" : " sq-hl-crimson";
      if (s.ceremonyGlow.includes(sq)) cls += " sq-ceremony-glow";
      const lock = s.ceremonyLocks.get(sq);
      if (lock) cls += lock === "gold" ? " sq-lock-gold" : " sq-lock-crimson";
      if (s.draftActive && s.draftSquares.includes(sq)) cls += " sq-draft";
      if (this.dragging && this.dragging.over === sq) cls += " sq-dropover";
      if (this.dragging && this.dragging.from === sq) cls += " sq-dragsrc";
      elSq.className = cls;
      // castle badge
      if (target?.castle) {
        if (!elSq.querySelector(".castle-badge")) {
          const badge = el("div", "castle-badge");
          badge.innerHTML = castleCrownSvg();
          badge.title = target.castle === "k" ? "Castle O-O" : "Castle O-O-O";
          elSq.appendChild(badge);
        }
      } else {
        elSq.querySelector(".castle-badge")?.remove();
      }
    }
    // mirror verification lines during the sealed ceremony
    this.root.classList.toggle("mirror-lines", s.mirrorLines);
  }

  private renderPieces(): void {
    const s = this.state;
    let html = "";
    for (let sq = 0; sq < 64; sq++) {
      const p = s.board[sq];
      if (!p) continue;
      if (this.dragging && this.dragging.from === sq && this.dragging.moved) {
        // hide original while dragging
        continue;
      }
      const visual = this.squareToVisual(sq);
      const vf = visual % 8;
      const vr = 7 - Math.floor(visual / 8);
      const draggingClass =
        this.dragging && this.dragging.from === sq ? " piece-lifted" : "";
      html += `<div class="piece-slot${draggingClass}" style="left:${
        vf * 12.5
      }%;top:${vr * 12.5}%">${pieceSvg(p.color, p.type)}</div>`;
    }
    this.pieceLayer.innerHTML = html;
  }

  private renderOverlay(): void {
    const s = this.state;
    let inner = "";
    for (const a of s.arrows) {
      inner += arrowSvg(a, this.state.flipped);
    }
    // Live arrow preview while the right mouse button is held and dragged.
    if (this.rightDrag) {
      const to = this.squareFromPoint(this.rightDrag.cur.x, this.rightDrag.cur.y);
      if (to !== null && to !== this.rightDrag.from) {
        inner += arrowSvg(
          { from: this.rightDrag.from, to, color: "gold" },
          this.state.flipped
        );
      }
    }
    this.svgOverlay.innerHTML = inner;
  }
}

// ---------------------------------------------------------------------------
//  SVG helpers
// ---------------------------------------------------------------------------

function el(tag: string, cls: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

function fleuron(corner: string): HTMLElement {
  const d = el("div", "fleuron fleuron-" + corner);
  d.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true">
    <path d="M4 36 C4 18 18 4 36 4 M8 36 C8 22 22 8 36 8 M14 36 C14 27 27 14 36 14"
      fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M4 30 C10 30 12 28 12 22 C12 16 10 12 4 12" fill="none" stroke="currentColor" stroke-width="1.2"/>
    <circle cx="7" cy="7" r="2.2" fill="currentColor"/>
  </svg>`;
  return d;
}

function castleCrownSvg(): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 8 L5.5 13 H18.5 L21 8 L16.5 10.5 L12 6 L7.5 10.5 Z" fill="#D4AF37" stroke="#231710" stroke-width="1.2" stroke-linejoin="round"/>
    <rect x="5.5" y="14" width="13" height="4" rx="0.8" fill="#D4AF37" stroke="#231710" stroke-width="1.2"/>
  </svg>`;
}

function squareCenter(sq: Square, flipped: boolean): { x: number; y: number } {
  let f = sq % 8;
  let r = Math.floor(sq / 8);
  if (flipped) {
    f = 7 - f;
    r = 7 - r;
  }
  return { x: f + 0.5, y: 7 - r + 0.5 };
}

export function arrowSvg(a: AnnotationArrow, flipped: boolean): string {
  const from = squareCenter(a.from, flipped);
  const to = squareCenter(a.to, flipped);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.01) return "";
  const ux = dx / len;
  const uy = dy / len;
  const shorten = Math.min(0.42, len * 0.45);
  const ex = to.x - ux * shorten;
  const ey = to.y - uy * shorten;
  const sx = from.x + ux * 0.32;
  const sy = from.y + uy * 0.32;
  const color = a.color === "gold" ? "#D4AF37" : "#9E2A2B";
  const headW = 0.34;
  const headL = 0.42;
  const px = -uy;
  const py = ux;
  return `<g opacity="0.82">
    <line x1="${sx}" y1="${sy}" x2="${ex - ux * headL * 0.6}" y2="${
    ey - uy * headL * 0.6
  }" stroke="${color}" stroke-width="0.16" stroke-linecap="round"/>
    <polygon points="${ex},${ey} ${ex - ux * headL + px * headW},${ey - uy * headL + py * headW} ${
    ex - ux * headL - px * headW
  },${ey - uy * headL - py * headW}" fill="${color}"/>
  </g>`;
}


export { squareCenter };
