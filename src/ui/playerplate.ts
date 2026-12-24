// ============================================================================
//  CHESS GENESIS — PlayerPlate: engraved nameplate with precision clock,
//  captured-pieces tray and dynamic material advantage score.
// ============================================================================

import { Color, Piece, PieceType } from "../engine/types";
import { pieceSvg } from "./pieces";
import { formatClock } from "./clock";

const ORDER: PieceType[] = ["q", "r", "b", "n", "p"];
const VALUE: Record<PieceType, number> = { q: 9, r: 5, b: 3, n: 3, p: 1, k: 0 };

export class PlayerPlate {
  root: HTMLElement;
  private color: Color;
  private nameEl: HTMLElement;
  private clockEl: HTMLElement;
  private captureEl: HTMLElement;
  private diffEl: HTMLElement;
  private subEl: HTMLElement;
  private name: string;
  private isLocalSeat = false;

  constructor(container: HTMLElement, color: Color, position: "top" | "bottom") {
    this.color = color;
    this.name = color === "w" ? "WHITE" : "BLACK";
    this.root = document.createElement("div");
    this.root.className = `player-plate plate-${position} plate-${color}`;
    this.root.innerHTML = `
      <div class="plate-identity">
        <span class="plate-seal seal-${color}">${color === "w" ? "♔" : "♚"}</span>
        <div class="plate-names">
          <span class="plate-name">${this.name}</span>
          <span class="plate-sub"></span>
        </div>
      </div>
      <div class="plate-captures"><span class="capture-tray"></span><span class="material-diff"></span></div>
      <div class="plate-clock"><span class="clock-time">--:--</span></div>
    `;
    this.nameEl = this.root.querySelector(".plate-name") as HTMLElement;
    this.subEl = this.root.querySelector(".plate-sub") as HTMLElement;
    this.clockEl = this.root.querySelector(".plate-clock") as HTMLElement;
    this.captureEl = this.root.querySelector(".capture-tray") as HTMLElement;
    this.diffEl = this.root.querySelector(".material-diff") as HTMLElement;
    container.appendChild(this.root);
  }

  setName(name: string): void {
    this.name = name;
    this.nameEl.textContent = name;
  }

  setSub(text: string): void {
    this.subEl.textContent = text;
  }

  setActive(active: boolean, lowTime: boolean): void {
    this.root.classList.toggle("plate-active", active);
    this.clockEl.classList.toggle("clock-low", lowTime && active);
    this.clockEl.classList.toggle("clock-low-idle", lowTime && !active);
  }

  setClock(ms: number, enabled: boolean, running: boolean): void {
    const t = this.clockEl.querySelector(".clock-time") as HTMLElement;
    t.textContent = enabled ? formatClock(ms) : "∞";
    this.root.classList.toggle("plate-clock-running", running);
    const low = enabled && ms < 30_000 && ms > 0;
    this.clockEl.classList.toggle("clock-low", low && running);
    this.clockEl.classList.toggle("clock-low-idle", low && !running);
  }

  setCaptures(captured: Piece[], materialDiff: number): void {
    // captured: pieces THIS player has taken
    const groups = new Map<PieceType, Piece[]>();
    for (const p of captured) {
      const arr = groups.get(p.type) ?? [];
      arr.push(p);
      groups.set(p.type, arr);
    }
    let html = "";
    for (const t of ORDER) {
      const arr = groups.get(t);
      if (!arr) continue;
      for (const p of arr) {
        html += `<span class="captured-piece">${pieceSvg(p.color, p.type)}</span>`;
      }
    }
    this.captureEl.innerHTML = html;
    if (materialDiff > 0) {
      this.diffEl.textContent = "+" + materialDiff;
      this.diffEl.classList.add("diff-ahead");
    } else {
      this.diffEl.textContent = "";
      this.diffEl.classList.remove("diff-ahead");
    }
  }

  setLocalSeat(isLocal: boolean): void {
    this.isLocalSeat = isLocal;
    this.root.classList.toggle("plate-you", isLocal);
  }

  seat(): Color {
    return this.color;
  }
}

export function materialScore(pieces: Piece[]): number {
  return pieces.reduce((acc, p) => acc + VALUE[p.type], 0);
}
