// Debug the random arrange path used in main.ts
import { newDraftState, placePiece, draftTargets, draftToPosition, removePieceAt } from "./src/ui/draft";
import { makeSquare, Color, PieceType } from "./src/engine/types";
import { generateLegal, createPosition } from "./src/engine/chess";

function randomDraftRank(fischerConstrained: boolean): string {
  const pieces = ["R", "N", "B", "Q", "K", "B", "N", "R"];
  for (let attempt = 0; attempt < 60; attempt++) {
    const arr = pieces.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    const rank = arr.join("");
    if (!fischerConstrained) return rank;
    // Fischer check inline
    const r1 = rank.indexOf("R");
    const r2 = rank.lastIndexOf("R");
    const k = rank.indexOf("K");
    const bs = [0,1,2,3,4,5,6,7].filter(f=>rank[f]==="B");
    if (k > r1 && k < r2 && bs.length===2 && bs[0]%2 !== bs[1]%2) return rank;
  }
  return "RNBQKBNR";
}

for (let trial = 0; trial < 200; trial++) {
  const d = newDraftState("prechess");
  for (const active of ["w", "b"] as Color[]) {
    const rank = randomDraftRank(false);
    const homeRank = active === "w" ? 0 : 7;
    for (let f = 0; f < 8; f++) {
      const type = rank[f].toLowerCase() as PieceType;
      const ok = placePiece(d, active, type, makeSquare(f, homeRank));
      if (!ok) console.log("TRIAL", trial, active, "place", type, "at", f, "FAILED:", d.message, "tray:", d.tray[active]);
    }
  }
  const state = draftToPosition(d);
  if (!state) { console.log("TRIAL", trial, "state null"); continue; }
  for (let sq = 0; sq < 64; sq++) {
    const p = state.board[sq];
    if (p && !["p","n","b","r","q","k"].includes(p.type)) {
      console.log("TRIAL", trial, "BAD PIECE at", sq, p);
    }
  }
  const legal = generateLegal(state);
  if (trial === 0) console.log("trial0 legal:", legal.length);
}
console.log("done");
void createPosition; void draftTargets; void removePieceAt;
