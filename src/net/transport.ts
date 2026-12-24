// ============================================================================
//  CHESS GENESIS — Netplay transport layer.
//  NetTransport is a small message-passing interface with three backends:
//   1. BroadcastTransport   — 2-tab instant test (BroadcastChannel)
//   2. ManualRtcTransport   — copy/paste WebRTC offer/answer (no signaling server)
//   3. PeerTransport        — PeerJS public signaling (optional, best-effort)
// ============================================================================

export type NetRole = "host" | "guest";

export interface NetMessage {
  t: string;
  [k: string]: unknown;
}

export interface NetEvents {
  open: (role: NetRole) => void;
  close: () => void;
  error: (msg: string) => void;
  message: (msg: NetMessage) => void;
  status: (s: string) => void;
}

export interface NetTransport {
  kind: "broadcast" | "manual" | "peerjs";
  role: NetRole;
  connect(): void;
  send(msg: NetMessage): void;
  close(): void;
  on<K extends keyof NetEvents>(ev: K, fn: NetEvents[K]): void;
}

abstract class BaseTransport implements NetTransport {
  abstract kind: "broadcast" | "manual" | "peerjs";
  role: NetRole = "host";
  protected handlers: Partial<{ [K in keyof NetEvents]: NetEvents[K] }> = {};
  connect(): void {}
  abstract send(msg: NetMessage): void;
  close(): void {}
  on<K extends keyof NetEvents>(ev: K, fn: NetEvents[K]): void {
    this.handlers[ev] = fn;
  }
  protected emit<K extends keyof NetEvents>(
    ev: K,
    ...args: Parameters<NetEvents[K]>
  ): void {
    const fn = this.handlers[ev] as ((...a: unknown[]) => void) | undefined;
    fn?.(...args);
  }
  protected receive(msg: NetMessage): void {
    this.emit("message", msg);
  }
}

// ---------------------------------------------------------------------------
//  1. BroadcastChannel — instant 2-tab mode, zero external dependencies.
// ---------------------------------------------------------------------------

export function makeRoomCode(): string {
  // Readable 6-char code like BARQ-7K (avoids look-alike characters).
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ";
  const digits = "23456789";
  let s = "";
  for (let i = 0; i < 4; i++) s += letters[Math.floor(Math.random() * letters.length)];
  s += digits[Math.floor(Math.random() * digits.length)];
  s += letters[Math.floor(Math.random() * letters.length)];
  return s;
}

export class BroadcastTransport extends BaseTransport {
  kind = "broadcast" as const;
  private channel: BroadcastChannel | null = null;
  readonly room: string;

  constructor(room: string, role: NetRole) {
    super();
    this.room = room.toUpperCase();
    this.role = role;
  }

  connect(): void {
    if (typeof BroadcastChannel === "undefined") {
      this.emit("error", "BroadcastChannel is not supported in this browser.");
      return;
    }
    this.channel = new BroadcastChannel("chess-genesis-" + this.room);
    this.channel.onmessage = (ev: MessageEvent) => {
      const data = ev.data as NetMessage & { __from?: string };
      // Own echo is suppressed by BroadcastChannel spec; still filter by tag.
      if (!data || typeof data.t !== "string") return;
      this.receive(data);
    };
    this.emit("status", `Local room ${this.room} open (BroadcastChannel)`);
    if (this.role === "host") {
      this.emit("open", "host");
    } else {
      // Guest announces itself; host replies via room handshake in session layer.
      this.emit("open", "guest");
      this.send({ t: "guest-hello" });
    }
  }

  send(msg: NetMessage): void {
    try {
      this.channel?.postMessage(msg);
    } catch (e) {
      this.emit("error", String(e));
    }
  }

  close(): void {
    this.channel?.close();
    this.channel = null;
    this.emit("close");
  }
}

// ---------------------------------------------------------------------------
//  2. Manual WebRTC offer/answer — works with zero signaling infrastructure.
// ---------------------------------------------------------------------------

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

function encodeDesc(desc: RTCSessionDescriptionInit): string {
  const payload = JSON.stringify({ type: desc.type, sdp: desc.sdp });
  return btoa(unescape(encodeURIComponent(payload)));
}
function decodeDesc(code: string): RTCSessionDescriptionInit {
  const payload = decodeURIComponent(escape(atob(code.trim())));
  const obj = JSON.parse(payload) as RTCSessionDescriptionInit;
  if (!obj.sdp || !obj.type) throw new Error("Invalid code");
  return obj;
}

export class ManualRtcTransport extends BaseTransport {
  kind = "manual" as const;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  localCode = "";
  private gathering: Promise<void> | null = null;

  constructor(role: NetRole) {
    super();
    this.role = role;
  }

  // Host step 1: create offer + ICE gather, produce the shareable code.
  async createOffer(): Promise<string> {
    this.pc = new RTCPeerConnection(RTC_CONFIG);
    this.wirePc();
    this.dc = this.pc.createDataChannel("chess-genesis");
    this.wireDc(this.dc);
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    await this.waitIce(this.pc);
    this.localCode = encodeDesc(this.pc.localDescription!);
    this.emit("status", "Offer code ready — send it to your opponent.");
    return this.localCode;
  }

  // Guest step 1: paste host offer -> produce answer code.
  async acceptOffer(code: string): Promise<string> {
    this.pc = new RTCPeerConnection(RTC_CONFIG);
    this.wirePc();
    this.pc.ondatachannel = (ev) => this.wireDc(ev.channel);
    const offer = decodeDesc(code);
    await this.pc.setRemoteDescription(offer);
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    await this.waitIce(this.pc);
    this.localCode = encodeDesc(this.pc.localDescription!);
    this.emit("status", "Answer code ready — send it back to the host.");
    return this.localCode;
  }

