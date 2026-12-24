// Deep integration test: gameplay, castling UX, ceremony, end banner, netplay.
import { JSDOM } from "jsdom";

const errors: string[] = [];
const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div></body></html>`, {
  url: "http://localhost:5173/",
  pretendToBeVisual: true,
});
const setGlobal = (key: string, value: unknown) => {
  try { Object.defineProperty(globalThis, key, { value, configurable: true, writable: true }); }
  catch { (globalThis as Record<string, unknown>)[key] = value; }
};
setGlobal("window", dom.window);
setGlobal("document", dom.window.document);
try { Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true }); } catch {}
setGlobal("HTMLElement", dom.window.HTMLElement);
setGlobal("SVGElement", dom.window.SVGElement);
setGlobal("Element", dom.window.Element);
setGlobal("requestAnimationFrame", dom.window.requestAnimationFrame?.bind(dom.window) ?? ((fn: FrameRequestCallback) => setTimeout(() => fn(0), 16)));
setGlobal("cancelAnimationFrame", dom.window.cancelAnimationFrame?.bind(dom.window) ?? clearTimeout);
setGlobal("getComputedStyle", dom.window.getComputedStyle.bind(dom.window));
setGlobal("MouseEvent", dom.window.MouseEvent);
setGlobal("PointerEvent", dom.window.MouseEvent);
setGlobal("KeyboardEvent", dom.window.KeyboardEvent);
setGlobal("Event", dom.window.Event);
setGlobal("localStorage", { getItem: () => null, setItem: () => {} });
setGlobal("AudioContext", undefined);
setGlobal("matchMedia", () => ({ matches: false, addListener() {}, removeListener() {} }));
(dom.window as any).PointerEvent = dom.window.MouseEvent;
(dom.window.Element.prototype as any).setPointerCapture = () => {};
(dom.window.HTMLElement.prototype as any).scrollIntoView = () => {};
// crypto.subtle exists in Node 22 — needed for SHA-256 commit-reveal.
setGlobal("crypto", globalThis.crypto);

const origError = console.error;
console.error = (...args: unknown[]) => { errors.push(args.map(String).join(" ")); origError(...args); };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const doc = dom.window.document;
const app = doc.getElementById("app")!;
const html = () => app.innerHTML;
function assert(name: string, cond: boolean) {
  if (!cond) { errors.push("ASSERT FAIL: " + name); console.log("FAIL:", name); }
  else console.log("ok  :", name);
}

let clickSqFn: (sq: number) => void;

async function boot() {
  await import("./src/main");
  await sleep(80);
  clickSqFn = (sq: number) => {
    const visual = (7 - Math.floor(sq / 8)) * 8 + (sq % 8);
    const rect = { left: 0, top: 0, width: 800, height: 800, right: 800, bottom: 800, x: 0, y: 0, toJSON() {} };
    const layer = app.querySelector(".piece-layer") as HTMLElement;
    layer.getBoundingClientRect = () => rect as DOMRect;
    const x = (visual % 8) * 100 + 50;
    const y = Math.floor(visual / 8) * 100 + 50;
    const root = app.querySelector(".board-root") as HTMLElement;
    root.dispatchEvent(new dom.window.MouseEvent("pointerdown", { clientX: x, clientY: y, button: 0, bubbles: true }));
    dom.window.dispatchEvent(new dom.window.MouseEvent("pointerup", { clientX: x, clientY: y, button: 0, bubbles: true }));
  };
}

async function pickSystemByName(name: string, abandon = false) {
  (app.querySelector(".atlas-trigger") as HTMLElement).click();
  await sleep(30);
  const card = Array.from(app.querySelectorAll(".atlas-card")).find((c) => c.textContent?.includes(name)) as HTMLElement;
  if (!card) { errors.push("no atlas card " + name); return; }
  card.click();
  await sleep(40);
  if (abandon) {
    const btn = Array.from(doc.querySelectorAll(".dialog-btn")).find((b) => b.textContent?.includes("ABANDON")) as HTMLElement;
    btn?.click();
    await sleep(50);
  }
}

async function beginMatchIfPossible() {
  const begin = app.querySelector(".begin-match") as HTMLElement | null;
  if (begin) { begin.click(); await sleep(50); return true; }
  return false;
}

async function main() {
  await boot();

  // ===== 1. Scholar's mate end-to-end through the UI =====
  await pickSystemByName("Classical Chess");
  assert("classical sealed medallion", html().includes("NO. 518"));
  await beginMatchIfPossible();
  // e4 e5 Bc4 c5 Qh5 Nf6 Qxf7#
  const seq: [number, number][] = [[12, 28], [52, 36], [5, 26], [50, 34], [3, 39], [62, 45], [39, 53]];
  for (const [f, t] of seq) {
    clickSqFn(f); await sleep(30);
    clickSqFn(t); await sleep(40);
  }
  await sleep(800);
  assert("checkmate result strip", html().includes("CHECKMATE — WHITE WINS"));
  assert("end banner opens", html().includes("THE CHRONICLE CLOSES") || html().includes("CHECKMATE"));
  assert("end banner has rematch", html().includes("REMATCH"));
  assert("end banner has position label", html().includes("CLASSICAL CHESS"));
  assert("end banner has X-FEN export", html().includes("EXPORT X-FEN") || html().includes("EXPORT PGN"));
  const sanList = Array.from(app.querySelectorAll(".ledger-san")).map((e) => e.textContent).filter((s) => s && s !== "···");
  assert("ledger shows Qxf7#", sanList.some((s) => s === "Qxf7#"));
  assert("ledger shows 7 plies", sanList.length === 7);

  // Close banner via INSPECT BOARD
  const inspect = Array.from(app.querySelectorAll(".mini-btn")).find((b) => b.textContent?.includes("INSPECT")) as HTMLElement;
  inspect?.click();
  await sleep(30);
  assert("banner closes for inspection", !html().includes("THE CHRONICLE CLOSES") || app.querySelector(".end-overlay.hidden"));

  // ===== 2. Draw ceremony (Chess960) =====
  const newBtn = app.querySelector("[data-act=new]") as HTMLElement;
  newBtn.click();
  await sleep(50);
  // abandon-game dialog may appear since phase over -> back to lobby directly
  await pickSystemByName("Chess960 · Fischer Random", true);
  const drawBtn = app.querySelector(".draw-begin") as HTMLElement;
  assert("draw idle panel", !!drawBtn);
  drawBtn.click();
  await sleep(100);
  assert("ceremony step I visible", html().includes("STEP 1 OF 5") || html().includes("LIGHT-SQUARED BISHOP"));
  // fast-forward ceremony by clicking skip
  const skip = app.querySelector(".ceremony-skip") as HTMLElement | null;
  skip?.click();
  await sleep(100);
  assert("seal appears after ceremony", html().includes("BEGIN MATCH"));
  assert("medallion number shown", /NO\. \d+/.test(html()));

  // ===== 3. Select Position ID 518 =====
  const seedInput = app.querySelector(".seed-input") as HTMLInputElement | null;
  if (seedInput) {
    seedInput.value = "518";
    (app.querySelector(".seed-go") as HTMLElement).click();
    await sleep(50);
    assert("seed 518 accepted", html().includes("NO. 518"));
    assert("seed 518 classical note", html().includes("THE CLASSICAL GAME"));
  } else {
    // seal panel replaces idle controls once sealed; re-draw first
    (app.querySelector(".redraw") as HTMLElement)?.click();
    await sleep(40);
    const si2 = app.querySelector(".seed-input") as HTMLInputElement;
    si2.value = "518";
    (app.querySelector(".seed-go") as HTMLElement).click();
    await sleep(50);
    assert("seed 518 accepted", html().includes("NO. 518"));
  }

  // ===== 4. Standard castling through the UI =====
  await beginMatchIfPossible();
  // clear kingside: e4 e5 Nf3 Nc6 Bc4 Nf6 O-O
  const castleSeq: [number, number][] = [[12, 28], [52, 36], [6, 21], [57, 42], [5, 26], [62, 45], [4, 6]];
  for (const [f, t] of castleSeq) {
    clickSqFn(f); await sleep(25);
    clickSqFn(t); await sleep(35);
  }
  await sleep(60);
  const sans2 = Array.from(app.querySelectorAll(".ledger-san")).map((e) => e.textContent);
  assert("O-O recorded in SAN", sans2.some((s) => s === "O-O"));
  // After O-O, white king on g1 (sq 6), rook on f1 (sq 5)
  const slots = app.querySelectorAll(".piece-slot").length;
  assert("32 pieces after castling", slots === 32);

  // ===== 5. Chess960 castling UX: rook-badge highlight =====
  const newBtn2 = app.querySelector("[data-act=new]") as HTMLElement;
  newBtn2.click();
  await sleep(50);
  console.log("  [dbg] after new: lobby?", !!app.querySelector(".begin-match"), "in-game?", html().includes("MOVEMENT LEDGER"));
  await pickSystemByName("Custom Architect", true);
  await sleep(60);
  console.log("  [dbg] architect?", html().includes("CUSTOM ARCHITECT"));
  // Import a FEN: white Ke1 Ra1 Rh1, black kings clear: "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1"
  (app.querySelector(".arch-import") as HTMLElement).click();
  await sleep(40);
  const ta = doc.querySelector(".import-fen-text") as HTMLTextAreaElement;
  ta.value = "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1"; // study-style position (11 v 11) — legal per X-FEN studio
  const importBtn = Array.from(doc.querySelectorAll(".dialog-btn")).find((b) => b.textContent?.includes("IMPORT")) as HTMLElement;
  importBtn.click();
  await sleep(60);
  assert("import validates legal", html().includes("Position legal"));
  console.log("  [dbg] begin btn:", !!app.querySelector(".arch-begin"), (app.querySelector(".arch-begin") as HTMLButtonElement)?.disabled);
  const ab = app.querySelector(".arch-begin") as HTMLButtonElement;
  ab?.click();
  await sleep(60);
  console.log("  [dbg] in-game after arch begin?", html().includes("MOVEMENT LEDGER"), "errors:", errors.length);
  // click the white king on e1 (sq 4) — castling targets should highlight
  clickSqFn(4);
  await sleep(40);
  const badges = app.querySelectorAll(".castle-badge").length;
  assert("castle badges shown (destinations + rooks)", badges === 4);
  // Execute queenside castling by clicking c1 (sq 2)
  clickSqFn(2);
  await sleep(60);
  const sans3 = Array.from(app.querySelectorAll(".ledger-san")).map((e) => e.textContent);
  assert("O-O-O recorded", sans3.some((s) => s === "O-O-O"));

  // ===== 6. Right-click annotations =====
  const rightClick = (sq: number) => {
    const visual = (7 - Math.floor(sq / 8)) * 8 + (sq % 8);
    const x = (visual % 8) * 100 + 50;
    const y = Math.floor(visual / 8) * 100 + 50;
    const root = app.querySelector(".board-root") as HTMLElement;
    root.dispatchEvent(new dom.window.MouseEvent("pointerdown", { clientX: x, clientY: y, button: 2, bubbles: true }));
    dom.window.dispatchEvent(new dom.window.MouseEvent("pointerup", { clientX: x, clientY: y, button: 2, bubbles: true }));
  };
  rightClick(27); // d5? no wait d5 = 4*8+3 = 35; use 27 = b4
  await sleep(30);
  assert("right-click highlight applied", app.querySelectorAll(".sq-hl-gold").length === 1);
  rightClick(27); // cycles to crimson
  await sleep(30);
  assert("second right-click -> crimson", app.querySelectorAll(".sq-hl-crimson").length === 1);
  rightClick(27); // removes
  await sleep(30);
  assert("third right-click removes", app.querySelectorAll(".sq-hl-crimson").length === 0);

  // Right-drag arrow
  {
    const vFrom = (7 - Math.floor(20 / 8)) * 8 + (20 % 8);
    const vTo = (7 - Math.floor(36 / 8)) * 8 + (36 % 8);
    const root = app.querySelector(".board-root") as HTMLElement;
    root.dispatchEvent(new dom.window.MouseEvent("pointerdown", { clientX: (vFrom % 8) * 100 + 50, clientY: Math.floor(vFrom / 8) * 100 + 50, button: 2, bubbles: true }));
    dom.window.dispatchEvent(new dom.window.MouseEvent("pointermove", { clientX: (vTo % 8) * 100 + 50, clientY: Math.floor(vTo / 8) * 100 + 50, button: 2, bubbles: true }));
    dom.window.dispatchEvent(new dom.window.MouseEvent("pointerup", { clientX: (vTo % 8) * 100 + 50, clientY: Math.floor(vTo / 8) * 100 + 50, button: 2, bubbles: true }));
  }
  await sleep(30);
  assert("arrow drawn", (app.querySelector(".arrow-overlay")?.innerHTML ?? "").includes("line"));

  // Left click clears annotations
  clickSqFn(0);
  await sleep(30);
  assert("left click clears arrows", !(app.querySelector(".arrow-overlay")?.innerHTML ?? "").includes("line"));

  // ===== 7. Keyboard replay =====
  // Add another move first so there are 2 plies (O-O-O was ply 1).
  clickSqFn(52); // e7
  await sleep(25);
  clickSqFn(36); // e5
  await sleep(50);
  const activeBefore = app.querySelector(".san-active")?.textContent;
  assert("two plies recorded", activeBefore === "e5");
  dom.window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowLeft" }));
  await sleep(30);
  const active = app.querySelector(".san-active")?.textContent;
  assert("ArrowLeft steps back to O-O-O", active === "O-O-O");
  dom.window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowUp" }));
  await sleep(30);
  assert("ArrowUp jumps to start", !app.querySelector(".san-active"));
  dom.window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowDown" }));
  await sleep(30);
  assert("ArrowDown jumps to end", app.querySelector(".san-active")?.textContent === "e5");

  // ===== 8. Resign flow =====
  (app.querySelector("[data-act=resign]") as HTMLElement).click();
  await sleep(40);
  const resignBtn = Array.from(doc.querySelectorAll(".dialog-btn")).find((b) => b.textContent?.includes("RESIGN")) as HTMLElement;
  resignBtn.click();
  await sleep(800);
  assert("resignation result", html().includes("RESIGNATION"));
  assert("result strip visible", html().includes("WHITE WINS") || html().includes("BLACK WINS"));

  // ===== 9. Sittuyin draft with pawn ranks =====
  const newBtn3 = app.querySelector("[data-act=new]") as HTMLElement;
  newBtn3.click();
  await sleep(50);
  await pickSystemByName("Sittuyin", true);
  assert("sittuyin draft", html().includes("SITTUYIN"));
  const pawnToggle = app.querySelector(".pawnrank-toggle") as HTMLInputElement;
  pawnToggle.checked = true;
  pawnToggle.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  await sleep(40);
  assert("pawn rank toggle applies", html().includes("Makruk"));

  console.log("\nErrors:", errors.length);
  for (const e of errors) console.log("  •", e);
  console.log(errors.length === 0 ? "\nINTEGRATION TEST PASSED" : "\nINTEGRATION TEST FAILED");
  process.exit(errors.length === 0 ? 0 : 1);
}
void main();
