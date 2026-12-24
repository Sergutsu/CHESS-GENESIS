// ============================================================================
//  CHESS GENESIS — Application orchestrator. Four switchable visual themes
//  (topdown / noir / blanc / swiss), all driven by html[data-theme].
//  Wires: header, board column, context ledger (pre-game Draw ceremony /
//  draft / in-game), online session, promotion modal, end banner.
// ============================================================================

import "./styles.css";
import {
  Color,
  GameResult,
  Move,
  MoveRecord,
  Piece,
  PieceType,
  PositionState,
  Square,
  FILES,
  makeSquare,
  parseSquare,
  squareName,
} from "./engine/types";
import { createPosition, parseFen, stateToFen } from "./engine/chess";
import { decode960, encode960 } from "./engine/scharnagl";
import { SYSTEMS, SystemId, positionFromSeed, generatePosition, GeneratedPosition } from "./engine/variants";
import { GameController } from "./ui/controller";
import { BoardView, AnnotationArrow } from "./ui/board";
import { buildCeremonyPlan, CeremonyPlan } from "./ui/ceremony";
import { audio } from "./ui/audio";
import { TIME_CONTROLS, TimeControl } from "./ui/clock";
import { MoveLedger } from "./ui/ledger";
import { PositionAtlas } from "./ui/atlas";
import { PlayerPlate } from "./ui/playerplate";
import { toast, initToasts, copyText, choiceDialog } from "./ui/toast";
import { EndBanner } from "./ui/endbanner";
import {
  DraftState,
  ArchitectState,
  DraftMode,
  newDraftState,
  newArchitectState,
  modeForSystem,
  draftTargets,
  placePiece,
  removePieceAt,
  draftToPosition,
  placedBackRank,
  fischerValid,
  isFischerRank,
  bronsteinMakeCommit,
  bronsteinVerifyReveal,
  architectValidate,
  architectToState,
  rankToValidState,
} from "./ui/draft";
import { OnlineLobby, LobbyMethod } from "./ui/online";
import { NetSession, SessionConfig, sha256Hex } from "./net/session";
import { BroadcastTransport, PeerTransport } from "./net/transport";
import { pieceSvg } from "./ui/pieces";

type AppMode = "local" | "online";

class App {
  private app: HTMLElement;
  private ctrl: GameController;
  private board!: BoardView;
  private atlas: PositionAtlas;
  private ledger: MoveLedger | null = null;
  private plateTop!: PlayerPlate;
  private plateBottom!: PlayerPlate;
  private endBanner: EndBanner;
  private lobby: OnlineLobby | null = null;

  private mode: AppMode = "local";
  private session: NetSession | null = null;
  private myColor: Color = "w";
  private onlineRoom = "";
  private onlineMethod: LobbyMethod = "broadcast";
  private waitingForOpponent = false;

  private selectedSquare: Square | null = null;
  private lastCeremonyPlan: CeremonyPlan | null = null;
  private ceremonyTimer = 0;
  private draft: DraftState | null = null;
  private architect: ArchitectState | null = null;
  private architectMode = false;
  private curtainVisible = false;
  private localNames: Record<Color, string> = { w: "WHITE", b: "BLACK" };
  private chatLog: { from: "me" | "them" | "system"; text: string }[] = [];
  private chatOpen = false;
  private drawOfferPending = false;
  private sanCache: string[] = [];
  private settingsOpen = false;
  private ledgerOpen = typeof window !== "undefined" ? window.innerWidth >= 980 : true;
  private tableMode = false;
  private theme: "topdown" | "noir" | "blanc" | "swiss" = "topdown";

  // DOM refs
  private headerEl!: HTMLElement;
  private variantPillEl!: HTMLElement;
  private salonEl!: HTMLElement;
  private railLeft!: HTMLElement;
  private boardCol!: HTMLElement;
  private salonRight!: HTMLElement;
  private bannerHost!: HTMLElement;
  private promotionHost!: HTMLElement;

  constructor() {
    try {
      const saved = localStorage.getItem("cg-theme");
      if (saved === "topdown" || saved === "noir" || saved === "blanc" || saved === "swiss") this.theme = saved;
    } catch {
      /* private mode / jsdom */
    }
    document.documentElement.setAttribute("data-theme", this.theme);
    this.app = document.getElementById("app")!;
    this.ctrl = new GameController();
    this.buildShell();
    initToasts(this.app);
    this.atlas = new PositionAtlas({
      onPick: (id) => {
        this.atlas.close();
        this.pickSystem(id);
      },
      onClose: () => this.atlas.close(),
    });
    this.atlas.attach(this.app);
    this.endBanner = new EndBanner({
      onRematchSame: () => {
        this.endBanner.close();
        this.ctrl.rematch(true);
        this.renderAll();
      },
      onNewDraw: () => {
        this.endBanner.close();
        this.draft = null;
        this.architect = null;
        this.architectMode = false;
        this.ctrl.customStartState = null;
        this.ctrl.backToLobby();
        this.ctrl.drawStepIndex = -1;
        this.renderAll();
      },
      onClose: () => this.endBanner.close(),
      onExportPgn: () => copyText(this.ctrl.game.toPgn(), "PGN copied."),
      onExportFen: () => copyText(this.ctrl.fenNow(), "X-FEN copied."),
      onRequestRematch: () => this.requestOnlineRematch(),
    });
    this.endBanner.attach(this.app);

    this.wireController();
    this.applyUrlRoomParam();
    this.renderAll();
  }

  // ------------------------------------------------------------------
  //  Theme
  // ------------------------------------------------------------------

  private applyTheme(t: "topdown" | "noir" | "blanc" | "swiss", rerender = true): void {
    this.theme = t;
    document.documentElement.setAttribute("data-theme", t);
    try {
      localStorage.setItem("cg-theme", t);
    } catch {
      /* ignore */
    }
    if (rerender) this.renderAll(); // re-renders pieces with the new set
  }

  // ------------------------------------------------------------------
  //  Shell
  // ------------------------------------------------------------------

  private buildShell(): void {
    this.app.innerHTML = "";
    const backdrop = document.createElement("div");
    backdrop.className = "salon-backdrop";
    this.app.appendChild(backdrop);

    this.headerEl = document.createElement("header");
    this.headerEl.className = "salon-header";
    this.headerEl.innerHTML = `
      <div class="brand">
        <span class="brand-crest">♔</span>
        <span class="brand-wordmark">CHESS GENESIS</span>
        <span class="brand-sub">960 · LOCAL · ONLINE</span>
      </div>
      <div class="variant-pill-host"></div>
      <div class="header-controls">
        <div class="mode-switch">
          <button class="mode-btn active" data-mode="local">LOCAL</button>
          <button class="mode-btn" data-mode="online">ONLINE</button>
        </div>
        <button class="header-btn atlas-trigger" title="Position Atlas">ATLAS</button>
        <button class="icon-btn" data-act="sound" title="Toggle synthesized sound">♪</button>
        <button class="icon-btn" data-act="flip" title="Flip board (F)">⇅</button>
        <button class="icon-btn" data-act="panel" title="Show / hide panel">▤</button>
        <button class="icon-btn" data-act="table" title="Table view — 2 players, one device">⊞</button>
        <button class="icon-btn" data-act="settings" title="Settings">⚙</button>
      </div>
    `;
    this.app.appendChild(this.headerEl);
    this.variantPillEl = this.headerEl.querySelector(".variant-pill-host") as HTMLElement;

    this.headerEl.querySelectorAll<HTMLButtonElement>(".mode-btn").forEach((b) =>
      b.addEventListener("click", () => this.setMode(b.dataset.mode as AppMode))
    );
    this.headerEl.querySelector(".atlas-trigger")?.addEventListener("click", () =>
      this.atlas.open(this.ctrl.systemId)
    );
    this.headerEl.querySelector("[data-act=sound]")?.addEventListener("click", (e) => {
      const muted = audio.toggleMute();
      (e.currentTarget as HTMLElement).classList.toggle("muted", muted);
      toast(muted ? "Sound muted." : "Sound restored.");
    });
    this.headerEl.querySelector("[data-act=flip]")?.addEventListener("click", () => this.flipBoard());
    this.headerEl.querySelector("[data-act=panel]")?.addEventListener("click", () => {
      this.ledgerOpen = !this.ledgerOpen;
      this.renderAll();
    });
    this.headerEl.querySelector("[data-act=table]")?.addEventListener("click", () => {
      this.tableMode = !this.tableMode;
      if (this.tableMode) {
        this.ctrl.autoFlip = true; // each player sees their pieces at the bottom
        this.ledgerOpen = false; // board takes the freed column
        toast("Table view: the board flips each turn. Use ▤ to reopen the panel.", "good");
      }
      this.applyTableLayout();
      this.renderAll();
    });
    this.headerEl.querySelector("[data-act=settings]")?.addEventListener("click", () => {
      this.settingsOpen = !this.settingsOpen;
      if (this.settingsOpen) this.ledgerOpen = true;
      this.renderAll();
    });

    const salon = document.createElement("main");
    salon.className = "salon";
    this.app.appendChild(salon);
    this.salonEl = salon;

    // Left rail: player plates (space-between, mirroring the board).
    this.railLeft = document.createElement("aside");
    this.railLeft.className = "salon-rail-left";
    salon.appendChild(this.railLeft);

    // Board column: mount + result banner. Plates join this column
    // only in table mode (see applyTableLayout).
    this.boardCol = document.createElement("section");
    this.boardCol.className = "salon-board-col";
    salon.appendChild(this.boardCol);

    this.salonRight = document.createElement("aside");
    this.salonRight.className = "salon-ledger-col";
    salon.appendChild(this.salonRight);

    const boardMount = document.createElement("div");
    boardMount.className = "board-mount";
    this.plateTop = new PlayerPlate(this.railLeft, "b", "top");
    this.boardCol.appendChild(boardMount);
    this.plateBottom = new PlayerPlate(this.railLeft, "w", "bottom");
    this.board = new BoardView(boardMount, {
      onSquareClick: (sq, ev) => this.onSquareClick(sq, ev),
      onDrop: (from, to) => this.onBoardDrop(from, to),
      onRightClickSquare: (sq) => this.onRightClickSquare(sq),
      onRightDrag: (from, to) => this.onRightDrag(from, to),
      onClearAnnotations: () => this.board.clearAnnotations(),
      onDragStartPiece: (sq) => this.onDragStartPiece(sq),
    });

    this.bannerHost = document.createElement("div");
    this.bannerHost.className = "banner-host";
    this.boardCol.appendChild(this.bannerHost);

    this.promotionHost = document.createElement("div");
    this.promotionHost.className = "modal-overlay promotion-overlay hidden";
    this.app.appendChild(this.promotionHost);

    // Keyboard shortcuts.
    window.addEventListener("keydown", (ev) => this.onKey(ev));
  }

  private wireController(): void {
    this.ctrl.on("change", () => this.renderAll());
    this.ctrl.on("move", (rec) => this.onMovePlayed(rec));
    this.ctrl.on("result", (res) => this.onGameResult(res));
    this.ctrl.on("ceremonyStep", (step) => this.onCeremonyStep(step));
    this.ctrl.on("promotionNeeded", (from, to, color) =>
      this.showPromotionModal(from, to, color)
    );
  }

