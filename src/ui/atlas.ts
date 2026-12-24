// ============================================================================
//  CHESS GENESIS — Position Atlas modal: the complete, searchable catalogue
//  of every documented 8×8 / 32-piece starting system in chess history.
// ============================================================================

import { SYSTEMS, SystemDef, SystemId } from "../engine/variants";

export interface AtlasCallbacks {
  onPick: (id: SystemId) => void;
  onClose: () => void;
}

export class PositionAtlas {
  private overlay: HTMLElement;
  private cb: AtlasCallbacks;

  constructor(cb: AtlasCallbacks) {
    this.cb = cb;
    this.overlay = document.createElement("div");
    this.overlay.className = "modal-overlay atlas-overlay hidden";
    this.overlay.addEventListener("click", (ev) => {
      if (ev.target === this.overlay) this.cb.onClose();
    });
  }

  open(currentId: SystemId): void {
    this.overlay.innerHTML = "";
    const panel = document.createElement("div");
    panel.className = "atlas-panel";
    panel.innerHTML = `
      <div class="atlas-head">
        <div>
          <div class="atlas-eyebrow">THE COMPLETE CATALOGUE</div>
          <h2 class="atlas-title">POSITION ATLAS</h2>
          <div class="atlas-sub">Every documented 8×8 · 32-piece starting system in the chronicles of chess</div>
        </div>
        <button class="icon-btn atlas-close" title="Close (Esc)">✕</button>
      </div>
      <div class="atlas-search-row">
        <input type="search" class="atlas-search" placeholder="Search systems — e.g. Fischer, Lawrence, Benko, Shatranj…" spellcheck="false"/>
      </div>
      <div class="atlas-body"></div>
    `;
    const body = panel.querySelector(".atlas-body") as HTMLElement;
    const search = panel.querySelector(".atlas-search") as HTMLInputElement;

    const groups: { name: string; items: SystemDef[] }[] = [];
    for (const sys of SYSTEMS) {
      let g = groups.find((x) => x.name === sys.group);
      if (!g) {
        g = { name: sys.group, items: [] };
        groups.push(g);
      }
      g.items.push(sys);
    }

    const renderList = (filter: string) => {
      const q = filter.trim().toLowerCase();
      body.innerHTML = "";
      for (const g of groups) {
        const items = g.items.filter(
          (s) =>
            !q ||
            s.name.toLowerCase().includes(q) ||
            s.blurb.toLowerCase().includes(q) ||
            s.group.toLowerCase().includes(q) ||
            s.count.toLowerCase().includes(q)
        );
        if (items.length === 0) continue;
        const sec = document.createElement("div");
        sec.className = "atlas-group";
        sec.innerHTML = `<div class="atlas-group-title">${g.name}</div>`;
        for (const sys of items) {
          const card = document.createElement("button");
          card.className =
            "atlas-card" + (sys.id === currentId ? " atlas-card-active" : "");
          card.innerHTML = `
            <div class="atlas-card-head">
              <span class="atlas-card-name">${sys.name}</span>
              <span class="atlas-count">${sys.count}</span>
            </div>
            <div class="atlas-card-blurb">${sys.blurb}</div>
            <div class="atlas-card-cta">${
              sys.id === currentId ? "CURRENT SYSTEM" : "DEAL THIS SYSTEM"
            }</div>
          `;
          card.addEventListener("click", () => this.cb.onPick(sys.id));
          sec.appendChild(card);
        }
        body.appendChild(sec);
      }
      if (!body.innerHTML) {
        body.innerHTML = `<div class="atlas-empty">No system matches “${filter}”.</div>`;
      }
    };

    renderList("");
    search.addEventListener("input", () => renderList(search.value));
    (panel.querySelector(".atlas-close") as HTMLElement).addEventListener(
      "click",
      () => this.cb.onClose()
    );
    this.overlay.appendChild(panel);
    this.overlay.classList.remove("hidden");
    window.setTimeout(() => search.focus(), 60);
  }

  close(): void {
    this.overlay.classList.add("hidden");
    this.overlay.innerHTML = "";
  }

  attach(parent: HTMLElement): void {
    parent.appendChild(this.overlay);
  }
}
