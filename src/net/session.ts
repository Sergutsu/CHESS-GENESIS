// ============================================================================
//  CHESS GENESIS — Netplay session: protocol over a NetTransport.
//
//  Host is authoritative for: position/system selection, the cryptographic
//  seed (SHA-256 preimage revealed at Draw time), time control and clocks.
//  Both sides watch the same Draw Ceremony, exchange moves/draw/rematch
//  offers, and chat. Bronstein Hidden Placement uses a SHA-256 commit-reveal
//  handshake so neither client can inspect the opponent's back rank before
//  the simultaneous reveal.
// ============================================================================

import { Color, Square } from "../engine/types";
import { NetMessage, NetRole, NetTransport } from "./transport";
import { SystemId } from "../engine/variants";
import { TimeControl } from "../ui/clock";

export interface SessionConfig {
  systemId: SystemId;
  timeControlId: string;
  hostColor: "w" | "b" | "random";
  noCastling: boolean;
  // deterministic draw seeds chosen by the host for the shared ceremony:
  seeds: number[]; // Scharnagl numbers (c960) or entropy per draw
  salt: string; // cryptographic salt (hex)
}

export interface SessionEvents {
  guestJoined: () => void;
  configReceived: (cfg: SessionConfig, hostColor: Color) => void; // guest side
  hostReady: (guestColor: Color) => void; // host side after join
  moveReceived: (from: Square, to: Square, promotion?: string) => void;
  clockSync: (times: Record<Color, number>, running: Color | null) => void;
  chat: (text: string, from: "me" | "them") => void;
  drawOffered: () => void;
  drawAccepted: () => void;
  drawDeclined: () => void;
  resignReceived: () => void;
  rematchRequested: () => void;
  rematchAccepted: (samePosition: boolean, seeds: number[], salt: string) => void;
  ceremonyBegin: () => void;
  ceremonyInstant: () => void;
  bronsteinCommitReceived: (hashHex: string) => void;
  bronsteinRevealReceived: (rank: string, salt: string) => void;
  takebackRequested: () => void;
  takebackAccepted: () => void;
  opponentLeft: () => void;
  error: (msg: string) => void;
}