  // Host step 2: paste guest answer -> connect.
  async acceptAnswer(code: string): Promise<void> {
    if (!this.pc) throw new Error("Create an offer first");
    const answer = decodeDesc(code);
    await this.pc.setRemoteDescription(answer);
    this.emit("status", "Answer accepted — establishing direct link…");
  }

  connect(): void {
    // connection begins via createOffer/acceptOffer/acceptAnswer
  }

  private wirePc(): void {
    if (!this.pc) return;
    this.pc.onconnectionstatechange = () => {
      const s = this.pc?.connectionState;
      if (s === "failed" || s === "closed") this.emit("close");
      if (s === "connected") this.emit("status", "Direct peer link established.");
    };
  }

  private wireDc(dc: RTCDataChannel): void {
    this.dc = dc;
    dc.onopen = () => this.emit("open", this.role);
    dc.onclose = () => this.emit("close");
    dc.onerror = () => this.emit("error", "Data channel error");
    dc.onmessage = (ev) => {
      try {
        this.receive(JSON.parse(String(ev.data)) as NetMessage);
      } catch {
        /* ignore malformed */
      }
    };
  }

  private waitIce(pc: RTCPeerConnection): Promise<void> {
    if (pc.iceGatheringState === "complete") return Promise.resolve();
    return new Promise((resolve) => {
      const check = () => {
        if (pc.iceGatheringState === "complete") {
          pc.removeEventListener("icegatheringstatechange", check);
          resolve();
        }
      };
      pc.addEventListener("icegatheringstatechange", check);
      // Hard cap: 4s (STUN-only gathering is normally < 1s).
      window.setTimeout(() => {
        pc.removeEventListener("icegatheringstatechange", check);
        resolve();
      }, 4000);
    });
  }

  send(msg: NetMessage): void {
    if (this.dc && this.dc.readyState === "open") {
      this.dc.send(JSON.stringify(msg));
    }
  }

  close(): void {
    this.dc?.close();
    this.pc?.close();
    this.dc = null;
    this.pc = null;
    this.emit("close");
  }
}

// ---------------------------------------------------------------------------
//  3. PeerJS public signaling (optional best-effort; bundled via import).
// ---------------------------------------------------------------------------

export class PeerTransport extends BaseTransport {
  kind = "peerjs" as const;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private peer: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private conn: any = null;
  readonly room: string;
  private closed = false;

  constructor(room: string, role: NetRole) {
    super();
    this.room = room.toUpperCase();
    this.role = role;
  }

  async connect(): Promise<void> {
    this.emit("status", "Contacting public signaling server…");
    try {
      const { Peer } = await import("peerjs");
      const hostId = "chess-genesis-" + this.room;
      if (this.role === "host") {
        this.peer = new Peer(hostId, { debug: 0 });
        this.peer.on("open", () => {
          if (!this.closed)
            this.emit(
              "status",
              `Room ${this.room} published. Waiting for an opponent…`
            );
        });
        this.peer.on("connection", (conn: unknown) => {
          if (this.conn) {
            (conn as { close: () => void }).close();
            return; // one guest at a time
          }
          this.attach(conn);
        });
        this.peer.on("error", (e: { type?: string }) => {
          if (e?.type === "unavailable-id") {
            this.emit(
              "error",
              "Room code already in use on the public network. Create a new room."
            );
          } else {
            this.emit(
              "error",
              "Public signaling unavailable (" +
                (e?.type ?? "network") +
                "). Use 2-Tab Instant Test or Manual Code Exchange instead."
            );
          }
        });
      } else {
        this.peer = new Peer({ debug: 0 });
        this.peer.on("open", () => {
          if (this.closed) return;
          this.emit("status", `Dialling room ${this.room}…`);
          const conn = this.peer.connect(hostId, { reliable: true });
          this.attach(conn);
        });
        this.peer.on("error", (e: { type?: string }) => {
          if (e?.type === "peer-unavailable") {
            this.emit(
              "error",
              "Room not found on the public network. Check the code, or ask the host to try 2-Tab mode / Manual Code Exchange."
            );
          } else {
            this.emit(
              "error",
              "Public signaling unavailable (" +
                (e?.type ?? "network") +
                "). Try 2-Tab Instant Test or Manual Code Exchange."
            );
          }
        });
      }
    } catch (e) {
      this.emit(
        "error",
        "Could not load the PeerJS signaling library (" +
          String(e) +
          "). The 2-Tab Instant Test and Manual Code Exchange work fully offline."
      );
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private attach(conn: any): void {
    this.conn = conn;
    conn.on("open", () => this.emit("open", this.role));
    conn.on("data", (data: unknown) => {
      if (data && typeof (data as NetMessage).t === "string")
        this.receive(data as NetMessage);
    });
    conn.on("close", () => this.emit("close"));
    conn.on("error", () => this.emit("error", "Peer connection error"));
  }

  send(msg: NetMessage): void {
    if (this.conn && this.conn.open) this.conn.send(msg);
  }

  close(): void {
    this.closed = true;
    try {
      this.conn?.close();
      this.peer?.destroy();
    } catch {
      /* noop */
    }
    this.emit("close");
  }
}

export { encodeDesc, decodeDesc };