  private applyUrlRoomParam(): void {
    const params = new URLSearchParams(window.location.search);
    const room = params.get("room");
    if (room) {
      this.mode = "online";
      this.headerEl.querySelectorAll<HTMLButtonElement>(".mode-btn").forEach((b) =>
        b.classList.toggle("active", b.dataset.mode === "online")
      );
      window.setTimeout(() => {
        toast(`Room ${room.toUpperCase()} detected in the invite link.`, "royal");
        this.onlineRoom = room.toUpperCase();
      }, 300);
    }
  }

  // ------------------------------------------------------------------
  //  Mode & system selection
  // ------------------------------------------------------------------

  private setMode(mode: AppMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.headerEl.querySelectorAll<HTMLButtonElement>(".mode-btn").forEach((b) =>
      b.classList.toggle("active", b.dataset.mode === mode)
    );
    if (mode === "local" && this.session) {
      this.session.leave();
      this.session = null;
      this.waitingForOpponent = false;
      toast("Back to local play.");
    }
    if (this.ctrl.phase === "playing") {
      // switching mid-game keeps the local game; online lobby appears in ledger
    }
    this.renderAll();
  }

  private pickSystem(id: SystemId): void {
    if (this.ctrl.phase === "playing" && this.ctrl.game.line.length > 0) {
      choiceDialog(
        "Abandon the current battle?",
        "A new starting position system will be drawn. The chronicle of this game will be closed.",
        [
          { label: "KEEP PLAYING", act: () => {} },
          {
            label: "ABANDON & DRAW",
            crimson: true,
            act: () => {
              this.ctrl.phase = "lobby";
              this.ctrl.selectSystem(id);
              this.enterDraftIfNeeded(id);
              this.renderAll();
            },
          },
        ]
      );
      return;
    }
    this.ctrl.selectSystem(id);
    this.enterDraftIfNeeded(id);
    this.renderAll();
  }

  private enterDraftIfNeeded(id: SystemId): void {
    const dm = modeForSystem(id);
    if (dm === "custom") {
      this.architectMode = true;
      this.architect = newArchitectState();
      architectValidate(this.architect);
      this.draft = null;
      this.ctrl.phase = "draft";
      this.refreshBoardFromArchitect();
    } else if (dm) {
      this.architectMode = false;
      this.architect = null;
      this.draft = newDraftState(dm);
      this.ctrl.phase = "draft";
      this.refreshBoardFromDraft();
    } else {
      this.draft = null;
      this.architect = null;
      this.architectMode = false;
    }
  }

  // ------------------------------------------------------------------
  //  Board interaction
  // ------------------------------------------------------------------

  private myTurnToMove(): boolean {
    if (this.ctrl.phase !== "playing") return false;
    if (this.mode === "local") return true;
    if (!this.session || !this.session.connected) return false;
    return this.ctrl.turn() === this.myColor;
  }

  private onDragStartPiece(sq: Square): boolean {
    if (this.ctrl.phase === "draft") return this.onDraftDragStart(sq);
    if (this.ctrl.phase !== "playing") return false;
    if (!this.myTurnToMove()) return false;
    const state = this.ctrl.positionState();
    const p = state.board[sq];
    if (!p) return false;
    return p.color === state.turn;
  }

  private onSquareClick(sq: Square, _ev: MouseEvent): void {
    this.board.clearAnnotations();
    if (this.ctrl.phase === "draft") {
      this.onDraftSquareClick(sq);
      return;
    }
    if (this.ctrl.phase !== "playing") return;
    if (!this.myTurnToMove()) {
      if (this.mode === "online") toast("Awaiting your opponent's move…");
      return;
    }
    const state = this.ctrl.positionState();
    const p = state.board[sq];

    if (this.selectedSquare !== null) {
      if (sq === this.selectedSquare) {
        this.selectedSquare = null;
        this.refreshBoardInteractive();
        return;
      }
      const rec = this.ctrl.tryMove(this.selectedSquare, sq);
      if (rec === "promotion") {
        this.selectedSquare = null;
        this.refreshBoardInteractive();
        return;
      }
      if (rec) {
        this.selectedSquare = null;
        this.refreshBoardInteractive();
        return;
      }
    }
    if (p && p.color === state.turn) {
      this.selectedSquare = sq;
      this.refreshBoardInteractive();
    } else {
      this.selectedSquare = null;
      this.refreshBoardInteractive();
    }
  }

  private onBoardDrop(from: Square, to: Square): void {
    this.board.clearAnnotations();
    if (this.ctrl.phase === "draft") {
      this.onDraftDrop(from, to);
      return;
    }
    if (!this.myTurnToMove()) return;
    const rec = this.ctrl.tryMove(from, to);
    if (rec === "promotion") {
      this.selectedSquare = null;
    } else if (!rec) {
      audio.play("error");
    } else {
      this.selectedSquare = null;
    }
    this.refreshBoardInteractive();
  }

  private onRightClickSquare(sq: Square): void {
    const hl = this.board.getState().highlights;
    const cur = hl.get(sq);
    if (!cur) hl.set(sq, "gold");
    else if (cur === "gold") hl.set(sq, "crimson");
    else hl.delete(sq);
    this.board.setState({ highlights: hl });
  }

  private onRightDrag(from: Square, to: Square): void {
    const arrows = this.board.getState().arrows.slice();
    const existing = arrows.findIndex((a) => a.from === from && a.to === to);
    if (existing >= 0) {
      // cycle color then remove
      if (arrows[existing].color === "gold") arrows[existing] = { from, to, color: "crimson" };
      else arrows.splice(existing, 1);
    } else {
      arrows.push({ from, to, color: "gold" });
    }
    this.board.setState({ arrows });
  }

  private onKey(ev: KeyboardEvent): void {
    const target = ev.target as HTMLElement;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
    const key = ev.key.toLowerCase();
    if (key === "f") {
      ev.preventDefault();
      this.flipBoard();
    } else if (key === "arrowleft") {
      ev.preventDefault();
      this.stepView(-1);
    } else if (key === "arrowright") {
      ev.preventDefault();
      this.stepView(1);
    } else if (key === "arrowup" || key === "home") {
      ev.preventDefault();
      this.ctrl.jumpTo(0);
    } else if (key === "arrowdown" || key === "end") {
      ev.preventDefault();
      this.ctrl.jumpTo(this.ctrl.game.line.length);
    } else if (key === "escape") {
      this.promotionHost.classList.add("hidden");
      this.ctrl.cancelPromotion();
    }
  }

  private stepView(dir: -1 | 1): void {
    const cur = this.ctrl.game.viewIndex;
    const max = this.ctrl.game.line.length;
    this.ctrl.jumpTo(Math.max(0, Math.min(max, cur + dir)));
  }

  private flipBoard(): void {
    this.ctrl.flipped = !this.ctrl.flipped;
    this.board.setState({ flipped: this.ctrl.flipped });
    this.refreshBoardInteractive();
    this.renderPlates();
  }

  // ------------------------------------------------------------------
  //  Move plumbing
  // ------------------------------------------------------------------

  private onMovePlayed(rec: MoveRecord): void {
    if (rec.isCheck) audio.play("check");
    else if (rec.move.captured || rec.move.flag === "enPassant") audio.play("capture");
    else if (rec.move.flag === "kingCastle" || rec.move.flag === "queenCastle") audio.play("castle");
    else audio.play("place");

    if (this.mode === "online" && this.session?.connected && rec.move.color === this.myColor) {
      this.session.sendMove(rec.move.from, rec.move.to, rec.move.promotion);
      this.session.sendClock({ ...this.ctrl.clock.times }, this.ctrl.clock.running);
    }
    this.selectedSquare = null;
    this.board.clearAnnotations();
    this.renderAll();
  }

  private onGameResult(res: GameResult): void {
    if (!res) return;
    audio.play("end");
    const posLabel = this.positionLabel();
    window.setTimeout(() => {
      this.endBanner.open({
        result: res,
        positionLabel: posLabel,
        xfen: this.ctrl.fenNow(),
        pgn: this.ctrl.game.toPgn(),
        myColor: this.mode === "online" ? this.myColor : null,
        online: this.mode === "online" && !!this.session?.connected,
      });
    }, 650);
    if (this.mode === "online" && this.session?.connected) {
      // announce nothing; each client derives the same result deterministically
    }
    this.renderAll();
  }

  private positionLabel(): string {
    const p = this.ctrl.position;
    const def = SYSTEMS.find((s) => s.id === p.systemId);
    let label = `${p.positionName}`;
    if (p.seed === 518 && p.systemId === "c960") label += " — CLASSICAL CHESS";
    else if (def) label += ` — ${def.name.toUpperCase()}`;
    return label;
  }

  // ------------------------------------------------------------------
  //  Promotion modal
  // ------------------------------------------------------------------

  private showPromotionModal(from: Square, to: Square, color: Color): void {
    this.promotionHost.classList.remove("hidden");
    const options: PieceType[] = ["q", "r", "b", "n"];
    this.promotionHost.innerHTML = `
      <div class="promotion-panel">
        <div class="promotion-title">PROMOTION — CHOOSE YOUR PIECE</div>
        <div class="promotion-choices">
          ${options
            .map(
              (t) =>
                `<button class="promotion-choice" data-piece="${t}" title="${t.toUpperCase()}">${pieceSvg(
                  color,
                  t
                )}</button>`
            )
            .join("")}
        </div>
      </div>
    `;
    this.promotionHost.querySelectorAll<HTMLButtonElement>(".promotion-choice").forEach((b) =>
      b.addEventListener("click", () => {
        const piece = b.dataset.piece as "q" | "r" | "b" | "n";
        this.promotionHost.classList.add("hidden");
        const rec = this.ctrl.promote(piece);
        if (rec) this.onMovePlayed(rec);
        this.refreshBoardInteractive();
      })
    );
  }

  // ------------------------------------------------------------------
  //  Draw ceremony
  // ------------------------------------------------------------------

  private startCeremony(): void {
    const p = this.ctrl.position;
    if (p.drawStyle === "ceremony960" && p.seed !== undefined) {
      this.lastCeremonyPlan = buildCeremonyPlan(p.seed);
      this.ctrl.beginCeremony();
    } else if (p.drawStyle === "reveal") {
      // single theatrical reveal
      this.ctrl.drawStepIndex = 5;
      audio.play("seal");
      this.board.setState({ mirrorLines: true });
      this.renderAll();
    } else {
      this.ctrl.instantDeal();
    }
  }

  private onCeremonyStep(step: number): void {
    const plan = this.lastCeremonyPlan;
    if (!plan) return;
    window.clearTimeout(this.ceremonyTimer);
    if (step >= 5) {
      // seal
      audio.play("seal");
      this.board.setState({
        ceremonyGlow: [],
        ceremonyLocks: new Map(),
        mirrorLines: true,
      });
      this.renderLedgerPanel();
      this.refreshBoardFromCeremony();
      return;
    }
    const def = plan.steps[step];
    audio.play("drawTick");
    // Compose the partially-built board: pawns + locked pieces so far.
    this.refreshBoardFromCeremony();
    const glow = def.candidates.slice();
    const locks = new Map<Square, "gold" | "crimson">();
    for (let i = 0; i <= step; i++) {
      for (const l of plan.steps[i].locks) locks.set(l.square, l.seal);
    }
    this.board.setState({ ceremonyGlow: glow, ceremonyLocks: locks, mirrorLines: false });
    this.renderLedgerPanel();
    this.ceremonyTimer = window.setTimeout(() => {
      if (this.ctrl.phase === "lobby" && this.ctrl.drawStepIndex === step) {
        this.ctrl.advanceCeremony();
      }
    }, 1250);
  }

