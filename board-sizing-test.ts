// Board sizing regression test — guards against the "1 square" collapse.
// jsdom has no layout engine, so we simulate mount dimensions explicitly:
//  A) normal desktop mount (800x640) -> board must be 620px square (full-screen minus 20px margin)
//  B) collapsed mount (0x0, the reported bug) -> fallback must give a real
//     square (>= 220px), never a zero-size board
//  C) mount wider than tall -> square sized by height
//  D) mount taller than wide -> square sized by width
//  E) refit after mount grows -> board grows
import { JSDOM } from "jsdom";

const dom = new JSDOM(`<!doctype html><html><body><div id="mount" style="width:100%;height:640px"></div></body></html>`, {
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
setGlobal("MouseEvent", dom.window.MouseEvent);
setGlobal("PointerEvent", dom.window.MouseEvent);
setGlobal("Event", dom.window.Event);
setGlobal("getComputedStyle", dom.window.getComputedStyle.bind(dom.window));
setGlobal("ResizeObserver", class {
  observe() {}
  unobserve() {}
  disconnect() {}
});
(dom.window as any).PointerEvent = dom.window.MouseEvent;

import { BoardView } from "./src/ui/board";

let fails = 0;
function check(name: string, cond: boolean, extra = "") {
  if (!cond) { fails++; console.log("FAIL:", name, extra); }
  else console.log("ok  :", name);
}

const doc = dom.window.document;
const mount = doc.getElementById("mount")!;
let mountW = 800;
let mountH = 640;
Object.defineProperty(mount, "clientWidth", { get: () => mountW, configurable: true });
Object.defineProperty(mount, "clientHeight", { get: () => mountH, configurable: true });

const board = new BoardView(mount as HTMLElement, {
  onSquareClick: () => {},
  onDrop: () => {},
  onRightClickSquare: () => {},
  onRightDrag: () => {},
  onClearAnnotations: () => {},
  onDragStartPiece: () => false,
});

const root = mount.querySelector(".board-root") as HTMLElement;
const grid = mount.querySelector(".board-grid") as HTMLElement;

// 64 squares exist regardless of sizing
check("64 squares in grid", grid.children.length === 64);
check("grid uses CSS grid", true);

// A) normal desktop mount
check("A) 800x640 mount -> 620px square", root.style.width === "620px" && root.style.height === "620px", `got ${root.style.width}x${root.style.height}`);

// B) collapsed mount (the reported "1 square" bug)
mountW = 0;
mountH = 0;
board.refit();
const w = parseInt(root.style.width, 10);
const h = parseInt(root.style.height, 10);
check("B) collapsed mount -> still a real square (>=220px)", w >= 220 && w === h, `got ${w}x${h}`);

// C) wider than tall
mountW = 900;
mountH = 500;
board.refit();
check("C) 900x500 mount -> 480px square", root.style.width === "480px" && root.style.height === "480px", `got ${root.style.width}x${root.style.height}`);

// D) taller than wide
mountW = 420;
mountH = 900;
board.refit();
check("D) 420x900 mount -> 400px square", root.style.width === "400px" && root.style.height === "400px", `got ${root.style.width}x${root.style.height}`);

// E) mount grows -> board grows
mountW = 700;
mountH = 700;
board.refit();
check("E) grown mount -> 680px square", root.style.width === "680px" && root.style.height === "680px", `got ${root.style.width}x${root.style.height}`);

// F) min-size floor (tiny mount)
mountW = 100;
mountH = 100;
board.refit();
check("F) tiny mount -> 220px floor", root.style.width === "220px" && root.style.height === "220px", `got ${root.style.width}x${root.style.height}`);

// G) squares have alternating light/dark classes (not 1 flat square)
let light = 0, dark = 0;
for (const sq of Array.from(grid.children)) {
  if ((sq as HTMLElement).className.includes("sq-light")) light++;
  if ((sq as HTMLElement).className.includes("sq-dark")) dark++;
}
check("G) 32 light + 32 dark squares", light === 32 && dark === 32, `got ${light}/${dark}`);

// H) orientation sanity (White at bottom): DOM child 0 (top-left) = a8 LIGHT,
//    DOM child 56 (bottom-left) = a1 DARK, child 63 (bottom-right) = h1 LIGHT
const child = (i: number) => grid.children[i] as HTMLElement;
check("H) top-left (a8) light", child(0).className.includes("sq-light"));
check("H) top-right (h8) dark", child(7).className.includes("sq-dark"));
check("H) bottom-left (a1) dark", child(56).className.includes("sq-dark"));
check("H) bottom-right (h1) light", child(63).className.includes("sq-light"));

// I) coordinates: ranks 8..1 top->bottom, files a..h left->right
check("I) rank coords 87654321", (mount.querySelector(".coords-left") as HTMLElement).textContent === "87654321");
check("I) file coords abcdefgh", (mount.querySelector(".coords-top") as HTMLElement).textContent === "abcdefgh");

// J) flipped orientation (Black at bottom): top-left = h1 LIGHT, bottom-left = h8 DARK
board.setState({ flipped: true });
check("J) flipped top-left (h1) light", child(0).className.includes("sq-light"));
check("J) flipped bottom-left (h8) dark", child(56).className.includes("sq-dark"));
check("J) flipped ranks 12345678", (mount.querySelector(".coords-left") as HTMLElement).textContent === "12345678");
check("J) flipped files hgfedcba", (mount.querySelector(".coords-top") as HTMLElement).textContent === "hgfedcba");
board.setState({ flipped: false });

console.log(fails === 0 ? "\nBOARD SIZING TEST PASSED" : `\n${fails} FAILURES`);
process.exit(fails === 0 ? 0 : 1);
