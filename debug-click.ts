// Debug: why doesn't clicking e2 then e4 produce SAN "e4"?
import { JSDOM } from "jsdom";

const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div></body></html>`, {
  url: "http://localhost:5173/",
  pretendToBeVisual: true,
});
const setGlobal = (key: string, value: unknown) => {
  try { Object.defineProperty(globalThis, key, { value, configurable: true, writable: true }); }
  catch { (globalThis as any)[key] = value; }
};
setGlobal("window", dom.window);
setGlobal("document", dom.window.document);
try { Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true }); } catch {}
setGlobal("HTMLElement", dom.window.HTMLElement);
setGlobal("SVGElement", dom.window.SVGElement);
setGlobal("Element", dom.window.Element);
setGlobal("requestAnimationFrame", dom.window.requestAnimationFrame?.bind(dom.window) ?? ((fn: any) => setTimeout(() => fn(0), 16)));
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

async function main() {
  await import("./src/main");
  await new Promise((r) => setTimeout(r, 80));
  const doc = dom.window.document;
  const app = doc.getElementById("app")!;

  // Pick classical
  (app.querySelector(".atlas-trigger") as HTMLElement).click();
  await new Promise((r) => setTimeout(r, 30));
  const classical = Array.from(app.querySelectorAll(".atlas-card")).find((c) => c.textContent?.includes("Classical Chess")) as HTMLElement;
  classical.click();
  await new Promise((r) => setTimeout(r, 50));
  (app.querySelector(".begin-match") as HTMLElement).click();
  await new Promise((r) => setTimeout(r, 50));

  const root = app.querySelector(".board-root") as HTMLElement;
  const inner = app.querySelector(".piece-layer") as HTMLElement;
  const rect = { left: 0, top: 0, width: 800, height: 800, right: 800, bottom: 800, x: 0, y: 0, toJSON() {} };
  (inner as any).getBoundingClientRect = () => rect; (root as any).getBoundingClientRect = () => rect;

  const clickSq = (sq: number) => {
    const visual = (7 - Math.floor(sq / 8)) * 8 + (sq % 8);
    const x = (visual % 8) * 100 + 50;
    const y = Math.floor(visual / 8) * 100 + 50;
    root.dispatchEvent(new dom.window.MouseEvent("pointerdown", { clientX: x, clientY: y, button: 0, bubbles: true }));
    dom.window.dispatchEvent(new dom.window.MouseEvent("pointerup", { clientX: x, clientY: y, button: 0, bubbles: true }));
  };

  clickSq(12); // e2
  await new Promise((r) => setTimeout(r, 40));
  console.log("after select e2: sq-selected count =", app.querySelectorAll(".sq-selected").length, "sq-dot =", app.querySelectorAll(".sq-dot").length);
  const selected = app.querySelectorAll(".square");
  for (let i = 0; i < selected.length; i++) {
    if (selected[i].className.includes("sq-selected")) console.log("  selected visual idx:", i, selected[i].className);
  }
  clickSq(28); // e4
  await new Promise((r) => setTimeout(r, 60));
  console.log("after e4: ledger html =", app.querySelector(".ledger-list")?.innerHTML?.slice(0, 200));
  console.log("piece-slot count:", app.querySelectorAll(".piece-slot").length);
  const ledgerHtml = app.innerHTML;
  console.log("contains e4:", ledgerHtml.includes("e4"));
  console.log("ledger san elements:", Array.from(app.querySelectorAll(".ledger-san")).map((e) => e.textContent));
}
void main();
