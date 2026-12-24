// ============================================================================
//  CHESS GENESIS — MoveLedger: two-column engraved SAN ledger with click-to-
//  jump ply inspection and replay step controls.
// ============================================================================

export interface LedgerCallbacks {
  onJump: (ply: number) => void; // 0 = start position, n = after n plies
}

export class MoveLedger {
  root: HTMLElement;
  private listEl: HTMLElement;
  private controlsEl: HTMLElement;
  private cb: LedgerCallbacks;
  private sans: string[] = [];
  private viewIndex = 0;
  private fullmoveStart = 1;

  constructor(container: HTMLElement, cb: LedgerCallbacks) {
    this.cb = cb;
    this.root = document.createElement("div");
    this.root.className = "ledger";
    this.root.innerHTML = `
      <div class="ledger-head">
        <span class="ledger-title">MOVEMENT LEDGER</span>
        <span class="ledger-sub">SAN · algebraic notation</span>
      </div>
      <div class="ledger-cols">
        <span class="ledger-col-head ledger-col-num">№</span>
        <span class="ledger-col-head">WHITE</span>
        <span class="ledger-col-head">BLACK</span>
      </div>
    `;
    this.listEl = document.createElement("div");
    this.listEl.className = "ledger-list";
    this.root.appendChild(this.listEl);
    this.controlsEl = document.createElement("div");
    this.controlsEl.className = "ledger-controls";
    this.controlsEl.innerHTML = `
      <button class="lbtn" data-act="start" title="Jump to start (↑ / Home)">|‹</button>
      <button class="lbtn" data-act="prev" title="Previous move (←)">‹</button>
      <button class="lbtn" data-act="next" title="Next move (→)">›</button>
      <button class="lbtn" data-act="end" title="Jump to end (↓ / End)">›|</button>
    `;
    this.controlsEl.addEventListener("click", (ev) => {
      const act = (ev.target as HTMLElement).closest("button")?.dataset.act;
      if (!act) return;
      if (act === "start") this.cb.onJump(0);
      else if (act === "prev") this.cb.onJump(Math.max(0, this.viewIndex - 1));
      else if (act === "next")
        this.cb.onJump(Math.min(this.sans.length, this.viewIndex + 1));
      else if (act === "end") this.cb.onJump(this.sans.length);
    });
    this.root.appendChild(this.controlsEl);
    this.listEl.addEventListener("click", (ev) => {
      const plyAttr = (ev.target as HTMLElement).closest("[data-ply]")?.getAttribute("data-ply");
      if (plyAttr !== null && plyAttr !== undefined) {
        this.cb.onJump(parseInt(plyAttr, 10));
      }
    });
    container.appendChild(this.root);
  }

  update(sans: string[], viewIndex: number): void {
    this.sans = sans;
    this.viewIndex = viewIndex;
    this.render();
  }

  private render(): void {
    if (this.sans.length === 0) {
      this.listEl.innerHTML = `<div class="ledger-empty">No moves recorded yet.<br/>The chronicle awaits its first entry.</div>`;
    } else {
      let html = "";
      const rows = Math.ceil(this.sans.length / 2);
      for (let row = 0; row < rows; row++) {
        const num = this.fullmoveStart + row;
        const wIdx = row * 2;
        const bIdx = row * 2 + 1;
        const w = this.sans[wIdx];
        const b = this.sans[bIdx];
        html += `<div class="ledger-row">
          <span class="ledger-num">${num}.</span>
          ${
            w !== undefined
              ? `<span class="ledger-san ${this.cls(wIdx + 1)}" data-ply="${wIdx + 1}">${escapeHtml(w)}</span>`
              : `<span class="ledger-san ledger-san-empty">···</span>`
          }
          ${
            b !== undefined
              ? `<span class="ledger-san ${this.cls(bIdx + 1)}" data-ply="${bIdx + 1}">${escapeHtml(b)}</span>`
              : `<span class="ledger-san ledger-san-empty">···</span>`
          }
        </div>`;
      }
      this.listEl.innerHTML = html;
      const active = this.listEl.querySelector(".san-active");
      active?.scrollIntoView({ block: "nearest" });
    }
    // disable controls at boundaries
    const btns = this.controlsEl.querySelectorAll("button");
    (btns[0] as HTMLButtonElement).disabled = this.viewIndex === 0;
    (btns[1] as HTMLButtonElement).disabled = this.viewIndex === 0;
    (btns[2] as HTMLButtonElement).disabled = this.viewIndex >= this.sans.length;
    (btns[3] as HTMLButtonElement).disabled = this.viewIndex >= this.sans.length;
  }

  private cls(ply: number): string {
    let c = "";
    if (ply === this.viewIndex) c += " san-active";
    else if (ply < this.viewIndex) c += " san-played";
    else c += " san-future";
    return c.trim();
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
