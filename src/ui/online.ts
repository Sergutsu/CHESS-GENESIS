// ============================================================================
//  CHESS GENESIS — Online lobby panel: serverless P2P netplay UI with three
//  transports (PeerJS room codes, 2-Tab BroadcastChannel instant test, and
//  Manual WebRTC offer/answer code exchange).
// ============================================================================

import {
  BroadcastTransport,
  ManualRtcTransport,
  makeRoomCode,
  NetRole,
  NetTransport,
  PeerTransport,
} from "../net/transport";
import { SessionConfig, NetSession, randomHex } from "../net/session";
import { SystemId } from "../engine/variants";
import { TIME_CONTROLS } from "./clock";

export type LobbyMethod = "peerjs" | "broadcast" | "manual";

export interface OnlineLobbyCallbacks {
  // Host has finished configuring and created a transport+session.
  onHostReady: (
    session: NetSession,
    cfg: SessionConfig,
    room: string,
    method: LobbyMethod
  ) => void;
  onGuestJoined: (session: NetSession, room: string, method: LobbyMethod) => void;
  onStatus: (text: string, tone: "info" | "error" | "good") => void;
  onCancel: () => void;
}

export class OnlineLobby {
  root: HTMLElement;
  private cb: OnlineLobbyCallbacks;
  private method: LobbyMethod = "broadcast";
  private role: NetRole = "host";
  private room = makeRoomCode();
  private manualHost: ManualRtcTransport | null = null;
  private manualGuest: ManualRtcTransport | null = null;
  private session: NetSession | null = null;
  private systemId: SystemId = "c960";
  private timeControlId = "blitz";
  private side: "w" | "b" | "random" = "random";
  private noCastling = false;

  constructor(container: HTMLElement, cb: OnlineLobbyCallbacks) {
    this.cb = cb;
    this.root = document.createElement("div");
    this.root.className = "online-lobby";
    container.appendChild(this.root);
    this.render();
  }

  setSystemContext(systemId: SystemId, noCastling: boolean): void {
    this.systemId = systemId;
    this.noCastling = noCastling;
    this.render();
  }

  setTimeControl(id: string): void {
    this.timeControlId = id;
  }

  destroy(): void {
    this.session?.close();
    this.session = null;
  }

  // ---------------- Rendering ----------------

  render(): void {
    this.root.innerHTML = `
      <div class="lobby-masthead">
        <span class="lobby-eyebrow">SERVERLESS NETPLAY</span>
        <h3 class="lobby-title">THE SALON LINK</h3>
      </div>
      <div class="lobby-tabs">
        <button class="lobby-tab ${this.method === "broadcast" ? "active" : ""}" data-method="broadcast">2-TAB INSTANT</button>
        <button class="lobby-tab ${this.method === "peerjs" ? "active" : ""}" data-method="peerjs">ONLINE ROOM</button>
        <button class="lobby-tab ${this.method === "manual" ? "active" : ""}" data-method="manual">MANUAL CODE</button>
      </div>
      <div class="lobby-role-row">
        <button class="role-btn ${this.role === "host" ? "active" : ""}" data-role="host">HOST A MATCH</button>
        <button class="role-btn ${this.role === "guest" ? "active" : ""}" data-role="guest">JOIN A MATCH</button>
      </div>
      <div class="lobby-body"></div>
      <div class="lobby-status"></div>
    `;
    this.root.querySelectorAll<HTMLButtonElement>(".lobby-tab").forEach((b) =>
      b.addEventListener("click", () => {
        this.method = b.dataset.method as LobbyMethod;
        this.render();
      })
    );
    this.root.querySelectorAll<HTMLButtonElement>(".role-btn").forEach((b) =>
      b.addEventListener("click", () => {
        this.role = b.dataset.role as NetRole;
        this.render();
      })
    );
    this.renderBody();
  }

  private statusEl(): HTMLElement {
    return this.root.querySelector(".lobby-status") as HTMLElement;
  }

  setStatus(text: string, tone: "info" | "error" | "good" = "info"): void {
    const el = this.statusEl();
    el.textContent = text;
    el.className = "lobby-status lobby-status-" + tone;
  }

