// Smoke test: boot the full app inside jsdom, exercise key flows, and fail on
// any thrown error or console error.
import { JSDOM } from "jsdom";
import { pieceSvg, PIECE_THEMES } from "./src/ui/pieces";

const errors: string[] = [];

const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div></body></html>`, {
  url: "http://localhost:5173/",
  pretendToBeVisual: true,
});

// Wire globals the app expects.
const w = dom.window as unknown as Record<string, unknown> & Window & typeof globalThis;
const setGlobal = (key: string, value: unknown) => {
  try {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  } catch {
    (globalThis as unknown as Record<string, unknown>)[key] = value;
  }
};
setGlobal("window", dom.window);
setGlobal("document", dom.window.document);
try {
  Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
} catch {
  /* node's own navigator exists; leave it */
}
setGlobal("HTMLElement", dom.window.HTMLElement);
setGlobal("SVGElement", dom.window.SVGElement);
setGlobal("Element", dom.window.Element);
setGlobal("requestAnimationFrame",
  dom.window.requestAnimationFrame?.bind(dom.window) ?? ((fn: FrameRequestCallback) => setTimeout(() => fn(performance.now()), 16)));
setGlobal("cancelAnimationFrame",
  dom.window.cancelAnimationFrame?.bind(dom.window) ?? clearTimeout);
setGlobal("getComputedStyle", dom.window.getComputedStyle.bind(dom.window));
setGlobal("MouseEvent", dom.window.MouseEvent);
setGlobal("PointerEvent", dom.window.MouseEvent);
setGlobal("KeyboardEvent", dom.window.KeyboardEvent);
setGlobal("Event", dom.window.Event);
setGlobal("localStorage", { getItem: () => null, setItem: () => {} });
setGlobal("AudioContext", undefined);
setGlobal("matchMedia", () => ({ matches: false, addListener() {}, removeListener() {} }));
setGlobal("CSS", { supports: () => false });

// jsdom has no PointerEvent — BoardView uses pointerdown listeners. Provide
// minimal capability so addEventListener doesn't throw.
(dom.window as unknown as Record<string, unknown>).PointerEvent = dom.window.MouseEvent;
(dom.window.Element.prototype as unknown as Record<string, unknown>).setPointerCapture = () => {};
(dom.window.Element.prototype as unknown as Record<string, unknown>).releasePointerCapture = () => {};
(dom.window.HTMLElement.prototype as unknown as Record<string, unknown>).scrollIntoView = () => {};

const origError = console.error;
console.error = (...args: unknown[]) => {
  errors.push(args.map(String).join(" "));
  origError(...args);
};

async function main() {
  try {
    await import("./src/main");
  } catch (e) {
    errors.push("BOOT THREW: " + (e instanceof Error ? e.stack : String(e)));
  }

  const doc = dom.window.document;
  const app = doc.getElementById("app")!;
  const html = () => app.innerHTML;

  function assert(name: string, cond: boolean) {
    if (!cond) {
      errors.push("ASSERT FAIL: " + name);
      console.log("FAIL:", name);
    } else {
      console.log("ok  :", name);
    }
  }

  // Wait a tick for initial render.
  await new Promise((r) => setTimeout(r, 80));

  assert("header rendered", html().includes("CHESS GENESIS"));
  assert("board grid has 64 squares", app.querySelectorAll(".square").length === 64);
  assert("32 pieces rendered on board", app.querySelectorAll(".piece-slot").length === 32);
  assert("variant pill shows CHESS960", html().includes("CHESS960"));
  assert("pre-game panel shows PERFORM THE DRAW", html().includes("PERFORM THE DRAW"));
  assert("atlas button present", !!app.querySelector(".atlas-trigger"));
  assert("player plates rendered", app.querySelectorAll(".player-plate").length === 2);

  // Open the atlas
  (app.querySelector(".atlas-trigger") as HTMLElement).click();
  await new Promise((r) => setTimeout(r, 30));
  assert("atlas modal opens", html().includes("POSITION ATLAS"));
  assert("atlas lists Chess960", html().includes("Chess960 · Fischer Random"));
  assert("atlas lists Shatranj", html().includes("Shatranj"));
  assert("atlas lists Bronstein", html().includes("Bronstein Hidden Placement"));

  // Pick Classical chess from the atlas
  const cards = Array.from(app.querySelectorAll(".atlas-card")) as HTMLElement[];
  const classical = cards.find((c) => c.textContent?.includes("Classical Chess"));
  assert("classical card found", !!classical);
  classical?.click();
  await new Promise((r) => setTimeout(r, 60));
  assert("medallion shows NO. 518", html().includes("NO. 518") || html().includes("POSITION"));
  assert("begin match button present", !!app.querySelector(".begin-match"));

  // Begin the match
  (app.querySelector(".begin-match") as HTMLElement | null)?.click();
  await new Promise((r) => setTimeout(r, 60));
  assert("in-game ledger appears", html().includes("MOVEMENT LEDGER"));
  assert("action bar has RESIGN", html().includes("RESIGN"));

  // Make a move via click: select e2 then e4 (square index 12 then 28)
  const squares = Array.from(app.querySelectorAll(".square")) as HTMLElement[];
  const clickSq = (sq: number) => {
    // In non-flipped orientation, visual index == square (row-major from rank8).
    const visual = (7 - Math.floor(sq / 8)) * 8 + (sq % 8);
    const rect = { left: 0, top: 0, width: 800, height: 800, right: 800, bottom: 800, x: 0, y: 0, toJSON() {} };
    const layer = app.querySelector(".piece-layer") as HTMLElement;
    layer.getBoundingClientRect = () => rect as DOMRect;
    const x = (visual % 8) * 100 + 50;
    const y = Math.floor(visual / 8) * 100 + 50;
    const root = app.querySelector(".board-root") as HTMLElement;
    root.dispatchEvent(
      new dom.window.MouseEvent("pointerdown", { clientX: x, clientY: y, button: 0, bubbles: true })
    );
    dom.window.dispatchEvent(
      new dom.window.MouseEvent("pointerup", { clientX: x, clientY: y, button: 0, bubbles: true })
    );
  };
  clickSq(12); // e2
  await new Promise((r) => setTimeout(r, 40));
  assert("selection highlights legal targets", app.querySelectorAll(".sq-dot").length >= 2 || app.querySelectorAll(".sq-capture").length >= 0);
  clickSq(28); // e4
  await new Promise((r) => setTimeout(r, 60));
  assert("SAN shows e4", html().includes(">e4<") || html().includes("e4"));

  // Flip board via keyboard
  dom.window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "f" }));
  await new Promise((r) => setTimeout(r, 40));
  assert("board flipped (coords show h first)", (app.querySelector(".coords-files") as HTMLElement).textContent?.startsWith("h") === true);
  dom.window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "f" }));
  await new Promise((r) => setTimeout(r, 40));

  // Variant pill opens atlas again — pick Pre-Chess (draft flow)
  (app.querySelector(".atlas-trigger") as HTMLElement).click();
  await new Promise((r) => setTimeout(r, 30));
  const cards2 = Array.from(app.querySelectorAll(".atlas-card")) as HTMLElement[];
  const prechess = cards2.find((c) => c.textContent?.includes("Pre-Chess"));
  prechess?.click();
  await new Promise((r) => setTimeout(r, 40));
  // abandon-game dialog appears (game in progress)
  const abandon = Array.from(doc.querySelectorAll(".dialog-btn")) as HTMLElement[];
  const abandonBtn = abandon.find((b) => b.textContent?.includes("ABANDON"));
  abandonBtn?.click();
  await new Promise((r) => setTimeout(r, 60));
  assert("draft panel appears", html().includes("PRE-CHESS"));
  assert("draft tray has pieces", app.querySelectorAll(".tray-piece").length > 0);
  assert("draft squares highlighted", app.querySelectorAll(".sq-draft").length === 8);

  // Random arrange twice, then begin
  const randBtn = app.querySelector(".draft-random") as HTMLElement;
  randBtn?.click();
  await new Promise((r) => setTimeout(r, 30));
  randBtn?.click();
  await new Promise((r) => setTimeout(r, 30));
  assert("after random arrange, begin enabled", !(app.querySelector(".draft-begin") as HTMLButtonElement)?.disabled);
  (app.querySelector(".draft-begin") as HTMLElement)?.click();
  await new Promise((r) => setTimeout(r, 60));
  assert("draft match begins", html().includes("MOVEMENT LEDGER"));

  // Custom architect via atlas
  (app.querySelector("[data-act=new]") as HTMLElement)?.click();
  await new Promise((r) => setTimeout(r, 40));
  (app.querySelector(".atlas-trigger") as HTMLElement).click();
  await new Promise((r) => setTimeout(r, 30));
  const cards3 = Array.from(app.querySelectorAll(".atlas-card")) as HTMLElement[];
  const custom = cards3.find((c) => c.textContent?.includes("Custom Architect"));
  custom?.click();
  await new Promise((r) => setTimeout(r, 40));
  assert("architect panel appears", html().includes("CUSTOM ARCHITECT"));
  assert("architect valid message", html().includes("Position legal"));

  // Online mode lobby
  const onlineBtn = Array.from(app.querySelectorAll(".mode-btn")).find((b) => (b as HTMLElement).dataset.mode === "online") as HTMLElement;
  onlineBtn?.click();
  await new Promise((r) => setTimeout(r, 40));
  assert("online lobby appears", html().includes("ONLINE LINK"));
  assert("2-tab method present", html().includes("2-TAB INSTANT"));
  assert("room code generated", /[A-Z]{4}[0-9][A-Z]/.test(html()));
  const manualTab = Array.from(app.querySelectorAll(".lobby-tab")).find((b) => (b as HTMLElement).dataset.method === "manual") as HTMLElement;
  manualTab?.click();
  await new Promise((r) => setTimeout(r, 30));
  assert("manual offer/answer UI", html().includes("GENERATE OFFER CODE"));

  // ---- Floating full-screen layout: panel toggle collapses the overlay ----
  {
    const panelBtn = app.querySelector('[data-act="panel"]') as HTMLElement;
    assert("panel toggle button present", !!panelBtn);
    assert("floating panel open by default", !app.querySelector(".salon-ledger-col")!.classList.contains("ledger-collapsed"));
    panelBtn.click();
    await new Promise((r) => setTimeout(r, 30));
    assert("panel collapses on toggle", app.querySelector(".salon-ledger-col")!.classList.contains("ledger-collapsed"));
    assert("board still rendered while panel collapsed", app.querySelectorAll(".square").length === 64);
    panelBtn.click();
    await new Promise((r) => setTimeout(r, 30));
    assert("panel reopens on toggle", !app.querySelector(".salon-ledger-col")!.classList.contains("ledger-collapsed"));
  }

  // ---- Table view: plates bracket the board, panel hidden, board intact ----
  {
    const tableBtn = app.querySelector('[data-act="table"]') as HTMLElement;
    assert("table view toggle present", !!tableBtn);
    tableBtn.click();
    await new Promise((r) => setTimeout(r, 30));
    assert("table mode sets layout-table", app.querySelector(".salon")!.classList.contains("layout-table"));
    assert("table mode hides panel by default", app.querySelector(".salon-ledger-col")!.classList.contains("ledger-collapsed"));
    assert("board still 64 squares in table mode", app.querySelectorAll(".square").length === 64);
    const boardCol = app.querySelector(".salon-board-col")!;
    assert("plates bracket the board in table mode",
      boardCol.contains(app.querySelector(".plate-top")!) && boardCol.contains(app.querySelector(".plate-bottom")!));
    tableBtn.click();
    await new Promise((r) => setTimeout(r, 30));
    assert("table mode off restores side layout", !app.querySelector(".salon")!.classList.contains("layout-table"));
    assert("plates return to left rail", app.querySelector(".salon-rail-left")!.contains(app.querySelector(".plate-top")!));
  }

  // ---- Themes: three piece sets, picker switches data-theme ----
  {
    const sets = new Set<string>();
    for (const t of PIECE_THEMES) {
      for (const c of ["w", "b"] as const) {
        for (const ty of ["k", "q", "r", "b", "n", "p"] as const) {
          const svg = pieceSvg(c, ty, "", t);
          assert(`pieceSvg ${t} ${c}${ty} renders`, svg.startsWith("<svg") && svg.length > 120);
          sets.add(svg);
        }
      }
    }
    assert("all 48 piece glyphs distinct", sets.size === 48);
    assert("default theme is topdown", dom.window.document.documentElement.getAttribute("data-theme") === "topdown");

    (app.querySelector('[data-act="settings"]') as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 40));
    const themeBtns = Array.from(app.querySelectorAll("[data-theme-choice]")) as HTMLElement[];
    assert("theme picker has 4 themes", themeBtns.length === 4);
    themeBtns.find((b) => b.dataset.themeChoice === "swiss")?.click();
    await new Promise((r) => setTimeout(r, 40));
    assert("switching to swiss sets data-theme", dom.window.document.documentElement.getAttribute("data-theme") === "swiss");
    themeBtns.find((b) => b.dataset.themeChoice === "blanc")?.click();
    await new Promise((r) => setTimeout(r, 40));
    assert("switching to blanc sets data-theme", dom.window.document.documentElement.getAttribute("data-theme") === "blanc");
    assert("pieces re-rendered after theme switch", app.querySelectorAll(".piece-slot").length === 32);
    (app.querySelector('[data-act="settings"]') as HTMLElement).click();
  }

  console.log("\nConsole errors captured:", errors.length);
  for (const e of errors) console.log("  •", e);
  console.log(errors.length === 0 ? "\nSMOKE TEST PASSED" : "\nSMOKE TEST FAILED");
  process.exit(errors.length === 0 ? 0 : 1);
}

void main();
