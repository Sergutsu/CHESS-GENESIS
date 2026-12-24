// ============================================================================
//  CHESS GENESIS — End-of-Game Royal Banner: non-destructive summary modal
//  with result, position ID played, PGN/X-FEN export and rematch actions.
// ============================================================================

import { GameResult, Color } from "../engine/types";

export interface EndBannerData {
  result: NonNullable<GameResult>;
  positionLabel: string; // e.g. "POSITION NO. 518 — CLASSICAL CHESS"
  xfen: string;
  pgn: string;
  myColor: Color | null; // null in local mode
  online: boolean;
}

export interface EndBannerCallbacks {
  onRematchSame: () => void;
  onNewDraw: () => void;
  onClose: () => void;
  onExportPgn: () => void;
  onExportFen: () => void;
  onRequestRematch: () => void; // online
}

export function resultTitle(res: NonNullable<GameResult>): {
  headline: string;
  sub: string;
  score: string;
} {
  const winnerName = (c: Color) => (c === "w" ? "White" : "Black");
  switch (res.kind) {
    case "checkmate":
      return {
        headline: `CHECKMATE — ${winnerName(res.winner).toUpperCase()} TRIUMPHS`,
        sub: "The King has fallen. The salon salutes the victor.",
        score: res.winner === "w" ? "1 – 0" : "0 – 1",
      };
    case "stalemate":
      return {
        headline: "STALEMATE",
        sub: "No lawful move remains — the crowns rest in peace.",
        score: "½ – ½",
      };
    case "timeout":
      return {
        headline: `TIME — ${winnerName(res.winner).toUpperCase()} WINS`,
        sub: "The sand has run from the rival glass.",
        score: res.winner === "w" ? "1 – 0" : "0 – 1",
      };
    case "agreement":
      return {
        headline: "DRAW BY AGREEMENT",
        sub: "Both players lay down their arms by mutual consent.",
        score: "½ – ½",
      };
    case "fifty-move":
      return {
        headline: "DRAW · FIFTY-MOVE LAW",
        sub: "Fifty moves without capture or pawn advance.",
        score: "½ – ½",
      };
    case "threefold":
      return {
        headline: "DRAW · THREEFOLD REPETITION",
        sub: "The same position has appeared thrice.",
        score: "½ – ½",
      };
    case "insufficient":
      return {
        headline: "DRAW · INSUFFICIENT MATERIAL",
        sub: "Neither army commands force enough to deliver mate.",
        score: "½ – ½",
      };
    case "resign":
      return {
        headline: `RESIGNATION — ${winnerName(res.winner).toUpperCase()} WINS`,
        sub: "The rival lowers the royal standard.",
        score: res.winner === "w" ? "1 – 0" : "0 – 1",
      };
  }
}

export class EndBanner {
  private overlay: HTMLElement;
  private cb: EndBannerCallbacks;

  constructor(cb: EndBannerCallbacks) {
    this.cb = cb;
    this.overlay = document.createElement("div");
    this.overlay.className = "modal-overlay end-overlay hidden";
  }

  open(data: EndBannerData): void {
    const { headline, sub, score } = resultTitle(data.result);
    this.overlay.innerHTML = "";
    const panel = document.createElement("div");
    panel.className = "end-panel";
    panel.innerHTML = `
      <div class="end-seal"><span>${score}</span></div>
      <div class="end-eyebrow">THE CHRONICLE CLOSES</div>
      <h2 class="end-headline">${headline}</h2>
      <p class="end-sub">${sub}</p>
      <div class="end-position">${data.positionLabel}</div>
      <div class="end-fen"><span class="end-fen-label">X-FEN</span><code>${escapeHtml(
        data.xfen
      )}</code></div>
      <div class="end-actions">
        ${
          data.online
            ? `<button class="gold-btn" data-act="request-rematch">REQUEST REMATCH</button>`
            : `<button class="gold-btn" data-act="rematch">REMATCH · SAME POSITION</button>`
        }
        <button class="${data.online ? "gold-btn" : "dark-btn"}" data-act="new-draw">NEW DRAW</button>
        <div class="end-export-row">
          <button class="mini-btn" data-act="pgn">⧉ EXPORT PGN</button>
          <button class="mini-btn" data-act="fen">⧉ EXPORT X-FEN</button>
          <button class="mini-btn" data-act="close">INSPECT BOARD</button>
        </div>
      </div>
    `;
    panel.querySelector("[data-act=rematch]")?.addEventListener("click", () => this.cb.onRematchSame());
    panel.querySelector("[data-act=request-rematch]")?.addEventListener("click", () => this.cb.onRequestRematch());
    panel.querySelector("[data-act=new-draw]")?.addEventListener("click", () => this.cb.onNewDraw());
    panel.querySelector("[data-act=pgn]")?.addEventListener("click", () => this.cb.onExportPgn());
    panel.querySelector("[data-act=fen]")?.addEventListener("click", () => this.cb.onExportFen());
    panel.querySelector("[data-act=close]")?.addEventListener("click", () => this.cb.onClose());
    this.overlay.appendChild(panel);
    this.overlay.classList.remove("hidden");
  }

  close(): void {
    this.overlay.classList.add("hidden");
  }

  attach(parent: HTMLElement): void {
    parent.appendChild(this.overlay);
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