  private renderBody(): void {
    const body = this.root.querySelector(".lobby-body") as HTMLElement;
    if (this.method === "manual") {
      this.renderManual(body);
      return;
    }
    if (this.role === "host") {
      body.innerHTML = `
        ${
          this.method === "peerjs"
            ? `<p class="lobby-note">Creates a <strong>WebRTC PeerJS</strong> room on public signaling. Room code and invite link below. If the sandbox blocks signaling, switch to <strong>2-Tab Instant</strong> or <strong>Manual Code</strong>.</p>`
            : `<p class="lobby-note"><strong>Instant sandbox test:</strong> open a second browser tab of this app and join with the same room code — live networked play over BroadcastChannel, zero servers, zero dependencies.</p>`
        }
        <div class="lobby-roombox">
          <span class="lobby-room-label">ROOM CODE</span>
          <span class="lobby-room-code">${this.room}</span>
          <button class="mini-btn" data-act="new-room" title="Generate a new code">⟳</button>
          <button class="mini-btn" data-act="copy-room" title="Copy invite link">⧉ LINK</button>
        </div>
        <div class="lobby-form">
          <label class="lobby-field">
            <span>TIME CONTROL</span>
            <select data-field="tc">
              ${TIME_CONTROLS.map(
                (t) =>
                  `<option value="${t.id}" ${t.id === this.timeControlId ? "selected" : ""}>${t.label}</option>`
              ).join("")}
            </select>
          </label>
          <label class="lobby-field">
            <span>YOUR SIDE</span>
            <select data-field="side">
              <option value="w" ${this.side === "w" ? "selected" : ""}>White</option>
              <option value="b" ${this.side === "b" ? "selected" : ""}>Black</option>
              <option value="random" ${this.side === "random" ? "selected" : ""}>Random lot</option>
            </select>
          </label>
        </div>
        <button class="gold-btn lobby-start" data-act="host-start">OPEN THE SALON — CREATE ROOM</button>
      `;
      body.querySelector<HTMLSelectElement>("[data-field=tc]")?.addEventListener("change", (e) => {
        this.timeControlId = (e.target as HTMLSelectElement).value;
      });
      body.querySelector<HTMLSelectElement>("[data-field=side]")?.addEventListener("change", (e) => {
        this.side = (e.target as HTMLSelectElement).value as "w" | "b" | "random";
      });
      body.querySelector("[data-act=new-room]")?.addEventListener("click", () => {
        this.room = makeRoomCode();
        this.render();
      });
      body.querySelector("[data-act=copy-room]")?.addEventListener("click", () => {
        const url = new URL(window.location.href);
        url.searchParams.set("room", this.room);
        void navigator.clipboard?.writeText(url.toString());
        this.setStatus("Invite link copied to the clipboard.", "good");
      });
      body.querySelector("[data-act=host-start]")?.addEventListener("click", () => this.startHost());
    } else {
      body.innerHTML = `
        <p class="lobby-note">${
          this.method === "peerjs"
            ? "Enter the host's 6-character room code to dial in over public signaling."
            : "Enter the host's room code from the other tab. Both tabs must be open in the same browser profile."
        }</p>
        <div class="lobby-form">
          <label class="lobby-field">
            <span>ROOM CODE</span>
            <input data-field="room" maxlength="6" spellcheck="false" value="${this.room}" class="room-input"/>
          </label>
        </div>
        <button class="gold-btn lobby-start" data-act="guest-start">JOIN THE SALON</button>
      `;
      body.querySelector<HTMLInputElement>("[data-field=room]")?.addEventListener("input", (e) => {
        this.room = (e.target as HTMLInputElement).value.toUpperCase();
      });
      body.querySelector("[data-act=guest-start]")?.addEventListener("click", () => this.startGuest());
    }
  }

  // ---------------- Manual WebRTC exchange ----------------

