// Netplay protocol test: two transports over BroadcastChannel (like 2 tabs),
// full handshake + move + clock + chat + draw offer exchange, plus Bronstein
// SHA-256 commit-reveal verification.
import { BroadcastTransport, makeRoomCode } from "./src/net/transport";
import { NetSession, sha256Hex, randomHex, SessionConfig } from "./src/net/session";
import { decode960 } from "./src/engine/scharnagl";

let fails = 0;
function check(name: string, cond: boolean) {
  if (!cond) { fails++; console.log("FAIL:", name); }
  else console.log("ok  :", name);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // ===== 1. Two BroadcastChannel transports handshake =====
  const room = makeRoomCode();
  check("room code format", /^[A-Z]{4}[0-9][A-Z]$/.test(room));

  const hostT = new BroadcastTransport(room, "host");
  const guestT = new BroadcastTransport(room, "guest");
  const hostSession = new NetSession(hostT, "host");
  const guestSession = new NetSession(guestT, "guest");

  let hostReady = false;
  let guestCfg: SessionConfig | null = null;
  let receivedMove: { from: number; to: number } | null = null;
  let receivedChat = "";
  let hostChatEcho = "";
  let drawOfferedToGuest = false;
  let drawAcceptedOnHost = false;
  let clockSynced: Record<string, number> | null = null;

  const cfg: SessionConfig = {
    systemId: "c960",
    timeControlId: "blitz",
    hostColor: "w",
    noCastling: false,
    seeds: [518, 1, 2],
    salt: randomHex(16),
  };
  hostSession.hostConfigure(cfg);
  hostSession.on("hostReady", () => { hostReady = true; });
  guestSession.on("configReceived", (c) => { guestCfg = c; });
  guestSession.on("moveReceived", (from, to) => { receivedMove = { from, to }; });
  guestSession.on("chat", (text, from) => { if (from === "them") receivedChat = text; });
  hostSession.on("chat", (text, from) => { if (from === "me") hostChatEcho = text; });
  guestSession.on("drawOffered", () => { drawOfferedToGuest = true; });
  hostSession.on("drawAccepted", () => { drawAcceptedOnHost = true; });
  guestSession.on("clockSync", (times) => { clockSynced = times; });

  hostSession.start();
  await sleep(100);
  guestSession.start();
  await sleep(400);

  check("host received guest hello (hostReady)", hostReady);
  check("guest received config", guestCfg !== null && (guestCfg as SessionConfig).seeds[0] === 518);
  check("guest plays black", guestSession.myColor === "b");
  check("host plays white", hostSession.myColor === "w");

  // Host plays e2->e4
  hostSession.sendMove(12, 28);
  await sleep(200);
  check("guest received the move", receivedMove !== null && (receivedMove as { from: number }).from === 12 && (receivedMove as { to: number }).to === 28);

  // Clock sync host -> guest
  hostSession.sendClock({ w: 300000, b: 300000 }, "b");
  await sleep(200);
  check("guest received clock sync", clockSynced !== null && (clockSynced as Record<string, number>).w === 300000);

  // Chat
  hostSession.sendChat("Good evening.");
  await sleep(200);
  check("guest received chat", receivedChat === "Good evening.");
  check("host got local echo", hostChatEcho === "Good evening.");

  // Draw offer/accept
  hostSession.offerDraw();
  await sleep(200);
  check("guest received draw offer", drawOfferedToGuest);
  guestSession.acceptDraw();
  await sleep(200);
  check("host received draw acceptance", drawAcceptedOnHost);

  // ===== 2. Bronstein SHA-256 commit-reveal =====
  const whiteRank = decode960(212);
  const blackRank = decode960(700);
  const saltW = randomHex(16);
  const saltB = randomHex(16);
  const commitW = await sha256Hex(saltW + "|" + whiteRank);
  const commitB = await sha256Hex(saltB + "|" + blackRank);
  check("SHA-256 commit is 64 hex chars", /^[0-9a-f]{64}$/.test(commitW));
  // Honest reveal verifies
  const revealCheck = (await sha256Hex(saltW + "|" + whiteRank)) === commitW;
  check("honest reveal verifies", revealCheck);
  // Cheating (changing rank) fails verification
  const cheatCheck = (await sha256Hex(saltW + "|" + "RNBQKBNR")) === commitW;
  check("tampered reveal fails verification", !cheatCheck);
  // Full bronstein exchange over the wire
  let gotCommit = "";
  let gotReveal: { rank: string; salt: string } | null = null;
  guestSession.on("bronsteinCommitReceived", (h) => { gotCommit = h; });
  guestSession.on("bronsteinRevealReceived", (rank, salt) => { gotReveal = { rank, salt }; });
  const sentHash = await hostSession.bronsteinCommit(whiteRank, saltW);
  await sleep(200);
  check("commit transmitted", gotCommit === sentHash);
  hostSession.bronsteinReveal(whiteRank, saltW);
  await sleep(200);
  check("reveal transmitted", gotReveal !== null && (gotReveal as { rank: string }).rank === whiteRank);
  if (gotReveal) {
    const v = (await sha256Hex((gotReveal as { salt: string }).salt + "|" + (gotReveal as { rank: string }).rank)) === gotCommit;
    check("wire reveal verifies against wire commit", v);
  }

  // ===== 3. Rematch request/accept =====
  let rematchReq = false;
  let rematchAcc: { same: boolean; seeds: number[] } | null = null;
  guestSession.on("rematchRequested", () => { rematchReq = true; });
  hostSession.on("rematchAccepted", (same, seeds) => { rematchAcc = { same, seeds }; });
  hostSession.requestRematch();
  await sleep(200);
  check("guest received rematch request", rematchReq);
  guestSession.acceptRematch(false, [77, 88], "newsalt");
  await sleep(200);
  check("host received rematch accept with fresh seeds", rematchAcc !== null && !(rematchAcc as { same: boolean }).same && (rematchAcc as { seeds: number[] }).seeds[0] === 77);

  // ===== 4. Resign =====
  let resigned = false;
  guestSession.on("resignReceived", () => { resigned = true; });
  hostSession.resign();
  await sleep(200);
  check("guest received resignation", resigned);

  hostSession.close();
  guestSession.close();

  console.log(fails === 0 ? "\nNETPLAY PROTOCOL TEST PASSED" : `\n${fails} FAILURES`);
  process.exit(fails === 0 ? 0 : 1);
}
void main();