  private refreshBoardFromCeremony(): void {
    const plan = this.lastCeremonyPlan;
    const p = this.ctrl.position;
    const board: (Piece | null)[] = new Array(64).fill(null);
    const wPawnRank = p.spec.whitePawnRank ?? 1;
    const bPawnRank = p.spec.blackPawnRank ?? 6;
    for (let f = 0; f < 8; f++) {
      board[makeSquare(f, wPawnRank)] = { color: "w", type: "p" };
      board[makeSquare(f, bPawnRank)] = { color: "b", type: "p" };
    }
    if (plan) {
      for (let i = 0; i < Math.min(this.ctrl.drawStepIndex, 5); i++) {
        for (const pl of plan.steps[i].placed) {
          const color = pl.color;
          const type = pl.piece.toLowerCase() as PieceType;
          board[pl.square] = { color, type };
        }
      }
    } else {
      // Non-960: show the full generated position instantly.
      const st = createPosition(p.spec);
      this.board.setState({ board: st.board });
      return;
    }
    this.board.setState({ board });
  }

  // ------------------------------------------------------------------
  //  Draft systems
  // ------------------------------------------------------------------

  private draftActiveColor(): Color {
    if (!this.draft) return "w";
    if (this.draft.mode === "bronstein") return this.ctrl.seat;
    if (this.mode === "online" && this.session?.connected) return this.myColor;
    return this.draft.turn;
  }

  private onDraftDragStart(sq: Square): boolean {
    if (!this.draft || this.curtainVisible) return false;
    if (this.architectMode && this.architect) {
      const p = this.architect.board[sq];
      return !!p;
    }
    const color = this.draftActiveColor();
    return this.draft.placedSquares[color].includes(sq);
  }

  private onDraftSquareClick(sq: Square): void {
    if (this.architectMode && this.architect) {
      const a = this.architect;
      if (a.selected === "erase") {
        a.board[sq] = null;
      } else if (a.selected) {
        a.board[sq] = { color: a.selected.color, type: a.selected.type };
      } else {
        // no palette selection: click removes
        if (a.board[sq]) a.board[sq] = null;
      }
      architectValidate(a);
      audio.play("place");
      this.refreshBoardFromArchitect();
      this.renderLedgerPanel();
      return;
    }
    const d = this.draft;
    if (!d || this.curtainVisible) return;
    const color = this.draftActiveColor();
    // Click on an already-placed piece to lift it back into the tray.
    if (d.placedSquares[color].includes(sq)) {
      removePieceAt(d, color, sq);
      audio.play("place");
      this.afterDraftChange();
      return;
    }
    if (d.selectedTrayPiece) {
      if (placePiece(d, color, d.selectedTrayPiece, sq)) {
        audio.play("place");
        this.afterDraftChange();
      } else {
        audio.play("error");
        toast(d.message, "error");
      }
    }
  }

  private onDraftDrop(from: Square, to: Square): void {
    if (this.architectMode && this.architect) {
      const a = this.architect;
      const p = a.board[from];
      if (!p) return;
      a.board[from] = null;
      a.board[to] = p;
      architectValidate(a);
      audio.play("place");
      this.refreshBoardFromArchitect();
      this.renderLedgerPanel();
      return;
    }
    const d = this.draft;
    if (!d || this.curtainVisible) return;
    const color = this.draftActiveColor();
    const fromOwn = d.placedSquares[color].includes(from);
    if (fromOwn && draftTargets(d, color).includes(to)) {
      // reposition an already-placed piece
      const i = d.placedSquares[color].indexOf(from);
      d.placedSquares[color][i] = to;
      audio.play("place");
      this.afterDraftChange();
    }
  }

  private afterDraftChange(): void {
    const d = this.draft;
    if (!d) return;
    if (d.mode === "prechess" && this.mode === "local") {
      // alternate placement turns
      if (d.tray[d.turn].length === 0 && d.tray[d.turn === "w" ? "b" : "w"].length > 0) {
        d.turn = d.turn === "w" ? "b" : "w";
      } else if (d.tray[d.turn].length < 8 && d.tray[d.turn === "w" ? "b" : "w"].length > 0) {
        d.turn = d.turn === "w" ? "b" : "w";
      }
    }
    this.refreshBoardFromDraft();
    this.renderLedgerPanel();
  }

  private refreshBoardFromDraft(): void {
    const d = this.draft;
    if (!d) return;
    const board: (Piece | null)[] = new Array(64).fill(null);
    const wPawnRank = d.mode === "sittuyin" && d.pawnRank3 ? 2 : 1;
    const bPawnRank = d.mode === "sittuyin" && d.pawnRank3 ? 5 : 6;
    for (let f = 0; f < 8; f++) {
      board[makeSquare(f, wPawnRank)] = { color: "w", type: "p" };
      board[makeSquare(f, bPawnRank)] = { color: "b", type: "p" };
    }
    for (const c of ["w", "b"] as Color[]) {
      d.placed[c].forEach((p, i) => {
        board[d.placedSquares[c][i]] = p;
      });
    }
    const active = this.draftActiveColor();
    // Bronstein privacy: hide the other side's placement on this device.
    if (d.mode === "bronstein") {
      const hide: Color = active === "w" ? "b" : "w";
      if (!d.bronsteinOnline.revealed) {
        for (const sq of d.placedSquares[hide]) board[sq] = null;
      }
    }
    const targets = draftTargets(d, active);
    this.board.setState({
      board,
      draftActive: !this.curtainVisible,
      draftSquares: targets,
      interactionLocked: this.curtainVisible,
      ceremonyGlow: [],
      ceremonyLocks: new Map(),
      mirrorLines: false,
    });
  }

  private refreshBoardFromArchitect(): void {
    if (!this.architect) return;
    this.board.setState({
      board: this.architect.board.slice(),
      draftActive: true,
      draftSquares: Array.from({ length: 64 }, (_, i) => i),
      interactionLocked: false,
      ceremonyGlow: [],
      ceremonyLocks: new Map(),
      mirrorLines: false,
    });
  }

  private maybeOfferBronsteinCurtain(): void {
    const d = this.draft;
    if (!d || d.mode !== "bronstein" || this.mode !== "local") return;
    if (d.tray.w.length === 0 && !d.bronsteinLocal.locked.w) {
      d.bronsteinLocal.locked.w = true;
      d.curtain = "handoff";
      d.curtainTarget = "b";
      this.curtainVisible = true;
      this.refreshBoardFromDraft();
      this.renderLedgerPanel();
      return;
    }
    if (d.tray.b.length === 0 && d.bronsteinLocal.locked.w && !d.bronsteinLocal.locked.b) {
      d.bronsteinLocal.locked.b = true;
      d.curtain = "none";
      this.curtainVisible = false;
      // reveal both armies
      toast("Both armies revealed. The curtain rises!", "royal");
      audio.play("seal");
      this.board.setState({ mirrorLines: true });
      this.refreshBoardFromDraft();
      this.renderLedgerPanel();
    }
  }

  // ------------------------------------------------------------------
  //  Board refresh (interactive states)
  // ------------------------------------------------------------------

  private refreshBoardInteractive(): void {
    const state = this.ctrl.positionState();
    const legalTargets = new Map<Square, { capture: boolean; castle: "k" | "q" | null }>();
    if (this.selectedSquare !== null && this.ctrl.phase === "playing") {
      const moves = this.ctrl.game.legalMoves().filter((m) => m.from === this.selectedSquare);
      for (const m of moves) {
        const castle =
          m.flag === "kingCastle" ? "k" : m.flag === "queenCastle" ? "q" : null;
        const capture = !!m.captured || m.flag === "enPassant";
        const prev = legalTargets.get(m.to);
        if (!prev) legalTargets.set(m.to, { capture, castle });
        else legalTargets.set(m.to, { capture: prev.capture || capture, castle: prev.castle ?? castle });
      }
      // Chess960 UX: highlight the friendly castling rook squares as castling
      // targets too (drop/click the king onto its own rook).
      const kingPiece = state.board[this.selectedSquare];
      if (kingPiece && kingPiece.type === "k") {
        const ci = state.castling[kingPiece.color];
        const rank = kingPiece.color === "w" ? 0 : 7;
        for (const side of ["k", "q"] as const) {
          const legalCastle = moves.find(
            (m) =>
              (side === "k" && m.flag === "kingCastle") ||
              (side === "q" && m.flag === "queenCastle")
          );
          if (legalCastle) {
            const rookFile = side === "k" ? ci.kRookFile : ci.qRookFile;
            const rookSq = makeSquare(rookFile, rank);
            legalTargets.set(rookSq, { capture: false, castle: side });
          }
        }
      }
    }
    this.board.setState({
      board: state.board,
      flipped: this.ctrl.flipped,
      lastMove: this.ctrl.lastMoveSquares,
      checkedKing: this.ctrl.checkedKingSquare(),
      selected: this.selectedSquare,
      legalTargets,
      draftActive: false,
      draftSquares: [],
      interactionLocked:
        this.ctrl.phase === "playing" && this.mode === "online"
          ? !this.myTurnToMove()
          : false,
      ceremonyGlow: this.ctrl.phase === "lobby" ? this.board.getState().ceremonyGlow : [],
    });
  }

  // ------------------------------------------------------------------
  //  Full render
  // ------------------------------------------------------------------

  private renderAll(): void {
    this.renderVariantPill();
    this.renderPlates();
    if (this.ctrl.phase === "lobby") {
      this.renderLobbyBoard();
    } else if (this.ctrl.phase === "draft") {
      if (this.architectMode) this.refreshBoardFromArchitect();
      else this.refreshBoardFromDraft();
    } else {
      this.refreshBoardInteractive();
    }
    this.renderLedgerPanel();
    this.salonEl.classList.toggle("layout-table", this.tableMode);
    this.salonEl.classList.toggle("panel-closed", !this.ledgerOpen);
    this.renderBannerHost();
    this.updateHeaderButtons();
    // Layout-affecting elements (plates, banner strip) may have changed the
    // space available to the board — re-measure after the DOM settles.
    window.requestAnimationFrame(() => this.board.refit());
  }

  private updateHeaderButtons(): void {
    const soundBtn = this.headerEl.querySelector("[data-act=sound]");
    soundBtn?.classList.toggle("muted", audio.muted);
    const panelBtn = this.headerEl.querySelector("[data-act=panel]");
    panelBtn?.classList.toggle("active", this.ledgerOpen);
    panelBtn?.setAttribute("aria-pressed", String(this.ledgerOpen));
    const tableBtn = this.headerEl.querySelector("[data-act=table]");
    tableBtn?.classList.toggle("active", this.tableMode);
    tableBtn?.setAttribute("aria-pressed", String(this.tableMode));
  }

  private renderVariantPill(): void {
    const p = this.ctrl.position;
    const def = SYSTEMS.find((s) => s.id === p.systemId);
    let text: string;
    if (p.systemId === "c960" && p.seed !== undefined) {
      text = `CHESS960 · POSITION #${p.seed}`;
      if (p.seed === 518) text += " · CLASSICAL";
    } else {
      text = `${p.shortName}${p.seed !== undefined ? " · #" + p.seed : ""}`;
    }
    if (this.ctrl.noCastling) text += " · NO CASTLING";
    this.variantPillEl.innerHTML = `
      <button class="variant-pill" title="Open the Position Atlas">
        <span class="variant-pill-diamond">◆</span>
        <span class="variant-pill-text">${text}</span>
        <span class="variant-pill-caret">▾</span>
      </button>`;
    this.variantPillEl.querySelector("button")?.addEventListener("click", () =>
      this.atlas.open(this.ctrl.systemId)
    );
    void def;
  }