export async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", enc);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export class NetSession {
  role: NetRole;
  transport: NetTransport;
  connected = false;
  config: SessionConfig | null = null;
  myColor: Color = "w";
  private ev: Partial<{ [K in keyof SessionEvents]: SessionEvents[K] }> = {};
  private helloTimer = 0;

  constructor(transport: NetTransport, role: NetRole) {
    this.transport = transport;
    this.role = role;
    transport.on("message", (m) => this.handle(m));
    transport.on("open", () => this.handleOpen());
    transport.on("close", () => this.ev.opponentLeft?.());
    transport.on("error", (e) => this.ev.error?.(e));
  }

  on<K extends keyof SessionEvents>(ev: K, fn: SessionEvents[K]): void {
    this.ev[ev] = fn;
  }
  private emit<K extends keyof SessionEvents>(
    ev: K,
    ...args: Parameters<SessionEvents[K]>
  ): void {
    const fn = this.ev[ev] as ((...a: unknown[]) => void) | undefined;
    fn?.(...args);
  }

  start(): void {
    this.transport.connect();
    if (this.role === "guest") {
      // Re-announce until the host answers (covers late host refresh in
      // BroadcastChannel mode).
      this.helloTimer = setInterval(() => {
        if (!this.connected) this.transport.send({ t: "guest-hello" });
      }, 1200);
    }
  }

  private handleOpen(): void {
    // Transport-level open. Protocol handshake proceeds separately.
  }

  close(): void {
    if (this.helloTimer) clearInterval(this.helloTimer);
    this.transport.close();
    this.connected = false;
  }

  // ---------------- Host setup ----------------

  hostConfigure(cfg: SessionConfig): void {
    this.config = cfg;
  }

  // ---------------- Incoming protocol ----------------

  private handle(msg: NetMessage): void {
    switch (msg.t) {
      case "guest-hello": {
        if (this.role !== "host" || !this.config) return;
        const hostColor: Color =
          this.config.hostColor === "random"
            ? ((msg.guestPick as Color) === "w" ? "b" : "w")
            : this.config.hostColor;
        this.myColor = hostColor;
        const guestColor: Color = hostColor === "w" ? "b" : "w";
        this.transport.send({
          t: "welcome",
          cfg: this.config,
          hostColor,
        });
        this.connected = true;
        this.emit("hostReady", guestColor);
        this.emit("guestJoined");
        break;
      }
      case "welcome": {
        if (this.role !== "guest") return;
        if (this.helloTimer) clearInterval(this.helloTimer);
        this.connected = true;
        this.config = msg.cfg as SessionConfig;
        const hostColor = msg.hostColor as Color;
        this.myColor = hostColor === "w" ? "b" : "w";
        this.emit("configReceived", this.config, hostColor);
        break;
      }
      case "move": {
        this.emit(
          "moveReceived",
          msg.from as Square,
          msg.to as Square,
          (msg.promotion as string | undefined) ?? undefined
        );
        break;
      }
      case "clock": {
        this.emit(
          "clockSync",
          msg.times as Record<Color, number>,
          (msg.running as Color | null) ?? null
        );
        break;
      }
      case "chat": {
        this.emit("chat", String(msg.text ?? ""), "them");
        break;
      }
      case "draw-offer":
        this.emit("drawOffered");
        break;
      case "draw-accept":
        this.emit("drawAccepted");
        break;
      case "draw-decline":
        this.emit("drawDeclined");
        break;
      case "resign":
        this.emit("resignReceived");
        break;
      case "rematch-request":
        this.emit("rematchRequested");
        break;
      case "rematch-accept":
        this.emit(
          "rematchAccepted",
          Boolean(msg.samePosition),
          (msg.seeds as number[]) ?? [],
          String(msg.salt ?? "")
        );
        break;
      case "ceremony-begin":
        this.emit("ceremonyBegin");
        break;
      case "ceremony-instant":
        this.emit("ceremonyInstant");
        break;
      case "bronstein-commit":
        this.emit("bronsteinCommitReceived", String(msg.hash ?? ""));
        break;
      case "bronstein-reveal":
        this.emit(
          "bronsteinRevealReceived",
          String(msg.rank ?? ""),
          String(msg.salt ?? "")
        );
        break;
      case "takeback-request":
        this.emit("takebackRequested");
        break;
      case "takeback-accept":
        this.emit("takebackAccepted");
        break;
      case "leave":
        this.emit("opponentLeft");
        break;
    }
  }

  // ---------------- Outgoing ----------------

  sendGuestHello(guestPick?: Color): void {
    this.transport.send({ t: "guest-hello", guestPick: guestPick ?? null });
  }

  sendMove(from: Square, to: Square, promotion?: string): void {
    this.transport.send({ t: "move", from, to, promotion: promotion ?? null });
  }

  sendClock(times: Record<Color, number>, running: Color | null): void {
    this.transport.send({ t: "clock", times, running });
  }

  sendChat(text: string): void {
    this.transport.send({ t: "chat", text });
    this.emit("chat", text, "me");
  }

  offerDraw(): void {
    this.transport.send({ t: "draw-offer" });
  }
  acceptDraw(): void {
    this.transport.send({ t: "draw-accept" });
  }
  declineDraw(): void {
    this.transport.send({ t: "draw-decline" });
  }
  resign(): void {
    this.transport.send({ t: "resign" });
  }
  requestRematch(): void {
    this.transport.send({ t: "rematch-request" });
  }
  acceptRematch(samePosition: boolean, seeds: number[], salt: string): void {
    this.transport.send({ t: "rematch-accept", samePosition, seeds, salt });
  }
  beginCeremony(): void {
    this.transport.send({ t: "ceremony-begin" });
  }
  instantCeremony(): void {
    this.transport.send({ t: "ceremony-instant" });
  }

  // Bronstein: commit SHA-256(salt + "|" + rank) — reveal rank+salt later.
  async bronsteinCommit(rank: string, salt: string): Promise<string> {
    const hash = await sha256Hex(salt + "|" + rank);
    this.transport.send({ t: "bronstein-commit", hash });
    return hash;
  }
  bronsteinReveal(rank: string, salt: string): void {
    this.transport.send({ t: "bronstein-reveal", rank, salt });
  }
  requestTakeback(): void {
    this.transport.send({ t: "takeback-request" });
  }
  acceptTakeback(): void {
    this.transport.send({ t: "takeback-accept" });
  }
  leave(): void {
    this.transport.send({ t: "leave" });
    this.close();
  }
}