  private renderManual(body: HTMLElement): void {
    if (this.role === "host") {
      body.innerHTML = `
        <p class="lobby-note">Manual WebRTC exchange — works with <em>zero</em> signaling servers. Generate an <strong>Offer Code</strong>, send it to your opponent by any channel, then paste their <strong>Answer Code</strong> to open the direct peer link.</p>
        <button class="gold-btn" data-act="m-offer">1 · GENERATE OFFER CODE</button>
        <textarea class="manual-code" data-out readonly placeholder="Your offer code appears here…"></textarea>
        <button class="mini-btn" data-act="m-copy-offer">COPY OFFER</button>
        <textarea class="manual-code" data-in placeholder="2 · Paste your opponent's answer code here…"></textarea>
        <button class="gold-btn" data-act="m-answer">3 · ACCEPT ANSWER & CONNECT</button>
      `;
      const out = body.querySelector<HTMLTextAreaElement>("[data-out]")!;
      const input = body.querySelector<HTMLTextAreaElement>("[data-in]")!;
      body.querySelector("[data-act=m-offer]")?.addEventListener("click", async () => {
        try {
          this.manualHost = new ManualRtcTransport("host");
          this.setStatus("Gathering ICE candidates…");
          const code = await this.manualHost.createOffer();
          out.value = code;
          this.setStatus("Offer ready. Send it to your opponent.", "good");
        } catch (e) {
          this.setStatus("Could not create offer: " + String(e), "error");
        }
      });
      body.querySelector("[data-act=m-copy-offer]")?.addEventListener("click", () => {
        void navigator.clipboard?.writeText(out.value);
        this.setStatus("Offer copied.", "good");
      });
      body.querySelector("[data-act=m-answer]")?.addEventListener("click", async () => {
        try {
          if (!this.manualHost) throw new Error("Generate the offer first.");
          await this.manualHost.acceptAnswer(input.value);
          this.setStatus("Connecting…", "info");
          this.startSessionWith(this.manualHost, "host");
        } catch (e) {
          this.setStatus(String(e), "error");
        }
      });
    } else {
      body.innerHTML = `
        <p class="lobby-note">Paste the host's <strong>Offer Code</strong>, generate your <strong>Answer Code</strong>, and send it back. The link opens directly, peer-to-peer.</p>
        <textarea class="manual-code" data-in placeholder="1 · Paste the host's offer code here…"></textarea>
        <button class="gold-btn" data-act="m-accept">2 · GENERATE ANSWER CODE</button>
        <textarea class="manual-code" data-out readonly placeholder="Your answer code appears here…"></textarea>
        <button class="mini-btn" data-act="m-copy-answer">COPY ANSWER</button>
        <div class="lobby-wait">Waiting for the host to accept your answer…</div>
      `;
      const input = body.querySelector<HTMLTextAreaElement>("[data-in]")!;
      const out = body.querySelector<HTMLTextAreaElement>("[data-out]")!;
      body.querySelector("[data-act=m-accept]")?.addEventListener("click", async () => {
        try {
          this.manualGuest = new ManualRtcTransport("guest");
          const code = await this.manualGuest.acceptOffer(input.value);
          out.value = code;
          this.setStatus("Answer ready. Send it back to the host.", "good");
          this.startSessionWith(this.manualGuest, "guest");
        } catch (e) {
          this.setStatus(String(e), "error");
        }
      });
      body.querySelector("[data-act=m-copy-answer]")?.addEventListener("click", () => {
        void navigator.clipboard?.writeText(out.value);
        this.setStatus("Answer copied.", "good");
      });
    }
  }

  // ---------------- Session wiring ----------------

  private buildConfig(): SessionConfig {
    const seeds = [
      Math.floor(Math.random() * 960),
      Math.floor(Math.random() * 960),
      Math.floor(Math.random() * 960),
    ];
    return {
      systemId: this.systemId,
      timeControlId: this.timeControlId,
      hostColor: this.side,
      noCastling: this.noCastling,
      seeds,
      salt: randomHex(16),
    };
  }

  private startHost(): void {
    const cfg = this.buildConfig();
    const transport: NetTransport =
      this.method === "peerjs"
        ? new PeerTransport(this.room, "host")
        : new BroadcastTransport(this.room, "host");
    const session = new NetSession(transport, "host");
    session.hostConfigure(cfg);
    this.session = session;
    this.cb.onHostReady(session, cfg, this.room, this.method);
    session.start();
    if (this.method === "broadcast") {
      this.setStatus(
        `Room ${this.room} open in this tab. Open a second tab of CHESS GENESIS, choose Online → 2-Tab Instant → Join, and enter the code.`,
        "good"
      );
    } else {
      this.setStatus("Publishing room on public signaling…");
    }
  }

  private startGuest(): void {
    const room = this.room.trim().toUpperCase();
    if (room.length < 4) {
      this.setStatus("Enter a valid room code.", "error");
      return;
    }
    const transport: NetTransport =
      this.method === "peerjs"
        ? new PeerTransport(room, "guest")
        : new BroadcastTransport(room, "guest");
    const session = new NetSession(transport, "guest");
    this.session = session;
    this.cb.onGuestJoined(session, room, this.method);
    session.start();
    this.setStatus(`Dialling room ${room}…`);
  }

  private startSessionWith(transport: NetTransport, role: NetRole): void {
    const session = new NetSession(transport, role);
    if (role === "host") {
      const cfg = this.buildConfig();
      session.hostConfigure(cfg);
      this.cb.onHostReady(session, cfg, this.room, "manual");
    } else {
      this.cb.onGuestJoined(session, this.room, "manual");
    }
    this.session = session;
    // The manual transport is already handshaking; announce on open.
    transport.on("open", () => {
      if (role === "guest") session.sendGuestHello();
    });
    session.start();
    if (role === "guest") session.sendGuestHello();
  }
}