  private renderPlates(): void {
    const flipped = this.ctrl.flipped;
    const topColor: Color = flipped ? "w" : "b";
    const bottomColor: Color = flipped ? "b" : "w";
    const caps = this.ctrl.captured();
    const state = this.ctrl.positionState();
    const diff = caps.materialDiff;
    for (const [plate, color] of [
      [this.plateTop, topColor],
      [this.plateBottom, bottomColor],
    ] as [PlayerPlate, Color][]) {
      const captured = color === "w" ? caps.byWhite : caps.byBlack;
      const matDiff = color === "w" ? diff : -diff;
      plate.setCaptures(captured, matDiff);
      const isTop = plate === this.plateTop;
      void isTop;
    }
    // identity + names + clocks
    const nameFor = (c: Color): string => {
      if (this.mode === "online") {
        if (this.session?.connected) {
          return c === this.myColor ? `${this.localNames[c]} (YOU)` : this.localNames[c] + " (OPPONENT)";
        }
        return this.localNames[c];
      }
      return this.localNames[c];
    };
    const subFor = (c: Color): string => {
      if (this.ctrl.phase === "playing" || this.ctrl.phase === "over") {
        const active = state.turn === c && this.ctrl.phase === "playing";
        return active ? "TO MOVE" : "";
      }
      return "";
    };
    // Rebuild plate colors if flipped changed.
    if (this.plateTop.seat() !== topColor || this.plateBottom.seat() !== bottomColor) {
      this.swapPlates(topColor, bottomColor);
      return;
    }
    this.plateTop.setName(nameFor(topColor));
    this.plateBottom.setName(nameFor(bottomColor));
    this.plateTop.setSub(subFor(topColor));
    this.plateBottom.setSub(subFor(bottomColor));
    this.plateTop.setLocalSeat(this.mode === "online" && this.myColor === topColor);
    this.plateBottom.setLocalSeat(this.mode === "online" && this.myColor === bottomColor);
    const enabled = this.ctrl.clock.enabled;
    const running = this.ctrl.clock.running;
    this.plateTop.setClock(this.ctrl.clock.times[topColor], enabled, running === topColor);
    this.plateBottom.setClock(this.ctrl.clock.times[bottomColor], enabled, running === bottomColor);
    this.plateTop.setActive(
      this.ctrl.phase === "playing" && state.turn === topColor,
      enabled && this.ctrl.clock.times[topColor] < 30000
    );
    this.plateBottom.setActive(
      this.ctrl.phase === "playing" && state.turn === bottomColor,
      enabled && this.ctrl.clock.times[bottomColor] < 30000
    );
  }

  private swapPlates(topColor: Color, bottomColor: Color): void {
    this.plateTop.root.remove();
    this.plateBottom.root.remove();
    this.plateTop = new PlayerPlate(this.railLeft, topColor, "top");
    this.plateBottom = new PlayerPlate(this.railLeft, bottomColor, "bottom");
    this.applyTableLayout();
    this.renderPlates();
    this.board.refit();
  }

  // Side layout: plates stacked in the left rail. Table layout: plates
  // bracket the board (top & bottom) so each player sits on their own
  // side of the table.
  private applyTableLayout(): void {
    if (this.tableMode) {
      const boardMount = this.board.root.parentElement!;
      if (this.plateTop.root.parentElement !== this.boardCol)
        this.boardCol.insertBefore(this.plateTop.root, boardMount);
      if (this.plateBottom.root.parentElement !== this.boardCol)
        this.boardCol.insertBefore(this.plateBottom.root, this.bannerHost);
    } else {
      this.railLeft.append(this.plateTop.root, this.plateBottom.root);
    }
  }

  private renderLobbyBoard(): void {
    const p = this.ctrl.position;
    if (p.drawStyle === "ceremony960" && this.ctrl.drawStepIndex >= 0 && this.lastCeremonyPlan) {
      this.refreshBoardFromCeremony();
      return;
    }
    if (p.drawStyle === "draft") {
      this.enterDraftIfNeeded(p.systemId);
      if (this.architectMode) this.refreshBoardFromArchitect();
      else this.refreshBoardFromDraft();
      return;
    }
    // fixed / reveal systems show their position immediately
    const st = createPosition(p.spec);
    this.board.setState({
      board: st.board,
      draftActive: false,
      draftSquares: [],
      interactionLocked: true,
      ceremonyGlow: [],
      ceremonyLocks: new Map(),
      mirrorLines: this.ctrl.drawStepIndex >= 5,
    });
  }

  // ------------------------------------------------------------------
  //  Ledger panel (context-sensitive right column)
  // ------------------------------------------------------------------

  private renderLedgerPanel(): void {
    this.salonRight.classList.toggle("ledger-collapsed", !this.ledgerOpen);
    this.salonRight.innerHTML = "";
    if (this.settingsOpen) {
      this.renderSettingsPanel();
      return;
    }
    if (this.mode === "online" && !this.session?.connected && this.ctrl.phase !== "playing") {
      this.renderOnlineLobbyPanel();
      return;
    }
    if (this.ctrl.phase === "lobby") {
      this.renderPreGamePanel();
      return;
    }
    if (this.ctrl.phase === "draft") {
      this.renderDraftPanel();
      return;
    }
    this.renderInGamePanel();
  }

  // ---------- Settings ----------

  private renderSettingsPanel(): void {
    const panel = document.createElement("div");
    panel.className = "ledger-panel settings-panel";
    panel.innerHTML = `
      <div class="panel-masthead">
        <span class="panel-eyebrow">PREFERENCES</span>
        <h3 class="panel-title">SETTINGS</h3>
      </div>
      <div class="settings-body">
        <div class="settings-row" style="flex-direction: column; align-items: stretch; gap: 8px;">
          <span>Design theme</span>
          <div class="theme-picker">
            ${(
              [
                ["topdown", "TOP-DOWN", "Overhead plan view — pieces seen from above."],
                ["noir", "NOIR", "Flat graphite, slate & bone, amber."],
                ["blanc", "BLANC", "Paper, limestone & oak, oxblood."],
                ["swiss", "SWISS", "Deep green, bone panels, orange."],
              ] as const
            )
              .map(
                ([id, name, desc]) => `
              <button class="theme-btn ${this.theme === id ? "active" : ""}" data-theme-choice="${id}">
                <span class="theme-swatches">
                  <i style="background:${id === "topdown" ? "#101418" : id === "noir" ? "#131519" : id === "blanc" ? "#F7F4EC" : "#1E3D2F"}"></i>
                  <i style="background:${id === "topdown" ? "#5B6B7F" : id === "noir" ? "#E9E4D8" : id === "blanc" ? "#9A7B5F" : "#F2EDE3"}"></i>
                  <i style="background:${id === "topdown" ? "#E3B94E" : id === "noir" ? "#E8A33D" : id === "blanc" ? "#7A2E2B" : "#E4572E"}"></i>
                </span>
                <span class="theme-btn-name">${name}</span>
                <span class="theme-btn-desc">${desc}</span>
              </button>`
              )
              .join("")}
          </div>
        </div>
        <label class="settings-row">
          <span>White's nameplate</span>
          <input class="name-input" data-color="w" value="${escapeAttr(this.localNames.w)}" maxlength="18"/>
        </label>
        <label class="settings-row">
          <span>Black's nameplate</span>
          <input class="name-input" data-color="b" value="${escapeAttr(this.localNames.b)}" maxlength="18"/>
        </label>
        <label class="settings-row settings-toggle">
          <span>Auto-flip board between turns (Local)</span>
          <input type="checkbox" class="auto-flip-toggle" ${this.ctrl.autoFlip ? "checked" : ""}/>
        </label>
        <label class="settings-row settings-toggle">
          <span>No-Castling Variant (Kramnik / AlphaZero rule)</span>
          <input type="checkbox" class="no-castle-toggle" ${this.ctrl.noCastling ? "checked" : ""}/>
        </label>
        <div class="settings-help">
          <div class="settings-help-title">KEYBOARD</div>
          <div class="key-row"><kbd>←</kbd><kbd>→</kbd><span>step through moves</span></div>
          <div class="key-row"><kbd>↑</kbd><kbd>↓</kbd><span>jump to start / end</span></div>
          <div class="key-row"><kbd>F</kbd><span>flip the board</span></div>
          <div class="key-row"><kbd>Right-click</kbd><span>highlight a square · drag for arrows</span></div>
        </div>
        <button class="gold-btn settings-close">CLOSE</button>
      </div>
    `;
    panel.querySelectorAll<HTMLInputElement>(".name-input").forEach((inp) =>
      inp.addEventListener("input", () => {
        this.localNames[inp.dataset.color as Color] = inp.value.toUpperCase() || (inp.dataset.color === "w" ? "WHITE" : "BLACK");
        this.renderPlates();
      })
    );
    panel.querySelector<HTMLInputElement>(".auto-flip-toggle")?.addEventListener("change", (e) => {
      this.ctrl.autoFlip = (e.target as HTMLInputElement).checked;
    });
    panel.querySelector<HTMLInputElement>(".no-castle-toggle")?.addEventListener("change", (e) => {
      this.ctrl.setNoCastling((e.target as HTMLInputElement).checked);
      this.renderVariantPill();
    });
    panel.querySelectorAll<HTMLButtonElement>("[data-theme-choice]").forEach((b) =>
      b.addEventListener("click", () =>
        this.applyTheme(b.dataset.themeChoice as "topdown" | "noir" | "blanc" | "swiss")
      )
    );
    panel.querySelector(".settings-close")?.addEventListener("click", () => {
      this.settingsOpen = false;
      this.renderAll();
    });
    this.salonRight.appendChild(panel);
  }

  // ---------- Pre-game (lobby + Draw ceremony) ----------

