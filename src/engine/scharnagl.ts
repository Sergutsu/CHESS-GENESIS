// ============================================================================
//  Fischer Random (Chess960) Scharnagl numbering — exact #0..#959 bijection.
//
//  Conventions (Reinhard Scharnagl):
//    Back rank string is read a1..h1 (8 chars). White pieces are UPPERCASE.
//
//  Number = ((knightIndex * 6 + queenIndex) * 4 + darkBishopIndex) * 4
//           + lightBishopIndex
//   - darkBishopIndex : 0..3  -> dark bishop on a,c,e,g
//   - lightBishopIndex: 0..3  -> light bishop on b,d,f,h
//   - queenIndex      : 0..5  -> queen among the 6 squares left after bishops
//   - knightIndex     : 0..9  -> combination index (C(5,2)) of the knights
//                          among the 5 squares left after queen
//
//  Verified: decode(518) === "RNBQKBNR".
// ============================================================================

import { DARK_FILES, LIGHT_FILES } from "./types";

// kth combination (0-based, lexicographic) of `k` elements chosen from
// {0..n-1}. Returns the chosen indices.
export function kthCombination(n: number, k: number, idx: number): number[] {
  const res: number[] = [];
  let remaining = idx;
  let start = 0;
  for (let picked = 0; picked < k; picked++) {
    const slotsLeft = k - picked;
    for (let i = start; i <= n - slotsLeft; i++) {
      const c = comb(n - 1 - i, slotsLeft - 1);
      if (remaining < c) {
        res.push(i);
        start = i + 1;
        break;
      } else {
        remaining -= c;
      }
    }
  }
  return res;
}

function comb(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let num = 1;
  for (let i = 0; i < k; i++) num = (num * (n - i)) / (i + 1);
  return num;
}

// Inverse of kthCombination: rank of a sorted combination within all k-combos
// of the given set. `chosen` are raw values that must exist in `set`.
function combinationRank(set: number[], chosen: number[]): number {
  const chosenIdx = chosen.map((f) => set.indexOf(f)).sort((a, b) => a - b);
  const k = chosenIdx.length;
  let rank = 0;
  let remaining = 0;
  let start = 0;
  for (let picked = 0; picked < k; picked++) {
    const slotsLeft = k - picked;
    for (let i = start; i < chosenIdx[picked]; i++) {
      rank += comb(set.length - 1 - i, slotsLeft - 1);
    }
    start = chosenIdx[picked] + 1;
  }
  void remaining;
  return rank;
}

export function decode960(n: number): string {
  n = ((n % 960) + 960) % 960;
  const lightB = n % 4;
  n = Math.floor(n / 4);
  const darkB = n % 4;
  n = Math.floor(n / 4);
  const queen = n % 6;
  n = Math.floor(n / 6);
  const knight = n; // 0..9

  const arr = Array<string>(8).fill(".");
  arr[DARK_FILES[darkB]] = "B";
  arr[LIGHT_FILES[lightB]] = "B";

  const remaining: number[] = [];
  for (let f = 0; f < 8; f++) if (arr[f] === ".") remaining.push(f);
  const qFile = remaining[queen];
  arr[qFile] = "Q";

  const rem2: number[] = [];
  for (let f = 0; f < 8; f++) if (arr[f] === ".") rem2.push(f);
  const kSqs = kthCombination(rem2.length, 2, knight);
  arr[rem2[kSqs[0]]] = "N";
  arr[rem2[kSqs[1]]] = "N";

  const rem3: number[] = [];
  for (let f = 0; f < 8; f++) if (arr[f] === ".") rem3.push(f);
  arr[rem3[0]] = "R";
  arr[rem3[1]] = "K";
  arr[rem3[2]] = "R";
  return arr.join("");
}

export function encode960(rank: string): number {
  let dBfile = -1;
  let lBfile = -1;
  for (let f = 0; f < 8; f++) {
    if (rank[f] === "B") {
      if (f % 2 === 0) dBfile = f;
      else lBfile = f;
    }
  }
  const darkB = DARK_FILES.indexOf(dBfile);
  const lightB = LIGHT_FILES.indexOf(lBfile);

  const afterBishops: number[] = [];
  for (let f = 0; f < 8; f++) if (rank[f] !== "B") afterBishops.push(f);
  const qFile = rank.indexOf("Q");
  const queen = afterBishops.indexOf(qFile);

  const afterQueen: number[] = [];
  for (let f = 0; f < 8; f++) if (rank[f] !== "B" && rank[f] !== "Q") afterQueen.push(f);
  const knightFiles: number[] = [];
  for (let f = 0; f < 8; f++) if (rank[f] === "N") knightFiles.push(f);
  const knight = combinationRank(afterQueen, knightFiles);

  return ((knight * 6 + queen) * 4 + darkB) * 4 + lightB;
}

// Mirror a back rank left-right (a<->h). Used by Chess480 deduplication and
// symmetric/rotational systems.
export function mirrorRank(rank: string): string {
  const arr = rank.split("");
  const out = Array<string>(8).fill(".");
  for (let f = 0; f < 8; f++) out[7 - f] = arr[f];
  return out.join("");
}

// Canonical form for mirror-deduplicated systems: the lexicographically
// smaller of the rank and its mirror.
export function canonicalMirror(rank: string): string {
  const m = mirrorRank(rank);
  return rank <= m ? rank : m;
}

export function random960Number(): number {
  return Math.floor(Math.random() * 960);
}
