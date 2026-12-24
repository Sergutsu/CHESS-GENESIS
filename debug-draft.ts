// Debug draft placement flow
import {
  newDraftState,
  placePiece,
  draftTargets,
  draftToPosition,
  removePieceAt,
} from "./src/ui/draft";
import { makeSquare, Square } from "./src/engine/types";
import { generateLegal } from "./src/engine/chess";

const d = newDraftState("prechess");
console.log("initial targets w:", draftTargets(d, "w").length);
// place all 8 white pieces on home rank 0
const order: ("r" | "n" | "b" | "q" | "k")[] = ["r", "n", "b", "q", "k"];
let f = 0;
for (const t of order) {
  const ok = placePiece(d, "w", t, makeSquare(f, 0));
  console.log("place w", t, "at", f, "=>", ok, d.message);
  f++;
}
for (const t of ["b", "n", "r"] as const) {
  const ok = placePiece(d, "w", t, makeSquare(f, 0));
  console.log("place w", t, "at", f, "=>", ok, d.message);
  f++;
}
console.log("tray w:", d.tray.w, "placed w:", d.placed.w.map((p) => p.type).join(""));
f = 0;
for (const t of order) {
  placePiece(d, "b", t, makeSquare(f, 7));
  f++;
}
for (const t of ["b", "n", "r"] as const) {
  placePiece(d, "b", t, makeSquare(f, 7));
  f++;
}
const state = draftToPosition(d);
console.log("draftToPosition:", state ? "OK" : "NULL");
if (state) {
  const pieces = state.board.filter((p) => p);
  console.log("piece count:", pieces.length);
  console.log("types:", pieces.map((p) => p!.color + p!.type).join(" "));
  const legal = generateLegal(state);
  console.log("legal moves:", legal.length);
}