  private renderPreGamePanel(): void {
    const p = this.ctrl.position;
    const def = SYSTEMS.find((s) => s.id === p.systemId)!;
    const sealed = this.ctrl.drawStepIndex >= 5;

    const panel = document.createElement("div");
    panel.className = "ledger-panel pregame-panel";

    const blurb = `
      <div class="panel-masthead">
        <span class="panel-eyebrow">${def.group.toUpperCase()}</span>
        <h3 class="panel-title">${def.name.toUpperCase()}</h3>
        <div class="panel-count">${def.count} ${
          def.count !== "1" && def.count !== "Draft" && def.count !== "Hidden" && def.count !== "∞" ? "POSITIONS" : ""
        }</div>
      </div>
      <p class="panel-blurb">${def.blurb}</p>
    `;

    let drawSection = "";
    if (p.drawStyle === "ceremony960") {
      if (this.ctrl.drawStepIndex === -1) {
        drawSection = this.drawIdleControls();
      } else if (!sealed) {
        const plan = this.lastCeremonyPlan!;
        const stepDef = plan.steps[Math.min(this.ctrl.drawStepIndex, 4)];
        drawSection = `
          <div class="ceremony-stage">
            <div class="ceremony-step-numeral">${stepDef.numeral}</div>
            <div class="ceremony-step-title">STEP ${stepDef.index + 1} OF 5 — ${stepDef.title.toUpperCase()}</div>
            <div class="ceremony-step-math">${stepDef.math}</div>
            <p class="ceremony-step-detail">${stepDef.detail}</p>
            <div class="ceremony-progress">
              ${plan.steps
                .map(
                  (s) =>
                    `<span class="cer-dot ${
                      s.index < this.ctrl.drawStepIndex
                        ? "cer-done"
                        : s.index === this.ctrl.drawStepIndex
                        ? "cer-active"
                        : ""
                    }"></span>`
                )
                .join("")}
            </div>
            <button class="mini-btn ceremony-skip">SKIP TO SEAL ⟫</button>
          </div>
        `;
      } else {
        drawSection = this.sealPanel();
      }
    } else if (p.drawStyle === "reveal") {
      drawSection = sealed ? this.sealPanel() : this.drawIdleControls();
    } else {
      drawSection = this.sealPanel();
    }

    const common = `
      <div class="pregame-options">
        <label class="pregame-field">
          <span>TIME CONTROL</span>
          <select class="tc-select">
            ${TIME_CONTROLS.map(
              (t) => `<option value="${t.id}" ${t.id === this.ctrl.timeControl.id ? "selected" : ""}>${t.label}</option>`
            ).join("")}
          </select>
        </label>
        <label class="pregame-toggle">
          <input type="checkbox" class="instant-toggle" ${this.instantDealPref ? "checked" : ""}/>
          <span>Instant Deal — skip the ceremony (fast blitz play)</span>
        </label>
        <label class="pregame-toggle">
          <input type="checkbox" class="nocastle-toggle" ${this.ctrl.noCastling ? "checked" : ""}/>
          <span>No-Castling Variant (Kramnik / AlphaZero)</span>
        </label>
      </div>
      <div class="pregame-mode-note">
        ${
          this.mode === "local"
            ? `<span class="mode-note-dot"></span> LOCAL PASS &amp; PLAY — two players, one board.`
            : `<span class="mode-note-dot online-dot"></span> ONLINE — ${this.session?.connected ? "opponent connected" : "open the Online Link to host or join"}.`
        }
      </div>
    `;

    panel.innerHTML = blurb + drawSection + common;
    this.salonRight.appendChild(panel);
    this.wirePreGamePanel(panel);
  }

  private instantDealPref = false;

  private drawIdleControls(): string {
    const p = this.ctrl.position;
    if (p.drawStyle === "ceremony960") {
      return `
        <div class="draw-idle">
          <div class="draw-idle-title">THE LOT AWAITS</div>
          <p class="draw-idle-sub">Let chance, as Bobby Fischer ordained, compose the battle array before your eyes.</p>
          <button class="gold-btn draw-begin">PERFORM THE DRAW</button>
          <div class="draw-alt-row">
            <button class="dark-btn draw-instant">INSTANT DEAL</button>
          </div>
          <div class="seed-row">
            <input class="seed-input" type="number" min="0" max="959" placeholder="Position ID 0–959"/>
            <button class="mini-btn seed-go">SET</button>
          </div>
        </div>
      `;
    }
    return `
      <div class="draw-idle">
        <div class="draw-idle-title">THE LOT AWAITS</div>
        <p class="draw-idle-sub">A fresh arrangement from this system's repertoire will be dealt onto the board.</p>
        <button class="gold-btn draw-begin">DEAL THE POSITION</button>
      </div>
    `;
  }

  private sealPanel(): string {
    const p = this.ctrl.position;
    const state = createPosition(p.spec);
    const xfen = stateToFen(state);
    const seedNote =
      p.systemId === "c960" && p.seed === 518
        ? `<div class="seal-classical">⚜ THE CLASSICAL GAME — SCHARNAGL #518</div>`
        : "";
    return `
      <div class="seal-stage">
        <div class="medallion">
          <div class="medallion-ring">
            <div class="medallion-inner">
              <span class="medallion-label">${p.seed !== undefined ? "POSITION" : "SYSTEM"}</span>
              <span class="medallion-number">${
                p.seed !== undefined ? "NO. " + p.seed : p.shortName
              }</span>
              <span class="medallion-sub">${
                p.seed !== undefined && p.systemId === "c960"
                  ? decode960(p.seed)
                  : (p.spec.whiteRank || "").slice(0, 8)
              }</span>
            </div>
          </div>
        </div>
        ${seedNote}
        ${
          p.systemId === "c960" && p.math
            ? `<div class="seal-math">4 × 4 × 6 × 10 = 960 · mirrored ranks verified</div>`
            : p.math
            ? `<div class="seal-math">${p.math}</div>`
            : ""
        }
        <div class="seal-fen">
          <span class="seal-fen-label">X-FEN</span>
          <code class="seal-fen-code">${escapeHtml(xfen)}</code>
          <button class="mini-btn copy-fen" title="Copy X-FEN">⧉</button>
        </div>
        <div class="seal-actions">
          <button class="gold-btn begin-match">BEGIN MATCH</button>
          <button class="dark-btn redraw">RE-DRAW</button>
        </div>
        ${
          this.mode === "online"
            ? `<div class="online-confirm-note">${
                this.session?.connected
                  ? "Both players must confirm — Begin Match sends readiness."
                  : "Waiting for an opponent…"
              }</div>`
            : ""
        }
      </div>
    `;
  }

  private wirePreGamePanel(panel: HTMLElement): void {
    panel.querySelector(".draw-begin")?.addEventListener("click", () => {
      if (this.instantDealPref) {
        this.instantDeal();
      } else {
        this.startCeremony();
        if (this.mode === "online" && this.session?.connected && this.session.role === "host") {
          this.session.beginCeremony();
        }
      }
    });
    panel.querySelector(".draw-instant")?.addEventListener("click", () => this.instantDeal());
    panel.querySelector(".ceremony-skip")?.addEventListener("click", () => {
      window.clearTimeout(this.ceremonyTimer);
      this.ctrl.drawStepIndex = 4;
      this.onCeremonyStep(5);
      this.ctrl.drawStepIndex = 5;
      this.renderAll();
    });
    panel.querySelector(".seed-go")?.addEventListener("click", () => {
      const input = panel.querySelector<HTMLInputElement>(".seed-input");
      const val = parseInt(input?.value ?? "", 10);
      if (isNaN(val) || val < 0 || val > 959) {
        toast("Enter a Scharnagl Position ID between 0 and 959.", "error");
        return;
      }
      this.setSpecificSeed(val);
    });
    panel.querySelector(".begin-match")?.addEventListener("click", () => this.beginMatchPressed());
    panel.querySelector(".redraw")?.addEventListener("click", () => {
      this.ctrl.newDraw();
      this.lastCeremonyPlan = null;
      this.ctrl.drawStepIndex = -1;
      this.board.setState({ mirrorLines: false, ceremonyGlow: [], ceremonyLocks: new Map() });
      if (this.mode === "online" && this.session?.connected) {
        if (this.session.role === "host") {
          // host redraws deterministically and pushes new seeds
          const seed = this.ctrl.position.seed ?? Math.floor(Math.random() * 960);
          this.pushHostConfigWithSeed(seed);
        }
      }
      this.renderAll();
    });
    panel.querySelector(".copy-fen")?.addEventListener("click", () => {
      const p = this.ctrl.position;
      copyText(stateToFen(createPosition(p.spec)), "X-FEN copied.");
    });
    panel.querySelector<HTMLSelectElement>(".tc-select")?.addEventListener("change", (e) => {
      const id = (e.target as HTMLSelectElement).value;
      const tc = TIME_CONTROLS.find((t) => t.id === id)!;
      this.ctrl.setTimeControl(tc);
    });
    panel.querySelector<HTMLInputElement>(".instant-toggle")?.addEventListener("change", (e) => {
      this.instantDealPref = (e.target as HTMLInputElement).checked;
    });
    panel.querySelector<HTMLInputElement>(".nocastle-toggle")?.addEventListener("change", (e) => {
      this.ctrl.setNoCastling((e.target as HTMLInputElement).checked);
      this.renderVariantPill();
    });
  }

  private setSpecificSeed(seed: number): void {
    this.ctrl.position = positionFromSeed(seed);
    this.ctrl.systemId = "c960";
    this.ctrl.drawSeed = seed;
    this.lastCeremonyPlan = null;
    this.ctrl.drawStepIndex = 5;
    this.board.setState({ mirrorLines: true, ceremonyGlow: [], ceremonyLocks: new Map() });
    audio.play("seal");
    if (this.mode === "online" && this.session?.connected && this.session.role === "host") {
      this.pushHostConfigWithSeed(seed);
    }
    this.renderAll();
  }

  private instantDeal(): void {
    this.ctrl.newDraw(this.ctrl.systemId === "c960" ? undefined : undefined);
    this.ctrl.drawStepIndex = 5;
    this.lastCeremonyPlan = null;
    audio.play("seal");
    this.board.setState({ mirrorLines: true, ceremonyGlow: [], ceremonyLocks: new Map() });
    if (this.mode === "online" && this.session?.connected && this.session.role === "host") {
      this.session.instantCeremony();
    }
    this.renderAll();
  }

  private beginMatchPressed(): void {
    if (this.mode === "online") {
      if (!this.session?.connected) {
        toast("No opponent has joined yet. Use the Online Link.", "error");
        return;
      }
      // In online play the match begins once the draw is sealed on both ends;
      // host's begin also kicks off the shared clock.
    }
    this.startMatchCommon();
  }

  private startMatchCommon(): void {
    const p = this.ctrl.position;
    if (this.ctrl.noCastling) p.spec.noCastling = true;
    this.ctrl.beginMatch();
    this.selectedSquare = null;
    this.board.setState({ mirrorLines: false });
    this.renderAll();
  }

  // ---------- Draft panel ----------

  private renderDraftPanel(): void {
    if (this.architectMode && this.architect) {
      this.renderArchitectPanel();
      return;
    }
    if (!this.draft) {
      // Defensive: phase "draft" with no draft state — re-enter the draft flow.
      this.enterDraftIfNeeded(this.ctrl.systemId);
      if (!this.draft) {
        this.ctrl.phase = "lobby";
        this.renderPreGamePanel();
        return;
      }
    }
    const d = this.draft;
    const panel = document.createElement("div");
    panel.className = "ledger-panel draft-panel";

    const modeTitle: Record<DraftMode, string> = {
      prechess: "PRE-CHESS — BENKO (1978)",
      bronstein: "BRONSTEIN HIDDEN PLACEMENT",
      sittuyin: "SITTUYIN-INSPIRED REARGUARD",
      custom: "CUSTOM ARCHITECT",
    };

    if (d.mode === "bronstein" && this.curtainVisible) {
      panel.innerHTML = `
        <div class="curtain-panel">
          <div class="curtain-glyph">♚</div>
          <div class="curtain-title">PRIVACY CURTAIN</div>
          <p class="curtain-text">White has locked the royal array.<br/>Hand the device to <strong>BLACK</strong> — the board will be unveiled to the next player only.</p>
          <button class="gold-btn curtain-accept">I AM BLACK — DRAW THE CURTAIN</button>
        </div>
      `;
      panel.querySelector(".curtain-accept")?.addEventListener("click", () => {
        this.curtainVisible = false;
        d.curtain = "none";
        d.turn = "b";
        this.refreshBoardFromDraft();
        this.renderLedgerPanel();
      });
      this.salonRight.appendChild(panel);
      return;
    }

    const active = this.draftActiveColor();
    const trayHtml = (["q", "r", "b", "n", "k"] as PieceType[])
      .map((t) => {
        const count = d.tray[active].filter((x) => x === t).length;
        if (count === 0) return "";
        const sel = d.selectedTrayPiece === t;
        return `<button class="tray-piece ${sel ? "tray-selected" : ""}" data-piece="${t}" title="Place ${t.toUpperCase()}">
          ${pieceSvg(active, t)}<span class="tray-count">×${count}</span>
        </button>`;
      })
      .join("");

    const placedCount = d.placed[active].length;
    let extra = "";
    if (d.mode === "prechess") {
      extra = `
        <label class="pregame-toggle">
          <input type="checkbox" class="fischer-toggle" ${d.fischerConstrained ? "checked" : ""}/>
          <span>Fischer-constrained placement (King between Rooks, opposite Bishops)</span>
        </label>`;
    } else if (d.mode === "sittuyin") {
      extra = `
        <label class="pregame-toggle">
          <input type="checkbox" class="tworank-toggle" ${d.twoRank ? "checked" : ""}/>
          <span>Deploy across the first two ranks</span>
        </label>
        <label class="pregame-toggle">
          <input type="checkbox" class="pawnrank-toggle" ${d.pawnRank3 ? "checked" : ""}/>
          <span>Makruk/Sittuyin pawn ranks (3 &amp; 6)</span>
        </label>`;
    } else if (d.mode === "bronstein" && this.mode === "online") {
      const o = d.bronsteinOnline;
      extra = `
        <div class="bronstein-online">
          <div class="bron-title">CRYPTOGRAPHIC HANDSHAKE · SHA-256 COMMIT-REVEAL</div>
          <div class="bron-row">Your army: <strong>${o.myRank ? escapeHtml(o.myRank) : "not sealed"}</strong></div>
          <div class="bron-row">Your commitment: <code>${o.myCommit ? o.myCommit.slice(0, 16) + "…" : "—"}</code></div>
          <div class="bron-row">Opponent commitment: <code>${o.theirCommit ? o.theirCommit.slice(0, 16) + "…" : "awaiting…"}</code></div>
          <div class="bron-row">Reveal: <strong>${
            o.revealed ? (o.verified ? "VERIFIED ✓" : "MISMATCH ✗") : "pending"
          }</strong></div>
        </div>`;
    }

    const done = d.tray.w.length === 0 && d.tray.b.length === 0;
    const myDone = d.tray[active].length === 0;

    panel.innerHTML = `
      <div class="panel-masthead">
        <span class="panel-eyebrow">INTERACTIVE PLACEMENT</span>
        <h3 class="panel-title">${modeTitle[d.mode]}</h3>
      </div>
      <p class="panel-blurb">${draftBlurb(d.mode)}</p>
      <div class="draft-turn">${
        d.mode === "bronstein"
          ? this.mode === "online"
            ? `Arrange your ${active === "w" ? "White" : "Black"} army in secret.`
            : `${active === "w" ? "WHITE" : "BLACK"} is arranging in secret — ${placedCount}/8 placed`
          : `${active === "w" ? "WHITE" : "BLACK"} to place — ${placedCount}/8 deployed`
      }</div>
      <div class="draft-tray">${trayHtml || `<span class="tray-empty">All eight pieces deployed.</span>`}</div>
      <div class="draft-help">Select a piece from the tray, then click a highlighted home square. Click a placed piece to lift it back. Drag to reposition.</div>
      ${extra}
      <div class="draft-actions">
        ${this.draftPrimaryButton(d, active, myDone, done)}
        <button class="dark-btn draft-clear">CLEAR MY RANK</button>
        <button class="mini-btn draft-random">RANDOM ARRANGE</button>
      </div>
    `;
    this.salonRight.appendChild(panel);
    this.wireDraftPanel(panel);
  }

  private draftPrimaryButton(d: DraftState, active: Color, myDone: boolean, allDone: boolean): string {
    if (d.mode === "bronstein") {
      if (this.mode === "online") {
        const o = d.bronsteinOnline;
        if (!o.myCommit) {
          return `<button class="gold-btn draft-bron-seal" ${myDone ? "" : "disabled"}>SEAL MY ARMY (COMMIT)</button>`;
        }
        if (!o.revealed) {
          return `<button class="gold-btn" disabled>SEALED — AWAITING THE REVEAL</button>`;
        }
        return `<button class="gold-btn draft-begin" >BEGIN MATCH</button>`;
      }
      // local bronstein
      if (!myDone) return `<button class="gold-btn" disabled>PLACE ALL 8 PIECES</button>`;
      if (d.bronsteinLocal.locked.w && d.bronsteinLocal.locked.b) {
        return `<button class="gold-btn draft-begin">BEGIN MATCH</button>`;
      }
      return `<button class="gold-btn draft-bron-lock">LOCK ARMY &amp; PASS DEVICE</button>`;
    }
    if (!allDone) {
      return `<button class="gold-btn" disabled>DEPLOY ALL 16 PIECES</button>`;
    }
    return `<button class="gold-btn draft-begin">BEGIN MATCH</button>`;
  }

  private wireDraftPanel(panel: HTMLElement): void {
    const d = this.draft!;
    panel.querySelectorAll<HTMLButtonElement>(".tray-piece").forEach((b) =>
      b.addEventListener("click", () => {
        d.selectedTrayPiece = b.dataset.piece as PieceType;
        this.renderLedgerPanel();
      })
    );
    panel.querySelector(".draft-clear")?.addEventListener("click", () => {
      const active = this.draftActiveColor();
      for (const sq of d.placedSquares[active].slice()) removePieceAt(d, active, sq);
      this.refreshBoardFromDraft();
      this.renderLedgerPanel();
    });
    panel.querySelector(".draft-random")?.addEventListener("click", () => {
      const active = this.draftActiveColor();
      // clear and arrange a random Fisher-legal rank (respecting toggles)
      for (const sq of d.placedSquares[active].slice()) removePieceAt(d, active, sq);
      const rank = randomDraftRank(d, active);
      const homeRank = active === "w" ? 0 : 7;
      for (let f = 0; f < 8; f++) {
        const type = rank[f].toLowerCase() as PieceType;
        placePiece(d, active, type, makeSquare(f, homeRank));
      }
      audio.play("place");
      this.afterDraftChange();
    });
    panel.querySelector<HTMLInputElement>(".fischer-toggle")?.addEventListener("change", (e) => {
      d.fischerConstrained = (e.target as HTMLInputElement).checked;
    });
    panel.querySelector<HTMLInputElement>(".tworank-toggle")?.addEventListener("change", (e) => {
      d.twoRank = (e.target as HTMLInputElement).checked;
      this.refreshBoardFromDraft();
      this.renderLedgerPanel();
    });
    panel.querySelector<HTMLInputElement>(".pawnrank-toggle")?.addEventListener("change", (e) => {
      d.pawnRank3 = (e.target as HTMLInputElement).checked;
      this.refreshBoardFromDraft();
      this.renderLedgerPanel();
    });
    panel.querySelector(".draft-bron-lock")?.addEventListener("click", () => {
      this.maybeOfferBronsteinCurtain();
      if (d.bronsteinLocal.locked.w && d.bronsteinLocal.locked.b) {
        toast("Both armies revealed. The curtain rises!", "royal");
        audio.play("seal");
      }
    });
    panel.querySelector(".draft-bron-seal")?.addEventListener("click", () => void this.bronsteinOnlineSeal());
    panel.querySelector(".draft-begin")?.addEventListener("click", () => this.draftBeginMatch());
  }

  private async bronsteinOnlineSeal(): Promise<void> {
    const d = this.draft;
    if (!d || !this.session?.connected) return;
    const active = this.draftActiveColor();
    const rank = placedBackRank(d, active);
    if (rank.includes(".")) {
      toast("Deploy all eight pieces on your home rank first.", "error");
      return;
    }
    const { hash, salt } = await bronsteinMakeCommit(d, rank);
    this.session.bronsteinCommit(rank, salt).catch(() => toast("Commit failed.", "error"));
    void hash;
    void active;
    this.renderLedgerPanel();
    // If opponent already committed, trigger reveal phase.
    this.maybeRevealBronstein();
  }

  private async maybeRevealBronstein(): Promise<void> {
    const d = this.draft;
    if (!d || d.mode !== "bronstein" || this.mode !== "online" || !this.session?.connected) return;
    const o = d.bronsteinOnline;
    if (o.myCommit && o.theirCommit && !o.revealed) {
      // Both committed: exchange preimages.
      if (this.session && o.myRank && o.mySalt) {
        this.session.bronsteinReveal(o.myRank, o.mySalt);
      }
    }
    if (o.myCommit && o.theirCommit && o.theirRank && !o.revealed) {
      const ok = await bronsteinVerifyReveal(d);
      o.revealed = true;
      toast(
        ok
          ? "Simultaneous reveal verified — commitments match."
          : "WARNING: opponent's reveal does not match their commitment!",
        ok ? "royal" : "error"
      );
      audio.play(ok ? "seal" : "error");
      this.revealBronsteinArmies();
      this.renderLedgerPanel();
    }
  }

  private revealBronsteinArmies(): void {
    const d = this.draft;
    if (!d) return;
    const o = d.bronsteinOnline;
    // opponent rank arrives as a string; build both ranks into positions.
    const myRank = o.myRank ?? "........";
    const theirRank = o.theirRank ?? "........";
    const whiteRank = this.myColor === "w" ? myRank : theirRank;
    const blackRank = this.myColor === "w" ? theirRank : myRank;
    const state = rankToValidState(whiteRank, blackRank);
    if (!state) {
      toast("The revealed arrays are not a legal position (King in check?). Adjust and re-seal.", "error");
      return;
    }
    // Display: place pieces from both rank strings.
    const board: (Piece | null)[] = state.board;
    this.board.setState({ board, draftActive: false, draftSquares: [], mirrorLines: true });
    // Store for begin match
    (d as unknown as { resolvedState: PositionState }).resolvedState = state;
  }

  private draftBeginMatch(): void {
    const d = this.draft;
    if (!d) return;
    let state: PositionState | null = null;
    if (d.mode === "bronstein" && this.mode === "online") {
      state = (d as unknown as { resolvedState?: PositionState }).resolvedState ?? null;
    } else {
      state = draftToPosition(d);
    }
    if (!state) {
      toast("The array is incomplete or illegal.", "error");
      return;
    }
    // Fischer constraint validation for pre-chess when toggled on.
    if (d.mode === "prechess" && d.fischerConstrained) {
      const wr = placedBackRank(d, "w");
      const br = placedBackRank(d, "b");
      if (!isFischerRank(wr) || !isFischerRank(br)) {
        toast(
          "Fischer constraint: each rank needs King between Rooks and opposite-colour Bishops. Disable the toggle or rearrange.",
          "error",
          4200
        );
        return;
      }
    }
    this.ctrl.loadPositionState(state);
    this.ctrl.phase = "lobby";
    this.ctrl.drawStepIndex = 5;
    audio.play("seal");
    this.startMatchCommon();
    if (this.mode === "online" && this.session?.connected && this.session.role === "host") {
      // Share the exact drafted FEN with the guest.
      this.session.hostConfigure({
        ...(this.session.config as SessionConfig),
        systemId: this.ctrl.systemId,
        seeds: this.session.config?.seeds ?? [],
      });
      this.session.beginCeremony();
    }
  }

  // ---------- Architect panel ----------

  private renderArchitectPanel(): void {
    const a = this.architect!;
    const panel = document.createElement("div");
    panel.className = "ledger-panel architect-panel";
    const paletteBtn = (color: Color, t: PieceType) => {
      const sel =
        a.selected && a.selected !== "erase" && a.selected.color === color && a.selected.type === t;
      return `<button class="arch-piece ${sel ? "tray-selected" : ""}" data-color="${color}" data-piece="${t}">${pieceSvg(
        color,
        t
      )}</button>`;
    };
    panel.innerHTML = `
      <div class="panel-masthead">
        <span class="panel-eyebrow">X-FEN STUDIO</span>
        <h3 class="panel-title">CUSTOM ARCHITECT</h3>
      </div>
      <p class="panel-blurb">Compose any legal 32-piece starting array. Select a piece, click the board to place; drag to move; Erase to clear squares. The validator enforces one King per side and no immediate check on Move 1.</p>
      <div class="arch-palette">
        <div class="arch-row">${a.palette.map((t) => paletteBtn("w", t)).join("")}</div>
        <div class="arch-row">${a.palette.map((t) => paletteBtn("b", t)).join("")}</div>
        <div class="arch-row">
          <button class="arch-erase ${a.selected === "erase" ? "tray-selected" : ""}">⌫ ERASE</button>
          <button class="arch-reset">RESET CLASSICAL</button>
          <button class="arch-import">IMPORT X-FEN</button>
        </div>
      </div>
      <div class="arch-valid ${a.valid ? "arch-valid-ok" : "arch-valid-bad"}">${escapeHtml(a.message)}</div>
      <div class="seal-fen">
        <span class="seal-fen-label">X-FEN</span>
        <code class="seal-fen-code arch-fen">${escapeHtml(a.fen)}</code>
        <button class="mini-btn arch-copy">⧉</button>
      </div>
      <div class="draft-actions">
        <button class="gold-btn arch-begin" ${a.valid ? "" : "disabled"}>BEGIN MATCH</button>
      </div>
    `;
    panel.querySelectorAll<HTMLButtonElement>(".arch-piece").forEach((b) =>
      b.addEventListener("click", () => {
        a.selected = { color: b.dataset.color as Color, type: b.dataset.piece as PieceType };
        this.renderLedgerPanel();
      })
    );
    panel.querySelector(".arch-erase")?.addEventListener("click", () => {
      a.selected = a.selected === "erase" ? null : "erase";
      this.renderLedgerPanel();
    });
    panel.querySelector(".arch-reset")?.addEventListener("click", () => {
      this.architect = newArchitectState();
      architectValidate(this.architect);
      this.refreshBoardFromArchitect();
      this.renderLedgerPanel();
    });
    panel.querySelector(".arch-import")?.addEventListener("click", () => this.showArchitectImport());
    panel.querySelector(".arch-copy")?.addEventListener("click", () => copyText(a.fen, "X-FEN copied."));
    panel.querySelector(".arch-begin")?.addEventListener("click", () => {
      const state = architectToState(a);
      if (!state) {
        toast(a.message, "error");
        return;
      }
      this.ctrl.loadPositionState(state, a.fen);
      this.ctrl.phase = "lobby";
      this.ctrl.drawStepIndex = 5;
      this.startMatchCommon();
    });
    this.salonRight.appendChild(panel);
  }

  private showArchitectImport(): void {
    choiceDialog(
      "Import X-FEN",
      `<textarea class="import-fen-text" rows="3" style="width:100%" spellcheck="false" placeholder="Paste an X-FEN string…"></textarea>`,
      [
        { label: "CANCEL", act: () => {} },
        {
          label: "IMPORT",
          gold: true,
          act: () => {
            const ta = document.querySelector<HTMLTextAreaElement>(".import-fen-text");
            const text = ta?.value.trim() ?? "";
            try {
              const st = parseFen(text);
              if (this.architect) {
                this.architect.board = st.board;
                architectValidate(this.architect);
                this.refreshBoardFromArchitect();
                this.renderLedgerPanel();
                toast("Position imported.", "good");
              }
            } catch {
              toast("That X-FEN could not be parsed.", "error");
            }
          },
        },
      ]
    );
    window.setTimeout(() => {
      const ta = document.querySelector<HTMLTextAreaElement>(".import-fen-text");
      ta?.focus();
    }, 50);
  }

  // ---------- In-game panel ----------

  private renderInGamePanel(): void {
    const p = this.ctrl.position;
    const panel = document.createElement("div");
    panel.className = "ledger-panel ingame-panel";
    const sans = this.ctrl.computeAllSans();
    this.sanCache = sans;

    panel.innerHTML = `
      <div class="position-medallion-row">
        <div class="mini-medallion">
          <span class="mini-medallion-num">${
            p.seed !== undefined ? "#" + p.seed : p.shortName.slice(0, 4)
          }</span>
        </div>
        <div class="position-medallion-info">
          <div class="position-medallion-name">${escapeHtml(this.positionLabel())}</div>
          <div class="seal-fen seal-fen-inline">
            <code class="seal-fen-code">${escapeHtml(this.ctrl.startFenNow())}</code>
            <button class="mini-btn copy-fen-live" title="Copy starting X-FEN">⧉</button>
          </div>
        </div>
      </div>
      <div class="ledger-host"></div>
      <div class="ingame-actions">
        <button class="mini-btn" data-act="flip">⇅ FLIP</button>
        <button class="mini-btn" data-act="undo">↶ UNDO</button>
        <button class="mini-btn" data-act="draw">½ DRAW</button>
        <button class="mini-btn crimson-btn" data-act="resign">⚑ RESIGN</button>
        <button class="mini-btn" data-act="new">✦ NEW POSITION</button>
      </div>
      ${this.mode === "online" ? this.chatHtml() : ""}
    `;

    const ledgerHost = panel.querySelector(".ledger-host") as HTMLElement;
    this.ledger = new MoveLedger(ledgerHost, {
      onJump: (ply) => this.ctrl.jumpTo(ply),
    });
    this.ledger.update(sans, this.ctrl.game.viewIndex);

    panel.querySelector(".copy-fen-live")?.addEventListener("click", () =>
      copyText(this.ctrl.startFenNow(), "Starting X-FEN copied.")
    );
    panel.querySelector("[data-act=flip]")?.addEventListener("click", () => this.flipBoard());
    panel.querySelector("[data-act=undo]")?.addEventListener("click", () => this.requestUndo());
    panel.querySelector("[data-act=draw]")?.addEventListener("click", () => this.offerDraw());
    panel.querySelector("[data-act=resign]")?.addEventListener("click", () => this.requestResign());
    panel.querySelector("[data-act=new]")?.addEventListener("click", () => {
      // Clear draft/architect state BEFORE re-entering the lobby render, since
      // renderLobbyBoard may synchronously re-enter a draft phase.
      this.draft = null;
      this.architect = null;
      this.architectMode = false;
      this.ctrl.customStartState = null;
      this.ctrl.backToLobby();
      this.ctrl.drawStepIndex = -1;
      this.lastCeremonyPlan = null;
      this.endBanner.close();
      this.board.setState({ mirrorLines: false, ceremonyGlow: [], ceremonyLocks: new Map() });
      this.renderAll();
    });
    this.wireChat(panel);
    this.salonRight.appendChild(panel);
  }

  private requestUndo(): void {
    if (this.ctrl.phase !== "playing") return;
    if (this.mode === "online" && this.session?.connected) {
      if (this.ctrl.game.line.length === 0) return;
      this.session.requestTakeback();
      toast("Takeback requested — awaiting opponent.");
      return;
    }
    // Local takeback with confirmation for two-player etiquette.
    if (this.ctrl.game.line.length === 0) {
      toast("No move to take back.");
      return;
    }
    const mover = this.ctrl.turn() === "w" ? "Black" : "White";
    choiceDialog("Take back the last move?", `${mover} requests to retract the last move.`, [
      { label: "DECLINE", act: () => {} },
      {
        label: "AGREE — TAKE BACK",
        gold: true,
        act: () => {
          this.ctrl.undoMove();
          this.renderAll();
        },
      },
    ]);
  }

  private offerDraw(): void {
    if (this.ctrl.phase !== "playing") return;
    if (this.mode === "online" && this.session?.connected) {
      this.drawOfferPending = true;
      this.session.offerDraw();
      toast("Draw offered — awaiting your opponent.");
      return;
    }
    const side = this.ctrl.turn() === "w" ? "WHITE" : "BLACK";
    choiceDialog("Offer a draw?", `${side} offers peace. Does the opponent accept?`, [
      { label: "DECLINE", act: () => toast("Draw declined. The battle continues.") },
      {
        label: "ACCEPT DRAW",
        gold: true,
        act: () => {
          this.ctrl.agreeDraw();
          this.renderAll();
        },
      },
    ]);
  }

  private requestResign(): void {
    if (this.ctrl.phase !== "playing") return;
    const loser: Color =
      this.mode === "online" && this.session?.connected ? this.myColor : this.ctrl.turn();
    const loserName = loser === "w" ? "White" : "Black";
    choiceDialog(
      "Lower the royal standard?",
      `${loserName} will resign the game. This cannot be undone.`,
      [
        { label: "KEEP FIGHTING", act: () => {} },
        {
          label: "RESIGN",
          crimson: true,
          act: () => {
            if (this.mode === "online" && this.session?.connected) this.session.resign();
            this.ctrl.resign(loser);
            this.renderAll();
          },
        },
      ]
    );
  }

  private renderBannerHost(): void {
    this.bannerHost.innerHTML = "";
    if (this.ctrl.phase !== "over") return;
    const res = this.ctrl.game.result();
    if (!res) return;
    const strip = document.createElement("div");
    strip.className = "result-strip";
    const winnerName = (c: Color) => (c === "w" ? "WHITE" : "BLACK");
    let text = "";
    if (res.kind === "checkmate") text = `CHECKMATE — ${winnerName(res.winner)} WINS`;
    else if (res.kind === "stalemate") text = "STALEMATE — DRAW";
    else if (res.kind === "timeout") text = `TIME — ${winnerName(res.winner)} WINS`;
    else if (res.kind === "resign") text = `RESIGNATION — ${winnerName(res.winner)} WINS`;
    else if (res.kind === "agreement") text = "DRAW BY AGREEMENT";
    else if (res.kind === "fifty-move") text = "DRAW — FIFTY-MOVE LAW";
    else if (res.kind === "threefold") text = "DRAW — THREEFOLD REPETITION";
    else if (res.kind === "insufficient") text = "DRAW — INSUFFICIENT MATERIAL";
    strip.innerHTML = `<span>${text}</span>`;
    this.bannerHost.appendChild(strip);
    this.board.refit();
  }

  // ------------------------------------------------------------------
  //  Online play
  // ------------------------------------------------------------------

  private renderOnlineLobbyPanel(): void {
    const panel = document.createElement("div");
    panel.className = "ledger-panel online-panel";
    this.salonRight.appendChild(panel);
    this.lobby = new OnlineLobby(panel, {
      onHostReady: (session, cfg, room, method) => this.attachHostSession(session, cfg, room, method),
      onGuestJoined: (session, room, method) => this.attachGuestSession(session, room, method),
      onStatus: (text, tone) => this.lobby?.setStatus(text, tone),
      onCancel: () => this.setMode("local"),
    });
    this.lobby.setSystemContext(this.ctrl.systemId, this.ctrl.noCastling);
    this.lobby.setTimeControl(this.ctrl.timeControl.id);
  }

  private attachHostSession(
    session: NetSession,
    cfg: SessionConfig,
    room: string,
    method: LobbyMethod
  ): void {
    this.session = session;
    this.onlineRoom = room;
    this.onlineMethod = method;
    this.myColor = "w";
    this.ctrl.seat = "w";
    this.wireSessionCommon(session);
    session.on("hostReady", (guestColor) => {
      this.waitingForOpponent = false;
      this.myColor = session.myColor;
      this.ctrl.seat = this.myColor;
      this.localNames.w = this.myColor === "w" ? "HOST" : "GUEST";
      this.localNames.b = this.myColor === "w" ? "GUEST" : "HOST";
      this.ctrl.flipped = this.myColor === "b";
      toast(`A guest joined — they play ${guestColor === "w" ? "White" : "Black"}.`, "royal");
      audio.play("seal");
      // Prepare the shared draw from the host's committed seeds.
      this.prepareSharedPosition(cfg);
      this.renderAll();
    });
    this.waitingForOpponent = true;
    void room;
  }

  private attachGuestSession(session: NetSession, room: string, method: LobbyMethod): void {
    this.session = session;
    this.onlineRoom = room;
    this.onlineMethod = method;
    this.wireSessionCommon(session);
    session.on("configReceived", (cfg, hostColor) => {
      this.myColor = session.myColor;
      this.ctrl.seat = this.myColor;
      this.localNames.w = hostColor === "w" ? "HOST" : "GUEST";
      this.localNames.b = hostColor === "w" ? "HOST" : "GUEST";
      this.ctrl.flipped = this.myColor === "b";
      toast(`Joined the room — you play ${this.myColor === "w" ? "White" : "Black"}.`, "royal");
      audio.play("seal");
      this.prepareSharedPosition(cfg);
      this.renderAll();
    });
  }

  private wireSessionCommon(session: NetSession): void {
    session.on("guestJoined", () => {
      /* hostReady handles the host side */
    });
    session.on("moveReceived", (from, to, promotion) => {
      this.ctrl.applyRemoteMove(from, to, promotion);
      if (this.ctrl.clock.enabled) {
        // adopt the mover's increment-adjusted clock on receipt
      }
      this.renderAll();
    });
    session.on("clockSync", (times, running) => {
      this.ctrl.clock.sync(times, running);
    });
    session.on("chat", (text, from) => {
      this.chatLog.push({ from: from === "me" ? "me" : "them", text });
      if (!this.chatOpen) toast(`Opponent: ${text.slice(0, 60)}`);
      this.renderChatOnly();
    });
    session.on("drawOffered", () => {
      choiceDialog("Draw offered", "Your opponent offers a draw. Accept peace?", [
        {
          label: "DECLINE",
          act: () => {
            session.declineDraw();
            toast("Draw declined.");
          },
        },
        {
          label: "ACCEPT",
          gold: true,
          act: () => {
            session.acceptDraw();
            this.ctrl.agreeDraw();
          },
        },
      ]);
    });
    session.on("drawAccepted", () => {
      this.drawOfferPending = false;
      toast("Draw accepted. Peace settles over the board.", "royal");
      this.ctrl.agreeDraw();
    });
    session.on("drawDeclined", () => {
      this.drawOfferPending = false;
      toast("Draw declined — the battle continues.");
    });
    session.on("resignReceived", () => {
      const winner: Color = this.myColor;
      this.ctrl.game.forcedResult = { kind: "resign", winner, loser: winner === "w" ? "b" : "w" };
      this.ctrl.phase = "over";
      this.ctrl.clock.pause();
      const res = this.ctrl.game.forcedResult;
      this.onGameResult(res);
      this.renderAll();
    });
    session.on("rematchRequested", () => {
      choiceDialog("Rematch requested", "Your opponent requests another battle.", [
        { label: "DECLINE", act: () => {} },
        {
          label: "ACCEPT — SAME POSITION",
          gold: true,
          act: () => {
            const seeds = [
              Math.floor(Math.random() * 960),
              Math.floor(Math.random() * 960),
            ];
            session.acceptRematch(true, seeds, "");
            this.ctrl.rematch(true);
          },
        },
      ]);
    });
    session.on("rematchAccepted", (samePosition, seeds, _salt) => {
      this.endBanner.close();
      if (samePosition) {
        this.ctrl.rematch(true);
      } else {
        // new shared draw from fresh seeds
        const cfg = this.session?.config;
        if (cfg) {
          cfg.seeds = seeds;
          this.prepareSharedPosition(cfg);
        }
        this.ctrl.phase = "lobby";
        this.ctrl.drawStepIndex = -1;
        this.renderAll();
      }
    });
    session.on("ceremonyBegin", () => {
      // guest mirrors the host's draw ceremony
      const cfg = this.session?.config;
      if (cfg && this.ctrl.position.drawStyle === "ceremony960") {
        this.lastCeremonyPlan = buildCeremonyPlan(this.ctrl.position.seed!);
        this.ctrl.beginCeremony();
      } else {
        this.ctrl.drawStepIndex = 5;
        audio.play("seal");
        this.renderAll();
      }
    });
    session.on("ceremonyInstant", () => {
      this.ctrl.drawStepIndex = 5;
      this.board.setState({ mirrorLines: true, ceremonyGlow: [], ceremonyLocks: new Map() });
      audio.play("seal");
      this.renderAll();
    });
    session.on("bronsteinCommitReceived", (hashHex) => {
      const d = this.draft;
      if (!d || d.mode !== "bronstein") return;
      d.bronsteinOnline.theirCommit = hashHex;
      toast("Opponent has cryptographically sealed their army.", "royal");
      this.renderLedgerPanel();
      void this.maybeRevealBronstein();
    });
    session.on("bronsteinRevealReceived", (rank, salt) => {
      const d = this.draft;
      if (!d || d.mode !== "bronstein") return;
      d.bronsteinOnline.theirRank = rank;
      d.bronsteinOnline.theirSalt = salt;
      void this.maybeRevealBronstein();
    });
    session.on("takebackRequested", () => {
      choiceDialog("Takeback requested", "Your opponent asks to retract the last move.", [
        { label: "DECLINE", act: () => {} },
        {
          label: "AGREE",
          gold: true,
          act: () => {
            session.acceptTakeback();
            this.ctrl.undoMove();
            this.renderAll();
          },
        },
      ]);
    });
    session.on("takebackAccepted", () => {
      this.ctrl.undoMove();
      toast("Takeback agreed.");
      this.renderAll();
    });
    session.on("opponentLeft", () => {
      toast("Your opponent left the room.", "error", 4000);
      this.waitingForOpponent = false;
      this.renderAll();
    });
    session.on("error", (msg) => {
      toast(msg, "error", 5000);
      this.lobby?.setStatus(msg, "error");
    });
  }

  private prepareSharedPosition(cfg: SessionConfig): void {
    this.ctrl.systemId = cfg.systemId;
    const tc = TIME_CONTROLS.find((t) => t.id === cfg.timeControlId) ?? TIME_CONTROLS[0];
    this.ctrl.setTimeControl(tc);
    this.ctrl.setNoCastling(cfg.noCastling);
    if (cfg.systemId === "c960") {
      const seed = cfg.seeds[0] ?? Math.floor(Math.random() * 960);
      this.ctrl.position = positionFromSeed(seed);
      this.ctrl.drawSeed = seed;
      this.ctrl.drawStepIndex = -1;
      this.lastCeremonyPlan = null;
    } else {
      const gen: GeneratedPosition = generatePosition(cfg.systemId);
      this.ctrl.position = gen;
      this.ctrl.drawStepIndex = -1;
      this.lastCeremonyPlan = null;
      const dm = modeForSystem(cfg.systemId);
      if (dm) {
        this.draft = newDraftState(dm);
        this.ctrl.phase = "draft";
        if (dm === "custom") {
          this.architectMode = true;
          this.architect = newArchitectState();
        }
      } else {
        this.ctrl.phase = "lobby";
      }
    }
  }

  private pushHostConfigWithSeed(seed: number): void {
    if (!this.session?.config) return;
    this.session.config.seeds = [seed, ...this.session.config.seeds.slice(1)];
    this.ctrl.position = positionFromSeed(seed);
    this.ctrl.drawSeed = seed;
    toast(`New lot drawn: Position #${seed}`, "royal");
    this.ctrl.drawStepIndex = 5;
    this.board.setState({ mirrorLines: true });
  }

  private requestOnlineRematch(): void {
    if (!this.session?.connected) return;
    this.session.requestRematch();
    toast("Rematch requested — awaiting opponent.");
  }

  // ------------------------------------------------------------------
  //  Online chat
  // ------------------------------------------------------------------

  private chatHtml(): string {
    return `
      <div class="chat-block ${this.chatOpen ? "chat-open" : ""}">
        <button class="chat-toggle">
          <span>CHAT</span>
          <span class="chat-caret">${this.chatOpen ? "▾" : "▸"}</span>
        </button>
        <div class="chat-body">
          <div class="chat-log">${this.chatLog
            .map(
              (m) =>
                `<div class="chat-msg chat-${m.from}">${escapeHtml(m.text)}</div>`
            )
            .join("")}</div>
          <div class="chat-input-row">
            <input class="chat-input" maxlength="140" placeholder="A word across the board…"/>
            <button class="mini-btn chat-send">SEND</button>
          </div>
        </div>
      </div>
    `;
  }

  private wireChat(panel: HTMLElement): void {
    panel.querySelector(".chat-toggle")?.addEventListener("click", () => {
      this.chatOpen = !this.chatOpen;
      const block = panel.querySelector(".chat-block");
      block?.classList.toggle("chat-open", this.chatOpen);
      const caret = panel.querySelector(".chat-caret");
      if (caret) caret.textContent = this.chatOpen ? "▾" : "▸";
      this.scrollChat();
    });
    const input = panel.querySelector<HTMLInputElement>(".chat-input");
    const send = () => {
      const text = input?.value.trim();
      if (!text || !this.session?.connected) return;
      this.session.sendChat(text);
      if (input) input.value = "";
      this.scrollChat();
    };
    panel.querySelector(".chat-send")?.addEventListener("click", send);
    input?.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") send();
    });
    this.scrollChat();
  }

  private renderChatOnly(): void {
    const log = this.salonRight.querySelector(".chat-log");
    if (!log) return;
    log.innerHTML = this.chatLog
      .map((m) => `<div class="chat-msg chat-${m.from}">${escapeHtml(m.text)}</div>`)
      .join("");
    this.scrollChat();
  }

  private scrollChat(): void {
    const log = this.salonRight.querySelector(".chat-log");
    if (log) log.scrollTop = log.scrollHeight;
  }
}

// ---------------------------------------------------------------------------
//  Helpers
// ---------------------------------------------------------------------------

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, "&quot;");
}

function draftBlurb(mode: DraftMode): string {
  switch (mode) {
    case "prechess":
      return "Pal Benko's invention: pawns stand on their classic posts; the two players alternately deploy their eight back-rank pieces onto the empty home rank before the first move. Fischer constraint optional.";
    case "bronstein":
      return "David Bronstein's hidden-array duel: each player composes their home rank behind a privacy curtain, and both armies are revealed simultaneously before Move 1. In Online play a SHA-256 commit-reveal handshake guards the secret.";
    case "sittuyin":
      return "Inspired by the Burmese Sittuyin (and Thai Makruk): after the pawns are posted, both players freely deploy their eight pieces across their own first two ranks before play commences.";
    default:
      return "";
  }
}

function randomDraftRank(d: DraftState, _color: Color): string {
  // Produce a valid shuffled rank honoring fischerConstrained where set.
  const pieces = ["R", "N", "B", "Q", "K", "B", "N", "R"];
  for (let attempt = 0; attempt < 60; attempt++) {
    const arr = pieces.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    const rank = arr.join("");
    if (!d.fischerConstrained) return rank;
    if (isFischerRank(rank)) return rank;
  }
  return "RNBQKBNR";
}

// Boot
new App();
